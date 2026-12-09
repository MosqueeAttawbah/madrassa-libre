-- Migration 37 (04/12/2026) : suggestions (bug / amélioration) — demande de l'association :
--  * plus de notification push : un encadré rouge pâle sur la Vue d'ensemble de l'admin (jusqu'à « Traité ») ;
--  * l'e-mail est conservé, envoyé à l'administrateur dont l'adresse est le contact de l'école (paramètres).
alter table public.notifications add column if not exists sans_push boolean not null default false;
alter table public.suggestions add column if not exists traitee_le timestamptz;

create or replace function public.envoyer_suggestion(p_type text, p_texte text) returns void
language plpgsql security definer set search_path = public as $$
declare auteur text;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if p_type not in ('BUG', 'AMELIORATION') then raise exception 'Type invalide'; end if;
  if length(trim(coalesce(p_texte, ''))) < 3 then raise exception 'Décrivez le bug ou l''amélioration.'; end if;
  insert into suggestions (auteur_id, type, texte) values (auth.uid(), p_type, trim(p_texte));
  select trim(coalesce(prenom, '') || ' ' || nom) into auteur from profiles where id = auth.uid();
  insert into notifications (profile_id, titre, corps, lien, par_email, sans_push)
  select p.id,
         case p_type when 'BUG' then 'Bug signalé' else 'Amélioration suggérée' end || ' par ' || coalesce(auteur, '?'),
         left(trim(p_texte), 1000), '/overview', true, true
    from profiles p where p.role = 'admin' and p.actif and lower(p.email) = (select lower(email_contact) from parametres where id = 1);
end $$;

create or replace function public.suggestions_a_traiter()
returns table (id uuid, type text, texte text, cree_le timestamptz, auteur text)
language sql stable security definer set search_path = public as $$
  select s.id, s.type, s.texte, s.cree_le, trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, ''))
    from suggestions s left join profiles p on p.id = s.auteur_id
   where s.traitee_le is null and is_admin()
   order by s.cree_le desc
$$;

create or replace function public.suggestion_traitee(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Accès refusé'; end if;
  update suggestions set traitee_le = now() where id = p_id;
end $$;

revoke all on function public.suggestions_a_traiter() from public, anon;
revoke all on function public.suggestion_traitee(uuid) from public, anon;
grant execute on function public.suggestions_a_traiter() to authenticated;
grant execute on function public.suggestion_traitee(uuid) to authenticated;
