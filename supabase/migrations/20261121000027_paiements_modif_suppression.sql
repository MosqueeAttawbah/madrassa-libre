-- 21/11/2026 — Paiements : modification (admin / secrétariat) et suppression sous double validation par e-mail.
--   • Toute écriture sur un paiement passe par une fonction : modifier_paiement() (motif obligatoire) ou
--     la suppression validée par e-mail par AU MOINS 2 membres du secrétariat (même si l'admin demande).
--   • Un paiement « supprimé » n'est jamais effacé : il est marqué annulé (exclu des soldes) et reste visible.
--   • paiements_historique garde TOUT (enregistrement, modifications avant/après, demandes, validations,
--     refus, suppression) avec dates et auteurs ; cette table ne se modifie ni ne s'efface.

-- ---------- Adresse e-mail de contact des membres du personnel -------------------
-- (l'identifiant de connexion peut être un n° de téléphone : 0600000000@madrassa.invalid)
alter table public.profiles add column if not exists email_contact text
  check (email_contact is null or email_contact ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$');
update public.profiles set email_contact = 'tresorier@exemple.fr'
  where email = '0600000000@madrassa.invalid' and email_contact is null;

create or replace function public.email_personnel(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(email_contact), ''),
                  case when email not ilike '%@madrassa.invalid' then nullif(trim(email), '') end)
  from profiles where id = p
$$;
revoke execute on function public.email_personnel(uuid) from public, anon, authenticated;
grant execute on function public.email_personnel(uuid) to service_role;

-- ---------- Historique (ajout seulement) -----------------------------------------
create table public.paiements_historique (
  id          bigint generated always as identity primary key,
  payment_id  uuid not null references public.payments (id) on delete restrict,
  action      text not null check (action in ('ENREGISTRE', 'MODIFIE', 'SUPPRESSION_DEMANDEE', 'SUPPRESSION_VALIDEE_PAR',
                                              'SUPPRESSION_REFUSEE', 'SUPPRESSION_ABANDONNEE', 'SUPPRIME')),
  avant       jsonb,
  apres       jsonb,
  motif       text,
  acteur_id   uuid,
  acteur_nom  text,
  le          timestamptz not null default now()
);
create index paiements_historique_idx on public.paiements_historique (payment_id, le);
alter table public.paiements_historique enable row level security;
create policy paiements_historique_select on public.paiements_historique for select to authenticated using ((select is_staff()));

create or replace function public.trg_historique_immuable() returns trigger
language plpgsql as $$
begin
  raise exception 'L''historique des paiements ne se modifie pas et ne s''efface pas.';
end $$;
create trigger paiements_historique_immuable before update or delete on public.paiements_historique
  for each row execute function public.trg_historique_immuable();
revoke update, delete, truncate on public.paiements_historique from public, anon, authenticated;

create or replace function public.nom_personnel(p uuid) returns text
language sql stable security definer set search_path = public as $$
  select trim(coalesce(prenom, '') || ' ' || nom) from profiles where id = p
$$;

-- Instantané lisible d'un paiement (ce qui compte pour l'historique)
create or replace function public.paiement_instantane(p public.payments) returns jsonb
language sql immutable as $$
  select jsonb_build_object('family_id', p.family_id, 'date_paiement', p.date_paiement, 'montant', p.montant,
    'mode_paiement', p.mode_paiement, 'numero_cheque', p.numero_cheque, 'encaisse_par_nom', p.encaisse_par_nom,
    'commentaire', p.commentaire, 'reference_recu', p.reference_recu, 'annule', p.annule)
$$;

-- Reprise : chaque paiement existant a sa ligne « enregistré » (et « supprimé » s'il était annulé)
insert into public.paiements_historique (payment_id, action, apres, acteur_id, acteur_nom, le)
  select p.id, 'ENREGISTRE', public.paiement_instantane(p), p.encaisse_par, public.nom_personnel(p.encaisse_par), p.created_at
  from public.payments p order by p.created_at;
insert into public.paiements_historique (payment_id, action, motif, acteur_id, acteur_nom, le)
  select p.id, 'SUPPRIME', p.annule_motif, p.annule_par, public.nom_personnel(p.annule_par), coalesce(p.annule_le, p.created_at)
  from public.payments p where p.annule;

-- ---------- Écritures sur payments : uniquement par les fonctions ------------------
drop policy if exists payments_update on public.payments;

create or replace function public.trg_payment_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare op text := coalesce(current_setting('madrassa.paiement_op', true), '');
begin
  if op not in ('modif', 'suppr') then
    raise exception 'Un paiement se modifie avec le bouton « Modifier » (motif obligatoire) ; sa suppression demande la validation par e-mail de 2 membres du secrétariat.';
  end if;
  if old.annule then
    raise exception 'Ce paiement est supprimé : il ne se modifie plus.';
  end if;
  if (new.id, new.reference_recu, new.annee_scolaire, new.encaisse_par, new.created_at, new.helloasso_payment_id, new.paiement_en_ligne_id)
     is distinct from
     (old.id, old.reference_recu, old.annee_scolaire, old.encaisse_par, old.created_at, old.helloasso_payment_id, old.paiement_en_ligne_id) then
    raise exception 'Le n° de reçu, l''année et l''origine d''un paiement ne se modifient pas.';
  end if;
  if op = 'modif' then
    if new.annule then raise exception 'Une suppression demande la double validation du secrétariat.'; end if;
    if new.date_paiement > now() + interval '1 day' then raise exception 'Date de paiement dans le futur refusée.'; end if;
    if old.mode_paiement = 'HELLOASSO' and (new.family_id, new.montant, new.mode_paiement, new.date_paiement)
         is distinct from (old.family_id, old.montant, old.mode_paiement, old.date_paiement) then
      raise exception 'Paiement en ligne HelloAsso : seuls le commentaire et l''encaisseur se modifient.';
    end if;
    if new.mode_paiement = 'HELLOASSO' and old.mode_paiement <> 'HELLOASSO' then
      raise exception 'Le mode HELLOASSO est réservé aux paiements en ligne confirmés automatiquement.';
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

create or replace function public.trg_payment_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(),
          case when tg_op = 'INSERT' then 'PAIEMENT_SAISI' when new.annule and not old.annule then 'PAIEMENT_SUPPRIME' else 'PAIEMENT_MODIFIE' end,
          'payments', new.id,
          jsonb_build_object('family_id', new.family_id, 'montant', new.montant,
                             'reference', new.reference_recu, 'motif', new.annule_motif));
  if tg_op = 'INSERT' then
    insert into paiements_historique (payment_id, action, apres, acteur_id, acteur_nom)
    values (new.id, 'ENREGISTRE', paiement_instantane(new), new.encaisse_par, nom_personnel(new.encaisse_par));
  end if;
  return null;
end $$;

-- ---------- Modification ------------------------------------------------------------
create or replace function public.modifier_paiement(
  p_id uuid, p_family uuid, p_date timestamptz, p_montant numeric, p_mode public.mode_paiement,
  p_numero_cheque text, p_encaisse_par_nom text, p_commentaire text, p_motif text) returns void
language plpgsql security definer set search_path = public as $$
declare v payments; w payments;
begin
  if not (is_staff() and can_write()) then raise exception 'Réservé à l''administrateur et au secrétariat.'; end if;
  if coalesce(trim(p_motif), '') = '' then raise exception 'Motif de la modification obligatoire.'; end if;
  if coalesce(trim(p_encaisse_par_nom), '') = '' then raise exception 'Indiquez qui a reçu le paiement.'; end if;
  select * into v from payments where id = p_id for update;
  if not found then raise exception 'Paiement introuvable.'; end if;
  if exists (select 1 from suppressions_paiement where payment_id = p_id and statut = 'EN_ATTENTE') then
    raise exception 'Une demande de suppression est en cours pour ce paiement : abandonnez-la avant de le modifier.';
  end if;
  perform set_config('madrassa.paiement_op', 'modif', true);
  update payments set family_id = p_family, date_paiement = p_date, montant = p_montant, mode_paiement = p_mode,
         numero_cheque = nullif(trim(p_numero_cheque), ''), encaisse_par_nom = trim(p_encaisse_par_nom),
         commentaire = nullif(trim(p_commentaire), '')
   where id = p_id returning * into w;
  perform set_config('madrassa.paiement_op', '', true);
  if paiement_instantane(v) = paiement_instantane(w) then raise exception 'Aucune modification.'; end if;
  insert into paiements_historique (payment_id, action, avant, apres, motif, acteur_id, acteur_nom)
  values (p_id, 'MODIFIE', paiement_instantane(v), paiement_instantane(w), trim(p_motif), auth.uid(), nom_personnel(auth.uid()));
end $$;
revoke execute on function public.modifier_paiement(uuid, uuid, timestamptz, numeric, public.mode_paiement, text, text, text, text) from public, anon;
grant execute on function public.modifier_paiement(uuid, uuid, timestamptz, numeric, public.mode_paiement, text, text, text, text) to authenticated;

-- ---------- Suppression sous double validation --------------------------------------
create table public.suppressions_paiement (
  id             uuid primary key default gen_random_uuid(),
  payment_id     uuid not null references public.payments (id) on delete restrict,
  motif          text not null check (length(trim(motif)) between 3 and 500),
  demandeur_id   uuid references public.profiles (id) on delete set null,
  demandeur_nom  text,
  statut         text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE', 'VALIDEE', 'REFUSEE', 'ABANDONNEE', 'EXPIREE')),
  cree_le        timestamptz not null default now(),
  expire_le      timestamptz not null default now() + interval '7 days',
  cloturee_le    timestamptz
);
create unique index suppressions_paiement_une_en_cours on public.suppressions_paiement (payment_id) where statut = 'EN_ATTENTE';

create table public.suppressions_paiement_validations (
  id            uuid primary key default gen_random_uuid(),
  demande_id    uuid not null references public.suppressions_paiement (id) on delete restrict,
  valideur_id   uuid not null references public.profiles (id) on delete restrict,
  valideur_nom  text not null,
  email         text not null,
  token_hash    text not null unique,
  decision      text check (decision in ('VALIDE', 'REFUSE')),
  decide_le     timestamptz,
  unique (demande_id, valideur_id)
);
alter table public.suppressions_paiement enable row level security;
alter table public.suppressions_paiement_validations enable row level security;
create policy suppressions_select on public.suppressions_paiement for select to authenticated using ((select is_staff()));
create policy suppressions_val_select on public.suppressions_paiement_validations for select to authenticated using ((select is_staff()));
-- Le jeton (même haché) ne sort pas de la base
revoke select on public.suppressions_paiement_validations from public, anon, authenticated;
grant select (id, demande_id, valideur_id, valideur_nom, decision, decide_le) on public.suppressions_paiement_validations to authenticated;
revoke insert, update, delete, truncate on public.suppressions_paiement, public.suppressions_paiement_validations from public, anon, authenticated;

create or replace function public.hacher_jeton(t text) returns text
language sql immutable as $$ select encode(sha256(convert_to(t, 'UTF8')), 'hex') $$;

-- Appelée par la fonction Edge (service) : renvoie les jetons EN CLAIR, à envoyer par e-mail seulement.
create or replace function public.creer_demande_suppression(p_payment uuid, p_motif text, p_demandeur uuid)
returns table (valideur_id uuid, valideur_nom text, email text, jeton text, demande_id uuid)
language plpgsql security definer set search_path = public as $$
declare v payments; d uuid; r record; t text; nb int;
begin
  if not exists (select 1 from profiles where id = p_demandeur and actif and role in ('admin', 'secretariat')) then
    raise exception 'Réservé à l''administrateur et au secrétariat.';
  end if;
  if coalesce(length(trim(p_motif)), 0) < 3 then raise exception 'Motif de la suppression obligatoire.'; end if;
  select * into v from payments where id = p_payment for update;
  if not found then raise exception 'Paiement introuvable.'; end if;
  if v.annule then raise exception 'Ce paiement est déjà supprimé.'; end if;
  update suppressions_paiement set statut = 'EXPIREE', cloturee_le = now()
   where payment_id = p_payment and statut = 'EN_ATTENTE' and expire_le < now();
  if exists (select 1 from suppressions_paiement s where s.payment_id = p_payment and s.statut = 'EN_ATTENTE') then
    raise exception 'Une demande de suppression est déjà en cours pour ce paiement.';
  end if;
  select count(*) into nb from profiles p where p.role = 'secretariat' and p.actif and email_personnel(p.id) is not null;
  if nb < 2 then
    raise exception 'Il faut au moins 2 membres du secrétariat ayant une adresse e-mail pour valider une suppression.';
  end if;
  insert into suppressions_paiement (payment_id, motif, demandeur_id, demandeur_nom)
  values (p_payment, trim(p_motif), p_demandeur, nom_personnel(p_demandeur)) returning id into d;
  for r in select p.id, nom_personnel(p.id) as nom, email_personnel(p.id) as mail from profiles p
           where p.role = 'secretariat' and p.actif and email_personnel(p.id) is not null loop
    t := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
    insert into suppressions_paiement_validations (demande_id, valideur_id, valideur_nom, email, token_hash)
    values (d, r.id, r.nom, r.mail, hacher_jeton(t));
    valideur_id := r.id; valideur_nom := r.nom; email := r.mail; jeton := t; demande_id := d;
    return next;
  end loop;
  insert into paiements_historique (payment_id, action, avant, motif, acteur_id, acteur_nom)
  values (p_payment, 'SUPPRESSION_DEMANDEE', paiement_instantane(v), trim(p_motif), p_demandeur, nom_personnel(p_demandeur));
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (p_demandeur, 'PAIEMENT_SUPPRESSION_DEMANDEE', 'payments', p_payment, jsonb_build_object('demande', d, 'motif', trim(p_motif)));
end $$;

-- Détail d'une demande à partir du jeton reçu par e-mail (page de validation, sans connexion)
create or replace function public.voir_demande_suppression(p_jeton text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'valideur', v.valideur_nom, 'ma_decision', v.decision,
    'statut', case when s.statut = 'EN_ATTENTE' and s.expire_le < now() then 'EXPIREE' else s.statut end,
    'motif', s.motif, 'demandeur', s.demandeur_nom, 'demandeur_id', s.demandeur_id, 'cree_le', s.cree_le, 'expire_le', s.expire_le,
    'famille', f.nom_famille, 'code_famille', f.code_famille, 'montant', p.montant, 'date_paiement', p.date_paiement,
    'mode_paiement', p.mode_paiement, 'reference_recu', p.reference_recu, 'encaisse_par_nom', p.encaisse_par_nom,
    'validations', (select jsonb_agg(jsonb_build_object('nom', x.valideur_nom, 'decision', x.decision, 'le', x.decide_le) order by x.valideur_nom)
                    from suppressions_paiement_validations x where x.demande_id = s.id))
  from suppressions_paiement_validations v
  join suppressions_paiement s on s.id = v.demande_id
  join payments p on p.id = s.payment_id
  join families f on f.id = p.family_id
  where v.token_hash = hacher_jeton(p_jeton)
$$;

create or replace function public.decider_suppression_paiement(p_jeton text, p_valide boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v suppressions_paiement_validations; s suppressions_paiement; p payments; nb int; noms text;
begin
  select * into v from suppressions_paiement_validations where token_hash = hacher_jeton(p_jeton);
  if not found then raise exception 'Lien invalide.'; end if;
  select * into s from suppressions_paiement where id = v.demande_id for update;
  if s.statut = 'EN_ATTENTE' and s.expire_le < now() then
    update suppressions_paiement set statut = 'EXPIREE', cloturee_le = now() where id = s.id;
    return jsonb_build_object('statut', 'EXPIREE');
  end if;
  if s.statut <> 'EN_ATTENTE' then return jsonb_build_object('statut', s.statut); end if;
  if v.decision is not null then return jsonb_build_object('statut', s.statut, 'deja', v.decision); end if;
  if not exists (select 1 from profiles where id = v.valideur_id and actif and role = 'secretariat') then
    raise exception 'Ce compte ne fait plus partie du secrétariat.';
  end if;

  update suppressions_paiement_validations set decision = case when p_valide then 'VALIDE' else 'REFUSE' end, decide_le = now()
   where id = v.id;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (v.valideur_id, case when p_valide then 'PAIEMENT_SUPPRESSION_VALIDEE_PAR' else 'PAIEMENT_SUPPRESSION_REFUSEE' end,
          'payments', s.payment_id, jsonb_build_object('demande', s.id));

  if not p_valide then
    update suppressions_paiement set statut = 'REFUSEE', cloturee_le = now() where id = s.id;
    insert into paiements_historique (payment_id, action, motif, acteur_id, acteur_nom)
    values (s.payment_id, 'SUPPRESSION_REFUSEE', s.motif, v.valideur_id, v.valideur_nom);
    return jsonb_build_object('statut', 'REFUSEE');
  end if;

  insert into paiements_historique (payment_id, action, motif, acteur_id, acteur_nom)
  values (s.payment_id, 'SUPPRESSION_VALIDEE_PAR', s.motif, v.valideur_id, v.valideur_nom);
  select count(*), string_agg(valideur_nom, ' et ' order by decide_le) into nb, noms
    from suppressions_paiement_validations where demande_id = s.id and decision = 'VALIDE';
  if nb < 2 then return jsonb_build_object('statut', 'EN_ATTENTE', 'validations', nb); end if;

  select * into p from payments where id = s.payment_id for update;
  perform set_config('madrassa.paiement_op', 'suppr', true);
  update payments set annule = true, annule_par = s.demandeur_id,
         annule_motif = s.motif || ' — demandé par ' || coalesce(s.demandeur_nom, '?') || ', validé par ' || noms
   where id = s.payment_id;
  perform set_config('madrassa.paiement_op', '', true);
  update suppressions_paiement set statut = 'VALIDEE', cloturee_le = now() where id = s.id;
  insert into paiements_historique (payment_id, action, avant, motif, acteur_id, acteur_nom)
  values (s.payment_id, 'SUPPRIME', paiement_instantane(p), s.motif || ' (validé par ' || noms || ')', s.demandeur_id, s.demandeur_nom);
  return jsonb_build_object('statut', 'VALIDEE', 'validations', nb);
end $$;

-- Abandon par le demandeur ou un membre du personnel (avant la 2e validation)
create or replace function public.abandonner_suppression_paiement(p_demande uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s suppressions_paiement;
begin
  if not (is_staff() and can_write()) then raise exception 'Réservé à l''administrateur et au secrétariat.'; end if;
  select * into s from suppressions_paiement where id = p_demande for update;
  if not found or s.statut <> 'EN_ATTENTE' then raise exception 'Cette demande n''est plus en cours.'; end if;
  update suppressions_paiement set statut = 'ABANDONNEE', cloturee_le = now() where id = s.id;
  insert into paiements_historique (payment_id, action, motif, acteur_id, acteur_nom)
  values (s.payment_id, 'SUPPRESSION_ABANDONNEE', s.motif, auth.uid(), nom_personnel(auth.uid()));
end $$;

revoke execute on function public.creer_demande_suppression(uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.voir_demande_suppression(text) from public, anon, authenticated;
revoke execute on function public.decider_suppression_paiement(text, boolean) from public, anon, authenticated;
grant execute on function public.creer_demande_suppression(uuid, text, uuid) to service_role;
grant execute on function public.voir_demande_suppression(text) to service_role;
grant execute on function public.decider_suppression_paiement(text, boolean) to service_role;
revoke execute on function public.abandonner_suppression_paiement(uuid) from public, anon;
grant execute on function public.abandonner_suppression_paiement(uuid) to authenticated;
revoke execute on function public.nom_personnel(uuid) from public, anon;
