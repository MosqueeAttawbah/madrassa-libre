-- Migration 49 (11/12/2026) : suggestions des AUTRES structures envoyées directement par e-mail aux auteurs
-- de l'application (secret SUGGESTIONS_DESTINATAIRE de la fonction suggestion-externe), sans être rangées ni
-- affichées dans la base qui les reçoit. Seule une trace horodatée (sans texte ni nom d'école) sert à limiter
-- le débit (30 par heure). Les suggestions internes de la structure ne changent pas.
-- Purement additif : sans le secret, la fonction garde l'ancien fonctionnement (recevoir_suggestion_externe).
create table if not exists public.suggestions_externes_recues (
  id bigint generated always as identity primary key,
  recu_le timestamptz not null default now()
);
alter table public.suggestions_externes_recues enable row level security;
revoke all on public.suggestions_externes_recues from public, anon, authenticated;

create or replace function public.noter_suggestion_externe() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from suggestions_externes_recues where recu_le < now() - interval '1 day';
  if (select count(*) from suggestions_externes_recues where recu_le > now() - interval '1 hour') >= 30 then
    raise exception 'Trop de suggestions reçues : réessayez plus tard.';
  end if;
  insert into suggestions_externes_recues default values;
end $$;
revoke all on function public.noter_suggestion_externe() from public, anon, authenticated;
grant execute on function public.noter_suggestion_externe() to service_role;
