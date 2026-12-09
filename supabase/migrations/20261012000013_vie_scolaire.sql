-- =============================================================================
-- Madrassa — 13 : vie scolaire
--   1. Fiches familles sans numéro de téléphone (signalées « ! » aux professeurs)
--   2. Direction : un directeur (« super prof ») et jusqu'à 2 adjoints qu'il désigne
--   3. Les professeurs choisissent leur classe au moment de l'appel : accès à toutes les classes
--   4. Appel par demi-journée (matin / après-midi), plusieurs passages de professeurs,
--      écarts entre deux appels expliqués (retard, erreur, parti avec un parent) ou signalés à la direction
--   5. Demandes des professeurs validées par la direction (+ numéros des parents, nom de classe)
-- =============================================================================

-- ---------- 1. Familles sans téléphone ----------------------------------------
alter table public.families alter column resp1_tel drop not null;

create or replace function public.sans_telephone(f public.families) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(nullif(trim(f.resp1_tel), ''), nullif(trim(f.resp2_tel), '')) is null
$$;

-- ---------- 2. Direction -------------------------------------------------------
alter table public.profiles add column direction text check (direction in ('DIRECTEUR', 'ADJOINT'));
alter table public.profiles add constraint direction_professeur check (direction is null or role = 'professeur');
create unique index profiles_un_seul_directeur on public.profiles ((true)) where direction = 'DIRECTEUR';

create or replace function public.a_droits_direction() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select direction is not null from profiles where id = app_uid() and actif and role = 'professeur'), false)
$$;

create or replace function public.est_directeur() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select direction = 'DIRECTEUR' from profiles where id = app_uid() and actif and role = 'professeur'), false)
$$;

-- Destinataires des alertes de vie scolaire : la direction, à défaut les administrateurs
create or replace function public.destinataires_direction() returns setof uuid
language sql stable security definer set search_path = public as $$
  select id from profiles where actif and role = 'professeur' and direction is not null
  union all
  select id from profiles where actif and role = 'admin'
    and not exists (select 1 from profiles where actif and role = 'professeur' and direction is not null)
$$;

-- L'administrateur nomme le directeur (ou un adjoint) ; le directeur nomme ou retire ses 2 adjoints.
create or replace function public.definir_direction(p_profile uuid, p_niveau text) returns void
language plpgsql security definer set search_path = public as $$
declare v_cible profiles;
begin
  if not can_write() then raise exception 'Accès refusé.'; end if;
  if p_niveau is not null and p_niveau not in ('DIRECTEUR', 'ADJOINT') then raise exception 'Niveau invalide.'; end if;
  select * into v_cible from profiles where id = p_profile and actif and role = 'professeur';
  if not found then raise exception 'Seul un professeur actif peut faire partie de la direction.'; end if;

  if real_role() = 'admin' then
    if p_niveau = 'DIRECTEUR' then update profiles set direction = null where direction = 'DIRECTEUR' and id <> p_profile; end if;
  elsif est_directeur() then
    if p_profile = auth.uid() then raise exception 'Le directeur ne peut pas modifier ses propres droits.'; end if;
    if p_niveau = 'DIRECTEUR' or v_cible.direction = 'DIRECTEUR' then raise exception 'Seul l''administrateur nomme le directeur.'; end if;
    if p_niveau = 'ADJOINT' and v_cible.direction is distinct from 'ADJOINT'
       and (select count(*) from profiles where direction = 'ADJOINT' and actif) >= 2 then
      raise exception 'Deux professeurs ont déjà ces droits : retirez-les à l''un d''eux d''abord.';
    end if;
  else
    raise exception 'Accès refusé.';
  end if;

  update profiles set direction = p_niveau where id = p_profile;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'DIRECTION_' || coalesce(p_niveau, 'RETIREE'), 'profiles', p_profile, null);
end $$;

-- Liste des professeurs pour la direction (les professeurs ne lisent pas la table profiles)
create or replace function public.professeurs_equipe() returns table (id uuid, nom text, prenom text, direction text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nom, p.prenom, p.direction from profiles p
  where p.actif and p.role = 'professeur' and (a_droits_direction() or is_staff())
  order by p.direction nulls last, p.nom, p.prenom
$$;

create or replace function public.whoami() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'real_id',       auth.uid(),
    'real_role',     real_role(),
    'effective_id',  p.id,
    'role',          p.role,
    'family_id',     p.family_id,
    'nom',           p.nom,
    'prenom',        p.prenom,
    'direction',     p.direction,
    'impersonating', is_impersonating(),
    'expires_at',    (select expires_at from impersonation_sessions
                      where admin_id = auth.uid() and ended_at is null and expires_at > now()
                      order by started_at desc limit 1))
  from profiles p
  where p.id = app_uid() and p.actif
$$;

-- ---------- 3. Tous les professeurs accèdent à toutes les classes ---------------
-- Plusieurs professeurs se succèdent dans une même classe : chacun choisit sa classe au moment de l'appel.
-- (Les signatures sont conservées : toutes les politiques existantes en profitent.)
create or replace function public.est_professeur() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app_role() = 'professeur', false)
$$;

create or replace function public.teaches_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select est_professeur() and exists (select 1 from classes where id = p_class)
$$;

create or replace function public.in_my_class(p_class uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select est_professeur() and exists (select 1 from class_students where class_id = p_class and student_id = p_student)
$$;

create or replace function public.teaches_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select est_professeur() and exists (select 1 from class_students where student_id = p_student)
$$;

create or replace function public.teaches_family(p_family uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select est_professeur() and exists (
    select 1 from students s join class_students cs on cs.student_id = s.id
    where s.family_id = p_family and s.statut = 'ACTIF')
$$;

-- ---------- 4. Appel par demi-journée, passages successifs, écarts -------------
alter table public.attendance alter column creneau set default 'MATIN';
alter table public.attendance add constraint creneau_valide check (creneau in ('MATIN', 'APRES_MIDI', 'principal'));
alter table public.attendance add column parti_a timestamptz;   -- récupéré par un parent pendant la demi-journée

-- Un « passage » = un appel fait (ou confirmé) par un professeur pour une classe et une demi-journée
create table public.appels (
  id           uuid primary key default gen_random_uuid(),
  class_id     uuid not null references public.classes (id) on delete cascade,
  date_seance  date not null,
  creneau      text not null check (creneau in ('MATIN', 'APRES_MIDI')),
  prof_id      uuid references public.profiles (id) on delete set null,
  fait_le      timestamptz not null default now(),
  nb_ecarts    smallint not null default 0,
  nb_non_expliques smallint not null default 0
);
create index appels_seance_idx on public.appels (class_id, date_seance, creneau, fait_le);
alter table public.appels enable row level security;
create policy appels_select on public.appels for select to authenticated
  using ((select is_staff()) or (select est_professeur()));

create type public.motif_ecart as enum ('RETARD', 'ERREUR', 'PARTI_AVEC_PARENT', 'AUTRE');

create table public.ecarts_presence (
  id             uuid primary key default gen_random_uuid(),
  appel_id       uuid references public.appels (id) on delete cascade,
  student_id     uuid not null references public.students (id) on delete cascade,
  class_id       uuid not null references public.classes (id) on delete cascade,
  date_seance    date not null,
  creneau        text not null,
  statut_avant   public.statut_presence not null,
  statut_apres   public.statut_presence not null,
  avant_par      uuid references public.profiles (id) on delete set null,
  signale_par    uuid references public.profiles (id) on delete set null,
  signale_le     timestamptz not null default now(),
  motif          public.motif_ecart,
  commentaire    text check (commentaire is null or length(commentaire) <= 500),
  etat           text not null check (etat in ('EXPLIQUE', 'A_TRAITER', 'TRAITE')),
  traite_par     uuid references public.profiles (id) on delete set null,
  traite_le      timestamptz
);
create index ecarts_etat_idx on public.ecarts_presence (etat, signale_le desc);
alter table public.ecarts_presence enable row level security;
create policy ecarts_select on public.ecarts_presence for select to authenticated
  using ((select is_admin()) or (select a_droits_direction()) or signale_par = (select app_uid()));
-- Écritures : uniquement via enregistrer_appel() et traiter_ecart().

create or replace function public.est_present(s public.statut_presence) returns boolean
language sql immutable as $$ select s in ('PRESENT', 'RETARD') $$;

/**
 * Enregistre un passage d'appel. p_records : [{ student_id, statut, remarque, minutes_retard, motif }]
 * (uniquement les élèves modifiés ; une liste vide confirme l'appel précédent).
 * Si un élève change de présence/absence par rapport à l'appel d'un AUTRE professeur, un écart est créé :
 *   - motif RETARD            : noté absent, il est finalement arrivé  → statut RETARD
 *   - motif PARTI_AVEC_PARENT : noté présent, un parent l'a récupéré    → reste présent, heure de départ notée
 *   - motif ERREUR            : l'appel précédent était faux           → statut corrigé
 *   - sans motif              : écart « à traiter », la direction est prévenue immédiatement
 */
create or replace function public.enregistrer_appel(p_class uuid, p_date date, p_creneau text, p_records jsonb)
returns json
language plpgsql security definer set search_path = public as $$
declare
  r jsonb; v_old attendance; v_statut statut_presence; v_motif motif_ecart; v_final statut_presence;
  v_appel uuid; v_nb int := 0; v_non int := 0; v_noms text[] := '{}'; v_classe text; v_eleve text;
begin
  if not can_write() or not (est_professeur() or is_staff()) then raise exception 'Accès refusé.'; end if;
  if p_creneau not in ('MATIN', 'APRES_MIDI') then raise exception 'Créneau invalide.'; end if;
  if p_date > current_date then raise exception 'Impossible de faire l''appel d''une séance future.'; end if;
  if p_date < current_date - 60 then raise exception 'Séance trop ancienne.'; end if;
  if jsonb_typeof(p_records) <> 'array' or jsonb_array_length(p_records) > 200 then raise exception 'Appel invalide.'; end if;
  select nom_classe into v_classe from classes where id = p_class;
  if v_classe is null then raise exception 'Classe introuvable.'; end if;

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

    if found and v_old.parti_a is not null and not est_present(v_statut) then
      continue;   -- déjà parti avec un parent : rien à changer
    end if;

    if found and v_old.saisi_par is distinct from auth.uid() and v_old.parti_a is null
       and est_present(v_old.statut) <> est_present(v_statut) then
      -- Écart avec l'appel d'un autre professeur
      if v_motif = 'RETARD' and est_present(v_old.statut) then v_motif := null; end if;              -- incohérent
      if v_motif = 'PARTI_AVEC_PARENT' and not est_present(v_old.statut) then v_motif := null; end if;
      select prenom || ' ' || nom into v_eleve from students where id = v_old.student_id;
      insert into ecarts_presence (appel_id, student_id, class_id, date_seance, creneau, statut_avant, statut_apres,
                                   avant_par, signale_par, motif, commentaire, etat)
      values (v_appel, v_old.student_id, p_class, p_date, p_creneau, v_old.statut, v_statut, v_old.saisi_par, auth.uid(),
              v_motif, nullif(left(r ->> 'remarque', 500), ''), case when v_motif is null then 'A_TRAITER' else 'EXPLIQUE' end);
      v_nb := v_nb + 1;
      if v_motif is null then v_non := v_non + 1; v_noms := v_noms || v_eleve; end if;

      if v_motif = 'PARTI_AVEC_PARENT' then
        update attendance set parti_a = now(),
               remarque = left(concat_ws(' · ', nullif(remarque, ''), 'Parti avec un parent à ' || to_char(now() at time zone 'Europe/Paris', 'HH24"h"MI')), 500)
         where id = v_old.id;
        continue;
      end if;
      v_final := case when v_motif = 'RETARD' then 'RETARD' else v_statut end;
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

-- Passages déjà faits pour une séance (affiché au professeur suivant)
create or replace function public.appels_seance(p_class uuid, p_date date, p_creneau text)
returns table (id uuid, prof_id uuid, prof text, fait_le timestamptz, nb_ecarts smallint)
language sql stable security definer set search_path = public as $$
  select a.id, a.prof_id, trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '?')), a.fait_le, a.nb_ecarts
  from appels a left join profiles p on p.id = a.prof_id
  where a.class_id = p_class and a.date_seance = p_date and a.creneau = p_creneau and (est_professeur() or is_staff())
  order by a.fait_le
$$;

-- Écarts pour la direction (avec noms lisibles)
create or replace function public.liste_ecarts(p_etat text default 'A_TRAITER', p_limite int default 100)
returns table (id uuid, student_id uuid, eleve text, family_id uuid, class_id uuid, classe text, date_seance date, creneau text,
               statut_avant statut_presence, statut_apres statut_presence, avant_par text, signale_par text, signale_le timestamptz,
               motif motif_ecart, commentaire text, etat text, traite_par text, traite_le timestamptz)
language sql stable security definer set search_path = public as $$
  select e.id, e.student_id, s.prenom || ' ' || s.nom, s.family_id, e.class_id, c.nom_classe, e.date_seance, e.creneau,
         e.statut_avant, e.statut_apres,
         trim(coalesce(pa.prenom, '') || ' ' || coalesce(pa.nom, '')), trim(coalesce(ps.prenom, '') || ' ' || coalesce(ps.nom, '')),
         e.signale_le, e.motif, e.commentaire, e.etat, trim(coalesce(pt.prenom, '') || ' ' || coalesce(pt.nom, '')), e.traite_le
  from ecarts_presence e
  join students s on s.id = e.student_id
  join classes c on c.id = e.class_id
  left join profiles pa on pa.id = e.avant_par
  left join profiles ps on ps.id = e.signale_par
  left join profiles pt on pt.id = e.traite_par
  where (is_admin() or a_droits_direction())
    and (p_etat is null or (p_etat = 'A_TRAITER' and e.etat = 'A_TRAITER') or (p_etat = 'HISTORIQUE' and e.etat <> 'A_TRAITER'))
  order by e.signale_le desc
  limit least(greatest(p_limite, 1), 500)
$$;

-- La direction clôt un écart : motif choisi (AUTRE = commentaire obligatoire)
create or replace function public.traiter_ecart(p_id uuid, p_motif public.motif_ecart, p_commentaire text default null) returns void
language plpgsql security definer set search_path = public as $$
declare e ecarts_presence;
begin
  if not can_write() or not (is_admin() or a_droits_direction()) then raise exception 'Accès refusé.'; end if;
  if p_motif is null then raise exception 'Choisissez une explication.'; end if;
  if p_motif = 'AUTRE' and coalesce(trim(p_commentaire), '') = '' then raise exception 'Précisez ce qui s''est passé.'; end if;
  select * into e from ecarts_presence where id = p_id for update;
  if not found then raise exception 'Écart introuvable.'; end if;
  if e.etat = 'TRAITE' then raise exception 'Cet écart a déjà été traité.'; end if;

  update ecarts_presence set motif = p_motif, commentaire = coalesce(nullif(left(trim(p_commentaire), 500), ''), commentaire),
         etat = 'TRAITE', traite_par = auth.uid(), traite_le = now()
   where id = p_id;
  -- Même effet sur la présence que si le professeur avait choisi ce motif
  if p_motif = 'RETARD' then
    update attendance set statut = 'RETARD' where student_id = e.student_id and class_id = e.class_id
       and date_seance = e.date_seance and creneau = e.creneau and not est_present(e.statut_avant);
  elsif p_motif = 'PARTI_AVEC_PARENT' then
    update attendance set statut = e.statut_avant, parti_a = coalesce(parti_a, e.signale_le)
     where student_id = e.student_id and class_id = e.class_id and date_seance = e.date_seance and creneau = e.creneau
       and est_present(e.statut_avant);
  end if;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'ECART_TRAITE', 'ecarts_presence', p_id, jsonb_build_object('motif', p_motif));
end $$;

-- ---------- 5. Demandes des professeurs : validées par la direction ------------
alter type public.pc_table add value if not exists 'class';

drop policy pending_select on public.pending_changes;
create policy pending_select on public.pending_changes for select to authenticated
  using ((select is_admin()) or auteur_id = (select app_uid())
         or ((select a_droits_direction()) and role_auteur = 'professeur'));

drop policy pending_insert on public.pending_changes;
create policy pending_insert on public.pending_changes for insert to authenticated
  with check (
    (select can_write()) and auteur_id = auth.uid() and (
      ((select app_role()) = 'famille' and table_cible = 'family' and action = 'MODIFICATION'
        and record_id = (select my_family_id()))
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

drop policy pending_update on public.pending_changes;
create policy pending_update on public.pending_changes for update to authenticated
  using ((select can_write()) and ((select is_admin()) or ((select a_droits_direction()) and role_auteur = 'professeur')));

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
        (select to_jsonb(s) - 'created_at' - 'updated_at' || jsonb_build_object('eleve', s.prenom || ' ' || s.nom)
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

-- Nouvelle demande d'un professeur → la direction est prévenue
create or replace function public.trg_notifier_demande_prof() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role_auteur <> 'professeur' then return null; end if;
  insert into notifications (profile_id, titre, corps, lien)
  select d, 'Demande à valider',
         format('%s propose : %s.', (select trim(coalesce(prenom, '') || ' ' || nom) from profiles where id = new.auteur_id),
           case new.table_cible::text || '/' || new.action::text
             when 'student/CREATION' then 'un nouvel élève'
             when 'student/MODIFICATION' then 'une modification de fiche élève'
             when 'family/MODIFICATION' then 'les numéros de téléphone d''une famille'
             when 'class/MODIFICATION' then 'un changement de nom de classe'
             when 'class_student/TRANSFERT_CLASSE' then 'un changement de classe d''élève'
             when 'class_student/SUPPRESSION' then 'un retrait d''élève'
             else 'une modification' end),
         '/suivi'
  from destinataires_direction() d
  where d <> new.auteur_id;
  return null;
end $$;
create trigger pending_notifier_direction after insert on public.pending_changes
  for each row execute function public.trg_notifier_demande_prof();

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
    if is_impersonating() or not (real_role() = 'admin' or (a_droits_direction() and old.role_auteur = 'professeur')) then
      raise exception 'Seuls l''administrateur et la direction (pour les demandes des professeurs) peuvent statuer.';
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
    -- La direction peut seulement rattacher un nouvel élève à une famille existante avant de valider
    if (new.donnees_proposees - 'family_id') is distinct from (old.donnees_proposees - 'family_id') then
      raise exception 'Seul le rattachement à une famille peut être ajusté.';
    end if;
  end if;
  return new;
end $$;

-- Application d'une demande validée — réservée au trigger d'approbation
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
    update students s set
      nom            = case when d ? 'nom'            then upper(d ->> 'nom')                       else s.nom end,
      prenom         = case when d ? 'prenom'         then d ->> 'prenom'                           else s.prenom end,
      date_naissance = case when d ? 'date_naissance' then nullif(d ->> 'date_naissance', '')::date else s.date_naissance end,
      genre          = case when d ? 'genre'          then nullif(d ->> 'genre', '')                else s.genre end
    where s.id = r.record_id
    returning family_id into v_family;
    if not found then raise exception 'Élève introuvable.'; end if;
    -- Élève sans fiche famille : le professeur a obtenu les coordonnées des parents
    if d ? 'famille' then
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

-- ---------- Statistiques admin : familles sans téléphone ----------------------
create or replace function public.stats_admin() returns json
language plpgsql stable security definer set search_path = public as $$
declare
  annee text := (select annee_courante from parametres where id = 1);
  res json;
begin
  if not is_admin() then raise exception 'Accès refusé.'; end if;
  select json_build_object(
    'eleves_actifs', (select count(*) from students where statut = 'ACTIF'),
    'familles',      (select count(*) from families),
    'classes',       (select count(*) from classes where annee_scolaire = annee),
    'taux_presence_30j', (
      select round(100.0 * count(*) filter (where statut in ('PRESENT', 'RETARD')) / nullif(count(*), 0), 1)
      from attendance where date_seance > current_date - 30),
    'encaisse_mois', (select coalesce(sum(montant), 0) from payments where not annule and date_paiement >= date_trunc('month', now())),
    'reste_a_recouvrer', (select coalesce(sum(greatest(solde, 0)), 0) from family_balance),
    'demandes_en_attente', (select count(*) from pending_changes where statut = 'EN_ATTENTE'),
    'eleves_sans_famille', (select count(*) from students where family_id is null and statut = 'ACTIF'),
    'familles_sans_enfant', (select count(*) from families f where not exists (select 1 from students s where s.family_id = f.id and s.statut = 'ACTIF')),
    'familles_sans_telephone', (select count(*) from families f where sans_telephone(f)
                                  and exists (select 1 from students s where s.family_id = f.id and s.statut = 'ACTIF')),
    'ecarts_a_traiter', (select count(*) from ecarts_presence where etat = 'A_TRAITER'),
    'encaissements_par_mois', (
      select coalesce(json_agg(m order by m.mois), '[]'::json) from (
        select to_char(date_trunc('month', date_paiement), 'YYYY-MM') as mois, sum(montant) as total
        from payments where not annule and annee_scolaire = annee group by 1) m),
    'presence_par_semaine', (
      select coalesce(json_agg(s order by s.semaine), '[]'::json) from (
        select to_char(date_trunc('week', date_seance), 'YYYY-MM-DD') as semaine,
               round(100.0 * count(*) filter (where statut in ('PRESENT', 'RETARD')) / count(*), 1) as taux
        from attendance where date_seance > current_date - 84 group by 1) s)
  ) into res;
  return res;
end $$;

-- ---------- Droits d'exécution (liste blanche, cf. migration 9) ---------------
grant execute on function
  public.a_droits_direction(), public.est_directeur(), public.est_professeur(), public.sans_telephone(public.families),
  public.est_present(public.statut_presence),
  public.definir_direction(uuid, text), public.professeurs_equipe(),
  public.enregistrer_appel(uuid, date, text, jsonb), public.appels_seance(uuid, date, text),
  public.liste_ecarts(text, int), public.traiter_ecart(uuid, public.motif_ecart, text)
to authenticated;
revoke execute on function public.destinataires_direction() from public, anon, authenticated;
