-- Madrassa — 48 : paiement en ligne au choix (HelloAsso et/ou PayPal) et validation des paiements en ligne.
--
--  1. Réglages : la structure choisit les moyens proposés aux familles (Administration → Structure).
--     HelloAsso reste actif pour les structures qui l'utilisent déjà (lien réglé ou paiements en ligne existants).
--  2. PayPal : une commande par paiement (en une fois), capturée par NOTRE serveur après vérification du montant.
--     Aucune donnée bancaire ne transite par l'application ni par la structure.
--  3. Validation : tout paiement en ligne arrive automatiquement dans l'appli, compté dans le solde de la famille,
--     mais marqué « à valider » jusqu'à ce que l'administrateur ou le secrétariat le contrôle (bouton « Valider »).
--     Un paiement en ligne rattaché à la main par le secrétariat (lien fixe HelloAsso) est déjà validé.
-- Migration additive : rien n'est supprimé, les paiements existants sont considérés comme validés.

-- ---------- 1. Réglages -------------------------------------------------------------
alter table public.parametres
  add column if not exists paiement_helloasso boolean not null default false,
  add column if not exists paiement_paypal    boolean not null default false;
update public.parametres set paiement_helloasso = true
 where id = 1 and (lien_paiement is not null
                   or exists (select 1 from public.paiements_en_ligne)
                   or exists (select 1 from public.payments where mode_paiement = 'HELLOASSO'));

create or replace function public.modifier_structure(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin() and can_write()) then raise exception 'Accès refusé'; end if;
  update parametres set
    nom_etablissement = coalesce(nullif(trim(p->>'nom_etablissement'), ''), nom_etablissement),
    nom_association   = case when p ? 'nom_association'   then nullif(trim(p->>'nom_association'), '')   else nom_association end,
    adresse           = case when p ? 'adresse'           then nullif(trim(p->>'adresse'), '')           else adresse end,
    telephone_contact = case when p ? 'telephone_contact' then nullif(trim(p->>'telephone_contact'), '') else telephone_contact end,
    email_contact     = case when p ? 'email_contact'     then nullif(lower(trim(p->>'email_contact')), '') else email_contact end,
    iban              = case when p ? 'iban'              then nullif(trim(p->>'iban'), '')              else iban end,
    lien_paiement     = case when p ? 'lien_paiement'     then nullif(trim(p->>'lien_paiement'), '')     else lien_paiement end,
    logo_url          = case when p ? 'logo_url'          then nullif(p->>'logo_url', '')                else logo_url end,
    logo2_url         = case when p ? 'logo2_url'         then nullif(p->>'logo2_url', '')               else logo2_url end,
    reglement_pdf_url = case when p ? 'reglement_pdf_url' then nullif(p->>'reglement_pdf_url', '')       else reglement_pdf_url end,
    reglement_images  = case when p ? 'reglement_images'
                             then coalesce((select array_agg(x) from jsonb_array_elements_text(p->'reglement_images') x), '{}')
                             else reglement_images end,
    partager_suggestions = case when p ? 'partager_suggestions' then coalesce((p->>'partager_suggestions')::boolean, true) else partager_suggestions end,
    paiement_helloasso = case when p ? 'paiement_helloasso' then coalesce((p->>'paiement_helloasso')::boolean, false) else paiement_helloasso end,
    paiement_paypal    = case when p ? 'paiement_paypal'    then coalesce((p->>'paiement_paypal')::boolean, false)    else paiement_paypal end,
    encaisseurs       = case when p ? 'encaisseurs'
                             then coalesce((select array_agg(trim(x)) from jsonb_array_elements_text(p->'encaisseurs') x where trim(x) <> ''), '{}')
                             else encaisseurs end
  where id = 1;
end $$;
revoke all on function public.modifier_structure(jsonb) from public, anon;
grant execute on function public.modifier_structure(jsonb) to authenticated;

-- ---------- 2. PayPal ---------------------------------------------------------------
alter table public.paiements_en_ligne
  add column if not exists fournisseur     text not null default 'HELLOASSO' check (fournisseur in ('HELLOASSO', 'PAYPAL')),
  add column if not exists paypal_order_id text unique;
alter table public.payments
  add column if not exists paypal_capture_id text unique,              -- idempotence : une capture PayPal = un seul encaissement
  add column if not exists a_valider        boolean not null default false,
  add column if not exists valide_par       uuid references public.profiles (id) on delete set null,
  add column if not exists valide_par_nom   text,
  add column if not exists valide_le        timestamptz;
create index if not exists payments_a_valider_idx on public.payments (created_at desc) where a_valider and not annule;

-- Contrôles à l'enregistrement d'un paiement (reprend la migration 9) + PayPal + statut « à valider »
create or replace function public.trg_payment_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.date_paiement > now() + interval '1 day' then
    raise exception 'Date de paiement dans le futur refusée.';
  end if;
  -- Marqueurs posés uniquement par les fonctions de confirmation (non appelables par le client)
  if new.mode_paiement = 'HELLOASSO' and coalesce(current_setting('madrassa.webhook_helloasso', true), '') <> 'on' then
    raise exception 'Un paiement HelloAsso ne peut être enregistré que par la confirmation automatique.';
  end if;
  if new.mode_paiement::text = 'PAYPAL' and coalesce(current_setting('madrassa.webhook_paypal', true), '') <> 'on' then
    raise exception 'Un paiement PayPal ne peut être enregistré que par la confirmation automatique.';
  end if;
  new.reference_recu := 'R' || left(new.annee_scolaire, 4) || '-' || lpad(nextval('public.recu_seq')::text, 5, '0');
  new.encaisse_par   := coalesce(auth.uid(), new.encaisse_par);
  if coalesce(trim(new.encaisse_par_nom), '') = '' then
    select trim(coalesce(prenom, '') || ' ' || nom) into new.encaisse_par_nom from profiles where id = new.encaisse_par;
  end if;
  new.annule := false; new.annule_motif := null; new.annule_par := null; new.annule_le := null;
  -- Paiement en ligne arrivé tout seul (serveur, sans utilisateur) : à valider par l'administrateur ou le secrétariat
  -- (fonctions Edge = clé de service, sans utilisateur ; le rattachement manuel par le secrétariat vaut validation)
  new.a_valider := new.mode_paiement::text in ('HELLOASSO', 'PAYPAL')
                   and not exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'secretariat'));
  if new.a_valider then new.valide_par := null; new.valide_par_nom := null; new.valide_le := null;
  elsif new.mode_paiement::text in ('HELLOASSO', 'PAYPAL') then
    new.valide_par := auth.uid(); new.valide_le := now(); new.valide_par_nom := new.encaisse_par_nom;
  else new.valide_par := null; new.valide_par_nom := null; new.valide_le := null;
  end if;
  return new;
end $$;

-- Modifications (reprend la migration 27) : PayPal protégé comme HelloAsso, et nouvelle opération « valider »
create or replace function public.trg_payment_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare op text := coalesce(current_setting('madrassa.paiement_op', true), '');
begin
  if op not in ('modif', 'suppr', 'valider') then
    raise exception 'Un paiement se modifie avec le bouton « Modifier » (motif obligatoire) ; sa suppression demande la validation par e-mail de 2 membres du secrétariat.';
  end if;
  if old.annule then
    raise exception 'Ce paiement est supprimé : il ne se modifie plus.';
  end if;
  if op = 'valider' then
    if (to_jsonb(new) - 'a_valider' - 'valide_par' - 'valide_par_nom' - 'valide_le')
       is distinct from (to_jsonb(old) - 'a_valider' - 'valide_par' - 'valide_par_nom' - 'valide_le') then
      raise exception 'La validation ne modifie pas le paiement.';
    end if;
    return new;
  end if;
  if (new.a_valider, new.valide_par, new.valide_par_nom, new.valide_le) is distinct from (old.a_valider, old.valide_par, old.valide_par_nom, old.valide_le) then
    raise exception 'La validation d''un paiement en ligne se fait avec le bouton « Valider ».';
  end if;
  if (new.id, new.reference_recu, new.annee_scolaire, new.encaisse_par, new.created_at, new.helloasso_payment_id, new.paiement_en_ligne_id, new.paypal_capture_id)
     is distinct from
     (old.id, old.reference_recu, old.annee_scolaire, old.encaisse_par, old.created_at, old.helloasso_payment_id, old.paiement_en_ligne_id, old.paypal_capture_id) then
    raise exception 'Le n° de reçu, l''année et l''origine d''un paiement ne se modifient pas.';
  end if;
  if op = 'modif' then
    if new.annule then raise exception 'Une suppression demande la double validation du secrétariat.'; end if;
    if new.date_paiement > now() + interval '1 day' then raise exception 'Date de paiement dans le futur refusée.'; end if;
    if old.mode_paiement::text in ('HELLOASSO', 'PAYPAL') and (new.family_id, new.montant, new.mode_paiement, new.date_paiement)
         is distinct from (old.family_id, old.montant, old.mode_paiement, old.date_paiement) then
      raise exception 'Paiement en ligne : seuls le commentaire et l''encaisseur se modifient.';
    end if;
    if new.mode_paiement::text in ('HELLOASSO', 'PAYPAL') and old.mode_paiement <> new.mode_paiement then
      raise exception 'Les modes HELLOASSO et PAYPAL sont réservés aux paiements en ligne confirmés automatiquement.';
    end if;
  else  -- suppr
    if not new.annule or coalesce(trim(new.annule_motif), '') = '' then raise exception 'Suppression : motif obligatoire.'; end if;
    if (new.family_id, new.montant, new.mode_paiement, new.date_paiement, new.numero_cheque, new.encaisse_par_nom, new.commentaire)
       is distinct from (old.family_id, old.montant, old.mode_paiement, old.date_paiement, old.numero_cheque, old.encaisse_par_nom, old.commentaire) then
      raise exception 'Une suppression ne modifie pas le paiement.';
    end if;
    new.annule_le := now();
  end if;
  return new;
end $$;

-- Enregistrement d'un paiement PayPal capturé : appelé par la fonction Edge (clé de service) APRÈS relecture
-- de la commande auprès de PayPal. Idempotent (même capture = même paiement) ; montant exact obligatoire.
create or replace function public.enregistrer_paiement_paypal(
  p_paiement uuid, p_order_id text, p_capture_id text, p_montant_cents integer, p_date timestamptz
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v public.paiements_en_ligne;
  v_pay uuid;
begin
  select id into v_pay from payments where paypal_capture_id = p_capture_id;
  if v_pay is not null then return v_pay; end if;
  select * into v from paiements_en_ligne where id = p_paiement for update;
  if not found then raise exception 'Paiement en ligne inconnu.'; end if;
  if v.fournisseur <> 'PAYPAL' or v.paypal_order_id is distinct from p_order_id then
    raise exception 'Commande PayPal non reconnue.';
  end if;
  if v.statut = 'PAYE' then raise exception 'Ce paiement est déjà enregistré.'; end if;
  if p_montant_cents <> v.montant_cents then
    raise exception 'Montant PayPal (%) différent du montant prévu (%).', p_montant_cents, v.montant_cents;
  end if;
  perform set_config('madrassa.webhook_paypal', 'on', true);
  insert into payments (family_id, annee_scolaire, date_paiement, montant, mode_paiement, encaisse_par_nom, commentaire,
                        paypal_capture_id, paiement_en_ligne_id)
  values (v.family_id, v.annee_scolaire, least(coalesce(p_date, now()), now()), p_montant_cents / 100.0, 'PAYPAL', 'PayPal (paiement en ligne)',
          format('Commande PayPal n° %s', p_order_id), p_capture_id, v.id)
  returning id into v_pay;
  perform set_config('madrassa.webhook_paypal', 'off', true);
  update paiements_en_ligne set statut = 'PAYE', payment_id = v_pay, maj_le = now() where id = v.id;
  return v_pay;
end $$;
revoke execute on function public.enregistrer_paiement_paypal(uuid, text, text, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.enregistrer_paiement_paypal(uuid, text, text, integer, timestamptz) to service_role;

-- ---------- 3. Validation par l'administrateur ou le secrétariat -----------------------
create or replace function public.valider_paiement_en_ligne(p_payment uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v payments; v_nom text;
begin
  if not (is_staff() and can_write()) then raise exception 'Accès refusé.'; end if;
  select * into v from payments where id = p_payment for update;
  if v.id is null then raise exception 'Paiement introuvable.'; end if;
  if v.annule then raise exception 'Ce paiement est supprimé.'; end if;
  if not v.a_valider then return; end if;     -- déjà validé : rien à faire
  select trim(coalesce(prenom, '') || ' ' || nom) into v_nom from profiles where id = auth.uid();
  perform set_config('madrassa.paiement_op', 'valider', true);
  update payments set a_valider = false, valide_par = auth.uid(), valide_par_nom = v_nom, valide_le = now() where id = p_payment;
  perform set_config('madrassa.paiement_op', '', true);
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'PAIEMENT_EN_LIGNE_VALIDE', 'payments', p_payment,
          jsonb_build_object('montant', v.montant, 'mode', v.mode_paiement, 'reference', v.reference_recu));
end $$;
revoke execute on function public.valider_paiement_en_ligne(uuid) from public, anon;
grant execute on function public.valider_paiement_en_ligne(uuid) to authenticated;
