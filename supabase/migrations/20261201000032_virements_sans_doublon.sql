-- =============================================================================
-- Madrassa — 32 : un virement mensuel ne peut plus être enregistré deux fois
--   Bug du 22/11 (F021) : les virements de sept./oct./nov. avaient été saisis comme paiements par le script de
--   données du 21/11, sans trace dans virements_recus. « Valider les virements » les proposait donc encore, et leur
--   validation a créé un 2e paiement pour chaque mois.
--   * un paiement VIREMENT déjà enregistré pour la même famille, le même mois et le même montant (non supprimé,
--     rattaché à aucune échéance) « couvre » l'échéance : elle n'est plus proposée à la validation ;
--   * valider_virement() rattache ce paiement au lieu d'en créer un nouveau (jamais de doublon) ;
--   * rattrapage : les échéances déjà couvertes sont notées « reçu » avec le paiement existant.
-- =============================================================================

create or replace function public.paiement_virement_existant(v public.virements_permanents, p_echeance date, p_montant numeric default null)
returns uuid language sql stable security definer set search_path = public as $$
  select p.id from payments p
  where p.family_id = v.family_id and p.mode_paiement = 'VIREMENT' and not coalesce(p.annule, false)
    and date_trunc('month', (p.date_paiement at time zone 'Europe/Paris')) = date_trunc('month', p_echeance::timestamp)
    and p.montant = coalesce(p_montant, v.montant)
    and not exists (select 1 from virements_recus r where r.payment_id = p.id)
  order by p.date_paiement, p.created_at
  limit 1
$$;
revoke execute on function public.paiement_virement_existant(public.virements_permanents, date, numeric) from public, anon, authenticated;

create or replace function public.virements_a_valider()
returns table (virement_id uuid, family_id uuid, nom_famille text, code_famille text, resp1_prenom text, titulaire text,
               echeance date, montant numeric, statut text)
language sql stable security definer set search_path = public as $$
  select v.id, f.id, f.nom_famille, f.code_famille, f.resp1_prenom, v.titulaire, e.e, v.montant, r.statut
  from virements_permanents v
  join families f on f.id = v.family_id
  cross join lateral echeances_virement(v) e(e)
  left join virements_recus r on r.virement_id = v.id and r.echeance = e.e
  where is_staff() and v.actif and (r.statut is null or r.statut = 'NON_RECU')
    and paiement_virement_existant(v, e.e) is null          -- déjà payé (saisi à la main) : rien à valider
  order by r.statut nulls first, e.e, f.nom_famille
$$;

create or replace function public.valider_virement(p_virement uuid, p_echeance date, p_recu boolean,
                                                   p_montant numeric default null, p_date date default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v       virements_permanents;
  v_deja  text;
  v_pay   uuid;
  v_ref   text;
  v_mont  numeric := coalesce(p_montant, 0);
  v_date  date;
begin
  if not (is_staff() and can_write()) then raise exception 'Accès refusé.'; end if;
  select * into v from virements_permanents where id = p_virement for update;   -- une validation à la fois par virement
  if v.id is null then raise exception 'Virement introuvable.'; end if;
  if not exists (select 1 from echeances_virement(v) e where e = p_echeance) then
    raise exception 'Ce virement n''est pas attendu à cette date.';
  end if;
  select statut into v_deja from virements_recus where virement_id = p_virement and echeance = p_echeance for update;
  if v_deja = 'RECU' then raise exception 'Ce virement a déjà été enregistré.'; end if;

  if p_recu then
    if p_montant is null then v_mont := v.montant; end if;
    if v_mont <= 0 then raise exception 'Montant invalide.'; end if;
    v_pay := paiement_virement_existant(v, p_echeance, v_mont);
    if v_pay is not null then
      -- déjà enregistré comme paiement : on le rattache, aucun nouveau paiement
      select reference_recu, (date_paiement at time zone 'Europe/Paris')::date into v_ref, v_date from payments where id = v_pay;
    else
      insert into payments (family_id, annee_scolaire, date_paiement, montant, mode_paiement, encaisse_par_nom, commentaire)
      values (v.family_id, (select annee_courante from parametres where id = 1), coalesce(p_date, p_echeance)::timestamptz + interval '12 hours',
              v_mont, 'VIREMENT', '', format('Virement mensuel du %s', to_char(p_echeance, 'DD/MM/YYYY')))
      returning id, reference_recu into v_pay, v_ref;
    end if;
  end if;

  insert into virements_recus (virement_id, echeance, statut, montant, date_reception, payment_id, decide_par)
  values (p_virement, p_echeance, case when p_recu then 'RECU' else 'NON_RECU' end,
          case when p_recu then v_mont end, case when p_recu then coalesce(v_date, p_date, p_echeance) end, v_pay, auth.uid())
  on conflict (virement_id, echeance) do update set statut = excluded.statut, montant = excluded.montant,
    date_reception = excluded.date_reception, payment_id = excluded.payment_id, decide_par = excluded.decide_par, decide_le = now();

  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), case when p_recu then 'VIREMENT_RECU' else 'VIREMENT_NON_RECU' end, 'virements_permanents', p_virement,
          jsonb_build_object('echeance', p_echeance, 'montant', case when p_recu then v_mont end, 'reference', v_ref,
                             'paiement_existant', v_date is not null));
  return json_build_object('payment_id', v_pay, 'reference', v_ref);
end $$;

-- Rattrapage : échéances déjà payées par un paiement saisi à part → notées « reçu » avec ce paiement
insert into virements_recus (virement_id, echeance, statut, montant, date_reception, payment_id)
select v.id, e.e, 'RECU', p.montant, (p.date_paiement at time zone 'Europe/Paris')::date, p.id
from virements_permanents v
cross join lateral echeances_virement(v) e(e)
join lateral (select * from payments where id = paiement_virement_existant(v, e.e)) p on true
where not exists (select 1 from virements_recus r where r.virement_id = v.id and r.echeance = e.e)
on conflict do nothing;
