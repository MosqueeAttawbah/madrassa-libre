-- =============================================================================
-- Madrassa — 8 : élèves sans fiche famille, suppression de famille vide,
--                 relances groupées (SMS / e-mail), paiement en ligne HelloAsso
-- =============================================================================

-- ---------- Élèves sans fiche famille ----------------------------------------
-- Un professeur peut inscrire un élève sans connaître ses parents : l'élève existe
-- (liste de classe à jour) et apparaît dans les alertes « sans fiche famille ».
alter table public.students alter column family_id drop not null;
alter table public.students add column infos_famille text;   -- indications partielles données par le professeur

-- Application d'une demande validée — réservée au trigger d'approbation (voir aussi migration 9)
create or replace function public.appliquer_demande(r public.pending_changes) returns void
language plpgsql security definer set search_path = public as $$
declare
  d         jsonb := r.donnees_proposees;
  v_family  uuid;
  v_student uuid;
  v_infos   text;
begin
  -- Garde-fou : uniquement appelée depuis le trigger d'approbation, jamais directement
  if pg_trigger_depth() < 1 then
    raise exception 'Appel direct interdit.';
  end if;

  if r.table_cible = 'family' and r.action = 'MODIFICATION' then
    update families f set
      adresse_postale = case when d ? 'adresse_postale' then nullif(d ->> 'adresse_postale', '') else f.adresse_postale end,
      email_principal = case when d ? 'email_principal' then nullif(d ->> 'email_principal', '') else f.email_principal end,
      resp1_tel       = case when d ? 'resp1_tel'       then d ->> 'resp1_tel'                   else f.resp1_tel end,
      resp2_nom       = case when d ? 'resp2_nom'       then nullif(d ->> 'resp2_nom', '')       else f.resp2_nom end,
      resp2_prenom    = case when d ? 'resp2_prenom'    then nullif(d ->> 'resp2_prenom', '')    else f.resp2_prenom end,
      resp2_lien      = case when d ? 'resp2_lien'      then nullif(d ->> 'resp2_lien', '')::lien_parente else f.resp2_lien end,
      resp2_tel       = case when d ? 'resp2_tel'       then nullif(d ->> 'resp2_tel', '')       else f.resp2_tel end
    where f.id = r.record_id;
    if not found then raise exception 'Famille introuvable.'; end if;

  elsif r.table_cible = 'student' and r.action = 'CREATION' then
    v_family := nullif(d ->> 'family_id', '')::uuid;
    -- Fiche famille créée seulement si un téléphone est connu ; sinon l'élève est créé « sans fiche famille »
    if v_family is null and nullif(trim(d #>> '{famille,resp1_tel}'), '') is not null then
      insert into families (nom_famille, resp1_nom, resp1_prenom, resp1_lien, resp1_tel)
      values (upper(coalesce(nullif(d #>> '{famille,nom_famille}', ''), d ->> 'nom')),
              upper(coalesce(nullif(d #>> '{famille,resp1_nom}', ''), d #>> '{famille,nom_famille}', d ->> 'nom')),
              coalesce(d #>> '{famille,resp1_prenom}', ''),
              coalesce(nullif(d #>> '{famille,resp1_lien}', ''), 'AUTRE')::lien_parente,
              d #>> '{famille,resp1_tel}')
      returning id into v_family;
    end if;
    if v_family is null then
      -- Indications partielles conservées pour éviter des recherches ultérieures
      v_infos := nullif(concat_ws(' · ',
        nullif(trim(concat_ws(' ', d #>> '{famille,resp1_prenom}', d #>> '{famille,resp1_nom}')), ''),
        case d #>> '{famille,resp1_lien}' when 'PERE' then 'père' when 'MERE' then 'mère' when 'TUTEUR' then 'tuteur' end,
        nullif(r.commentaire_auteur, '')), '');
      insert into students (family_id, nom, prenom, date_naissance, genre, infos_famille)
      values (null, upper(d ->> 'nom'), d ->> 'prenom', nullif(d ->> 'date_naissance', '')::date, nullif(d ->> 'genre', ''),
              coalesce('Signalé par le professeur : ' || v_infos, 'Aucune information sur la famille.'))
      returning id into v_student;
    else
      select id into v_student from students where family_id = v_family and sans_accents(prenom) = sans_accents(d ->> 'prenom');
      if v_student is null then
        insert into students (family_id, nom, prenom, date_naissance, genre)
        values (v_family, upper(d ->> 'nom'), d ->> 'prenom', nullif(d ->> 'date_naissance', '')::date, nullif(d ->> 'genre', ''))
        returning id into v_student;
      else
        update students set statut = 'ACTIF' where id = v_student;
      end if;
    end if;
    if nullif(d ->> 'class_id', '') is not null then
      insert into class_students (class_id, student_id) values ((d ->> 'class_id')::uuid, v_student) on conflict do nothing;
    end if;

  elsif r.table_cible = 'student' and r.action = 'MODIFICATION' then
    update students s set
      nom            = case when d ? 'nom'            then d ->> 'nom'                              else s.nom end,
      prenom         = case when d ? 'prenom'         then d ->> 'prenom'                           else s.prenom end,
      date_naissance = case when d ? 'date_naissance' then nullif(d ->> 'date_naissance', '')::date else s.date_naissance end,
      genre          = case when d ? 'genre'          then nullif(d ->> 'genre', '')                else s.genre end
    where s.id = r.record_id;
    if not found then raise exception 'Élève introuvable.'; end if;

  elsif r.table_cible = 'student' and r.action = 'SUPPRESSION' then
    update students set statut = 'ARCHIVE' where id = r.record_id;
    if not found then raise exception 'Élève introuvable.'; end if;

  elsif r.table_cible = 'class_student' and r.action = 'CREATION' then
    insert into class_students (class_id, student_id) values ((d ->> 'class_id')::uuid, r.record_id) on conflict do nothing;

  elsif r.table_cible = 'class_student' and r.action = 'SUPPRESSION' then
    delete from class_students where class_id = (d ->> 'class_id')::uuid and student_id = r.record_id;

  elsif r.table_cible = 'class_student' and r.action = 'TRANSFERT_CLASSE' then
    if nullif(d ->> 'to_class_id', '') is null then raise exception 'Classe de destination manquante.'; end if;
    delete from class_students where class_id = (d ->> 'class_id')::uuid and student_id = r.record_id;
    insert into class_students (class_id, student_id) values ((d ->> 'to_class_id')::uuid, r.record_id) on conflict do nothing;

  else
    raise exception 'Combinaison non gérée : % / %', r.table_cible, r.action;
  end if;
end $$;

-- ---------- Suppression d'une famille sans enfant (ex. élève jamais venu) -----
create or replace function public.supprimer_famille(p_family uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() or is_impersonating() then raise exception 'Accès refusé.'; end if;
  if exists (select 1 from payments where family_id = p_family) then
    raise exception 'Cette famille a des paiements enregistrés : elle est conservée pour la comptabilité.';
  end if;
  if exists (select 1 from students where family_id = p_family and statut = 'ACTIF') then
    raise exception 'Cette famille a encore des enfants actifs.';
  end if;
  delete from profiles where family_id = p_family and role = 'famille';  -- l'accès du compte devient inopérant
  delete from students where family_id = p_family;                        -- élèves radiés (présences, notes en cascade)
  delete from families where id = p_family;
  if not found then raise exception 'Famille introuvable.'; end if;
  insert into audit_log (acteur_id, action, cible, cible_id) values (auth.uid(), 'FAMILLE_SUPPRIMEE', 'families', p_family);
end $$;

-- ---------- Statistiques admin : alertes de qualité des données ---------------
create or replace function public.stats_admin() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  annee text := (select annee_courante from parametres where id = 1);
  res json;
begin
  if not is_admin() then raise exception 'Accès refusé.'; end if;
  select json_build_object(
    'eleves_actifs', (select count(*) from students where statut = 'ACTIF'),
    'familles',      (select count(*) from families),
    'classes',       (select count(*) from classes where annee_scolaire = annee),
    'taux_presence_30j', (
      select round(100.0 * count(*) filter (where statut in ('PRESENT', 'RETARD')) / nullif(count(*), 0), 1)
      from attendance where date_seance > current_date - 30),
    'encaisse_mois', (select coalesce(sum(montant), 0) from payments where not annule and date_paiement >= date_trunc('month', now())),
    'reste_a_recouvrer', (select coalesce(sum(greatest(solde, 0)), 0) from family_balance),
    'demandes_en_attente', (select count(*) from pending_changes where statut = 'EN_ATTENTE'),
    'eleves_sans_famille', (select count(*) from students where family_id is null and statut = 'ACTIF'),
    'familles_sans_enfant', (select count(*) from families f where not exists (select 1 from students s where s.family_id = f.id and s.statut = 'ACTIF')),
    'encaissements_par_mois', (
      select coalesce(json_agg(m order by m.mois), '[]'::json) from (
        select to_char(date_trunc('month', date_paiement), 'YYYY-MM') as mois, sum(montant) as total
        from payments where not annule and annee_scolaire = annee group by 1) m),
    'presence_par_semaine', (
      select coalesce(json_agg(s order by s.semaine), '[]'::json) from (
        select to_char(date_trunc('week', date_seance), 'YYYY-MM-DD') as semaine,
               round(100.0 * count(*) filter (where statut in ('PRESENT', 'RETARD')) / count(*), 1) as taux
        from attendance where date_seance > current_date - 84 group by 1) s)
  ) into res;
  return res;
end $$;

-- ---------- Relances groupées (historique des envois) -------------------------
create type public.canal_relance as enum ('SMS', 'EMAIL');

create table public.relances (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families (id) on delete cascade,
  canal           public.canal_relance not null,
  destinataire    text not null,
  message         text not null,
  solde_cents     integer not null,                 -- solde au moment de l'envoi (calculé côté serveur)
  statut          text not null check (statut in ('ENVOYE', 'ECHEC')),
  erreur          text,
  fournisseur_id  text,
  envoye_par      uuid references public.profiles (id) on delete set null,
  envoye_le       timestamptz not null default now()
);
create index relances_family_idx on public.relances (family_id, envoye_le desc);
alter table public.relances enable row level security;
create policy relances_select on public.relances for select to authenticated using ((select is_staff()));
-- Aucune écriture côté client : seule la fonction Edge « envoyer-relances » (clé de service) écrit.

-- ---------- Paiement en ligne HelloAsso --------------------------------------
alter table public.payments add column helloasso_payment_id bigint unique;   -- idempotence du webhook

create table public.paiements_en_ligne (
  id                    uuid primary key default gen_random_uuid(),
  family_id             uuid not null references public.families (id) on delete restrict,
  annee_scolaire        text not null,
  montant_cents         integer not null check (montant_cents >= 100),
  checkout_intent_id    bigint unique,
  order_id              bigint,
  helloasso_payment_id  bigint unique,
  statut                text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE', 'PAYE', 'ECHEC')),
  payment_id            uuid references public.payments (id),
  cree_par              uuid references public.profiles (id) on delete set null,
  cree_le               timestamptz not null default now(),
  maj_le                timestamptz
);
create index paiements_en_ligne_family_idx on public.paiements_en_ligne (family_id, cree_le desc);
alter table public.paiements_en_ligne enable row level security;
create policy paiements_en_ligne_select on public.paiements_en_ligne for select to authenticated
  using ((select is_staff()) or family_id = (select my_family_id()));
-- Écritures : uniquement les fonctions Edge (clé de service).

-- Jeton OAuth2 HelloAsso (cache partagé entre les instances des fonctions Edge). Aucun accès client.
create table public.helloasso_token (
  id            smallint primary key default 1 check (id = 1),
  access_token  text not null,
  refresh_token text,
  expire_le     timestamptz not null
);
alter table public.helloasso_token enable row level security;
revoke all on public.helloasso_token from anon, authenticated;

-- Enregistrement atomique et idempotent d'un paiement confirmé par HelloAsso.
-- Appelée UNIQUEMENT par le webhook (clé de service), après revérification auprès de l'API HelloAsso.
create or replace function public.enregistrer_paiement_helloasso(
  p_checkout_intent_id bigint, p_order_id bigint, p_payment_id bigint, p_montant_cents integer, p_date timestamptz
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v public.paiements_en_ligne;
  v_pay uuid;
begin
  -- Idempotence : un même paiement HelloAsso n'est jamais enregistré deux fois
  select id into v_pay from payments where helloasso_payment_id = p_payment_id;
  if v_pay is not null then return v_pay; end if;

  select * into v from paiements_en_ligne where checkout_intent_id = p_checkout_intent_id for update;
  if not found then raise exception 'Intention de paiement inconnue : %', p_checkout_intent_id; end if;
  if p_montant_cents <> v.montant_cents then
    raise exception 'Montant incohérent (attendu %, reçu %).', v.montant_cents, p_montant_cents;
  end if;

  perform set_config('madrassa.webhook_helloasso', 'on', true);   -- autorise le mode HELLOASSO pour cette transaction
  insert into payments (family_id, annee_scolaire, date_paiement, montant, mode_paiement, encaisse_par_nom, commentaire, helloasso_payment_id)
  values (v.family_id, v.annee_scolaire, coalesce(p_date, now()), p_montant_cents / 100.0, 'HELLOASSO',
          'HelloAsso (paiement en ligne)', format('Commande HelloAsso n° %s', p_order_id), p_payment_id)
  returning id into v_pay;

  perform set_config('madrassa.webhook_helloasso', 'off', true);
  update paiements_en_ligne
     set statut = 'PAYE', order_id = p_order_id, helloasso_payment_id = p_payment_id, payment_id = v_pay, maj_le = now()
   where id = v.id;
  return v_pay;
end $$;
