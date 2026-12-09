-- 28 (21/11/2026) — demandes de l'association :
--   1. code famille attribué automatiquement à la création (F001, F002…) ;
--   2. lien de parenté « Autre » précisé (frère, grand-mère…) ; n° de téléphone du domicile ;
--   3. « Infos manquantes » : les professeurs complètent directement ce qui est VIDE (date de naissance, fille/garçon) ;
--   4. incidents par élève (suivi sur l'année), visibles des professeurs et du personnel, jamais des familles ;
--   5. bulletins : appréciation par matière + appréciation générale, par trimestre ;
--   6. appel : un seul par demi-journée (en 1re heure) ; les professeurs suivants signalent seulement
--      « arrivé finalement » (noté absent) ou « parti plus tôt » (noté présent).

-- ---------- 1. Code famille automatique ----------------------------------------
create or replace function public.prochain_code_famille() returns text
language sql volatile security definer set search_path = public as $$
  select 'F' || lpad((coalesce(max(substring(code_famille from '^F(\d+)$')::int), 0) + 1)::text, 3, '0')
  from families where code_famille ~ '^F\d+$'
$$;
revoke execute on function public.prochain_code_famille() from public, anon, authenticated;

create or replace function public.trg_family_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if nullif(trim(coalesce(new.code_famille, '')), '') is null then
    perform pg_advisory_xact_lock(hashtext('families.code_famille'));
    new.code_famille := prochain_code_famille();
  else
    new.code_famille := upper(trim(new.code_famille));
  end if;
  return new;
end $$;
drop trigger if exists family_code_auto on public.families;
create trigger family_code_auto before insert on public.families for each row execute function public.trg_family_code();

-- ---------- 2. Lien « Autre » précisé, téléphone du domicile -----------------------
alter table public.families
  add column if not exists resp1_lien_precision text check (resp1_lien_precision is null or length(resp1_lien_precision) <= 40),
  add column if not exists resp2_lien_precision text check (resp2_lien_precision is null or length(resp2_lien_precision) <= 40),
  add column if not exists tel_domicile text check (tel_domicile is null or length(tel_domicile) <= 30);

-- La liste de classe renvoie aussi la précision et le domicile (fiche famille des professeurs)
drop function public.roster_classe(uuid);
create function public.roster_classe(p_class uuid)
returns table (id uuid, nom text, prenom text, date_naissance date, genre char(1), infos_importantes text, family jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.nom, s.prenom, s.date_naissance, s.genre, s.infos_importantes,
         case when f.id is null then null else jsonb_build_object(
           'id', f.id, 'code_famille', f.code_famille, 'nom_famille', f.nom_famille,
           'adresse_postale', f.adresse_postale, 'email_principal', f.email_principal, 'tel_domicile', f.tel_domicile,
           'resp1_prenom', f.resp1_prenom, 'resp1_nom', f.resp1_nom, 'resp1_lien', f.resp1_lien, 'resp1_lien_precision', f.resp1_lien_precision, 'resp1_tel', f.resp1_tel,
           'resp2_prenom', f.resp2_prenom, 'resp2_nom', f.resp2_nom, 'resp2_lien', f.resp2_lien, 'resp2_lien_precision', f.resp2_lien_precision, 'resp2_tel', f.resp2_tel) end
  from class_students cs
  join students s on s.id = cs.student_id
  left join families f on f.id = s.family_id
  where cs.class_id = p_class and s.statut = 'ACTIF'
    and (teaches_class(p_class) or is_staff())
  order by s.nom, s.prenom
$$;
revoke execute on function public.roster_classe(uuid) from public, anon;
grant execute on function public.roster_classe(uuid) to authenticated;

-- ---------- 3. Infos manquantes ---------------------------------------------------
-- Élèves des classes de l'année à qui il manque : date de naissance, fille/garçon, famille, n° de téléphone.
create or replace function public.infos_manquantes()
returns table (student_id uuid, prenom text, nom text, class_id uuid, classe text, date_naissance date, genre char(1),
               sans_famille boolean, sans_telephone boolean, family jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.prenom, s.nom, c.id, c.nom_classe, s.date_naissance, s.genre,
         s.family_id is null,
         f.id is null or (coalesce(trim(f.resp1_tel), '') = '' and coalesce(trim(f.resp2_tel), '') = '' and coalesce(trim(f.tel_domicile), '') = ''),
         case when f.id is null then null else jsonb_build_object(
           'id', f.id, 'code_famille', f.code_famille, 'nom_famille', f.nom_famille,
           'resp1_prenom', f.resp1_prenom, 'resp1_nom', f.resp1_nom, 'resp1_lien', f.resp1_lien, 'resp1_tel', f.resp1_tel,
           'resp2_prenom', f.resp2_prenom, 'resp2_nom', f.resp2_nom, 'resp2_lien', f.resp2_lien, 'resp2_tel', f.resp2_tel) end
  from class_students cs
  join classes c on c.id = cs.class_id and c.annee_scolaire = (select annee_courante from parametres where id = 1)
  join students s on s.id = cs.student_id and s.statut = 'ACTIF'
  left join families f on f.id = s.family_id
  where (est_professeur() or is_staff())
    and (s.date_naissance is null or s.genre is null or f.id is null
         or (coalesce(trim(f.resp1_tel), '') = '' and coalesce(trim(f.resp2_tel), '') = '' and coalesce(trim(f.tel_domicile), '') = ''))
  order by c.nom_classe, s.nom, s.prenom
$$;
revoke execute on function public.infos_manquantes() from public, anon;
grant execute on function public.infos_manquantes() to authenticated;

-- Le professeur complète ce qui est VIDE (une correction d'une valeur existante reste une demande validée).
create or replace function public.completer_eleve(p_student uuid, p_date date default null, p_genre text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v students;
begin
  if not can_write() or not (est_professeur() or is_staff()) then raise exception 'Accès refusé.'; end if;
  select * into v from students where id = p_student for update;
  if not found then raise exception 'Élève introuvable.'; end if;
  if p_genre is not null and p_genre not in ('F', 'M') then raise exception 'Fille ou garçon ?'; end if;
  if p_date is not null and (p_date > current_date or p_date < current_date - interval '25 years') then
    raise exception 'Date de naissance invalide.';
  end if;
  if (p_date is not null and v.date_naissance is not null) or (p_genre is not null and v.genre is not null) then
    raise exception 'Cette information est déjà renseignée : pour la corriger, utilisez « Modifier la fiche ».';
  end if;
  if p_date is null and p_genre is null then return; end if;
  update students set date_naissance = coalesce(p_date, date_naissance), genre = coalesce(p_genre, genre), updated_at = now()
   where id = p_student;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'ELEVE_COMPLETE', 'students', p_student, jsonb_strip_nulls(jsonb_build_object('date_naissance', p_date, 'genre', p_genre)));
end $$;
revoke execute on function public.completer_eleve(uuid, date, text) from public, anon;
grant execute on function public.completer_eleve(uuid, date, text) to authenticated;

-- ---------- 4. Incidents -------------------------------------------------------------
create table if not exists public.incidents (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.students (id) on delete cascade,
  class_id      uuid references public.classes (id) on delete set null,
  date_incident date not null default current_date check (date_incident <= current_date + 1),
  categorie     text not null check (categorie in ('COMPORTEMENT', 'TRAVAIL', 'RETARD_ABSENCE', 'MATERIEL', 'AUTRE')),
  description   text not null check (length(trim(description)) between 3 and 1000),
  suite         text check (suite is null or length(suite) <= 500),      -- suite donnée : parents prévenus, punition…
  saisi_par     uuid references public.profiles (id) on delete set null default auth.uid(),
  saisi_nom     text,
  cree_le       timestamptz not null default now()
);
create index if not exists incidents_student_idx on public.incidents (student_id, date_incident desc);
alter table public.incidents enable row level security;
create policy incidents_select on public.incidents for select to authenticated
  using ((select is_staff()) or (select est_professeur()));
create policy incidents_insert on public.incidents for insert to authenticated
  with check ((select can_write()) and ((select is_staff()) or (select est_professeur())) and saisi_par = auth.uid());
create policy incidents_delete on public.incidents for delete to authenticated
  using ((select can_write()) and (saisi_par = auth.uid() or (select is_admin()) or (select a_droits_direction())));
grant select, insert, delete on public.incidents to authenticated;

create or replace function public.trg_incident_nom() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.saisi_nom := (select trim(coalesce(prenom, '') || ' ' || nom) from profiles where id = new.saisi_par);
  return new;
end $$;
create trigger incident_nom before insert on public.incidents for each row execute function public.trg_incident_nom();

-- ---------- 5. Bulletins (un par élève, classe et trimestre) ---------------------------
create table if not exists public.bulletins (
  student_id            uuid not null references public.students (id) on delete cascade,
  class_id              uuid not null references public.classes (id) on delete cascade,
  periode               text not null check (periode in ('T1', 'T2', 'T3')),
  appreciations         jsonb not null default '{}'::jsonb check (jsonb_typeof(appreciations) = 'object'),  -- { matière: appréciation }
  appreciation_generale text check (appreciation_generale is null or length(appreciation_generale) <= 1500),
  maj_par               uuid references public.profiles (id) on delete set null default auth.uid(),
  maj_le                timestamptz not null default now(),
  primary key (student_id, class_id, periode)
);
alter table public.bulletins enable row level security;
create policy bulletins_select on public.bulletins for select to authenticated
  using ((select is_staff()) or (select est_professeur()));
create policy bulletins_insert on public.bulletins for insert to authenticated
  with check ((select can_write()) and ((select is_staff()) or (select est_professeur())));
create policy bulletins_update on public.bulletins for update to authenticated
  using ((select can_write()) and ((select is_staff()) or (select est_professeur())))
  with check ((select can_write()) and ((select is_staff()) or (select est_professeur())));
grant select, insert, update on public.bulletins to authenticated;

create or replace function public.trg_bulletin_maj() returns trigger
language plpgsql as $$
begin new.maj_par := auth.uid(); new.maj_le := now(); return new; end $$;
create trigger bulletin_maj before insert or update on public.bulletins for each row execute function public.trg_bulletin_maj();

-- ---------- 6. Appel unique par demi-journée ----------------------------------------
-- Le professeur qui fait le 1er appel peut le corriger ; la direction, l'admin et le secrétariat aussi.
-- Les autres professeurs : seulement « arrivé finalement » (motif RETARD, élève noté absent)
-- ou « parti plus tôt » (motif PARTI_AVEC_PARENT, élève noté présent).
create or replace function public.enregistrer_appel(p_class uuid, p_date date, p_creneau text, p_records jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_old attendance; v_statut statut_presence; v_motif motif_ecart; v_final statut_presence;
  v_appel uuid; v_nb int := 0; v_non int := 0; v_noms text[] := '{}'; v_classe text; v_eleve text;
  v_premier uuid; v_suivi boolean;
begin
  if not can_write() or not (est_professeur() or is_staff()) then raise exception 'Accès refusé.'; end if;
  if p_creneau not in ('MATIN', 'APRES_MIDI') then raise exception 'Créneau invalide.'; end if;
  if p_date > current_date then raise exception 'Impossible de faire l''appel d''une séance future.'; end if;
  if p_date < current_date - 60 then raise exception 'Séance trop ancienne.'; end if;
  if jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) > 200 then raise exception 'Appel invalide.'; end if;
  select nom_classe into v_classe from classes where id = p_class;
  if v_classe is null then raise exception 'Classe introuvable.'; end if;

  select prof_id into v_premier from appels
   where class_id = p_class and date_seance = p_date and creneau = p_creneau order by fait_le limit 1;
  -- Professeur suivant : l'appel est déjà fait par un collègue
  v_suivi := v_premier is not null and v_premier is distinct from auth.uid()
             and not (is_staff() or is_admin() or a_droits_direction());
  if v_suivi and jsonb_array_length(p_records) = 0 then
    return json_build_object('appel_id', null, 'ecarts', 0, 'non_expliques', 0);   -- plus de « confirmation » d'appel
  end if;

  insert into appels (class_id, date_seance, creneau, prof_id) values (p_class, p_date, p_creneau, auth.uid()) returning id into v_appel;

  for r in select * from jsonb_array_elements(p_records) loop
    if not exists (select 1 from class_students where class_id = p_class and student_id = (r ->> 'student_id')::uuid) then
      raise exception 'Élève hors de la classe.';
    end if;
    v_statut := (r ->> 'statut')::statut_presence;
    v_motif  := nullif(r ->> 'motif', '')::motif_ecart;
    if v_motif = 'AUTRE' then raise exception 'Motif réservé à la direction.'; end if;
    select * into v_old from attendance
     where student_id = (r ->> 'student_id')::uuid and class_id = p_class and date_seance = p_date and creneau = p_creneau
     for update;

    if v_suivi and found then
      if not coalesce((v_motif = 'RETARD' and not est_present(v_old.statut) and est_present(v_statut))
              or (v_motif = 'PARTI_AVEC_PARENT' and est_present(v_old.statut) and v_old.parti_a is null), false) then
        raise exception 'L''appel de cette demi-journée est déjà fait : vous pouvez seulement signaler un élève arrivé finalement ou parti plus tôt.';
      end if;
    end if;

    if found and v_old.parti_a is not null and not est_present(v_statut) then
      continue;   -- déjà parti : rien à changer
    end if;

    if found and v_old.saisi_par is distinct from auth.uid() and v_old.parti_a is null
       and (est_present(v_old.statut) <> est_present(v_statut) or v_motif = 'PARTI_AVEC_PARENT') then
      if v_motif = 'RETARD' and est_present(v_old.statut) then v_motif := null; end if;
      if v_motif = 'PARTI_AVEC_PARENT' and not est_present(v_old.statut) then v_motif := null; end if;
      select prenom || ' ' || nom into v_eleve from students where id = v_old.student_id;
      insert into ecarts_presence (appel_id, student_id, class_id, date_seance, creneau, statut_avant, statut_apres,
                                   avant_par, signale_par, motif, commentaire, etat)
      values (v_appel, v_old.student_id, p_class, p_date, p_creneau, v_old.statut,
              case when v_motif = 'PARTI_AVEC_PARENT' then v_old.statut else v_statut end, v_old.saisi_par, auth.uid(),
              v_motif, nullif(left(r ->> 'remarque', 500), ''), case when v_motif is null then 'A_TRAITER' else 'EXPLIQUE' end);
      v_nb := v_nb + 1;
      if v_motif is null then v_non := v_non + 1; v_noms := v_noms || v_eleve; end if;

      if v_motif = 'PARTI_AVEC_PARENT' then
        update attendance set parti_a = now(),
               remarque = left(concat_ws(' · ', nullif(remarque, ''), 'Parti plus tôt à ' || to_char(now() at time zone 'Europe/Paris', 'HH24"h"MI'),
                                         nullif(left(r ->> 'remarque', 200), '')), 500)
         where id = v_old.id;
        continue;
      end if;
      v_final := case when v_motif = 'RETARD' then 'RETARD' else v_statut end;
    elsif found and v_motif = 'PARTI_AVEC_PARENT' and est_present(v_old.statut) then
      -- Le professeur de l'appel signale lui-même un départ
      update attendance set parti_a = now(),
             remarque = left(concat_ws(' · ', nullif(remarque, ''), 'Parti plus tôt à ' || to_char(now() at time zone 'Europe/Paris', 'HH24"h"MI')), 500)
       where id = v_old.id;
      continue;
    else
      v_final := v_statut;
    end if;

    insert into attendance (student_id, class_id, date_seance, creneau, statut, remarque, minutes_retard)
    values ((r ->> 'student_id')::uuid, p_class, p_date, p_creneau, v_final, nullif(left(r ->> 'remarque', 500), ''),
            case when v_final = 'RETARD' then nullif(r ->> 'minutes_retard', '')::smallint end)
    on conflict (student_id, class_id, date_seance, creneau) do update set
      statut = excluded.statut, remarque = excluded.remarque, minutes_retard = excluded.minutes_retard,
      parti_a = case when est_present(excluded.statut) then null else attendance.parti_a end;
  end loop;

  update appels set nb_ecarts = v_nb, nb_non_expliques = v_non where id = v_appel;

  if v_non > 0 then
    insert into notifications (profile_id, titre, corps, lien)
    select d, format('⚠ Appel %s : %s écart(s) sans explication', v_classe, v_non),
           format('%s (%s %s) : %s. Présence différente de l''appel précédent, sans explication. Vérifiez où se trouve l''enfant.',
                  (select trim(coalesce(prenom, '') || ' ' || nom) from profiles where id = auth.uid()),
                  case p_creneau when 'MATIN' then 'matin' else 'après-midi' end, to_char(p_date, 'DD/MM'),
                  array_to_string(v_noms, ', ')),
           '/suivi'
    from destinataires_direction() d
    where d is distinct from auth.uid();
  end if;

  return json_build_object('appel_id', v_appel, 'ecarts', v_nb, 'non_expliques', v_non);
end $$;
