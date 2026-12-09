-- =============================================================================
-- Madrassa — 1/3 : schéma (types, tables, contraintes, index, vue financière)
-- =============================================================================
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- ---------- Types ------------------------------------------------------------
create type public.app_role        as enum ('admin', 'secretariat', 'professeur', 'famille');
create type public.lien_parente    as enum ('PERE', 'MERE', 'TUTEUR', 'AUTRE');
create type public.statut_eleve    as enum ('ACTIF', 'ARCHIVE');
create type public.statut_presence as enum ('PRESENT', 'ABSENT_JUSTIFIE', 'ABSENT_NON_JUSTIFIE', 'RETARD');
create type public.palier_eval     as enum ('ACQUIS', 'EN_COURS', 'NON_ACQUIS');
create type public.mode_paiement   as enum ('ESPECES', 'CHEQUE', 'VIREMENT', 'CB');
create type public.pc_table        as enum ('family', 'student', 'class_student');
create type public.pc_action       as enum ('CREATION', 'MODIFICATION', 'SUPPRESSION', 'TRANSFERT_CLASSE');
create type public.pc_statut       as enum ('EN_ATTENTE', 'APPROUVE', 'REJETE');

-- ---------- Paramètres (ligne unique) ----------------------------------------
create table public.parametres (
  id                 smallint primary key default 1 check (id = 1),
  nom_etablissement  text not null default 'Madrassa',
  annee_courante     text not null check (annee_courante ~ '^\d{4}-\d{4}$'),
  telephone_contact  text,
  email_contact      text,
  iban               text
);
insert into public.parametres (annee_courante) values ('2026-2027');

-- ---------- Familles ---------------------------------------------------------
create table public.families (
  id               uuid primary key default gen_random_uuid(),
  nom_famille      text not null,
  adresse_postale  text,
  email_principal  text check (email_principal is null or email_principal ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  resp1_nom        text not null,
  resp1_prenom     text not null,
  resp1_lien       public.lien_parente not null,
  resp1_tel        text not null,
  resp2_nom        text,
  resp2_prenom     text,
  resp2_lien       public.lien_parente,
  resp2_tel        text,
  notes_internes   text,                       -- visible staff uniquement (jamais renvoyé aux familles via les snapshots)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index families_nom_trgm on public.families using gin (nom_famille gin_trgm_ops);

-- ---------- Profils (1 par compte auth) ---------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        public.app_role not null,
  nom         text not null,
  prenom      text,
  telephone   text,
  email       text,
  family_id   uuid references public.families (id) on delete set null,
  actif       boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint famille_rattachee check (role <> 'famille' or family_id is not null)
);
create index profiles_family_idx on public.profiles (family_id);

-- ---------- Élèves -----------------------------------------------------------
create table public.students (
  id              uuid primary key default gen_random_uuid(),
  family_id       uuid not null references public.families (id) on delete restrict,
  nom             text not null,
  prenom          text not null,
  date_naissance  date,
  genre           char(1) check (genre in ('F', 'M')),
  statut          public.statut_eleve not null default 'ACTIF',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index students_family_idx on public.students (family_id);
create index students_nom_trgm on public.students using gin ((nom || ' ' || prenom) gin_trgm_ops);

-- ---------- Classes & inscriptions -------------------------------------------
create table public.classes (
  id               uuid primary key default gen_random_uuid(),
  nom_classe       text not null,
  annee_scolaire   text not null check (annee_scolaire ~ '^\d{4}-\d{4}$'),
  teacher_id       uuid references public.profiles (id) on delete set null,
  creneau_defaut   text,                       -- ex. « Samedi 9h–12h »
  created_at       timestamptz not null default now(),
  unique (nom_classe, annee_scolaire)
);
create index classes_teacher_idx on public.classes (teacher_id);

create table public.class_students (
  class_id          uuid not null references public.classes (id) on delete cascade,
  student_id        uuid not null references public.students (id) on delete cascade,
  date_inscription  date not null default current_date,
  primary key (class_id, student_id)
);
create index class_students_student_idx on public.class_students (student_id);

-- ---------- Présences ---------------------------------------------------------
create table public.attendance (
  id                uuid primary key default gen_random_uuid(),
  student_id        uuid not null references public.students (id) on delete cascade,
  class_id          uuid not null references public.classes (id) on delete cascade,
  date_seance       date not null,
  creneau           text not null default 'principal',
  statut            public.statut_presence not null,
  saisi_par         uuid references public.profiles (id) on delete set null default auth.uid(),
  remarque          text,
  justificatif_path text,                      -- chemin Supabase Storage (bucket « justificatifs »)
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (student_id, class_id, date_seance, creneau)   -- permet l'upsert du pointage
);
create index attendance_class_date_idx on public.attendance (class_id, date_seance);
create index attendance_student_idx    on public.attendance (student_id, date_seance desc);

-- ---------- Évaluations -------------------------------------------------------
create table public.grades (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.students (id) on delete cascade,
  class_id      uuid not null references public.classes (id) on delete cascade,
  date          date not null default current_date,
  matiere       text not null,
  note          numeric(4, 2) check (note between 0 and 20),
  palier        public.palier_eval,
  appreciation  text,
  saisi_par     uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  constraint note_ou_palier check (note is not null or palier is not null)
);
create index grades_student_idx on public.grades (student_id, date desc);
create index grades_class_idx   on public.grades (class_id, date desc);

-- ---------- Finances ----------------------------------------------------------
-- Barème : rang 1 = 1er enfant, 2 = 2e, 3 = 3e et suivants (le rang max s'applique au-delà)
create table public.tarifs (
  annee_scolaire  text not null,
  rang_enfant     smallint not null check (rang_enfant >= 1),
  montant         numeric(10, 2) not null check (montant >= 0),
  primary key (annee_scolaire, rang_enfant)
);

create table public.cotisations (
  family_id       uuid not null references public.families (id) on delete cascade,
  annee_scolaire  text not null,
  montant_du      numeric(10, 2) not null default 0 check (montant_du >= 0),
  remise          numeric(10, 2) not null default 0 check (remise >= 0),
  motif_remise    text,
  primary key (family_id, annee_scolaire)
);

create sequence public.recu_seq;

create table public.payments (
  id                uuid primary key default gen_random_uuid(),
  family_id         uuid not null references public.families (id) on delete restrict,
  annee_scolaire    text not null,
  date_paiement     timestamptz not null default now(),
  montant           numeric(10, 2) not null check (montant > 0),
  mode_paiement     public.mode_paiement not null,
  numero_cheque     text,
  encaisse_par      uuid references public.profiles (id) on delete set null,
  encaisse_par_nom  text not null,
  reference_recu    text unique,
  commentaire       text,
  annule            boolean not null default false,
  annule_motif      text,
  annule_par        uuid references public.profiles (id) on delete set null,
  annule_le         timestamptz,
  created_at        timestamptz not null default now()
);
create index payments_family_idx on public.payments (family_id, annee_scolaire);

-- ---------- File de modération -----------------------------------------------
create table public.pending_changes (
  id                  uuid primary key default gen_random_uuid(),
  table_cible         public.pc_table not null,
  record_id           uuid,
  action              public.pc_action not null,
  donnees_proposees   jsonb not null default '{}'::jsonb,
  donnees_avant       jsonb,                   -- instantané pris à la création (affichage du diff)
  commentaire_auteur  text,
  auteur_id           uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  role_auteur         public.app_role not null,
  statut              public.pc_statut not null default 'EN_ATTENTE',
  date_demande        timestamptz not null default now(),
  date_decision       timestamptz,
  admin_id            uuid references public.profiles (id) on delete set null,
  motif_rejet         text
);
create index pending_statut_idx on public.pending_changes (statut, date_demande);
create index pending_auteur_idx on public.pending_changes (auteur_id, date_demande desc);

-- ---------- Impersonation & audit --------------------------------------------
create table public.impersonation_sessions (
  id          uuid primary key default gen_random_uuid(),
  admin_id    uuid not null references public.profiles (id) on delete cascade,
  target_id   uuid not null references public.profiles (id) on delete cascade,
  started_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  ended_at    timestamptz
);
create index impersonation_active_idx on public.impersonation_sessions (admin_id) where ended_at is null;

create table public.audit_log (
  id               bigint generated always as identity primary key,
  at               timestamptz not null default now(),
  acteur_id        uuid,
  impersonated_id  uuid,
  action           text not null,
  cible            text,
  cible_id         uuid,
  details          jsonb
);
create index audit_at_idx on public.audit_log (at desc);

-- ---------- Vue financière (année courante) ----------------------------------
-- security_invoker : la RLS de l'appelant s'applique (une famille ne voit que sa ligne).
create view public.family_balance with (security_invoker = true) as
with p as (select annee_courante from public.parametres where id = 1)
select
  f.id                                                    as family_id,
  f.nom_famille,
  f.resp1_prenom,
  f.resp1_nom,
  f.resp1_tel,
  f.resp2_prenom,
  f.resp2_tel,
  f.email_principal,
  p.annee_courante                                        as annee_scolaire,
  coalesce(c.montant_du - c.remise, 0)                    as total_du,
  coalesce(r.total, 0)                                    as total_regle,
  coalesce(c.montant_du - c.remise, 0) - coalesce(r.total, 0) as solde,
  r.dernier_paiement,
  (select count(*) from public.students s where s.family_id = f.id and s.statut = 'ACTIF') as nb_eleves
from public.families f
cross join p
left join public.cotisations c on c.family_id = f.id and c.annee_scolaire = p.annee_courante
left join lateral (
  select sum(pa.montant) as total, max(pa.date_paiement) as dernier_paiement
  from public.payments pa
  where pa.family_id = f.id and pa.annee_scolaire = p.annee_courante and not pa.annule
) r on true;
