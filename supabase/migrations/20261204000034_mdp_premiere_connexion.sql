-- Migration 34 (04/12/2026) : mot de passe à changer à la première connexion (mouallimas, phase de test).
-- L'administrateur pose profiles.mdp_a_changer ; l'appli bloque sur l'écran « Choisir mon mot de passe »
-- tant que l'utilisateur n'a pas enregistré un nouveau mot de passe (supabase.auth.updateUser) puis appelé mdp_modifie().
alter table public.profiles add column if not exists mdp_a_changer boolean not null default false;

create or replace function public.doit_changer_mdp() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select mdp_a_changer from profiles where id = auth.uid()), false)
$$;

create or replace function public.mdp_modifie() returns void
language sql security definer set search_path = public as $$
  update profiles set mdp_a_changer = false where id = auth.uid()
$$;

revoke all on function public.doit_changer_mdp() from public, anon;
revoke all on function public.mdp_modifie() from public, anon;
grant execute on function public.doit_changer_mdp() to authenticated;
grant execute on function public.mdp_modifie() to authenticated;
