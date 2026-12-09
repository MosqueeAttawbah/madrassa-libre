-- =============================================================================
-- Madrassa — 15 : le professeur corrige la fiche élève (soumis à validation)
--   * orthographe du prénom / nom de l'élève ;
--   * parents / responsables : correction ou ajout (père, mère, tuteur, autre) via le bouton « + ».
-- Une seule demande « student / MODIFICATION » porte l'élève et sa famille ({ nom, prenom, famille: {...} }) :
-- le validateur voit l'avant / après de l'ensemble.
-- =============================================================================

-- ---------- Instantané « avant » : l'élève et les responsables de sa famille ---
create or replace function public.trg_pending_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.auteur_id     := coalesce(auth.uid(), new.auteur_id);
  new.role_auteur   := coalesce(real_role(), new.role_auteur);
  new.statut        := 'EN_ATTENTE';
  new.date_demande  := now();
  new.date_decision := null;
  new.admin_id      := null;
  new.motif_rejet   := null;

  if new.record_id is not null then
    new.donnees_avant := case new.table_cible::text
      when 'family' then
        (select to_jsonb(f) - 'created_at' - 'updated_at' from families f where f.id = new.record_id)
      when 'student' then
        (select to_jsonb(s) - 'created_at' - 'updated_at' || jsonb_build_object('eleve', s.prenom || ' ' || s.nom,
           'famille', (select jsonb_build_object('nom_famille', f.nom_famille,
                         'resp1_prenom', f.resp1_prenom, 'resp1_nom', f.resp1_nom, 'resp1_lien', f.resp1_lien, 'resp1_tel', f.resp1_tel,
                         'resp2_prenom', f.resp2_prenom, 'resp2_nom', f.resp2_nom, 'resp2_lien', f.resp2_lien, 'resp2_tel', f.resp2_tel)
                       from families f where f.id = s.family_id))
         from students s where s.id = new.record_id)
      when 'class_student' then
        (select jsonb_build_object('eleve', s.prenom || ' ' || s.nom, 'family_id', s.family_id)
         from students s where s.id = new.record_id)
      when 'class' then
        (select jsonb_build_object('nom_classe', c.nom_classe, 'effectif', (select count(*) from class_students where class_id = c.id))
         from classes c where c.id = new.record_id)
    end;
  end if;
  return new;
end $$;

-- ---------- Application : responsables d'une famille existante -----------------
create or replace function public.appliquer_demande(r public.pending_changes) returns void
language plpgsql security definer set search_path = public as $$
declare
  d         jsonb := r.donnees_proposees;
  v_family  uuid;
  v_student uuid;
  v_infos   text;
  v_annee   text;
  v_nom     text;
  v_autre   uuid;
  v_ancien  text;
begin
  if pg_trigger_depth() < 1 then
    raise exception 'Appel direct interdit.';
  end if;

  if r.table_cible = 'family' and r.action = 'MODIFICATION' then
    update families f set
      adresse_postale = case when d ? 'adresse_postale' then nullif(d ->> 'adresse_postale', '') else f.adresse_postale end,
      email_principal = case when d ? 'email_principal' then nullif(d ->> 'email_principal', '') else f.email_principal end,
      resp1_tel       = case when d ? 'resp1_tel'       then nullif(d ->> 'resp1_tel', '')       else f.resp1_tel end,
      resp2_nom       = case when d ? 'resp2_nom'       then nullif(d ->> 'resp2_nom', '')       else f.resp2_nom end,
      resp2_prenom    = case when d ? 'resp2_prenom'    then nullif(d ->> 'resp2_prenom', '')    else f.resp2_prenom end,
      resp2_lien      = case when d ? 'resp2_lien'      then nullif(d ->> 'resp2_lien', '')::lien_parente else f.resp2_lien end,
      resp2_tel       = case when d ? 'resp2_tel'       then nullif(d ->> 'resp2_tel', '')       else f.resp2_tel end
    where f.id = r.record_id;
    if not found then raise exception 'Famille introuvable.'; end if;

  elsif r.table_cible = 'student' and r.action = 'CREATION' then
    v_family := nullif(d ->> 'family_id', '')::uuid;
    if v_family is null and nullif(trim(d #>> '{famille,resp1_tel}'), '') is not null then
      insert into families (nom_famille, resp1_nom, resp1_prenom, resp1_lien, resp1_tel)
      values (upper(coalesce(nullif(d #>> '{famille,nom_famille}', ''), d ->> 'nom')),
              upper(coalesce(nullif(d #>> '{famille,resp1_nom}', ''), d #>> '{famille,nom_famille}', d ->> 'nom')),
              coalesce(d #>> '{famille,resp1_prenom}', ''),
              coalesce(nullif(d #>> '{famille,resp1_lien}', ''), 'AUTRE')::lien_parente,
              d #>> '{famille,resp1_tel}')
      returning id into v_family;
    end if;
    if v_family is null then
      v_infos := nullif(concat_ws(' · ',
        nullif(trim(concat_ws(' ', d #>> '{famille,resp1_prenom}', d #>> '{famille,resp1_nom}')), ''),
        case d #>> '{famille,resp1_lien}' when 'PERE' then 'père' when 'MERE' then 'mère' when 'TUTEUR' then 'tuteur' end,
        nullif(r.commentaire_auteur, '')), '');
      insert into students (family_id, nom, prenom, date_naissance, genre, infos_famille)
      values (null, upper(d ->> 'nom'), d ->> 'prenom', nullif(d ->> 'date_naissance', '')::date, nullif(d ->> 'genre', ''),
              coalesce('Signalé par le professeur : ' || v_infos, 'Aucune information sur la famille.'))
      returning id into v_student;
    else
      select id into v_student from students where family_id = v_family and sans_accents(prenom) = sans_accents(d ->> 'prenom');
      if v_student is null then
        insert into students (family_id, nom, prenom, date_naissance, genre)
        values (v_family, upper(d ->> 'nom'), d ->> 'prenom', nullif(d ->> 'date_naissance', '')::date, nullif(d ->> 'genre', ''))
        returning id into v_student;
      else
        update students set statut = 'ACTIF' where id = v_student;
      end if;
    end if;
    if nullif(d ->> 'class_id', '') is not null then
      insert into class_students (class_id, student_id) values ((d ->> 'class_id')::uuid, v_student) on conflict do nothing;
    end if;

  elsif r.table_cible = 'student' and r.action = 'MODIFICATION' then
    if (d ? 'nom' and coalesce(trim(d ->> 'nom'), '') = '') or (d ? 'prenom' and coalesce(trim(d ->> 'prenom'), '') = '') then
      raise exception 'Le prénom et le nom de l''élève ne peuvent pas être vides.';
    end if;
    update students s set
      nom            = case when d ? 'nom'            then upper(trim(d ->> 'nom'))                 else s.nom end,
      prenom         = case when d ? 'prenom'         then trim(d ->> 'prenom')                     else s.prenom end,
      date_naissance = case when d ? 'date_naissance' then nullif(d ->> 'date_naissance', '')::date else s.date_naissance end,
      genre          = case when d ? 'genre'          then nullif(d ->> 'genre', '')                else s.genre end
    where s.id = r.record_id
    returning family_id into v_family;
    if not found then raise exception 'Élève introuvable.'; end if;
    if d ? 'famille' then
      if v_family is not null and nullif(d ->> 'family_id', '') is null then
        -- Famille connue : correction / ajout des responsables (seuls les champs envoyés changent)
        update families f set
          resp1_prenom = case when d -> 'famille' ? 'resp1_prenom' then coalesce(nullif(trim(d #>> '{famille,resp1_prenom}'), ''), f.resp1_prenom) else f.resp1_prenom end,
          resp1_nom    = case when d -> 'famille' ? 'resp1_nom'    then coalesce(nullif(upper(trim(d #>> '{famille,resp1_nom}')), ''), f.resp1_nom) else f.resp1_nom end,
          resp1_lien   = case when d -> 'famille' ? 'resp1_lien'   then coalesce(nullif(d #>> '{famille,resp1_lien}', '')::lien_parente, f.resp1_lien) else f.resp1_lien end,
          resp1_tel    = case when d -> 'famille' ? 'resp1_tel'    then coalesce(nullif(trim(d #>> '{famille,resp1_tel}'), ''), f.resp1_tel) else f.resp1_tel end,
          resp2_prenom = case when d -> 'famille' ? 'resp2_prenom' then coalesce(nullif(trim(d #>> '{famille,resp2_prenom}'), ''), f.resp2_prenom) else f.resp2_prenom end,
          resp2_nom    = case when d -> 'famille' ? 'resp2_nom'    then coalesce(nullif(upper(trim(d #>> '{famille,resp2_nom}')), ''), f.resp2_nom) else f.resp2_nom end,
          resp2_lien   = case when d -> 'famille' ? 'resp2_lien'   then coalesce(nullif(d #>> '{famille,resp2_lien}', '')::lien_parente, f.resp2_lien) else f.resp2_lien end,
          resp2_tel    = case when d -> 'famille' ? 'resp2_tel'    then coalesce(nullif(trim(d #>> '{famille,resp2_tel}'), ''), f.resp2_tel) else f.resp2_tel end
        where f.id = v_family;
      else
        -- Élève sans fiche famille : le professeur a obtenu les coordonnées des parents
        v_family := coalesce(nullif(d ->> 'family_id', '')::uuid, v_family);
        if v_family is null then
          insert into families (nom_famille, resp1_nom, resp1_prenom, resp1_lien, resp1_tel, resp2_nom, resp2_prenom, resp2_lien, resp2_tel)
          select upper(coalesce(nullif(d #>> '{famille,resp1_nom}', ''), s.nom)),
                 upper(coalesce(nullif(d #>> '{famille,resp1_nom}', ''), s.nom)),
                 coalesce(d #>> '{famille,resp1_prenom}', ''),
                 coalesce(nullif(d #>> '{famille,resp1_lien}', ''), 'AUTRE')::lien_parente,
                 nullif(d #>> '{famille,resp1_tel}', ''),
                 nullif(upper(d #>> '{famille,resp2_nom}'), ''), nullif(d #>> '{famille,resp2_prenom}', ''),
                 nullif(d #>> '{famille,resp2_lien}', '')::lien_parente, nullif(d #>> '{famille,resp2_tel}', '')
          from students s where s.id = r.record_id
          returning id into v_family;
        end if;
        update students set family_id = v_family, infos_famille = null where id = r.record_id;
      end if;
    end if;

  elsif r.table_cible = 'student' and r.action = 'SUPPRESSION' then
    update students set statut = 'ARCHIVE' where id = r.record_id;
    if not found then raise exception 'Élève introuvable.'; end if;

  elsif r.table_cible = 'class_student' and r.action = 'CREATION' then
    insert into class_students (class_id, student_id) values ((d ->> 'class_id')::uuid, r.record_id) on conflict do nothing;

  elsif r.table_cible = 'class_student' and r.action = 'SUPPRESSION' then
    delete from class_students where class_id = (d ->> 'class_id')::uuid and student_id = r.record_id;

  elsif r.table_cible = 'class_student' and r.action = 'TRANSFERT_CLASSE' then
    if nullif(d ->> 'to_class_id', '') is null then raise exception 'Classe de destination manquante.'; end if;
    delete from class_students where class_id = (d ->> 'class_id')::uuid and student_id = r.record_id;
    insert into class_students (class_id, student_id) values ((d ->> 'to_class_id')::uuid, r.record_id) on conflict do nothing;

  elsif r.table_cible::text = 'class' and r.action = 'MODIFICATION' then
    -- « La liste de la 1A correspond en fait à la 2B » : renommage ; si la 2B existe, les deux noms sont échangés
    v_nom := trim(d ->> 'nom_classe');
    if coalesce(v_nom, '') = '' or length(v_nom) > 40 then raise exception 'Nom de classe invalide.'; end if;
    select annee_scolaire, nom_classe into v_annee, v_ancien from classes where id = r.record_id;
    if v_annee is null then raise exception 'Classe introuvable.'; end if;
    select id into v_autre from classes
     where annee_scolaire = v_annee and id <> r.record_id and sans_accents(nom_classe) = sans_accents(v_nom);
    if v_autre is not null then
      update classes set nom_classe = '~' || v_ancien || '~' where id = r.record_id;
      update classes set nom_classe = v_ancien where id = v_autre;
    end if;
    update classes set nom_classe = v_nom where id = r.record_id;

  else
    raise exception 'Combinaison non gérée : % / %', r.table_cible, r.action;
  end if;
end $$;
