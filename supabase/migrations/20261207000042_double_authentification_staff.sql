-- =============================================================================
-- 07/12/2026 — Double authentification obligatoire pour l'administration et le secrétariat
-- (suite à l'audit de sécurité externe).
--
-- Un compte admin / secrétariat connecté avec son seul mot de passe (session « aal1 ») n'a plus
-- AUCUN droit : app_uid() et real_role() renvoient null tant que le code de l'application
-- d'authentification n'a pas été saisi (session « aal2 »). Toutes les politiques RLS, whoami()
-- et les Edge Functions qui s'appuient sur whoami() en héritent.
-- Professeurs et familles ne sont pas concernés.
--
-- Téléphone perdu : dans Supabase → Authentication → Users → le compte → supprimer le facteur
-- (MFA factors). À la connexion suivante, l'application redemande d'enregistrer un nouveau téléphone.
-- =============================================================================

create or replace function public.double_auth_requise() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin', 'secretariat') from profiles where id = auth.uid() and actif), false)
$$;

create or replace function public.double_auth_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select not double_auth_requise() or coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;

create or replace function public.real_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and actif and double_auth_ok()
$$;

create or replace function public.app_uid() returns uuid
language sql stable security definer set search_path = public as $$
  select case when double_auth_ok() then coalesce(active_impersonation_target(), auth.uid()) end
$$;

revoke execute on function public.double_auth_ok() from public, anon;
grant execute on function public.double_auth_ok() to authenticated;
revoke execute on function public.double_auth_requise() from public, anon;
grant execute on function public.double_auth_requise() to authenticated;
