-- Migration 45 (08/12/2026) : version « marque blanche ».
-- Tout ce qui est propre à une structure (nom, association, adresse, contact, IBAN, lien de paiement, logos, règlement)
-- est dans la table parametres et se règle par l'administrateur dans l'application (Administration → Structure).
-- Aucune valeur propre à une structure ne doit jamais figurer dans une migration : elles sont partagées
-- par toutes les structures qui utilisent le dépôt.

alter table public.parametres
  add column if not exists nom_association    text,
  add column if not exists adresse            text,
  add column if not exists logo_url           text,
  add column if not exists logo2_url          text,
  add column if not exists reglement_pdf_url  text,
  add column if not exists reglement_images   text[] not null default '{}',
  add column if not exists lien_paiement      text,   -- formulaire de paiement fixe (HelloAsso…) cité dans les relances
  add column if not exists encaisseurs        text[] not null default '{}',  -- personnes habilitées à recevoir un paiement (vide = pas de contrôle)
  add column if not exists partager_suggestions boolean not null default true; -- suggestions transmises aux auteurs de l'application

-- Informations publiques (page de connexion, politique de confidentialité, notice RGPD) :
-- lisibles sans compte, et uniquement celles-ci (pas d'IBAN).
create or replace function public.structure_publique() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'nom', nom_etablissement, 'association', nom_association, 'adresse', adresse,
    'telephone', telephone_contact, 'email', email_contact, 'logo', logo_url)
  from parametres where id = 1
$$;
revoke all on function public.structure_publique() from public;
grant execute on function public.structure_publique() to anon, authenticated;

-- Réglages de la structure : administrateur seulement.
create or replace function public.modifier_structure(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (is_admin() and can_write()) then raise exception 'Accès refusé'; end if;
  update parametres set
    nom_etablissement = coalesce(nullif(trim(p->>'nom_etablissement'), ''), nom_etablissement),
    nom_association   = case when p ? 'nom_association'   then nullif(trim(p->>'nom_association'), '')   else nom_association end,
    adresse           = case when p ? 'adresse'           then nullif(trim(p->>'adresse'), '')           else adresse end,
    telephone_contact = case when p ? 'telephone_contact' then nullif(trim(p->>'telephone_contact'), '') else telephone_contact end,
    email_contact     = case when p ? 'email_contact'     then nullif(lower(trim(p->>'email_contact')), '') else email_contact end,
    iban              = case when p ? 'iban'              then nullif(trim(p->>'iban'), '')              else iban end,
    lien_paiement     = case when p ? 'lien_paiement'     then nullif(trim(p->>'lien_paiement'), '')     else lien_paiement end,
    logo_url          = case when p ? 'logo_url'          then nullif(p->>'logo_url', '')                else logo_url end,
    logo2_url         = case when p ? 'logo2_url'         then nullif(p->>'logo2_url', '')               else logo2_url end,
    reglement_pdf_url = case when p ? 'reglement_pdf_url' then nullif(p->>'reglement_pdf_url', '')       else reglement_pdf_url end,
    reglement_images  = case when p ? 'reglement_images'
                             then coalesce((select array_agg(x) from jsonb_array_elements_text(p->'reglement_images') x), '{}')
                             else reglement_images end,
    partager_suggestions = case when p ? 'partager_suggestions' then coalesce((p->>'partager_suggestions')::boolean, true) else partager_suggestions end,
    encaisseurs       = case when p ? 'encaisseurs'
                             then coalesce((select array_agg(trim(x)) from jsonb_array_elements_text(p->'encaisseurs') x where trim(x) <> ''), '{}')
                             else encaisseurs end
  where id = 1;
end $$;
revoke all on function public.modifier_structure(jsonb) from public, anon;
grant execute on function public.modifier_structure(jsonb) to authenticated;

-- Suggestions (migration 37) : envoyées par e-mail à l'administrateur dont l'adresse est le contact de la
-- structure ; à défaut, à tous les administrateurs actifs. (Remplace une adresse écrite en dur.)
-- Partage : si la structure l'accepte (réglage partager_suggestions, activé par défaut), la suggestion est aussi
-- transmise aux auteurs de l'application, SANS le nom de son auteur : nom de l'école, type et texte seulement.
create or replace function public.envoyer_suggestion(p_type text, p_texte text) returns void
language plpgsql security definer set search_path = public as $$
declare auteur text; contact text; ecole text; partage boolean;
begin
  if auth.uid() is null then raise exception 'Non connecté'; end if;
  if p_type not in ('BUG', 'AMELIORATION') then raise exception 'Type invalide'; end if;
  if length(trim(coalesce(p_texte, ''))) < 3 then raise exception 'Décrivez le bug ou l''amélioration.'; end if;
  insert into suggestions (auteur_id, type, texte) values (auth.uid(), p_type, trim(p_texte));
  select trim(coalesce(prenom, '') || ' ' || nom) into auteur from profiles where id = auth.uid();
  select lower(email_contact), nom_etablissement, partager_suggestions into contact, ecole, partage from parametres where id = 1;
  insert into notifications (profile_id, titre, corps, lien, par_email, sans_push)
  select p.id,
         case p_type when 'BUG' then 'Bug signalé' else 'Amélioration suggérée' end || ' par ' || coalesce(auteur, '?'),
         left(trim(p_texte), 1000), '/overview', true, true
    from profiles p
   where p.role = 'admin' and p.actif
     and (lower(p.email) = contact
          or not exists (select 1 from profiles q where q.role = 'admin' and q.actif and lower(q.email) = contact));
  if partage and to_regproc('net.http_post') is not null then
    perform net.http_post(
      url := 'https://vevwvvqmhfpufrgilyav.supabase.co/functions/v1/suggestion-externe',
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body := jsonb_build_object('structure', left(coalesce(ecole, '?'), 120), 'type', p_type, 'texte', left(trim(p_texte), 4000)));
  end if;
end $$;

-- Réception chez les auteurs de l'application (fonction Edge « suggestion-externe », clé de service) :
-- rangée avec les autres suggestions (sans auteur), e-mail aux administrateurs. 30 par heure au plus (anti-abus).
create or replace function public.recevoir_suggestion_externe(p_structure text, p_type text, p_texte text) returns void
language plpgsql security definer set search_path = public as $$
declare ecole text := left(trim(coalesce(p_structure, '')), 120); contact text;
begin
  if p_type not in ('BUG', 'AMELIORATION') or length(trim(coalesce(p_texte, ''))) < 3 then raise exception 'Suggestion invalide'; end if;
  if (select count(*) from suggestions where auteur_id is null and cree_le > now() - interval '1 hour') >= 30 then
    raise exception 'Trop de suggestions reçues : réessayez plus tard.';
  end if;
  select lower(email_contact) into contact from parametres where id = 1;
  insert into suggestions (auteur_id, type, texte)
  values (null, p_type, left('[' || coalesce(nullif(ecole, ''), 'Autre école') || '] ' || trim(p_texte), 4000));
  insert into notifications (profile_id, titre, corps, lien, par_email, sans_push)
  select p.id, case p_type when 'BUG' then 'Bug signalé' else 'Amélioration suggérée' end || ' — ' || coalesce(nullif(ecole, ''), 'autre école'),
         left(trim(p_texte), 1000), '/overview', true, true
    from profiles p
   where p.role = 'admin' and p.actif
     and (lower(p.email) = contact
          or not exists (select 1 from profiles q where q.role = 'admin' and q.actif and lower(q.email) = contact));
end $$;
revoke all on function public.recevoir_suggestion_externe(text, text, text) from public, anon, authenticated;

-- Installation d'une nouvelle structure : le premier compte administrateur.
-- Le compte est d'abord créé dans Supabase (Authentication → Add user, mot de passe choisi par la personne),
-- puis rattaché ici. Refusé dès qu'un administrateur existe. Réservé au propriétaire de la base (script d'installation).
create or replace function public.installer_premier_admin(p_email text, p_nom text default 'Administrateur') returns uuid
language plpgsql security definer set search_path = public as $$
declare uid uuid;
begin
  if exists (select 1 from profiles where role = 'admin') then raise exception 'Un administrateur existe déjà.'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'Aucun compte « % » : créez-le d''abord dans Supabase (Authentication → Add user).', p_email; end if;
  insert into profiles (id, role, nom, email) values (uid, 'admin', coalesce(nullif(trim(p_nom), ''), 'Administrateur'), lower(trim(p_email)));
  update parametres set email_contact = coalesce(email_contact, lower(trim(p_email))) where id = 1;
  return uid;
end $$;
revoke all on function public.installer_premier_admin(text, text) from public, anon, authenticated;

-- Fichiers de la structure (logos, règlement) : lecture publique, écriture par l'administrateur.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;  -- base de test sans stockage
  insert into storage.buckets (id, name, public) values ('structure', 'structure', true) on conflict (id) do nothing;
  execute 'drop policy if exists structure_admin_insert on storage.objects';
  execute 'drop policy if exists structure_admin_update on storage.objects';
  execute 'drop policy if exists structure_admin_delete on storage.objects';
  execute $p$create policy structure_admin_insert on storage.objects for insert to authenticated
           with check (bucket_id = 'structure' and public.is_admin() and public.can_write())$p$;
  execute $p$create policy structure_admin_update on storage.objects for update to authenticated
           using (bucket_id = 'structure' and public.is_admin() and public.can_write())$p$;
  execute $p$create policy structure_admin_delete on storage.objects for delete to authenticated
           using (bucket_id = 'structure' and public.is_admin() and public.can_write())$p$;
end $$;
