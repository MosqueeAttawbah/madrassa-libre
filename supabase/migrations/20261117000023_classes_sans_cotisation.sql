-- =============================================================================
-- Madrassa — 23 : classes non soumises à cotisation (ex. FASL ASSAABI' 10A/10B)
-- Un élève inscrit cette année dans une classe « sans cotisation » n'est pas
-- compté dans le barème de sa famille (ré-exécutable sans risque).
-- =============================================================================

alter table public.classes add column if not exists exempte_cotisation boolean not null default false;
comment on column public.classes.exempte_cotisation is 'Élèves de cette classe non comptés dans la cotisation familiale';

-- Montant dû = barème selon le nombre d'enfants ACTIFS hors classes sans cotisation
create or replace function public.recalculer_cotisation(p_family uuid, p_annee text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_annee text := coalesce(p_annee, (select annee_courante from parametres where id = 1));
  n int;
  m numeric;
begin
  if p_family is null then return; end if;
  select count(*) into n from students s
  where s.family_id = p_family and s.statut = 'ACTIF'
    and not exists (select 1 from class_students cs join classes c on c.id = cs.class_id
                    where cs.student_id = s.id and c.annee_scolaire = v_annee and c.exempte_cotisation);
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

-- Inscription / désinscription d'un élève → recalcul de sa famille
create or replace function public.trg_class_students_cotisation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform recalculer_cotisation((select family_id from students where id = new.student_id));
  else
    perform recalculer_cotisation((select family_id from students where id = old.student_id));
  end if;
  return null;
end $$;

drop trigger if exists class_students_cotisation on public.class_students;
create trigger class_students_cotisation after insert or delete on public.class_students
  for each row execute function public.trg_class_students_cotisation();

-- Classe passée « sans cotisation » (ou l'inverse) → recalcul des familles de ses élèves
create or replace function public.trg_classes_exemption() returns trigger
language plpgsql security definer set search_path = public as $$
declare f record;
begin
  for f in select distinct s.family_id from class_students cs join students s on s.id = cs.student_id
           where cs.class_id = new.id and s.family_id is not null loop
    perform recalculer_cotisation(f.family_id);
  end loop;
  return null;
end $$;

drop trigger if exists classes_exemption on public.classes;
create trigger classes_exemption after update of exempte_cotisation on public.classes
  for each row when (old.exempte_cotisation is distinct from new.exempte_cotisation)
  execute function public.trg_classes_exemption();

revoke execute on function public.trg_class_students_cotisation(), public.trg_classes_exemption() from public, anon, authenticated;

-- Import Excel : colonne « Sans cotisation (Oui/Non) » de la feuille Classes

create or replace function public.importer_donnees(p jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare
  v_annee text := (select annee_courante from parametres where id = 1);
  f jsonb; c jsonb; e jsonb; pa jsonb;
  v_id uuid; v_class uuid; v_student uuid; v_teacher uuid;
  codes jsonb := '{}'::jsonb;
  nf int := 0; nc int := 0; ne int := 0; nm int := 0; ni int := 0; np int := 0; npd int := 0;
  avert text[] := '{}';
begin
  if not is_admin() or is_impersonating() then raise exception 'Accès refusé.'; end if;
  perform set_config('madrassa.import', 'on', true);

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
    select id into v_class from classes where annee_scolaire = v_annee and sans_accents(nom_classe) = sans_accents(c ->> 'nom');
    if v_class is null then
      insert into classes (nom_classe, annee_scolaire, teacher_id, jour_semaine, heure_debut, heure_fin, creneau_defaut)
      values (c ->> 'nom', v_annee, v_teacher, (nullif(c ->> 'jour', ''))::smallint,
              nullif(c ->> 'debut', '')::time, nullif(c ->> 'fin', '')::time, nullif(c ->> 'creneau', ''))
      returning id into v_class;
    else
      update classes set
        teacher_id = coalesce(v_teacher, teacher_id),
        jour_semaine = coalesce((nullif(c ->> 'jour', ''))::smallint, jour_semaine),
        heure_debut = coalesce(nullif(c ->> 'debut', '')::time, heure_debut),
        heure_fin = coalesce(nullif(c ->> 'fin', '')::time, heure_fin)
      where id = v_class;
    end if;
    if nullif(c ->> 'sans_cotisation', '') is not null then
      update classes set exempte_cotisation = (c ->> 'sans_cotisation')::boolean where id = v_class;
    end if;
    nc := nc + 1;
  end loop;

  for e in select * from jsonb_array_elements(coalesce(p -> 'eleves', '[]'::jsonb)) loop
    if nullif(e ->> 'code_famille', '') is null then
      -- Élève sans fiche famille : coordonnées à compléter (signalé « ! » aux professeurs)
      if nullif(e ->> 'nom', '') is null then
        avert := avert || format('Élève %s : ni code famille ni nom (ignoré).', e ->> 'prenom');
        continue;
      end if;
      v_id := null;
      select id into v_student from students where family_id is null
        and sans_accents(nom) = sans_accents(e ->> 'nom') and sans_accents(prenom) = sans_accents(e ->> 'prenom');
    else
      v_id := nullif(codes ->> (e ->> 'code_famille'), '')::uuid;
      if v_id is null then select id into v_id from families where code_famille = e ->> 'code_famille'; end if;
      if v_id is null then
        avert := avert || format('Élève %s : code famille « %s » inconnu (ignoré).', e ->> 'prenom', e ->> 'code_famille');
        continue;
      end if;
      select id into v_student from students where family_id = v_id and sans_accents(prenom) = sans_accents(e ->> 'prenom');
    end if;
    if v_student is null then
      insert into students (family_id, nom, prenom, date_naissance, genre)
      values (v_id, upper(coalesce(nullif(e ->> 'nom', ''), (select resp1_nom from families where id = v_id))), e ->> 'prenom',
              nullif(e ->> 'date_naissance', '')::date, nullif(e ->> 'genre', ''))
      returning id into v_student;
      ne := ne + 1;
    else
      update students set nom = coalesce(nullif(upper(e ->> 'nom'), ''), nom),
                          date_naissance = coalesce(nullif(e ->> 'date_naissance', '')::date, date_naissance),
                          genre = coalesce(nullif(e ->> 'genre', ''), genre), statut = 'ACTIF'
      where id = v_student;
      nm := nm + 1;
    end if;
    if nullif(e ->> 'classe', '') is not null then
      select id into v_class from classes where annee_scolaire = v_annee and sans_accents(nom_classe) = sans_accents(e ->> 'classe');
      if v_class is null then
        avert := avert || format('Élève %s : classe « %s » inconnue (non inscrit).', e ->> 'prenom', e ->> 'classe');
      else
        insert into class_students (class_id, student_id) values (v_class, v_student) on conflict do nothing;
        ni := ni + 1;
      end if;
    end if;
  end loop;

  -- Paiements déjà reçus (historique de l'année en cours)
  for pa in select * from jsonb_array_elements(coalesce(p -> 'paiements', '[]'::jsonb)) loop
    v_id := nullif(codes ->> (pa ->> 'code_famille'), '')::uuid;
    if v_id is null then select id into v_id from families where code_famille = pa ->> 'code_famille'; end if;
    if v_id is null then
      avert := avert || format('Paiement de %s € : code famille « %s » inconnu (ignoré).', pa ->> 'montant', pa ->> 'code_famille');
      continue;
    end if;
    if exists (select 1 from payments where family_id = v_id and not annule and montant = (pa ->> 'montant')::numeric
               and mode_paiement = (pa ->> 'mode')::mode_paiement and date_paiement::date = (pa ->> 'date')::date) then
      npd := npd + 1;   -- déjà importé
      continue;
    end if;
    insert into payments (family_id, annee_scolaire, date_paiement, montant, mode_paiement, numero_cheque, encaisse_par_nom, commentaire)
    values (v_id, v_annee, ((pa ->> 'date')::date + time '12:00')::timestamptz, (pa ->> 'montant')::numeric, (pa ->> 'mode')::mode_paiement,
            nullif(pa ->> 'reference', ''), coalesce(nullif(pa ->> 'encaisse_par', ''), 'Import Excel'),
            coalesce(nullif(pa ->> 'note', ''), 'Paiement antérieur importé'));
    np := np + 1;
  end loop;

  perform set_config('madrassa.import', 'off', true);
  insert into audit_log (acteur_id, action, details)
  values (auth.uid(), 'IMPORT_EXCEL', jsonb_build_object('familles', nf, 'classes', nc, 'eleves_crees', ne, 'eleves_maj', nm, 'paiements', np));

  return json_build_object('codes', codes, 'familles', nf, 'classes', nc, 'eleves_crees', ne, 'eleves_mis_a_jour', nm,
                           'inscriptions', ni, 'paiements', np, 'paiements_deja_presents', npd, 'avertissements', to_json(avert));
end $$;
