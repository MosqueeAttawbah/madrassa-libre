-- Compte « école » de la direction (ex. compte admin madrassa partagé, téléphone de la madrassa) :
-- mêmes droits que le directeur, mais ce n'est pas une enseignante → absent des listes de professeurs
-- (équipe, contacts / présences, accueil-do'as, choix du professeur principal). Peut coexister avec le directeur.
alter table public.profiles add column if not exists compte_ecole boolean not null default false;
alter table public.profiles add constraint compte_ecole_direction check (not compte_ecole or (role = 'professeur' and direction = 'DIRECTEUR'));

drop index if exists public.profiles_un_seul_directeur;
create unique index profiles_un_seul_directeur on public.profiles ((true)) where direction = 'DIRECTEUR' and not compte_ecole;

create or replace function public.definir_direction(p_profile uuid, p_niveau text) returns void
language plpgsql security definer set search_path = public as $$
declare v_cible profiles;
begin
  if not can_write() then raise exception 'Accès refusé.'; end if;
  if p_niveau is not null and p_niveau not in ('DIRECTEUR', 'ADJOINT') then raise exception 'Niveau invalide.'; end if;
  select * into v_cible from profiles where id = p_profile and actif and role = 'professeur';
  if not found then raise exception 'Seul un professeur actif peut faire partie de la direction.'; end if;
  if v_cible.compte_ecole then raise exception 'Le compte de l''école garde les droits de directeur.'; end if;

  if real_role() = 'admin' then
    if p_niveau = 'DIRECTEUR' then update profiles set direction = null where direction = 'DIRECTEUR' and not compte_ecole and id <> p_profile; end if;
  elsif est_directeur() then
    if p_profile = auth.uid() then raise exception 'Le directeur ne peut pas modifier ses propres droits.'; end if;
    if p_niveau = 'DIRECTEUR' or v_cible.direction = 'DIRECTEUR' then raise exception 'Seul l''administrateur nomme le directeur.'; end if;
    if p_niveau = 'ADJOINT' and v_cible.direction is distinct from 'ADJOINT'
       and (select count(*) from profiles where direction = 'ADJOINT' and actif) >= 2 then
      raise exception 'Deux professeurs ont déjà ces droits : retirez-les à l''un d''eux d''abord.';
    end if;
  else
    raise exception 'Accès refusé.';
  end if;

  update profiles set direction = p_niveau where id = p_profile;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'DIRECTION_' || coalesce(p_niveau, 'RETIREE'), 'profiles', p_profile, null);
end $$;

create or replace function public.professeurs_equipe() returns table (id uuid, nom text, prenom text, direction text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nom, p.prenom, p.direction from profiles p
  where p.actif and p.role = 'professeur' and not p.compte_ecole and (a_droits_direction() or is_staff())
  order by p.direction nulls last, p.nom, p.prenom
$$;

create or replace function public.contacts_profs()
returns table (id uuid, prenom text, nom text, telephone text, email_contact text, statut_prof text, actif boolean)
language sql stable security definer set search_path = public as $$
  select id, prenom, nom, telephone, email_contact, statut_prof, actif from profiles
  where role = 'professeur' and not compte_ecole and (a_droits_direction() or is_admin() or is_staff())
  order by nom, prenom
$$;
