-- 29 (21/11/2026) — statut des professeurs :
--   Professeur, Ustadha et Stagiaire = MÊMES droits (appel, notes, demandes de modification…).
--   Valident les demandes : le directeur, les professeurs qui ont les mêmes droits que lui (direction = 'ADJOINT'),
--   le secrétariat et l'administrateur. À date : seule [professeure adjointe] a les mêmes droits que le directeur.

alter table public.profiles add column if not exists statut_prof text not null default 'PROFESSEUR'
  check (statut_prof in ('PROFESSEUR', 'USTADHA', 'STAGIAIRE'));
comment on column public.profiles.statut_prof is 'Statut affiché d''un professeur (mêmes droits pour les trois), réglé par l''administrateur';
update public.profiles set statut_prof = 'USTADHA' where role = 'professeur' and stagiaire and statut_prof = 'PROFESSEUR';

create or replace function public.definir_statut_prof(p_profile uuid, p_statut text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_write() or not is_admin() then raise exception 'Réservé à l''administrateur.'; end if;
  if p_statut not in ('PROFESSEUR', 'USTADHA', 'STAGIAIRE') then raise exception 'Statut inconnu.'; end if;
  if not exists (select 1 from profiles where id = p_profile and role = 'professeur') then
    raise exception 'Seul un professeur a un statut Ustadha ou Stagiaire.';
  end if;
  update profiles set statut_prof = p_statut, stagiaire = (p_statut = 'STAGIAIRE') where id = p_profile;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'STATUT_PROF', 'profiles', p_profile, jsonb_build_object('statut', p_statut));
end $$;
revoke execute on function public.definir_statut_prof(uuid, text) from public, anon;
grant execute on function public.definir_statut_prof(uuid, text) to authenticated;

-- L'ancien interrupteur « stagiaire » reste compatible
create or replace function public.definir_stagiaire(p_profile uuid, p_stagiaire boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform definir_statut_prof(p_profile, case when p_stagiaire then 'STAGIAIRE' else 'PROFESSEUR' end);
end $$;

-- ---------- Données de l'équipe (sans effet si les comptes n'existent pas) ----------
update public.profiles set statut_prof = 'USTADHA', stagiaire = false
 where role = 'professeur' and email in ('prof.a@madrassa.invalid', 'prof.b@madrassa.invalid', 'prof.c@madrassa.invalid');
update public.profiles set statut_prof = 'STAGIAIRE', stagiaire = true, prenom = regexp_replace(prenom, '^Ustadha\s+', '')
 where role = 'professeur' and email in ('prof.d@madrassa.invalid', 'prof.e@madrassa.invalid');
-- Mêmes droits que le directeur : uniquement [professeure adjointe]
update public.profiles set direction = null where direction = 'ADJOINT' and email <> 'prof.adjointe@madrassa.invalid';
update public.profiles set direction = 'ADJOINT' where role = 'professeur' and email = 'prof.adjointe@madrassa.invalid' and direction is null;
update public.profiles set telephone = '07 00 00 00 00' where email = 'admin@exemple.fr';

-- [élève X] : garçon, en FASL ALAWWAL 4B ; « [élève X bis] » (TAHDIRI 1A) était un doublon : retiré de la classe et archivé
update public.students set genre = 'M'
 where nom = 'NOM_X' and prenom = 'Prenom_X' and genre is null
   and id in (select cs.student_id from class_students cs join classes c on c.id = cs.class_id where c.nom_classe = 'FASL ALAWWAL 4B');
with d as (select s.id from students s join class_students cs on cs.student_id = s.id join classes c on c.id = cs.class_id
            where s.nom = 'NOM_X' and s.prenom = 'Prenom_Xbis' and c.nom_classe = 'TAHDIRI 1A')
update public.students set statut = 'ARCHIVE' where id in (select id from d);
delete from public.class_students where student_id in (select id from students where nom = 'NOM_X' and prenom = 'Prenom_Xbis' and statut = 'ARCHIVE');
