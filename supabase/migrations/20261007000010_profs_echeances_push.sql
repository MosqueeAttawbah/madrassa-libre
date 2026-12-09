-- =============================================================================
-- Madrassa — 10 : accès profs aux fiches familles, paiement HelloAsso en plusieurs échéances,
--                  notifications push (file d'attente alimentée par la base)
-- =============================================================================

-- ---------- 1. Professeurs : fiche famille complète de LEURS élèves (décision du responsable) ----------
-- Remplace la minimisation de la migration 9 : nom du foyer, adresse, e-mail, deux responsables et téléphones.
-- Lecture seule ; jamais les notes internes (family_private), jamais les familles des autres classes.
drop policy families_select on public.families;
create policy families_select on public.families for select to authenticated
  using ((select is_staff()) or id = (select my_family_id()) or teaches_family(id));

create or replace function public.roster_classe(p_class uuid)
returns table (id uuid, nom text, prenom text, family jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.nom, s.prenom,
         case when f.id is null then null else jsonb_build_object(
           'id', f.id, 'code_famille', f.code_famille, 'nom_famille', f.nom_famille,
           'adresse_postale', f.adresse_postale, 'email_principal', f.email_principal,
           'resp1_prenom', f.resp1_prenom, 'resp1_nom', f.resp1_nom, 'resp1_lien', f.resp1_lien, 'resp1_tel', f.resp1_tel,
           'resp2_prenom', f.resp2_prenom, 'resp2_nom', f.resp2_nom, 'resp2_lien', f.resp2_lien, 'resp2_tel', f.resp2_tel) end
  from class_students cs
  join students s on s.id = cs.student_id
  left join families f on f.id = s.family_id
  where cs.class_id = p_class and s.statut = 'ACTIF'
    and (teaches_class(p_class) or is_staff())
  order by s.nom, s.prenom
$$;

-- ---------- 2. Paiement en ligne en plusieurs échéances -------------------------------
alter table public.paiements_en_ligne
  add column nb_echeances smallint not null default 1 check (nb_echeances between 1 and 12),
  add column echeances jsonb not null default '[]'::jsonb;      -- [{ "date": "AAAA-MM-JJ", "montant_cents": 1668 }, …]
alter table public.paiements_en_ligne drop constraint paiements_en_ligne_statut_check;
alter table public.paiements_en_ligne add constraint paiements_en_ligne_statut_check
  check (statut in ('EN_ATTENTE', 'EN_COURS', 'PAYE', 'ECHEC'));
-- Un paiement en ligne peut désormais donner lieu à plusieurs encaissements (une ligne payments par échéance)
alter table public.paiements_en_ligne drop constraint paiements_en_ligne_helloasso_payment_id_key;
alter table public.payments add column paiement_en_ligne_id uuid references public.paiements_en_ligne (id);

-- Somme des échéances prévues = montant total, au centime près (contrôlé aussi côté serveur)
create or replace function public.somme_echeances(e jsonb) returns integer
language sql immutable set search_path = public as $$
  select coalesce(sum((x ->> 'montant_cents')::int), 0)::int from jsonb_array_elements(e) x
$$;
alter table public.paiements_en_ligne add constraint echeances_coherentes check (
  jsonb_array_length(echeances) = 0
  or (jsonb_array_length(echeances) = nb_echeances and montant_cents = public.somme_echeances(echeances)));
grant execute on function public.somme_echeances(jsonb) to authenticated, service_role;

create or replace function public.enregistrer_paiement_helloasso(
  p_checkout_intent_id bigint, p_order_id bigint, p_payment_id bigint, p_montant_cents integer, p_date timestamptz
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v public.paiements_en_ligne;
  v_pay uuid;
  v_deja integer;
  v_rang integer;
  v_prevus integer[];
begin
  -- Idempotence : un même prélèvement HelloAsso n'est jamais enregistré deux fois
  select id into v_pay from payments where helloasso_payment_id = p_payment_id;
  if v_pay is not null then return v_pay; end if;

  select * into v from paiements_en_ligne where checkout_intent_id = p_checkout_intent_id for update;
  if not found then raise exception 'Intention de paiement inconnue : %', p_checkout_intent_id; end if;

  -- Le montant doit être l'une des échéances prévues (ou le total si paiement en une fois)
  v_prevus := case when jsonb_array_length(v.echeances) = 0 then array[v.montant_cents]
                   else array(select (e ->> 'montant_cents')::int from jsonb_array_elements(v.echeances) e) end;
  if not (p_montant_cents = any (v_prevus)) then
    raise exception 'Montant % non prévu dans l''échéancier.', p_montant_cents;
  end if;
  select coalesce(sum(round(montant * 100)), 0)::int, count(*)::int + 1 into v_deja, v_rang
  from payments where paiement_en_ligne_id = v.id and not annule;
  if v_deja + p_montant_cents > v.montant_cents then
    raise exception 'Le cumul des échéances dépasserait le montant prévu.';
  end if;

  perform set_config('madrassa.webhook_helloasso', 'on', true);
  insert into payments (family_id, annee_scolaire, date_paiement, montant, mode_paiement, encaisse_par_nom, commentaire,
                        helloasso_payment_id, paiement_en_ligne_id)
  values (v.family_id, v.annee_scolaire, coalesce(p_date, now()), p_montant_cents / 100.0, 'HELLOASSO', 'HelloAsso (paiement en ligne)',
          case when v.nb_echeances > 1 then format('Échéance %s/%s — commande HelloAsso n° %s', v_rang, v.nb_echeances, p_order_id)
               else format('Commande HelloAsso n° %s', p_order_id) end,
          p_payment_id, v.id)
  returning id into v_pay;
  perform set_config('madrassa.webhook_helloasso', 'off', true);

  update paiements_en_ligne
     set statut = case when v_deja + p_montant_cents = v.montant_cents then 'PAYE' else 'EN_COURS' end,
         order_id = p_order_id, payment_id = coalesce(payment_id, v_pay), maj_le = now()
   where id = v.id;
  return v_pay;
end $$;
revoke execute on function public.enregistrer_paiement_helloasso(bigint, bigint, bigint, integer, timestamptz) from public, anon, authenticated;
grant execute on function public.enregistrer_paiement_helloasso(bigint, bigint, bigint, integer, timestamptz) to service_role;

-- ---------- 3. Notifications push (Firebase Cloud Messaging) --------------------------
-- Appareils enregistrés (jeton FCM) : chaque utilisateur ne gère que les siens.
create table public.appareils (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  token       text not null unique,
  plateforme  text not null default 'android' check (plateforme in ('android', 'web')),
  cree_le     timestamptz not null default now(),
  maj_le      timestamptz not null default now()
);
alter table public.appareils enable row level security;
create policy appareils_own on public.appareils for all to authenticated
  using (profile_id = auth.uid() and (select can_write()))
  with check (profile_id = auth.uid() and (select can_write()));

-- File d'attente : alimentée par des triggers, vidée par la fonction Edge « envoyer-notifications ».
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  titre       text not null,
  corps       text not null,
  lien        text,                                  -- écran à ouvrir dans l'application
  statut      text not null default 'A_ENVOYER' check (statut in ('A_ENVOYER', 'ENVOYEE', 'SANS_APPAREIL', 'ECHEC')),
  erreur      text,
  cree_le     timestamptz not null default now(),
  envoyee_le  timestamptz
);
create index notifications_a_envoyer_idx on public.notifications (cree_le) where statut = 'A_ENVOYER';
create index notifications_profile_idx on public.notifications (profile_id, cree_le desc);
alter table public.notifications enable row level security;
create policy notifications_own on public.notifications for select to authenticated using (profile_id = (select app_uid()));

-- Absence non justifiée du jour (ou de la veille) → notification aux comptes de la famille
create or replace function public.trg_notifier_absence() returns trigger
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  if new.statut <> 'ABSENT_NON_JUSTIFIE' or new.date_seance < current_date - 1 then return null; end if;
  if tg_op = 'UPDATE' and old.statut = new.statut then return null; end if;
  select st.prenom, st.family_id, c.nom_classe into s
  from students st join classes c on c.id = new.class_id where st.id = new.student_id;
  if s.family_id is null then return null; end if;
  insert into notifications (profile_id, titre, corps, lien)
  select p.id, format('Absence de %s', s.prenom),
         format('%s a été noté(e) absent(e) au cours « %s » du %s. Merci de prévenir l''école si l''absence est justifiée.',
                s.prenom, s.nom_classe, to_char(new.date_seance, 'DD/MM/YYYY')),
         '/attendance'
  from profiles p where p.family_id = s.family_id and p.role = 'famille' and p.actif;
  return null;
end $$;
create trigger attendance_notifier after insert or update of statut on public.attendance
  for each row execute function public.trg_notifier_absence();

-- Paiement enregistré (secrétariat ou HelloAsso) → confirmation à la famille
create or replace function public.trg_notifier_paiement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (profile_id, titre, corps, lien)
  select p.id, 'Paiement reçu',
         format('Nous avons bien reçu %s € (reçu %s). Barak Allahou fikoum.', replace(to_char(new.montant, 'FM999990.00'), '.', ','), new.reference_recu),
         '/tuition'
  from profiles p where p.family_id = new.family_id and p.role = 'famille' and p.actif;
  return null;
end $$;
create trigger payments_notifier after insert on public.payments
  for each row execute function public.trg_notifier_paiement();

-- Enregistrement du jeton FCM de l'appareil courant. Un jeton appartient au DERNIER compte connecté sur
-- le téléphone (ex. deux parents partageant un appareil) : l'ancienne association est retirée.
create or replace function public.enregistrer_appareil(p_token text, p_plateforme text default 'android') returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or is_impersonating() then raise exception 'Accès refusé.'; end if;
  if length(p_token) not between 20 and 4096 then raise exception 'Jeton invalide.'; end if;
  delete from appareils where token = p_token;
  insert into appareils (profile_id, token, plateforme) values (auth.uid(), p_token, coalesce(p_plateforme, 'android'));
end $$;

create or replace function public.oublier_appareil(p_token text) returns void
language sql security definer set search_path = public as $$
  delete from appareils where token = p_token and profile_id = auth.uid()
$$;
grant execute on function public.enregistrer_appareil(text, text), public.oublier_appareil(text) to authenticated;