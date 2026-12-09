-- =============================================================================
-- Madrassa — 17 : ajouter ou déplacer un élève directement depuis l'appel
--   * l'élève est dans une autre classe → il est déplacé ;
--   * l'élève n'existe pas → il est créé (sans fiche famille, à compléter) et inscrit ;
--   * dans tous les cas, la direction et le secrétariat sont prévenus avec le détail.
-- La liste de classe renvoie aussi la date de naissance et le genre (noms en rose / bleu).
-- =============================================================================

-- ---------- Liste de classe : date de naissance et genre -------------------------
drop function public.roster_classe(uuid);
create function public.roster_classe(p_class uuid)
returns table (id uuid, nom text, prenom text, date_naissance date, genre char(1), family jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.nom, s.prenom, s.date_naissance, s.genre,
         case when f.id is null then null else jsonb_build_object(
           'id', f.id, 'code_famille', f.code_famille, 'nom_famille', f.nom_famille,
           'adresse_postale', f.adresse_postale, 'email_principal', f.email_principal,
           'resp1_prenom', f.resp1_prenom, 'resp1_nom', f.resp1_nom, 'resp1_lien', f.resp1_lien, 'resp1_tel', f.resp1_tel,
           'resp2_prenom', f.resp2_prenom, 'resp2_nom', f.resp2_nom, 'resp2_lien', f.resp2_lien, 'resp2_tel', f.resp2_tel) end
  from class_students cs
  join students s on s.id = cs.student_id
  left join families f on f.id = s.family_id
  where cs.class_id = p_class and s.statut = 'ACTIF'
    and (teaches_class(p_class) or is_staff())
  order by s.nom, s.prenom
$$;
revoke execute on function public.roster_classe(uuid) from public, anon;
grant execute on function public.roster_classe(uuid) to authenticated;

-- ---------- Recherche d'un élève dans toute l'école (professeurs et personnel) ------
create or replace function public.rechercher_eleves(p_q text, p_annee text)
returns table (id uuid, prenom text, nom text, date_naissance date, genre char(1), classes text)
language sql stable security definer set search_path = public as $$
  select s.id, s.prenom, s.nom, s.date_naissance, s.genre,
         (select string_agg(c.nom_classe, ', ' order by c.nom_classe)
            from class_students cs join classes c on c.id = cs.class_id
           where cs.student_id = s.id and c.annee_scolaire = p_annee)
  from students s
  where (est_professeur() or is_staff()) and s.statut = 'ACTIF'
    and length(sans_accents(p_q)) >= 2
    -- chaque mot saisi doit figurer dans « prénom nom » (ordre libre, sans accents)
    and not exists (select 1 from regexp_split_to_table(sans_accents(p_q), ' ') w
                    where w <> '' and position(w in sans_accents(s.prenom || ' ' || s.nom)) = 0)
  order by s.nom, s.prenom
  limit 20
$$;
revoke execute on function public.rechercher_eleves(text, text) from public, anon;
grant execute on function public.rechercher_eleves(text, text) to authenticated;

-- ---------- Ajout / déplacement depuis l'appel ------------------------------------
create or replace function public.inscrire_eleve_appel(p_class uuid, p_student uuid, p_eleve jsonb default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_annee    text;
  v_classe   text;
  v_student  uuid := p_student;
  v_nom      text;
  v_auteur   text;
  v_anciennes text;
  v_action   text;
  v_titre    text;
  v_corps    text;
begin
  if not can_write() or not (est_professeur() or is_staff()) then raise exception 'Accès refusé.'; end if;
  select annee_scolaire, nom_classe into v_annee, v_classe from classes where id = p_class;
  if v_annee is null then raise exception 'Classe introuvable.'; end if;
  select trim(coalesce(prenom, '') || ' ' || nom) into v_auteur from profiles where id = auth.uid();

  if v_student is null then
    if coalesce(trim(p_eleve ->> 'prenom'), '') = '' or coalesce(trim(p_eleve ->> 'nom'), '') = '' then
      raise exception 'Le prénom et le nom de l''élève sont obligatoires.';
    end if;
    -- Même prénom et même nom déjà connus : on reprend l'élève existant (pas de doublon)
    select id into v_student from students
     where statut = 'ACTIF' and sans_accents(prenom) = sans_accents(p_eleve ->> 'prenom')
       and sans_accents(nom) = sans_accents(p_eleve ->> 'nom')
     limit 1;
    if v_student is null then
      insert into students (family_id, nom, prenom, date_naissance, genre, infos_famille)
      values (null, upper(trim(p_eleve ->> 'nom')), trim(p_eleve ->> 'prenom'),
              nullif(p_eleve ->> 'date_naissance', '')::date, nullif(p_eleve ->> 'genre', ''),
              format('Ajouté par %s pendant l''appel (%s) : coordonnées des parents à compléter.', v_auteur, v_classe))
      returning id into v_student;
      v_action := 'AJOUTE';
    end if;
  end if;

  select prenom || ' ' || nom into v_nom from students where id = v_student and statut = 'ACTIF';
  if v_nom is null then raise exception 'Élève introuvable.'; end if;
  if exists (select 1 from class_students where class_id = p_class and student_id = v_student) then
    return json_build_object('action', 'DEJA', 'student_id', v_student, 'eleve', v_nom);
  end if;

  -- Déplacement : l'élève quitte ses autres classes de l'année
  select string_agg(c.nom_classe, ', ' order by c.nom_classe) into v_anciennes
    from class_students cs join classes c on c.id = cs.class_id
   where cs.student_id = v_student and c.annee_scolaire = v_annee;
  delete from class_students cs using classes c
   where c.id = cs.class_id and cs.student_id = v_student and c.annee_scolaire = v_annee;
  insert into class_students (class_id, student_id) values (p_class, v_student);

  v_action := coalesce(v_action, case when v_anciennes is null then 'INSCRIT' else 'DEPLACE' end);
  v_titre := case v_action when 'AJOUTE' then 'Nouvel élève ajouté' when 'DEPLACE' then 'Élève déplacé' else 'Élève inscrit en classe' end;
  v_corps := case v_action
    when 'AJOUTE'  then format('%s a ajouté un nouvel élève, %s, en %s pendant l''appel. Fiche famille à compléter.', v_auteur, v_nom, v_classe)
    when 'DEPLACE' then format('%s a déplacé %s de %s vers %s pendant l''appel.', v_auteur, v_nom, v_anciennes, v_classe)
    else format('%s a inscrit %s (sans classe jusqu''ici) en %s pendant l''appel.', v_auteur, v_nom, v_classe) end;

  insert into notifications (profile_id, titre, corps, lien)
  select d.id, v_titre, v_corps, case when d.role = 'professeur' then '/classes/' || p_class else '/students' end
  from (select p.id, p.role from profiles p
         where p.id in (select destinataires_direction())
            or (p.actif and p.role = 'secretariat')) d
  where d.id <> auth.uid();

  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'ELEVE_' || v_action, 'students', v_student,
          jsonb_build_object('classe', v_classe, 'anciennes_classes', v_anciennes));

  return json_build_object('action', v_action, 'student_id', v_student, 'eleve', v_nom, 'anciennes', v_anciennes, 'classe', v_classe);
end $$;
revoke execute on function public.inscrire_eleve_appel(uuid, uuid, jsonb) from public, anon;
grant execute on function public.inscrire_eleve_appel(uuid, uuid, jsonb) to authenticated;
