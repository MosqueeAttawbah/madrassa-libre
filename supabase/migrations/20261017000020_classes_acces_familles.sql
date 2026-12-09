-- =============================================================================
-- Madrassa — 20 : classes et accès des familles
--   * le directeur, ses adjoints et l'administrateur renomment une classe et désignent son professeur
--     principal directement (les autres professeurs continuent de le proposer, soumis à validation) ;
--   * « Recevoir mes identifiants par e-mail » : journal des envois (limite anti-abus), utilisé par la
--     fonction Edge « envoyer-identifiants » ;
--   * une famille qui n'arrive pas à se connecter envoie, sans compte, une demande d'accès (nom, prénom,
--     lien, nombre d'enfants, e-mail, téléphone) ; le secrétariat et l'administrateur sont prévenus.
-- =============================================================================

-- ---------- Classe : nom + professeur principal --------------------------------------
create or replace function public.modifier_classe(p_class uuid, p_nom text, p_teacher uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_nom   text := trim(p_nom);
  v_annee text;
  v_avant classes;
begin
  if not can_write() or not (a_droits_direction() or is_admin()) then raise exception 'Accès refusé.'; end if;
  select * into v_avant from classes where id = p_class;
  if v_avant.id is null then raise exception 'Classe introuvable.'; end if;
  if coalesce(v_nom, '') = '' or length(v_nom) > 40 then raise exception 'Nom de classe invalide.'; end if;
  if exists (select 1 from classes where annee_scolaire = v_avant.annee_scolaire and id <> p_class
             and sans_accents(nom_classe) = sans_accents(v_nom)) then
    raise exception 'Une autre classe s''appelle déjà « % ».', v_nom;
  end if;
  if p_teacher is not null and not exists (select 1 from profiles where id = p_teacher and role = 'professeur' and actif) then
    raise exception 'Professeur introuvable.';
  end if;
  update classes set nom_classe = v_nom, teacher_id = p_teacher where id = p_class;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'CLASSE_MODIFIEE', 'classes', p_class,
          jsonb_build_object('avant', jsonb_build_object('nom', v_avant.nom_classe, 'prof', v_avant.teacher_id),
                             'apres', jsonb_build_object('nom', v_nom, 'prof', p_teacher)));
end $$;

-- Nom du professeur principal (visible de tous les professeurs et du personnel)
create or replace function public.prof_principal(p_class uuid) returns text
language sql stable security definer set search_path = public as $$
  select trim(coalesce(p.prenom, '') || ' ' || p.nom) from classes c join profiles p on p.id = c.teacher_id
  where c.id = p_class and (est_professeur() or is_staff())
$$;

-- ---------- Envoi des identifiants par e-mail : journal (écrit par la fonction Edge) -----
create table public.envois_identifiants (
  id        bigint generated always as identity primary key,
  email     text not null,
  envoye    boolean not null,
  cree_le   timestamptz not null default now()
);
create index envois_identifiants_idx on public.envois_identifiants (email, cree_le desc);
alter table public.envois_identifiants enable row level security;   -- aucun accès client

-- ---------- Demandes d'accès (sans compte) ---------------------------------------------
create table public.demandes_acces (
  id          uuid primary key default gen_random_uuid(),
  nom         text not null check (length(nom) between 1 and 80),
  prenom      text not null check (length(prenom) between 1 and 80),
  lien        public.lien_parente not null,
  nb_enfants  smallint not null check (nb_enfants between 1 and 15),
  email       text check (email is null or length(email) <= 160),
  telephone   text not null check (length(telephone) between 6 and 30),
  message     text check (message is null or length(message) <= 500),
  statut      text not null default 'NOUVELLE' check (statut in ('NOUVELLE', 'TRAITEE', 'REJETEE')),
  family_id   uuid references public.families (id) on delete set null,
  traite_par  uuid references public.profiles (id) on delete set null,
  traite_le   timestamptz,
  cree_le     timestamptz not null default now()
);
create index demandes_acces_statut_idx on public.demandes_acces (statut, cree_le);
alter table public.demandes_acces enable row level security;
create policy demandes_acces_select on public.demandes_acces for select to authenticated using ((select is_staff()));
create policy demandes_acces_update on public.demandes_acces for update to authenticated
  using ((select is_staff()) and (select can_write())) with check ((select is_staff()) and (select can_write()));

create or replace function public.trg_demande_acces_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.nom, new.prenom, new.lien, new.nb_enfants, new.email, new.telephone, new.message, new.cree_le)
     is distinct from (old.nom, old.prenom, old.lien, old.nb_enfants, old.email, old.telephone, old.message, old.cree_le) then
    raise exception 'Seul le traitement d''une demande d''accès se modifie.';
  end if;
  if new.statut is distinct from old.statut then
    new.traite_par := auth.uid();
    new.traite_le  := case when new.statut = 'NOUVELLE' then null else now() end;
  end if;
  return new;
end $$;
create trigger demandes_acces_before_update before update on public.demandes_acces
  for each row execute function public.trg_demande_acces_update();

-- Appelable sans être connecté : contrôles stricts + limites anti-abus
create or replace function public.demander_acces(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_tel   text := regexp_replace(coalesce(p ->> 'telephone', ''), '[^0-9+]', '', 'g');
  v_email text := nullif(lower(trim(p ->> 'email')), '');
  v_nom   text := upper(trim(p ->> 'nom'));
  v_prenom text := trim(p ->> 'prenom');
  v_id    uuid;
begin
  if coalesce(v_nom, '') = '' or coalesce(v_prenom, '') = '' then raise exception 'Indiquez votre nom et votre prénom.'; end if;
  if length(v_tel) < 9 then raise exception 'Numéro de téléphone invalide.'; end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Adresse e-mail invalide.'; end if;
  if coalesce(p ->> 'lien', '') not in ('PERE', 'MERE', 'TUTEUR', 'AUTRE') then raise exception 'Précisez père, mère, tuteur ou autre.'; end if;
  if (select count(*) from demandes_acces where telephone = v_tel and cree_le > now() - interval '1 day') >= 3
     or (select count(*) from demandes_acces where cree_le > now() - interval '1 hour') >= 30 then
    raise exception 'Trop de demandes : réessayez plus tard ou contactez le secrétariat.';
  end if;

  insert into demandes_acces (nom, prenom, lien, nb_enfants, email, telephone, message)
  values (v_nom, v_prenom, (p ->> 'lien')::lien_parente, greatest(1, least(15, coalesce(nullif(p ->> 'nb_enfants', '')::int, 1))),
          v_email, v_tel, nullif(left(trim(p ->> 'message'), 500), ''))
  returning id into v_id;

  insert into notifications (profile_id, titre, corps, lien)
  select id, 'Demande d''accès à l''application',
         format('%s %s (%s, %s enfant(s)) demande ses identifiants : %s%s.', v_nom, v_prenom,
                case p ->> 'lien' when 'PERE' then 'père' when 'MERE' then 'mère' when 'TUTEUR' then 'tuteur' else 'autre' end,
                coalesce(nullif(p ->> 'nb_enfants', ''), '1'), v_tel, coalesce(' · ' || v_email, '')),
         '/validation'
  from profiles where actif and role in ('secretariat', 'admin');
end $$;

revoke execute on function public.modifier_classe(uuid, text, uuid) from public, anon;
revoke execute on function public.prof_principal(uuid) from public, anon;
revoke execute on function public.demander_acces(jsonb) from public;
grant execute on function public.modifier_classe(uuid, text, uuid) to authenticated;
grant execute on function public.prof_principal(uuid) to authenticated;
grant execute on function public.demander_acces(jsonb) to anon, authenticated;
