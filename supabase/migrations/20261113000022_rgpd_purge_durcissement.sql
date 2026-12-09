-- =============================================================================
-- Migration 22 (13/11/2026) : durcissement des droits + durée de conservation RGPD
-- =============================================================================

-- ---------- A. Droits : rien n'est exécutable ni lisible sans connexion ------------------------
-- Cause de la régression (audit Supabase du 13/11) : la migration 9 utilisait
-- « alter default privileges IN SCHEMA public revoke … from public ». Or PostgreSQL ne permet pas de RETIRER
-- un droit par défaut global avec IN SCHEMA : toute fonction créée ensuite redevenait exécutable par tous
-- (PUBLIC, donc anon). Forme globale ci-dessous, sans IN SCHEMA.
alter default privileges revoke execute on functions from public;
do $$ begin
  alter default privileges for role postgres revoke execute on functions from public;
  alter default privileges for role postgres in schema public revoke execute on functions from anon;
  alter default privileges for role postgres in schema public revoke all on tables from anon;
  alter default privileges for role postgres in schema public revoke all on sequences from anon;
exception when others then raise notice 'droits par défaut de postgres : %', sqlerrm;
end $$;

/** Retire à anon (et à PUBLIC) tout droit sur le schéma public, sauf le formulaire de demande d'accès.
    Rejouée chaque semaine par la tâche planifiée : une future migration qui oublierait un « revoke » est corrigée d'office. */
create or replace function public.verrouiller_droits_anon() returns void
language plpgsql security definer set search_path = public as $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.prorettype = 'trigger'::regtype as declencheur
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')   -- hors extensions (pg_trgm…)
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    -- Une fonction de déclencheur n'a pas à être appelée par l'API (le déclencheur s'exécute quand même)
    if f.declencheur then execute format('revoke execute on function %s from authenticated', f.sig); end if;
  end loop;
  grant execute on function public.demander_acces(jsonb) to anon, authenticated;
  -- Tables et séquences : aucun accès anonyme (la RLS renvoyait déjà des listes vides ; on ferme la porte elle-même)
  revoke all on all tables in schema public from anon;
  revoke all on all sequences in schema public from anon;
end $$;
revoke execute on function public.verrouiller_droits_anon() from public, anon, authenticated;
select public.verrouiller_droits_anon();

-- search_path figé (avertissement « function_search_path_mutable »)
alter function public.est_present(public.statut_presence) set search_path = public;
alter function public.trg_set_updated_at() set search_path = public;

-- ---------- B. RGPD : durée de conservation (politique de confidentialité §6) ------------------
-- Date de radiation : la purge part de là (updated_at bouge à chaque modification)
alter table public.students add column if not exists archive_le timestamptz;
update public.students set archive_le = updated_at where statut = 'ARCHIVE' and archive_le is null;

create or replace function public.trg_archive_le() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.statut = 'ARCHIVE' then
    if tg_op = 'INSERT' or old.statut is distinct from 'ARCHIVE' then new.archive_le := now(); end if;
  else
    new.archive_le := null;
  end if;
  return new;
end $$;
drop trigger if exists students_archive_le on public.students;
create trigger students_archive_le before insert or update of statut on public.students
  for each row execute function public.trg_archive_le();
revoke execute on function public.trg_archive_le() from public, anon, authenticated;

/**
 * Purge RGPD, lancée chaque semaine (pg_cron) :
 *  1. élèves radiés depuis plus de 3 ans → supprimés (présences, notes, inscriptions, écarts : en cascade) ;
 *  2. familles sans enfant, sans activité ni paiement depuis 3 ans :
 *     - sans aucun paiement → comptes de connexion et fiche supprimés ;
 *     - avec des paiements (pièces comptables, 10 ans) → comptes supprimés et coordonnées effacées,
 *       seul le nom (foyer et responsable 1) reste attaché aux reçus ;
 *  3. journaux techniques : demandes d'accès et de modification traitées, journal d'audit, sessions « mode test »,
 *     appareils (notifications) inactifs → 1 an ; relances → 3 ans.
 * Le bilan est inscrit au journal d'audit.
 */
create or replace function public.purger_donnees_rgpd() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  limite constant timestamptz := now() - interval '3 years';
  un_an  constant timestamptz := now() - interval '1 year';
  n_eleves int; n_familles int; n_anonymes int; n_comptes int; n_autres int := 0; k int;
  bilan jsonb;
begin
  delete from students where statut = 'ARCHIVE' and archive_le < limite;
  get diagnostics n_eleves = row_count;

  create temp table _fam_inactives on commit drop as
    select f.id, exists (select 1 from payments p where p.family_id = f.id) as a_paiements
    from families f
    where f.updated_at < limite
      and not exists (select 1 from students s where s.family_id = f.id)
      and not exists (select 1 from payments p where p.family_id = f.id and p.date_paiement >= limite);

  -- Comptes de connexion (le profil suit en cascade)
  delete from auth.users u using profiles pr, _fam_inactives fi where pr.id = u.id and pr.family_id = fi.id;
  get diagnostics n_comptes = row_count;

  delete from families f using _fam_inactives fi where f.id = fi.id and not fi.a_paiements;
  get diagnostics n_familles = row_count;

  update families f set adresse_postale = null, email_principal = null, resp1_tel = '',
         resp2_nom = null, resp2_prenom = null, resp2_lien = null, resp2_tel = null
  from _fam_inactives fi
  where f.id = fi.id and fi.a_paiements
    and (f.adresse_postale is not null or f.email_principal is not null or f.resp1_tel <> '' or f.resp2_nom is not null or f.resp2_tel is not null);
  get diagnostics n_anonymes = row_count;
  delete from family_private fp using _fam_inactives fi where fp.family_id = fi.id;

  delete from demandes_acces where statut <> 'NOUVELLE' and coalesce(traite_le, cree_le) < un_an;
  get diagnostics k = row_count; n_autres := n_autres + k;
  delete from pending_changes where statut <> 'EN_ATTENTE' and date_demande < un_an;
  get diagnostics k = row_count; n_autres := n_autres + k;
  delete from impersonation_sessions where started_at < un_an;
  get diagnostics k = row_count; n_autres := n_autres + k;
  delete from envois_identifiants where cree_le < un_an;
  get diagnostics k = row_count; n_autres := n_autres + k;
  delete from appareils where maj_le < un_an;
  get diagnostics k = row_count; n_autres := n_autres + k;
  delete from relances where envoye_le < limite;
  get diagnostics k = row_count; n_autres := n_autres + k;
  delete from audit_log where at < un_an;
  get diagnostics k = row_count; n_autres := n_autres + k;

  bilan := jsonb_build_object('eleves', n_eleves, 'familles_supprimees', n_familles, 'familles_anonymisees', n_anonymes,
                              'comptes', n_comptes, 'journaux', n_autres);
  insert into audit_log (action, details) values ('PURGE_RGPD', bilan);
  return bilan;
end $$;
revoke execute on function public.purger_donnees_rgpd() from public, anon, authenticated;

-- Tâche hebdomadaire (dimanche 3 h UTC) : purge + re-verrouillage des droits anonymes
do $$ begin
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('purge-rgpd-hebdo', '0 3 * * 0',
    'select public.purger_donnees_rgpd(); select public.verrouiller_droits_anon();');
exception when others then raise notice 'pg_cron indisponible (tests locaux ?) : %', sqlerrm;
end $$;
