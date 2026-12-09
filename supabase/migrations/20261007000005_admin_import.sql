-- =============================================================================
-- Madrassa — 5 : administration, barème forfaitaire automatique, import Excel
-- =============================================================================

-- ---------- Barème par famille (remplace le barème par rang d'enfant) ----------
-- Le dernier palier vaut « N enfants et plus » (ex. 4 et + = 660 €).
create table public.bareme_cotisation (
  annee_scolaire text not null check (annee_scolaire ~ '^\d{4}-\d{4}$'),
  nb_enfants     smallint not null check (nb_enfants >= 1),
  montant        numeric(10, 2) not null check (montant >= 0),
  primary key (annee_scolaire, nb_enfants)
);
insert into public.bareme_cotisation values
  ('2026-2027', 1, 170), ('2026-2027', 2, 340), ('2026-2027', 3, 510), ('2026-2027', 4, 660);

alter table public.bareme_cotisation enable row level security;
create policy bareme_select on public.bareme_cotisation for select to authenticated using (true);
create policy bareme_write on public.bareme_cotisation for all to authenticated
  using ((select is_admin()) and (select can_write())) with check ((select is_admin()) and (select can_write()));

drop function public.calculer_cotisations(text);
drop table public.tarifs;

-- Montant dû d'une famille = barème selon le nombre d'enfants ACTIFS (la remise éventuelle est conservée)
create or replace function public.recalculer_cotisation(p_family uuid, p_annee text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_annee text := coalesce(p_annee, (select annee_courante from parametres where id = 1));
  n int;
  m numeric;
begin
  if p_family is null then return; end if;
  select count(*) into n from students where family_id = p_family and statut = 'ACTIF';
  if n = 0 then
    m := 0;
  else
    select montant into m from bareme_cotisation
    where annee_scolaire = v_annee and nb_enfants <= n order by nb_enfants desc limit 1;
    if m is null then return; end if;          -- pas de barème défini pour cette année
  end if;
  insert into cotisations (family_id, annee_scolaire, montant_du) values (p_family, v_annee, m)
  on conflict (family_id, annee_scolaire) do update set montant_du = excluded.montant_du;
end $$;

create or replace function public.calculer_cotisations(p_annee text) returns integer
language plpgsql security definer set search_path = public as $$
declare f record; n int := 0;
begin
  if not is_staff() or is_impersonating() then raise exception 'Accès refusé.'; end if;
  for f in select id from families loop
    perform recalculer_cotisation(f.id, p_annee);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Recalcul automatique à chaque ajout / radiation / changement de famille d'un élève
create or replace function public.trg_students_cotisation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then perform recalculer_cotisation(new.family_id); end if;
  if tg_op in ('DELETE', 'UPDATE') and (tg_op = 'DELETE' or old.family_id is distinct from new.family_id) then
    perform recalculer_cotisation(old.family_id);
  end if;
  return null;
end $$;

create trigger students_cotisation after insert or delete or update of family_id, statut on public.students
  for each row execute function public.trg_students_cotisation();

-- Changement du barème → recalcul de toutes les familles de l'année concernée
create or replace function public.trg_bareme_recalcul() returns trigger
language plpgsql security definer set search_path = public as $$
declare f record;
begin
  for f in select id from families loop perform recalculer_cotisation(f.id); end loop;
  return null;
end $$;

create trigger bareme_recalcul after insert or update or delete on public.bareme_cotisation
  for each statement execute function public.trg_bareme_recalcul();

-- Cotisations des familles déjà présentes
do $$ declare f record; begin for f in select id from public.families loop perform public.recalculer_cotisation(f.id); end loop; end $$;

-- ---------- Code famille (clé de l'import Excel, ré-import sans doublon) ----------
alter table public.families add column code_famille text unique;

-- ---------- Import en une transaction (familles, classes, élèves, inscriptions) ----------
-- Les comptes de connexion sont créés ensuite par la fonction Edge « creer-compte ».
create or replace function public.importer_donnees(p jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_annee text := (select annee_courante from parametres where id = 1);
  f jsonb; c jsonb; e jsonb;
  v_id uuid; v_class uuid; v_student uuid; v_teacher uuid;
  codes jsonb := '{}'::jsonb;
  nf int := 0; nc int := 0; ne int := 0; nm int := 0; ni int := 0;
  avert text[] := '{}';
begin
  if not is_admin() or is_impersonating() then raise exception 'Accès refusé.'; end if;

  for f in select * from jsonb_array_elements(coalesce(p -> 'familles', '[]'::jsonb)) loop
    insert into families (code_famille, nom_famille, adresse_postale, email_principal,
                          resp1_nom, resp1_prenom, resp1_lien, resp1_tel,
                          resp2_nom, resp2_prenom, resp2_lien, resp2_tel)
    values (f ->> 'code', upper(f ->> 'nom_famille'), nullif(f ->> 'adresse', ''), nullif(lower(f ->> 'email'), ''),
            upper(coalesce(nullif(f ->> 'resp1_nom', ''), f ->> 'nom_famille')), f ->> 'resp1_prenom',
            coalesce(nullif(f ->> 'resp1_lien', ''), 'PERE')::lien_parente, f ->> 'resp1_tel',
            nullif(upper(f ->> 'resp2_nom'), ''), nullif(f ->> 'resp2_prenom', ''),
            nullif(f ->> 'resp2_lien', '')::lien_parente, nullif(f ->> 'resp2_tel', ''))
    on conflict (code_famille) do update set
      nom_famille = excluded.nom_famille, adresse_postale = excluded.adresse_postale, email_principal = excluded.email_principal,
      resp1_nom = excluded.resp1_nom, resp1_prenom = excluded.resp1_prenom, resp1_lien = excluded.resp1_lien, resp1_tel = excluded.resp1_tel,
      resp2_nom = excluded.resp2_nom, resp2_prenom = excluded.resp2_prenom, resp2_lien = excluded.resp2_lien, resp2_tel = excluded.resp2_tel
    returning id into v_id;
    codes := codes || jsonb_build_object(f ->> 'code', v_id);
    nf := nf + 1;
  end loop;

  for c in select * from jsonb_array_elements(coalesce(p -> 'classes', '[]'::jsonb)) loop
    v_teacher := null;
    if nullif(c ->> 'prof_email', '') is not null then
      select id into v_teacher from profiles where lower(email) = lower(c ->> 'prof_email') and role = 'professeur';
      if v_teacher is null then
        avert := avert || format('Classe « %s » : professeur %s introuvable (classe créée sans professeur).', c ->> 'nom', c ->> 'prof_email');
      end if;
    end if;
    insert into classes (nom_classe, annee_scolaire, teacher_id, jour_semaine, heure_debut, heure_fin, creneau_defaut)
    values (c ->> 'nom', v_annee, v_teacher, (nullif(c ->> 'jour', ''))::smallint,
            nullif(c ->> 'debut', '')::time, nullif(c ->> 'fin', '')::time, nullif(c ->> 'creneau', ''))
    on conflict (nom_classe, annee_scolaire) do update set
      teacher_id = coalesce(excluded.teacher_id, classes.teacher_id),
      jour_semaine = coalesce(excluded.jour_semaine, classes.jour_semaine),
      heure_debut = coalesce(excluded.heure_debut, classes.heure_debut),
      heure_fin = coalesce(excluded.heure_fin, classes.heure_fin),
      creneau_defaut = coalesce(excluded.creneau_defaut, classes.creneau_defaut);
    nc := nc + 1;
  end loop;

  for e in select * from jsonb_array_elements(coalesce(p -> 'eleves', '[]'::jsonb)) loop
    v_id := nullif(codes ->> (e ->> 'code_famille'), '')::uuid;
    if v_id is null then select id into v_id from families where code_famille = e ->> 'code_famille'; end if;
    if v_id is null then
      avert := avert || format('Élève %s : code famille « %s » inconnu (ignoré).', e ->> 'prenom', e ->> 'code_famille');
      continue;
    end if;
    select id into v_student from students where family_id = v_id and lower(prenom) = lower(e ->> 'prenom');
    if v_student is null then
      insert into students (family_id, nom, prenom, date_naissance, genre)
      values (v_id, upper(coalesce(nullif(e ->> 'nom', ''), (select nom_famille from families where id = v_id))), e ->> 'prenom',
              nullif(e ->> 'date_naissance', '')::date, nullif(e ->> 'genre', ''))
      returning id into v_student;
      ne := ne + 1;
    else
      update students set date_naissance = coalesce(nullif(e ->> 'date_naissance', '')::date, date_naissance),
                          genre = coalesce(nullif(e ->> 'genre', ''), genre), statut = 'ACTIF'
      where id = v_student;
      nm := nm + 1;
    end if;
    if nullif(e ->> 'classe', '') is not null then
      select id into v_class from classes where lower(nom_classe) = lower(e ->> 'classe') and annee_scolaire = v_annee;
      if v_class is null then
        avert := avert || format('Élève %s : classe « %s » inconnue (non inscrit).', e ->> 'prenom', e ->> 'classe');
      else
        insert into class_students (class_id, student_id) values (v_class, v_student) on conflict do nothing;
        ni := ni + 1;
      end if;
    end if;
  end loop;

  insert into audit_log (acteur_id, action, details)
  values (auth.uid(), 'IMPORT_EXCEL', jsonb_build_object('familles', nf, 'classes', nc, 'eleves_crees', ne, 'eleves_maj', nm));

  return json_build_object('codes', codes, 'familles', nf, 'classes', nc, 'eleves_crees', ne, 'eleves_mis_a_jour', nm,
                           'inscriptions', ni, 'avertissements', to_json(avert));
end $$;

revoke execute on function public.importer_donnees(jsonb), public.recalculer_cotisation(uuid, text), public.calculer_cotisations(text) from public, anon;
grant execute on function public.importer_donnees(jsonb), public.calculer_cotisations(text) to authenticated;
