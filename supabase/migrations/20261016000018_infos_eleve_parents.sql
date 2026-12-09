-- =============================================================================
-- Madrassa — 18 : les parents vérifient la fiche de leurs enfants
--   * prénom, nom, date de naissance : les parents proposent une correction, validée par l'administrateur
--     (comme leurs coordonnées) ;
--   * « informations importantes » (allergie alimentaire, traitement, handicap…) : nouveau champ de la fiche
--     élève, renseigné directement par les parents, les professeurs et le personnel. La direction et le
--     secrétariat sont prévenus à chaque changement ; les professeurs le voient dans la liste de classe.
-- =============================================================================

alter table public.students add column infos_importantes text
  constraint infos_importantes_taille check (infos_importantes is null or length(infos_importantes) <= 500);

-- ---------- Demandes des familles : la fiche de leurs propres enfants -------------
drop policy pending_insert on public.pending_changes;
create policy pending_insert on public.pending_changes for insert to authenticated
  with check (
    (select can_write()) and auteur_id = auth.uid() and (
      ((select app_role()) = 'famille' and table_cible = 'family' and action = 'MODIFICATION'
        and record_id = (select my_family_id()))
      -- Une famille ne corrige que l'identité de ses enfants (jamais leur rattachement ni les responsables)
      or ((select app_role()) = 'famille' and table_cible = 'student' and action = 'MODIFICATION'
        and exists (select 1 from students s where s.id = record_id and s.family_id = (select my_family_id()))
        and (donnees_proposees - array['prenom', 'nom', 'date_naissance', 'genre']) = '{}'::jsonb)
      or ((select app_role()) = 'professeur' and (
           (table_cible = 'student' and action = 'CREATION' and teaches_class((donnees_proposees ->> 'class_id')::uuid))
        or (table_cible = 'class_student' and action in ('CREATION', 'SUPPRESSION', 'TRANSFERT_CLASSE')
            and teaches_class((donnees_proposees ->> 'class_id')::uuid))
        or (table_cible = 'student' and action = 'MODIFICATION' and teaches_student(record_id))
        or (table_cible = 'family' and action = 'MODIFICATION' and teaches_family(record_id))
        or (table_cible::text = 'class' and action = 'MODIFICATION' and teaches_class(record_id))))
      or (select is_staff())
    )
  );

-- ---------- Informations importantes : enregistrement direct + notification ------------
create or replace function public.maj_infos_importantes(p_student uuid, p_texte text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_texte  text := nullif(trim(p_texte), '');
  v_avant  text;
  v_nom    text;
  v_auteur text;
  v_qui    text;
begin
  if not can_write() then raise exception 'Accès refusé.'; end if;
  if not (is_staff() or teaches_student(p_student)
          or (app_role() = 'famille' and exists (select 1 from students where id = p_student and family_id = my_family_id()))) then
    raise exception 'Accès refusé.';
  end if;
  if length(v_texte) > 500 then raise exception 'Texte trop long (500 caractères au maximum).'; end if;

  select infos_importantes, prenom || ' ' || nom into v_avant, v_nom from students where id = p_student and statut = 'ACTIF';
  if v_nom is null then raise exception 'Élève introuvable.'; end if;
  if v_avant is not distinct from v_texte then return; end if;
  update students set infos_importantes = v_texte where id = p_student;

  select trim(coalesce(prenom, '') || ' ' || nom), role::text into v_auteur, v_qui from profiles where id = auth.uid();
  v_qui := case v_qui when 'famille' then 'Les parents (' || v_auteur || ')' else v_auteur end;
  insert into notifications (profile_id, titre, corps, lien)
  select d.id, 'Informations importantes · ' || v_nom,
         case when v_texte is null then format('%s : informations retirées.', v_qui)
              else format('%s : « %s »', v_qui, v_texte) end,
         case when d.role = 'professeur' then null else '/students' end
  from (select p.id, p.role from profiles p
         where p.id in (select destinataires_direction()) or (p.actif and p.role = 'secretariat')) d
  where d.id <> auth.uid();

  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'ELEVE_INFOS_IMPORTANTES', 'students', p_student, jsonb_build_object('avant', v_avant, 'apres', v_texte));
end $$;
revoke execute on function public.maj_infos_importantes(uuid, text) from public, anon;
grant execute on function public.maj_infos_importantes(uuid, text) to authenticated;

-- ---------- Liste de classe : les professeurs voient les informations importantes ---------
drop function public.roster_classe(uuid);
create function public.roster_classe(p_class uuid)
returns table (id uuid, nom text, prenom text, date_naissance date, genre char(1), infos_importantes text, family jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.nom, s.prenom, s.date_naissance, s.genre, s.infos_importantes,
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
