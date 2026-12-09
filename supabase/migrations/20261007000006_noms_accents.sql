-- =============================================================================
-- Madrassa — 6 : accents et noms multiples
--   - sans_accents() : « Inès » = « Ines » pour tous les rapprochements faits par la base (import)
--   - un élève importé sans nom prend le nom du responsable 1 (et non le « nom du foyer »,
--     qui peut être « BENALI / DIALLO » quand les parents ont des noms différents)
--   - family_balance expose aussi le nom du responsable 2 et le code famille (recherche, homonymes)
-- =============================================================================

-- Même normalisation que src/lib/search.ts : minuscules, sans accents, ponctuation → espace
create or replace function public.sans_accents(t text) returns text
language sql immutable parallel safe set search_path = public as $$
  select btrim(regexp_replace(
           translate(
             replace(replace(lower(coalesce(t, '')), 'œ', 'oe'), 'æ', 'ae'),
             'àáâãäåāçćčèéêëēėęìíîïīñńòóôõöøōùúûüūýÿžźżšśłğ''’-./_,()',
             'aaaaaaaccceeeeeeeiiiiinnooooooouuuuuyyzzzsslg           '),
           '\s+', ' ', 'g'))
$$;

-- Vue financière : ajout (en fin de liste) du nom du responsable 2 et du code famille
create or replace view public.family_balance with (security_invoker = true) as
with p as (select annee_courante from public.parametres where id = 1)
select
  f.id                                                    as family_id,
  f.nom_famille,
  f.resp1_prenom,
  f.resp1_nom,
  f.resp1_tel,
  f.resp2_prenom,
  f.resp2_tel,
  f.email_principal,
  p.annee_courante                                        as annee_scolaire,
  coalesce(c.montant_du - c.remise, 0)                    as total_du,
  coalesce(r.total, 0)                                    as total_regle,
  coalesce(c.montant_du - c.remise, 0) - coalesce(r.total, 0) as solde,
  r.dernier_paiement,
  (select count(*) from public.students s where s.family_id = f.id and s.statut = 'ACTIF') as nb_eleves,
  f.resp2_nom,
  f.code_famille
from public.families f
cross join p
left join public.cotisations c on c.family_id = f.id and c.annee_scolaire = p.annee_courante
left join lateral (
  select sum(pa.montant) as total, max(pa.date_paiement) as dernier_paiement
  from public.payments pa
  where pa.family_id = f.id and pa.annee_scolaire = p.annee_courante and not pa.annule
) r on true;

-- Import : rapprochements sans accents (élèves, classes) et nom par défaut = responsable 1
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
    -- « coran niveau 1 » retrouve « Coran Niveau 1 » : pas de classe en double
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
    v_id := nullif(codes ->> (e ->> 'code_famille'), '')::uuid;
    if v_id is null then select id into v_id from families where code_famille = e ->> 'code_famille'; end if;
    if v_id is null then
      avert := avert || format('Élève %s : code famille « %s » inconnu (ignoré).', e ->> 'prenom', e ->> 'code_famille');
      continue;
    end if;
    -- « Ines » retrouve « Inès » dans la même famille : pas d'élève en double
    select id into v_student from students where family_id = v_id and sans_accents(prenom) = sans_accents(e ->> 'prenom');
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

  insert into audit_log (acteur_id, action, details)
  values (auth.uid(), 'IMPORT_EXCEL', jsonb_build_object('familles', nf, 'classes', nc, 'eleves_crees', ne, 'eleves_maj', nm));

  return json_build_object('codes', codes, 'familles', nf, 'classes', nc, 'eleves_crees', ne, 'eleves_mis_a_jour', nm,
                           'inscriptions', ni, 'avertissements', to_json(avert));
end $$;

-- Ajout d'élève demandé par un professeur : le responsable peut porter un autre nom que l'enfant
create or replace function public.appliquer_demande(r public.pending_changes) returns void
language plpgsql security definer set search_path = public as $$
declare
  d         jsonb := r.donnees_proposees;
  v_family  uuid;
  v_student uuid;
begin
  if r.table_cible = 'family' and r.action = 'MODIFICATION' then
    update families f set
      adresse_postale = case when d ? 'adresse_postale' then nullif(d ->> 'adresse_postale', '') else f.adresse_postale end,
      email_principal = case when d ? 'email_principal' then nullif(d ->> 'email_principal', '') else f.email_principal end,
      resp1_tel       = case when d ? 'resp1_tel'       then d ->> 'resp1_tel'                   else f.resp1_tel end,
      resp2_nom       = case when d ? 'resp2_nom'       then nullif(d ->> 'resp2_nom', '')       else f.resp2_nom end,
      resp2_prenom    = case when d ? 'resp2_prenom'    then nullif(d ->> 'resp2_prenom', '')    else f.resp2_prenom end,
      resp2_lien      = case when d ? 'resp2_lien'      then nullif(d ->> 'resp2_lien', '')::lien_parente else f.resp2_lien end,
      resp2_tel       = case when d ? 'resp2_tel'       then nullif(d ->> 'resp2_tel', '')       else f.resp2_tel end
    where f.id = r.record_id;
    if not found then raise exception 'Famille introuvable.'; end if;

  elsif r.table_cible = 'student' and r.action = 'CREATION' then
    v_family := nullif(d ->> 'family_id', '')::uuid;
    if v_family is null then
      if not d ? 'famille' then
        raise exception 'Demande incomplète : famille non précisée.';
      end if;
      insert into families (nom_famille, resp1_nom, resp1_prenom, resp1_lien, resp1_tel, email_principal, adresse_postale)
      values (upper(d #>> '{famille,nom_famille}'),
              upper(coalesce(nullif(d #>> '{famille,resp1_nom}', ''), d #>> '{famille,nom_famille}')),
              coalesce(d #>> '{famille,resp1_prenom}', ''),
              coalesce(nullif(d #>> '{famille,resp1_lien}', ''), 'TUTEUR')::lien_parente,
              d #>> '{famille,resp1_tel}',
              nullif(d #>> '{famille,email_principal}', ''),
              nullif(d #>> '{famille,adresse_postale}', ''))
      returning id into v_family;
    end if;
    -- Rattachement à une famille existante : un élève du même prénom (sans accents) n'est pas recréé
    select id into v_student from students where family_id = v_family and sans_accents(prenom) = sans_accents(d ->> 'prenom');
    if v_student is null then
      insert into students (family_id, nom, prenom, date_naissance, genre)
      values (v_family, upper(d ->> 'nom'), d ->> 'prenom',
              nullif(d ->> 'date_naissance', '')::date, nullif(d ->> 'genre', ''))
      returning id into v_student;
    else
      update students set statut = 'ACTIF' where id = v_student;
    end if;
    if nullif(d ->> 'class_id', '') is not null then
      insert into class_students (class_id, student_id) values ((d ->> 'class_id')::uuid, v_student) on conflict do nothing;
    end if;

  elsif r.table_cible = 'student' and r.action = 'MODIFICATION' then
    update students s set
      nom            = case when d ? 'nom'            then d ->> 'nom'                              else s.nom end,
      prenom         = case when d ? 'prenom'         then d ->> 'prenom'                           else s.prenom end,
      date_naissance = case when d ? 'date_naissance' then nullif(d ->> 'date_naissance', '')::date else s.date_naissance end,
      genre          = case when d ? 'genre'          then nullif(d ->> 'genre', '')                else s.genre end
    where s.id = r.record_id;
    if not found then raise exception 'Élève introuvable.'; end if;

  elsif r.table_cible = 'student' and r.action = 'SUPPRESSION' then
    update students set statut = 'ARCHIVE' where id = r.record_id;
    if not found then raise exception 'Élève introuvable.'; end if;

  elsif r.table_cible = 'class_student' and r.action = 'CREATION' then
    insert into class_students (class_id, student_id)
    values ((d ->> 'class_id')::uuid, r.record_id) on conflict do nothing;

  elsif r.table_cible = 'class_student' and r.action = 'SUPPRESSION' then
    delete from class_students where class_id = (d ->> 'class_id')::uuid and student_id = r.record_id;

  elsif r.table_cible = 'class_student' and r.action = 'TRANSFERT_CLASSE' then
    if nullif(d ->> 'to_class_id', '') is null then
      raise exception 'Classe de destination manquante.';
    end if;
    delete from class_students where class_id = (d ->> 'class_id')::uuid and student_id = r.record_id;
    insert into class_students (class_id, student_id)
    values ((d ->> 'to_class_id')::uuid, r.record_id) on conflict do nothing;

  else
    raise exception 'Combinaison non gérée : % / %', r.table_cible, r.action;
  end if;
end $$;

revoke execute on function public.importer_donnees(jsonb) from public, anon;
grant execute on function public.importer_donnees(jsonb) to authenticated;
grant execute on function public.sans_accents(text) to authenticated;
