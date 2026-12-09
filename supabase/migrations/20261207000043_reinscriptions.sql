-- =============================================================================
-- 07/12/2026 — Réinscriptions, non-réinscriptions, nouvelles inscriptions
--
-- Déroulé :
--  1. L'administrateur ouvre la campagne pour l'année suivante (ouvrir_campagne).
--     La date limite est fixée par l'administrateur, le secrétariat ou la direction.
--  2. Les familles (jusqu'à la date limite), le secrétariat, l'administrateur ou la direction
--     enregistrent pour chaque enfant : réinscription ou non-réinscription ; et les nouveaux enfants.
--  3. Famille en impayé sur l'année en cours → la demande passe en LISTE D'ATTENTE, avec le motif.
--     Notification « LISTE D'ATTENTE » : famille, secrétariat, administration (montant indiqué)
--     et direction (sans le montant : il est dans une table que la direction ne peut pas lire).
--  4. Secrétariat / administration : valider ou refuser (lever la liste d'attente, accepter un nouvel élève).
--  5. Affectation dans une classe (classes de l'année en cours, reconduites à l'identique l'an prochain) :
--     passage de classe des réinscrits = direction ou administration ;
--     nouveaux élèves = direction, administration ou secrétariat.
--  6. Bascule (administration) : nouvelle année courante, classes reconduites, élèves affectés inscrits,
--     non-réinscrits archivés, barème reconduit si absent, cotisations recalculées.
-- Les inscriptions en ligne HelloAsso arrivent par inscription_helloasso() (service uniquement) :
-- la fiche famille est créée automatiquement à la validation.
-- =============================================================================

create table public.campagnes_inscription (
  annee_cible  text primary key check (annee_cible ~ '^\d{4}-\d{4}$'),
  ouverte      boolean not null default false,
  date_limite  date,
  ouverte_par  uuid references public.profiles (id) on delete set null,
  ouverte_le   timestamptz,
  basculee_le  timestamptz,
  created_at   timestamptz not null default now()
);

create table public.demandes_inscription (
  id                    uuid primary key default gen_random_uuid(),
  annee_cible           text not null references public.campagnes_inscription (annee_cible) on delete cascade,
  type                  text not null check (type in ('REINSCRIPTION', 'NOUVELLE')),
  source                text not null default 'APPLI' check (source in ('APPLI', 'HELLOASSO')),
  family_id             uuid references public.families (id) on delete cascade,     -- null : nouvelle famille (HelloAsso) jusqu'à validation
  student_id            uuid references public.students (id) on delete cascade,     -- null : nouvel enfant jusqu'à validation
  eleve_nom             text,
  eleve_prenom          text,
  eleve_date_naissance  date,
  eleve_genre           char(1) check (eleve_genre in ('F', 'M')),
  famille_proposee      jsonb,
  statut                text not null check (statut in ('EN_ATTENTE', 'LISTE_ATTENTE', 'VALIDEE', 'REFUSEE', 'NON_REINSCRIT')),
  motif_attente         text,
  commentaire           text check (length(commentaire) <= 500),
  class_id              uuid references public.classes (id) on delete set null,  -- classe (année en cours) reconduite l'an prochain
  affecte_par           uuid references public.profiles (id) on delete set null,
  affecte_le            timestamptz,
  demande_par           uuid references public.profiles (id) on delete set null,
  cree_le               timestamptz not null default now(),
  maj_le                timestamptz not null default now(),
  traite_par            uuid references public.profiles (id) on delete set null,
  traite_le             timestamptz,
  helloasso_ref         text,
  check (type = 'NOUVELLE' or student_id is not null),
  check (student_id is not null or (eleve_nom is not null and eleve_prenom is not null))
);
create unique index demandes_inscription_un_eleve on public.demandes_inscription (annee_cible, student_id) where student_id is not null;
create unique index demandes_inscription_helloasso on public.demandes_inscription (helloasso_ref, lower(eleve_prenom)) where helloasso_ref is not null;
create index demandes_inscription_famille on public.demandes_inscription (family_id);

-- Montant de l'impayé : lisible par la famille concernée, le secrétariat et l'administration, PAS par la direction
create table public.demandes_inscription_impaye (
  demande_id     uuid primary key references public.demandes_inscription (id) on delete cascade,
  annee_impayee  text not null,
  montant        numeric(10, 2) not null check (montant > 0)
);

alter table public.campagnes_inscription enable row level security;
alter table public.demandes_inscription enable row level security;
alter table public.demandes_inscription_impaye enable row level security;

create policy campagnes_select on public.campagnes_inscription for select to authenticated using (app_uid() is not null);
create policy demandes_select on public.demandes_inscription for select to authenticated
  using ((select is_staff()) or (select a_droits_direction()) or family_id = (select my_family_id()));
create policy demandes_impaye_select on public.demandes_inscription_impaye for select to authenticated
  using ((select is_staff()) or exists (select 1 from public.demandes_inscription d
                                        where d.id = demande_id and d.family_id = (select my_family_id())));
grant select on public.campagnes_inscription, public.demandes_inscription, public.demandes_inscription_impaye to authenticated;
revoke insert, update, delete on public.campagnes_inscription, public.demandes_inscription, public.demandes_inscription_impaye from anon, authenticated;
revoke all on public.campagnes_inscription, public.demandes_inscription, public.demandes_inscription_impaye from anon;

-- ---------- Outils ----------
create or replace function public.annee_suivante(p_annee text) returns text
language sql immutable as $$
  select (left(p_annee, 4)::int + 1)::text || '-' || (left(p_annee, 4)::int + 2)::text
$$;

-- Impayé de l'année en cours (solde > 0), null sinon
create or replace function public.impaye_famille(p_family uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select nullif(greatest(coalesce((select c.montant_du - c.remise from cotisations c
                                   where c.family_id = p_family and c.annee_scolaire = p.annee_courante), 0)
                       - coalesce((select sum(pa.montant) from payments pa
                                   where pa.family_id = p_family and pa.annee_scolaire = p.annee_courante and not pa.annule), 0), 0), 0)
  from parametres p where p.id = 1
$$;

-- Notification « LISTE D'ATTENTE » (montant seulement pour famille, secrétariat, administration)
create or replace function public.notifier_liste_attente(p_demande uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  d demandes_inscription; v_eleve text; v_famille text; v_montant numeric; v_annee_imp text; v_mt text;
begin
  select * into d from demandes_inscription where id = p_demande;
  select montant, annee_impayee into v_montant, v_annee_imp from demandes_inscription_impaye where demande_id = p_demande;
  v_eleve := coalesce((select prenom || ' ' || nom from students where id = d.student_id), d.eleve_prenom || ' ' || d.eleve_nom);
  v_famille := coalesce((select nom_famille || coalesce(' (' || code_famille || ')', '') from families where id = d.family_id), d.famille_proposee ->> 'nom_famille', '?');
  v_mt := replace(to_char(v_montant, 'FM999990.00'), '.', ',') || ' €';
  insert into notifications (profile_id, titre, corps, lien)
  select id, 'LISTE D''ATTENTE',
         format('%s de %s pour %s : en liste d''attente. Motif : impayé de %s sur l''année %s. Merci de régulariser auprès du secrétariat.',
                case when d.type = 'NOUVELLE' then 'L''inscription' else 'La réinscription' end, v_eleve, d.annee_cible, v_mt, v_annee_imp),
         '/home'
  from profiles where actif and role = 'famille' and family_id = d.family_id;
  insert into notifications (profile_id, titre, corps, lien)
  select id, 'LISTE D''ATTENTE',
         format('%s — %s (%s) : impayé de %s sur l''année %s.', v_famille, v_eleve, d.annee_cible, v_mt, v_annee_imp), '/inscriptions'
  from profiles where actif and role in ('admin', 'secretariat');
  insert into notifications (profile_id, titre, corps, lien)
  select id, 'LISTE D''ATTENTE',
         format('%s — %s (%s) : en liste d''attente (motif : impayé).', v_famille, v_eleve, d.annee_cible), '/inscriptions'
  from profiles where actif and role = 'professeur' and direction is not null;
end $$;

-- Applique la règle de la liste d'attente à une demande (réinscription ou nouvelle inscription)
create or replace function public.statuer_demande(p_demande uuid) returns text
language plpgsql security definer set search_path = public as $$
declare d demandes_inscription; v_imp numeric; v_annee text := (select annee_courante from parametres where id = 1); v_statut text;
begin
  select * into d from demandes_inscription where id = p_demande;
  delete from demandes_inscription_impaye where demande_id = p_demande;
  v_imp := case when d.family_id is null then null else impaye_famille(d.family_id) end;
  if v_imp is not null then
    v_statut := 'LISTE_ATTENTE';
    insert into demandes_inscription_impaye values (p_demande, v_annee, v_imp);
    update demandes_inscription set statut = v_statut, motif_attente = format('Impayé sur l''année %s', v_annee), maj_le = now() where id = p_demande;
    perform notifier_liste_attente(p_demande);
  else
    v_statut := case when d.type = 'REINSCRIPTION' then 'VALIDEE' else 'EN_ATTENTE' end;
    update demandes_inscription set statut = v_statut, motif_attente = null, maj_le = now() where id = p_demande;
  end if;
  return v_statut;
end $$;

-- ---------- Campagne ----------
create or replace function public.ouvrir_campagne(p_annee text default null, p_date_limite date default null, p_ouverte boolean default true)
returns text language plpgsql security definer set search_path = public as $$
declare v_annee text := coalesce(p_annee, annee_suivante((select annee_courante from parametres where id = 1)));
begin
  if not can_write() or real_role() is distinct from 'admin' then raise exception 'Réservé à l''administrateur.'; end if;
  if v_annee !~ '^\d{4}-\d{4}$' then raise exception 'Année invalide (ex. 2027-2028).'; end if;
  if v_annee <= (select annee_courante from parametres where id = 1) then raise exception 'La campagne porte sur une année à venir.'; end if;
  insert into campagnes_inscription (annee_cible, ouverte, date_limite, ouverte_par, ouverte_le)
  values (v_annee, p_ouverte, p_date_limite, auth.uid(), case when p_ouverte then now() end)
  on conflict (annee_cible) do update set ouverte = p_ouverte,
    date_limite = coalesce(p_date_limite, campagnes_inscription.date_limite),
    ouverte_par = case when p_ouverte then auth.uid() else campagnes_inscription.ouverte_par end,
    ouverte_le = case when p_ouverte then coalesce(campagnes_inscription.ouverte_le, now()) else campagnes_inscription.ouverte_le end;
  insert into audit_log (acteur_id, action, cible, details)
  values (auth.uid(), case when p_ouverte then 'CAMPAGNE_OUVERTE' else 'CAMPAGNE_FERMEE' end, 'campagnes_inscription', json_build_object('annee', v_annee));
  return v_annee;
end $$;

create or replace function public.fixer_date_limite(p_annee text, p_date date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_write() or not (is_staff() or a_droits_direction()) then raise exception 'Accès refusé.'; end if;
  update campagnes_inscription set date_limite = p_date where annee_cible = p_annee;
  if not found then raise exception 'Aucune campagne pour %.', p_annee; end if;
end $$;

-- ---------- Demandes ----------
-- p_reinscrire : true = réinscription, false = non-réinscription (enfant déjà inscrit, p_student) ;
-- p_eleve (nouvel enfant) : {"nom","prenom","date_naissance","genre"} → nouvelle inscription.
create or replace function public.demander_inscription(p_annee text, p_family uuid, p_student uuid default null,
  p_reinscrire boolean default true, p_eleve jsonb default null, p_commentaire text default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  c campagnes_inscription; v_famille boolean := real_role() = 'famille'; v_id uuid; v_statut text; v_ancien demandes_inscription;
begin
  if not can_write() then raise exception 'Accès refusé.'; end if;
  if not (is_staff() or a_droits_direction() or (v_famille and p_family = my_family_id())) then raise exception 'Accès refusé.'; end if;
  select * into c from campagnes_inscription where annee_cible = p_annee;
  if c is null or not c.ouverte then raise exception 'Les inscriptions pour % ne sont pas ouvertes.', p_annee; end if;
  if v_famille and c.date_limite is not null and current_date > c.date_limite then
    raise exception 'La date limite (%) est dépassée : contactez le secrétariat.', to_char(c.date_limite, 'DD/MM/YYYY');
  end if;
  if not exists (select 1 from families where id = p_family) then raise exception 'Famille inconnue.'; end if;

  if p_student is not null then
    if not exists (select 1 from students where id = p_student and family_id = p_family and statut = 'ACTIF') then
      raise exception 'Cet élève n''appartient pas à la famille.';
    end if;
    select * into v_ancien from demandes_inscription where annee_cible = p_annee and student_id = p_student;
    if v_ancien.id is not null and v_ancien.type = 'NOUVELLE' then raise exception 'Cet élève a déjà une inscription pour %.', p_annee; end if;
    if v_ancien.id is not null and v_ancien.statut = 'REFUSEE' and v_famille then raise exception 'Demande refusée : contactez le secrétariat.'; end if;
    insert into demandes_inscription (annee_cible, type, family_id, student_id, statut, commentaire, demande_par)
    values (p_annee, 'REINSCRIPTION', p_family, p_student, case when p_reinscrire then 'EN_ATTENTE' else 'NON_REINSCRIT' end,
            nullif(trim(p_commentaire), ''), auth.uid())
    on conflict (annee_cible, student_id) where student_id is not null do update set
      statut = excluded.statut, commentaire = excluded.commentaire, demande_par = excluded.demande_par, maj_le = now(),
      class_id = case when excluded.statut = 'NON_REINSCRIT' then null else demandes_inscription.class_id end,
      motif_attente = null, traite_par = null, traite_le = null
    returning id into v_id;
    if p_reinscrire then v_statut := statuer_demande(v_id);
    else delete from demandes_inscription_impaye where demande_id = v_id; v_statut := 'NON_REINSCRIT'; end if;
  else
    if p_eleve is null or coalesce(trim(p_eleve ->> 'nom'), '') = '' or coalesce(trim(p_eleve ->> 'prenom'), '') = '' then
      raise exception 'Nom et prénom de l''enfant obligatoires.';
    end if;
    insert into demandes_inscription (annee_cible, type, family_id, eleve_nom, eleve_prenom, eleve_date_naissance, eleve_genre, statut, commentaire, demande_par)
    values (p_annee, 'NOUVELLE', p_family, upper(trim(p_eleve ->> 'nom')), initcap(trim(p_eleve ->> 'prenom')),
            nullif(p_eleve ->> 'date_naissance', '')::date, nullif(p_eleve ->> 'genre', ''), 'EN_ATTENTE', nullif(trim(p_commentaire), ''), auth.uid())
    returning id into v_id;
    v_statut := statuer_demande(v_id);
  end if;
  return json_build_object('id', v_id, 'statut', v_statut);
end $$;

-- Secrétariat / administration : VALIDER (lève la liste d'attente, crée le nouvel élève et au besoin la fiche famille) ou REFUSER
create or replace function public.decider_inscription(p_demande uuid, p_valider boolean, p_commentaire text default null)
returns text language plpgsql security definer set search_path = public as $$
declare d demandes_inscription; f jsonb; v_family uuid; v_student uuid;
begin
  if not can_write() or not is_staff() then raise exception 'Réservé au secrétariat et à l''administration.'; end if;
  select * into d from demandes_inscription where id = p_demande for update;
  if d.id is null then raise exception 'Demande introuvable.'; end if;
  if d.statut not in ('EN_ATTENTE', 'LISTE_ATTENTE', 'REFUSEE', 'VALIDEE') then raise exception 'Demande de non-réinscription : rien à valider.'; end if;
  if not p_valider then
    update demandes_inscription set statut = 'REFUSEE', class_id = null, traite_par = auth.uid(), traite_le = now(), maj_le = now(),
      commentaire = coalesce(nullif(trim(p_commentaire), ''), commentaire) where id = p_demande;
    return 'REFUSEE';
  end if;
  v_family := d.family_id;
  if v_family is null then   -- inscription HelloAsso d'une nouvelle famille : création de la fiche
    f := d.famille_proposee;
    insert into families (nom_famille, adresse_postale, email_principal, resp1_nom, resp1_prenom, resp1_lien, resp1_tel)
    values (upper(trim(f ->> 'nom_famille')), nullif(trim(f ->> 'adresse_postale'), ''), nullif(lower(trim(f ->> 'email')), ''),
            upper(trim(coalesce(f ->> 'resp1_nom', f ->> 'nom_famille'))), initcap(trim(coalesce(f ->> 'resp1_prenom', ''))),
            coalesce(nullif(f ->> 'resp1_lien', '')::lien_parente, 'AUTRE'), coalesce(nullif(trim(f ->> 'resp1_tel'), ''), '—'))
    returning id into v_family;
    -- les autres enfants de la même commande HelloAsso rejoignent cette fiche
    update demandes_inscription set family_id = v_family where helloasso_ref = d.helloasso_ref and family_id is null;
  end if;
  v_student := d.student_id;
  if v_student is null then
    insert into students (family_id, nom, prenom, date_naissance, genre)
    values (v_family, d.eleve_nom, d.eleve_prenom, d.eleve_date_naissance, d.eleve_genre) returning id into v_student;
  end if;
  update demandes_inscription set statut = 'VALIDEE', family_id = v_family, student_id = v_student, motif_attente = null,
    traite_par = auth.uid(), traite_le = now(), maj_le = now(), commentaire = coalesce(nullif(trim(p_commentaire), ''), commentaire)
  where id = p_demande;
  delete from demandes_inscription_impaye where demande_id = p_demande;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'INSCRIPTION_VALIDEE', 'demandes_inscription', p_demande, json_build_object('annee', d.annee_cible, 'type', d.type));
  return 'VALIDEE';
end $$;

-- Affectation dans une classe de l'année en cours (reconduite à l'identique à la bascule). p_class null = retirer.
create or replace function public.affecter_inscription(p_demande uuid, p_class uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d demandes_inscription;
begin
  select * into d from demandes_inscription where id = p_demande for update;
  if d.id is null then raise exception 'Demande introuvable.'; end if;
  if not can_write() or not (real_role() = 'admin' or a_droits_direction() or (d.type = 'NOUVELLE' and is_staff())) then
    raise exception 'Le passage de classe est décidé par la direction.';
  end if;
  if d.statut <> 'VALIDEE' then raise exception 'Seule une inscription validée peut être affectée à une classe.'; end if;
  if p_class is not null and not exists (select 1 from classes where id = p_class and annee_scolaire = (select annee_courante from parametres where id = 1)) then
    raise exception 'Classe inconnue.';
  end if;
  update demandes_inscription set class_id = p_class, affecte_par = case when p_class is null then null else auth.uid() end,
    affecte_le = case when p_class is null then null else now() end, maj_le = now() where id = p_demande;
end $$;

-- Liste pour les écrans (noms, classe actuelle, montant seulement pour secrétariat / administration / la famille)
create or replace function public.liste_inscriptions(p_annee text) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(r order by r->>'famille', r->>'eleve'), '[]'::json) from (
    select json_build_object(
      'id', d.id, 'annee_cible', d.annee_cible, 'type', d.type, 'source', d.source, 'statut', d.statut,
      'family_id', d.family_id, 'famille', coalesce(f.nom_famille, d.famille_proposee ->> 'nom_famille'), 'code_famille', f.code_famille,
      'student_id', d.student_id,
      'eleve', coalesce(s.prenom || ' ' || s.nom, d.eleve_prenom || ' ' || d.eleve_nom),
      'date_naissance', coalesce(s.date_naissance, d.eleve_date_naissance),
      'classe_actuelle', (select string_agg(c.nom_classe, ', ' order by c.nom_classe) from class_students cs join classes c on c.id = cs.class_id
                          where cs.student_id = d.student_id and c.annee_scolaire = (select annee_courante from parametres where id = 1)),
      'class_id', d.class_id, 'classe_affectee', ca.nom_classe,
      'motif_attente', d.motif_attente,
      'montant_impaye', case when is_staff() or d.family_id = my_family_id() then i.montant end,
      'commentaire', d.commentaire,
      'famille_proposee', case when is_staff() then d.famille_proposee end,
      'demande_par', (select trim(coalesce(prenom, '') || ' ' || nom) from profiles where id = d.demande_par),
      'cree_le', d.cree_le, 'maj_le', d.maj_le) as r
    from demandes_inscription d
    left join families f on f.id = d.family_id
    left join students s on s.id = d.student_id
    left join classes ca on ca.id = d.class_id
    left join demandes_inscription_impaye i on i.demande_id = d.id
    where d.annee_cible = p_annee
      and (is_staff() or a_droits_direction() or (d.family_id is not null and d.family_id = my_family_id()))
  ) x(r)
$$;

-- Familles et enfants actifs, pour saisir une demande (secrétariat, administration, direction) : noms seulement
create or replace function public.familles_pour_inscription() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', f.id, 'nom_famille', f.nom_famille, 'code_famille', f.code_famille,
    'enfants', (select coalesce(json_agg(json_build_object('id', s.id, 'prenom', s.prenom, 'nom', s.nom) order by s.prenom), '[]'::json)
                from students s where s.family_id = f.id and s.statut = 'ACTIF'))
    order by f.nom_famille, f.code_famille), '[]'::json)
  from families f
  where is_staff() or a_droits_direction()
$$;
revoke execute on function public.familles_pour_inscription() from public, anon;
grant execute on function public.familles_pour_inscription() to authenticated;
-- Inscription en ligne HelloAsso (appelée par le webhook avec la clé de service)
-- p_famille : {"nom_famille","resp1_nom","resp1_prenom","resp1_tel","email","adresse_postale"} ; p_eleves : [{"nom","prenom","date_naissance","genre"}]
create or replace function public.inscription_helloasso(p_ref text, p_famille jsonb, p_eleves jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare c campagnes_inscription; e jsonb; v_family uuid; n int := 0; v_id uuid;
begin
  select * into c from campagnes_inscription where ouverte order by annee_cible desc limit 1;
  if c is null then raise exception 'Aucune campagne d''inscription ouverte.'; end if;
  -- famille déjà connue : même e-mail
  select id into v_family from families
  where lower(email_principal) = lower(trim(p_famille ->> 'email')) or lower(email_secondaire) = lower(trim(p_famille ->> 'email')) limit 1;
  for e in select * from jsonb_array_elements(p_eleves) loop
    insert into demandes_inscription (annee_cible, type, source, family_id, eleve_nom, eleve_prenom, eleve_date_naissance, eleve_genre,
                                      famille_proposee, statut, helloasso_ref)
    values (c.annee_cible, 'NOUVELLE', 'HELLOASSO', v_family, upper(trim(e ->> 'nom')), initcap(trim(e ->> 'prenom')),
            nullif(e ->> 'date_naissance', '')::date, nullif(e ->> 'genre', ''), p_famille, 'EN_ATTENTE', p_ref)
    on conflict do nothing returning id into v_id;
    if v_id is not null then perform statuer_demande(v_id); n := n + 1; end if;
    v_id := null;
  end loop;
  return n;
end $$;

-- ---------- Bascule sur la nouvelle année ----------
create or replace function public.basculer_annee(p_annee text) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_ancienne text := (select annee_courante from parametres where id = 1);
  cols text; r record; v_new uuid; nb_classes int := 0; nb_eleves int := 0; nb_archives int := 0;
begin
  if not can_write() or real_role() is distinct from 'admin' then raise exception 'Réservé à l''administrateur.'; end if;
  if not exists (select 1 from campagnes_inscription where annee_cible = p_annee and basculee_le is null) then
    raise exception 'Aucune campagne à basculer pour %.', p_annee;
  end if;
  if exists (select 1 from demandes_inscription where annee_cible = p_annee and statut = 'VALIDEE' and class_id is null) then
    raise exception 'Des élèves validés n''ont pas encore de classe : terminez les affectations avant la bascule.';
  end if;
  -- 1. Classes reconduites à l'identique (même nom, professeur, créneaux…)
  select string_agg(quote_ident(column_name), ', ') into cols from information_schema.columns
  where table_schema = 'public' and table_name = 'classes' and column_name not in ('id', 'annee_scolaire', 'created_at');
  create temp table if not exists _corresp (ancienne uuid, nouvelle uuid) on commit drop;
  for r in select id from classes where annee_scolaire = v_ancienne loop
    execute format('insert into classes (annee_scolaire, %s) select $1, %s from classes where id = $2
                    on conflict (nom_classe, annee_scolaire) do nothing returning id', cols, cols)
      into v_new using p_annee, r.id;
    if v_new is null then
      select n.id into v_new from classes n join classes o on o.nom_classe = n.nom_classe where o.id = r.id and n.annee_scolaire = p_annee;
    else nb_classes := nb_classes + 1; end if;
    insert into _corresp values (r.id, v_new);
  end loop;
  -- 2. Élèves affectés
  insert into class_students (class_id, student_id)
  select k.nouvelle, d.student_id from demandes_inscription d join _corresp k on k.ancienne = d.class_id
  where d.annee_cible = p_annee and d.statut = 'VALIDEE' and d.student_id is not null
  on conflict do nothing;
  get diagnostics nb_eleves = row_count;
  -- 3. Non-réinscrits et refusés archivés (historique conservé)
  update students set statut = 'ARCHIVE', archive_le = now()
  where statut = 'ACTIF' and id in (select student_id from demandes_inscription where annee_cible = p_annee and statut in ('NON_REINSCRIT', 'REFUSEE'));
  get diagnostics nb_archives = row_count;
  -- RGPD : demandes refusées de familles jamais créées (inscriptions en ligne) : rien à conserver
  delete from demandes_inscription where annee_cible = p_annee and family_id is null;
  -- 4. Barème reconduit s'il n'existe pas encore, nouvelle année courante, cotisations
  insert into bareme_cotisation (annee_scolaire, nb_enfants, montant)
  select p_annee, nb_enfants, montant from bareme_cotisation where annee_scolaire = v_ancienne
  on conflict do nothing;
  update parametres set annee_courante = p_annee where id = 1;
  perform recalculer_cotisation(id) from families;
  update campagnes_inscription set ouverte = false, basculee_le = now() where annee_cible = p_annee;
  insert into audit_log (acteur_id, action, cible, details)
  values (auth.uid(), 'BASCULE_ANNEE', 'parametres', json_build_object('de', v_ancienne, 'vers', p_annee, 'classes', nb_classes, 'eleves', nb_eleves, 'archives', nb_archives));
  return json_build_object('classes', nb_classes, 'eleves', nb_eleves, 'archives', nb_archives);
end $$;

revoke execute on function public.impaye_famille(uuid), public.notifier_liste_attente(uuid), public.statuer_demande(uuid),
  public.inscription_helloasso(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.inscription_helloasso(text, jsonb, jsonb) to service_role;
revoke execute on function public.ouvrir_campagne(text, date, boolean), public.fixer_date_limite(text, date),
  public.demander_inscription(text, uuid, uuid, boolean, jsonb, text), public.decider_inscription(uuid, boolean, text),
  public.affecter_inscription(uuid, uuid), public.liste_inscriptions(text), public.basculer_annee(text) from public, anon;
grant execute on function public.ouvrir_campagne(text, date, boolean), public.fixer_date_limite(text, date),
  public.demander_inscription(text, uuid, uuid, boolean, jsonb, text), public.decider_inscription(uuid, boolean, text),
  public.affecter_inscription(uuid, uuid), public.liste_inscriptions(text), public.basculer_annee(text) to authenticated;
