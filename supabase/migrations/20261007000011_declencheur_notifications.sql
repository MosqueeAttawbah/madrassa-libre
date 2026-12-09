-- =============================================================================
-- Madrassa — 11 : envoi automatique des notifications push
-- Après chaque ajout dans `notifications`, la base appelle la fonction Edge « envoyer-notifications »
-- (extension pg_net). L'URL et le secret d'appel sont lus dans le coffre chiffré Supabase (Vault) :
--   select vault.create_secret('<NOTIFICATIONS_SECRET>', 'notifications_secret');
--   select vault.create_secret('https://<ref>.supabase.co/functions/v1/envoyer-notifications', 'notifications_url');
-- Sans Vault / pg_net (tests locaux) ou sans ces secrets, le déclencheur ne fait rien.
-- =============================================================================
create or replace function public.trg_declencher_envoi_notifications() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_cle text;
  v_url text;
begin
  if to_regclass('vault.decrypted_secrets') is null or to_regproc('net.http_post') is null then
    return null;
  end if;
  select decrypted_secret into v_cle from vault.decrypted_secrets where name = 'notifications_secret';
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notifications_url';
  if v_cle is null or v_url is null then return null; end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cle', v_cle),
    body := '{}'::jsonb);
  return null;
end $$;

-- Un seul appel par instruction (ex. un paiement notifiant 2 parents = 1 appel)
create trigger notifications_envoi after insert on public.notifications
  for each statement execute function public.trg_declencher_envoi_notifications();
