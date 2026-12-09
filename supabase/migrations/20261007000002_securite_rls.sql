-- =============================================================================
-- Madrassa — 2/3 : identité effective (impersonation) + politiques RLS
--
-- Principe : toutes les politiques utilisent app_uid() / app_role() au lieu de
-- auth.uid(). Quand l'admin a une session d'impersonation active, ces fonctions
-- renvoient l'identité de la cible : la base filtre alors EXACTEMENT comme pour
-- cet utilisateur. can_write() est faux pendant l'impersonation → lecture seule.
-- Aucun jeton n'est fabriqué, aucun mot de passe n'est touché.
-- =============================================================================

-- ---------- Identité ---------------------------------------------------------
create or replace function public.real_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and actif
$$;

create or replace function public.active_impersonation_target() returns uuid
language sql stable security definer set search_path = public as $$
  select s.target_id
  from impersonation_sessions s
  join profiles a on a.id = s.admin_id and a.role = 'admin' and a.actif
  where s.admin_id = auth.uid() and s.ended_at is null and s.expires_at > now()
  order by s.started_at desc
  limit 1
$$;

create or replace function public.app_uid() returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce(active_impersonation_target(), auth.uid())
$$;

create or replace function public.is_impersonating() returns boolean
language sql stable security definer set search_path = public as $$
  select active_impersonation_target() is not null
$$;

create or replace function public.app_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = app_uid() and actif
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app_role() = 'admin', false)
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app_role() in ('admin', 'secretariat'), false)
$$;

create or replace function public.can_write() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and not is_impersonating()
$$;

create or replace function public.my_family_id() returns uuid
language sql stable security definer set search_path = public as $$
  select family_id from profiles where id = app_uid() and role = 'famille' and actif
$$;

-- ---------- Périmètre enseignant / famille -----------------------------------
create or replace function public.teaches_class(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from classes where id = p_class and teacher_id = app_uid())
$$;

create or replace function public.in_my_class(p_class uuid, p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from class_students cs join classes c on c.id = cs.class_id
    where cs.class_id = p_class and cs.student_id = p_student and c.teacher_id = app_uid())
$$;

create or replace function public.teaches_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from class_students cs join classes c on c.id = cs.class_id
    where cs.student_id = p_student and c.teacher_id = app_uid())
$$;

create or replace function public.teaches_family(p_family uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from students s
    join class_students cs on cs.student_id = s.id
    join classes c on c.id = cs.class_id
    where s.family_id = p_family and s.statut = 'ACTIF' and c.teacher_id = app_uid())
$$;

create or replace function public.family_owns_student(p_student uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from students where id = p_student and family_id = my_family_id())
$$;

-- ---------- Activation RLS ----------------------------------------------------
alter table public.parametres             enable row level security;
alter table public.families               enable row level security;
alter table public.profiles               enable row level security;
alter table public.students               enable row level security;
alter table public.classes                enable row level security;
alter table public.class_students         enable row level security;
alter table public.attendance             enable row level security;
alter table public.grades                 enable row level security;
alter table public.tarifs                 enable row level security;
alter table public.cotisations            enable row level security;
alter table public.payments               enable row level security;
alter table public.pending_changes        enable row level security;
alter table public.impersonation_sessions enable row level security;
alter table public.audit_log              enable row level security;

-- Note : « (select fn()) » permet à Postgres d'évaluer la fonction une seule fois par requête.

-- ---------- parametres / tarifs ----------------------------------------------
create policy parametres_select on public.parametres for select to authenticated using (true);
create policy parametres_write  on public.parametres for update to authenticated
  using ((select is_admin()) and (select can_write()));

create policy tarifs_select on public.tarifs for select to authenticated using (true);
create policy tarifs_write  on public.tarifs for all to authenticated
  using ((select is_admin()) and (select can_write()))
  with check ((select is_admin()) and (select can_write()));

-- ---------- profiles ----------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select app_uid()) or (select is_staff()));
create policy profiles_write on public.profiles for all to authenticated
  using ((select is_admin()) and (select can_write()))
  with check ((select is_admin()) and (select can_write()));

-- ---------- families ----------------------------------------------------------
-- Les familles NE modifient JAMAIS directement leur fiche : elles passent par pending_changes.
create policy families_select on public.families for select to authenticated
  using ((select is_staff()) or id = (select my_family_id()) or teaches_family(id));
create policy families_insert on public.families for insert to authenticated
  with check ((select is_staff()) and (select can_write()));
create policy families_update on public.families for update to authenticated
  using ((select is_staff()) and (select can_write()));
create policy families_delete on public.families for delete to authenticated
  using ((select is_admin()) and (select can_write()));

-- ---------- students ----------------------------------------------------------
create policy students_select on public.students for select to authenticated
  using ((select is_staff()) or family_id = (select my_family_id()) or teaches_student(id));
create policy students_write on public.students for all to authenticated
  using ((select is_staff()) and (select can_write()))
  with check ((select is_staff()) and (select can_write()));

-- ---------- classes -----------------------------------------------------------
-- Les profs voient toutes les classes (nécessaire pour demander un transfert).
create policy classes_select on public.classes for select to authenticated
  using (
    (select is_staff()) or (select app_role()) = 'professeur'
    or exists (select 1 from class_students cs where cs.class_id = classes.id and family_owns_student(cs.student_id))
  );
create policy classes_write on public.classes for all to authenticated
  using ((select is_staff()) and (select can_write()))
  with check ((select is_staff()) and (select can_write()));

-- ---------- class_students ----------------------------------------------------
create policy class_students_select on public.class_students for select to authenticated
  using ((select is_staff()) or teaches_class(class_id) or family_owns_student(student_id));
create policy class_students_write on public.class_students for all to authenticated
  using ((select is_staff()) and (select can_write()))
  with check ((select is_staff()) and (select can_write()));

-- ---------- attendance --------------------------------------------------------
create policy attendance_select on public.attendance for select to authenticated
  using ((select is_staff()) or teaches_class(class_id) or family_owns_student(student_id));
create policy attendance_insert on public.attendance for insert to authenticated
  with check ((select can_write()) and ((select is_staff()) or in_my_class(class_id, student_id)));
create policy attendance_update on public.attendance for update to authenticated
  using ((select can_write()) and ((select is_staff()) or in_my_class(class_id, student_id)))
  with check ((select can_write()) and ((select is_staff()) or in_my_class(class_id, student_id)));
create policy attendance_delete on public.attendance for delete to authenticated
  using ((select is_admin()) and (select can_write()));

-- ---------- grades ------------------------------------------------------------
create policy grades_select on public.grades for select to authenticated
  using ((select is_staff()) or teaches_class(class_id) or family_owns_student(student_id));
create policy grades_insert on public.grades for insert to authenticated
  with check ((select can_write()) and ((select is_admin()) or in_my_class(class_id, student_id)));
create policy grades_update on public.grades for update to authenticated
  using ((select can_write()) and ((select is_admin()) or in_my_class(class_id, student_id)))
  with check ((select can_write()) and ((select is_admin()) or in_my_class(class_id, student_id)));
create policy grades_delete on public.grades for delete to authenticated
  using ((select can_write()) and ((select is_admin()) or saisi_par = (select app_uid())));

-- ---------- cotisations / payments --------------------------------------------
create policy cotisations_select on public.cotisations for select to authenticated
  using ((select is_staff()) or family_id = (select my_family_id()));
create policy cotisations_write on public.cotisations for all to authenticated
  using ((select is_staff()) and (select can_write()))
  with check ((select is_staff()) and (select can_write()));

create policy payments_select on public.payments for select to authenticated
  using ((select is_staff()) or family_id = (select my_family_id()));
create policy payments_insert on public.payments for insert to authenticated
  with check ((select is_staff()) and (select can_write()));
-- Mise à jour réservée à l'admin et limitée par trigger à l'annulation. Pas de DELETE.
create policy payments_update on public.payments for update to authenticated
  using ((select is_admin()) and (select can_write()));

-- ---------- pending_changes ---------------------------------------------------
create policy pending_select on public.pending_changes for select to authenticated
  using ((select is_admin()) or auteur_id = (select app_uid()));

create policy pending_insert on public.pending_changes for insert to authenticated
  with check (
    (select can_write()) and auteur_id = auth.uid() and (
      -- Famille : uniquement ses propres coordonnées
      ((select app_role()) = 'famille' and table_cible = 'family' and action = 'MODIFICATION'
        and record_id = (select my_family_id()))
      -- Professeur : mouvements d'élèves sur SES classes (class_id = classe source)
      or ((select app_role()) = 'professeur'
        and ((table_cible = 'student' and action = 'CREATION')
          or (table_cible = 'class_student' and action in ('CREATION', 'SUPPRESSION', 'TRANSFERT_CLASSE')))
        and teaches_class((donnees_proposees ->> 'class_id')::uuid))
      or (select is_staff())
    )
  );

-- Décision : admin réel uniquement (le trigger vérifie aussi la transition).
create policy pending_update on public.pending_changes for update to authenticated
  using ((select is_admin()) and (select can_write()));

-- L'auteur peut retirer sa demande tant qu'elle est en attente.
create policy pending_delete on public.pending_changes for delete to authenticated
  using ((select can_write()) and auteur_id = (select app_uid()) and statut = 'EN_ATTENTE');

-- ---------- impersonation / audit (lecture admin ; écriture via fonctions) ----
create policy impersonation_select on public.impersonation_sessions for select to authenticated
  using ((select is_admin()));
create policy audit_select on public.audit_log for select to authenticated
  using ((select is_admin()));
