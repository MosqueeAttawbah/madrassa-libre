-- Migration 36 (04/12/2026) : « Un bug / Une amélioration à suggérer » (onglet Demandes des profs).
-- Gardé dans suggestions (lisible par l'administrateur seulement) + notification (appli + e-mail) à chaque admin actif.
create table if not exists public.suggestions (
  id        uuid primary key default gen_random_uuid(),
  auteur_id uuid references public.profiles (id) on delete set null,
  type      text not null check (type in ('BUG', 'AMELIORATION')),
  texte     text not null check (length(trim(texte)) between 3 and 4000),
  cree_le   timestamptz not null default now()
);
alter table public.suggestions enable row level security;
drop policy if exists suggestions_admin on public.suggestions;
create policy suggestions_admin on public.suggestions for select to authenticated using ((select is_admin()));

create or replace function public.envoyer_suggestion(p_type text, p_texte text) returns void
language plpgsql security definer set search_path = public as $$
declare auteur text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if p_type not in ('BUG', 'AMELIORATION') then raise exception 'Type invalide'; end if;
  if length(trim(coalesce(p_texte, ''))) < 3 then raise exception 'Décrivez le bug ou l''amélioration.'; end if;
  insert into suggestions (auteur_id, type, texte) values (auth.uid(), p_type, trim(p_texte));
  select trim(coalesce(prenom, '') || ' ' || nom) into auteur from profiles where id = auth.uid();
  insert into notifications (profile_id, titre, corps, lien, par_email)
  select p.id,
         case p_type when 'BUG' then 'Bug signalé' else 'Amélioration suggérée' end || ' par ' || coalesce(auteur, '?'),
         left(trim(p_texte), 1000), '/requests', true
    from profiles p where p.role = 'admin' and p.actif;
end $$;
revoke all on function public.envoyer_suggestion(text, text) from public, anon;
grant execute on function public.envoyer_suggestion(text, text) to authenticated;
