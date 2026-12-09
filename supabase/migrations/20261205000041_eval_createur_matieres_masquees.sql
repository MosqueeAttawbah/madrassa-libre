-- Migration 41 (05/12/2026) :
-- 1) Une évaluation ne peut être supprimée que par le professeur qui l'a créée (ou l'administrateur).
--    saisi_par change à chaque modification : on garde le créateur de chaque ligne dans cree_par.
-- 2) Matières suggérées retirées : pour soi seulement (professeur), pour toute l'appli (administrateur ou compte
--    de l'école). Retirer une matière ne touche JAMAIS aux notes ni aux évaluations déjà enregistrées.

-- ---------- 1. Créateur d'une évaluation ----------
alter table public.grades add column if not exists cree_par uuid references public.profiles (id) on delete set null;
update public.grades set cree_par = saisi_par where cree_par is null;

create or replace function public.trg_grades_cree_par() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.cree_par := coalesce(auth.uid(), new.cree_par);
  else new.cree_par := old.cree_par; end if;   -- jamais modifiable
  return new;
end $$;
drop trigger if exists grades_cree_par on public.grades;
create trigger grades_cree_par before insert or update on public.grades for each row execute function public.trg_grades_cree_par();

-- Suppression ligne à ligne : administrateur, ou auteur de la ligne
drop policy if exists grades_delete on public.grades;
create policy grades_delete on public.grades for delete to authenticated
  using ((select can_write()) and ((select is_admin()) or cree_par = (select app_uid())));

-- Créateur d'une évaluation = créateur de sa première ligne
create or replace function public.supprimer_evaluation(p_class uuid, p_date date, p_matiere text, p_intitule text) returns int
language plpgsql security definer set search_path = public as $$
declare v_createur uuid; n int;
begin
  if not can_write() then raise exception 'Accès refusé.'; end if;
  select cree_par into v_createur from grades
   where class_id = p_class and date = p_date and matiere = p_matiere and intitule is not distinct from p_intitule
   order by created_at, id limit 1;
  if not found then raise exception 'Évaluation introuvable.'; end if;
  if real_role() <> 'admin' and v_createur is distinct from auth.uid() then
    raise exception 'Seul le professeur qui a créé cette évaluation peut la supprimer.';
  end if;
  delete from grades where class_id = p_class and date = p_date and matiere = p_matiere and intitule is not distinct from p_intitule;
  get diagnostics n = row_count;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'EVALUATION_SUPPRIMEE', 'classes', p_class,
          jsonb_build_object('date', p_date, 'matiere', p_matiere, 'intitule', p_intitule, 'lignes', n));
  return n;
end $$;
revoke execute on function public.supprimer_evaluation(uuid, date, text, text) from public, anon;
grant execute on function public.supprimer_evaluation(uuid, date, text, text) to authenticated;

-- ---------- 2. Matières retirées des suggestions ----------
create or replace function public.est_compte_ecole() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select compte_ecole from profiles where id = app_uid() and actif), false)
$$;

create table if not exists public.matieres_masquees (
  id          uuid primary key default gen_random_uuid(),
  matiere     text not null check (length(trim(matiere)) between 1 and 80),
  profile_id  uuid references public.profiles (id) on delete cascade,   -- null = pour toute l'appli
  cree_par    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create unique index if not exists matieres_masquees_un on public.matieres_masquees
  (coalesce(profile_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(matiere)));
alter table public.matieres_masquees enable row level security;
create policy matieres_masquees_select on public.matieres_masquees for select to authenticated
  using (profile_id is null or profile_id = (select app_uid()));
grant select on public.matieres_masquees to authenticated;
revoke insert, update, delete on public.matieres_masquees from anon, authenticated;

-- Retire une matière des suggestions (p_masquer = false : la remet). Administrateur / compte école : pour tous.
create or replace function public.masquer_matiere(p_matiere text, p_masquer boolean default true) returns text
language plpgsql security definer set search_path = public as $$
declare v_global boolean := real_role() = 'admin' or est_compte_ecole(); v_m text := trim(p_matiere);
begin
  if not can_write() or app_role() not in ('admin', 'professeur', 'secretariat') then raise exception 'Accès refusé.'; end if;
  if v_m = '' then raise exception 'Matière vide.'; end if;
  if p_masquer then
    insert into matieres_masquees (matiere, profile_id) values (v_m, case when v_global then null else app_uid() end)
    on conflict do nothing;
  else
    delete from matieres_masquees where lower(trim(matiere)) = lower(v_m)
      and (profile_id = app_uid() or (v_global and profile_id is null));
  end if;
  return case when v_global then 'TOUS' else 'MOI' end;
end $$;
revoke execute on function public.masquer_matiere(text, boolean) from public, anon;
grant execute on function public.masquer_matiere(text, boolean) to authenticated;

-- whoami expose compte_ecole (libellés de l'interface)
create or replace function public.whoami() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'real_id',       auth.uid(),
    'real_role',     real_role(),
    'effective_id',  p.id,
    'role',          p.role,
    'family_id',     p.family_id,
    'nom',           p.nom,
    'prenom',        p.prenom,
    'direction',     p.direction,
    'compte_ecole',  p.compte_ecole,
    'impersonating', is_impersonating(),
    'expires_at',    (select expires_at from impersonation_sessions
                      where admin_id = auth.uid() and ended_at is null and expires_at > now()
                      order by started_at desc limit 1))
  from profiles p
  where p.id = app_uid() and p.actif
$$;
