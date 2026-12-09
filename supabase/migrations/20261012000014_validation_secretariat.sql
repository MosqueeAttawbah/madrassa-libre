-- =============================================================================
-- Migration 14 : les demandes des professeurs (fiches élèves, numéros des parents, classes…)
-- sont validées par la direction — notifiée à chaque demande — mais aussi par le secrétariat
-- et l'administrateur. Les demandes des familles restent réservées à l'administrateur.
-- Import : un élève sans code famille est créé sans fiche famille (coordonnées à compléter).
-- =============================================================================

create or replace function public.valide_demandes_profs() returns boolean
language sql stable security definer set search_path = public as $$
  select a_droits_direction() or coalesce(app_role() in ('admin', 'secretariat'), false)
$$;

drop policy pending_select on public.pending_changes;
create policy pending_select on public.pending_changes for select to authenticated
  using ((select is_admin()) or auteur_id = (select app_uid())
         or (role_auteur = 'professeur' and (select valide_demandes_profs())));

drop policy pending_update on public.pending_changes;
create policy pending_update on public.pending_changes for update to authenticated
  using ((select can_write()) and ((select is_admin()) or (role_auteur = 'professeur' and (select valide_demandes_profs()))));

create or replace function public.trg_pending_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.statut <> 'EN_ATTENTE' then
    raise exception 'Cette demande a déjà été traitée.';
  end if;
  if (new.table_cible, new.action, new.record_id, new.auteur_id, new.role_auteur, new.date_demande)
     is distinct from (old.table_cible, old.action, old.record_id, old.auteur_id, old.role_auteur, old.date_demande) then
    raise exception 'Une demande ne change pas de nature ni d''auteur.';
  end if;
  if new.statut is distinct from old.statut then
    if is_impersonating() or not (real_role() = 'admin' or (old.role_auteur = 'professeur' and valide_demandes_profs())) then
      raise exception 'Seuls l''administrateur, et pour les demandes des professeurs la direction et le secrétariat, peuvent statuer.';
    end if;
    new.date_decision := now();
    new.admin_id      := auth.uid();
    if new.statut = 'APPROUVE' then
      perform appliquer_demande(new);
    end if;
    insert into audit_log (acteur_id, action, cible, cible_id, details)
    values (auth.uid(), 'DEMANDE_' || new.statut::text, 'pending_changes', new.id,
            jsonb_build_object('table', new.table_cible, 'action', new.action, 'motif', new.motif_rejet));
  elsif new.donnees_proposees is distinct from old.donnees_proposees and real_role() <> 'admin' then
    -- La direction et le secrétariat peuvent seulement rattacher un nouvel élève à une famille existante avant de valider
    if (new.donnees_proposees - 'family_id') is distinct from (old.donnees_proposees - 'family_id') then
      raise exception 'Seul le rattachement à une famille peut être ajusté.';
    end if;
  end if;
  return new;
end $$;

-- ---------- Import : élèves sans fiche famille ----------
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
              nullif(c ->> 'debut', '')::time, nullif(c ->> 'fin', '')::time, nullif(c ->> 'creneau', ''));
    else
      update classes set
        teacher_id = coalesce(v_teacher, teacher_id),
        jour_semaine = coalesce((nullif(c ->> 'jour', ''))::smallint, jour_semaine),
        heure_debut = coalesce(nullif(c ->> 'debut', '')::time, heure_debut),
        heure_fin = coalesce(nullif(c ->> 'fin', '')::time, heure_fin)
      where id = v_class;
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

grant execute on function public.valide_demandes_profs() to authenticated;
