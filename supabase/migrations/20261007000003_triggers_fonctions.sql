-- =============================================================================
-- Madrassa — 3/3 : triggers (horodatage, reçus, modération) + fonctions RPC
-- =============================================================================

-- ---------- updated_at --------------------------------------------------------
create or replace function public.trg_set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger families_updated_at   before update on public.families   for each row execute function public.trg_set_updated_at();
create trigger students_updated_at   before update on public.students   for each row execute function public.trg_set_updated_at();
create trigger attendance_updated_at before update on public.attendance for each row execute function public.trg_set_updated_at();

-- ---------- Paiements : n° de reçu, encaisseur, immuabilité -------------------
create or replace function public.trg_payment_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.reference_recu := 'R' || left(new.annee_scolaire, 4) || '-' || lpad(nextval('public.recu_seq')::text, 5, '0');
  new.encaisse_par   := coalesce(auth.uid(), new.encaisse_par);
  if coalesce(trim(new.encaisse_par_nom), '') = '' then
    select trim(coalesce(prenom, '') || ' ' || nom) into new.encaisse_par_nom
    from profiles where id = new.encaisse_par;
  end if;
  new.annule := false; new.annule_motif := null; new.annule_par := null; new.annule_le := null;
  return new;
end $$;

create trigger payments_before_insert before insert on public.payments
  for each row execute function public.trg_payment_before_insert();

create or replace function public.trg_payment_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.family_id, new.annee_scolaire, new.montant, new.mode_paiement, new.date_paiement, new.reference_recu, new.encaisse_par)
     is distinct from
     (old.family_id, old.annee_scolaire, old.montant, old.mode_paiement, old.date_paiement, old.reference_recu, old.encaisse_par) then
    raise exception 'Un paiement enregistré ne se modifie pas : annulez-le puis ressaisissez-le.';
  end if;
  if old.annule and not new.annule then
    raise exception 'Une annulation est définitive.';
  end if;
  if new.annule and not old.annule then
    if coalesce(trim(new.annule_motif), '') = '' then
      raise exception 'Motif d''annulation obligatoire.';
    end if;
    new.annule_par := auth.uid();
    new.annule_le  := now();
  end if;
  return new;
end $$;

create trigger payments_before_update before update on public.payments
  for each row execute function public.trg_payment_before_update();

create or replace function public.trg_payment_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(),
          case when tg_op = 'INSERT' then 'PAIEMENT_SAISI' else 'PAIEMENT_ANNULE' end,
          'payments', new.id,
          jsonb_build_object('family_id', new.family_id, 'montant', new.montant,
                             'reference', new.reference_recu, 'motif', new.annule_motif));
  return null;
end $$;

create trigger payments_audit after insert or update on public.payments
  for each row execute function public.trg_payment_audit();

-- ---------- Modération : création d'une demande -------------------------------
-- Force l'auteur / le statut (anti-usurpation) et fige un instantané « avant ».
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
    new.donnees_avant := case new.table_cible
      when 'family' then
        (select to_jsonb(f) - 'notes_internes' - 'created_at' - 'updated_at' from families f where f.id = new.record_id)
      when 'student' then
        (select to_jsonb(s) - 'created_at' - 'updated_at' from students s where s.id = new.record_id)
      when 'class_student' then
        (select jsonb_build_object('eleve', s.prenom || ' ' || s.nom, 'family_id', s.family_id)
         from students s where s.id = new.record_id)
    end;
  end if;
  return new;
end $$;

create trigger pending_before_insert before insert on public.pending_changes
  for each row execute function public.trg_pending_before_insert();

-- ---------- Modération : application d'une demande approuvée -----------------
-- Liste blanche de champs : une famille ne peut pas renommer son foyer, etc.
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
      values (d #>> '{famille,nom_famille}',
              coalesce(nullif(d #>> '{famille,resp1_nom}', ''), d #>> '{famille,nom_famille}'),
              coalesce(d #>> '{famille,resp1_prenom}', ''),
              coalesce(nullif(d #>> '{famille,resp1_lien}', ''), 'TUTEUR')::lien_parente,
              d #>> '{famille,resp1_tel}',
              nullif(d #>> '{famille,email_principal}', ''),
              nullif(d #>> '{famille,adresse_postale}', ''))
      returning id into v_family;
    end if;
    insert into students (family_id, nom, prenom, date_naissance, genre)
    values (v_family, d ->> 'nom', d ->> 'prenom',
            nullif(d ->> 'date_naissance', '')::date, nullif(d ->> 'genre', ''))
    returning id into v_student;
    if nullif(d ->> 'class_id', '') is not null then
      insert into class_students (class_id, student_id) values ((d ->> 'class_id')::uuid, v_student);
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
    update students set statut = 'ARCHIVE' where id = r.record_id;   -- radiation douce (historique conservé)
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

-- ---------- Modération : TRIGGER d'approbation --------------------------------
-- Passer statut à APPROUVE applique la mutation dans la même transaction :
-- si l'application échoue, tout est annulé et la demande reste EN_ATTENTE.
create or replace function public.trg_pending_before_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.statut <> 'EN_ATTENTE' then
    raise exception 'Cette demande a déjà été traitée.';
  end if;
  if new.statut is distinct from old.statut then
    if real_role() is distinct from 'admin' or is_impersonating() then
      raise exception 'Seul l''administrateur peut statuer sur une demande.';
    end if;
    new.date_decision := now();
    new.admin_id      := auth.uid();
    if new.statut = 'APPROUVE' then
      perform appliquer_demande(new);
    end if;
    insert into audit_log (acteur_id, action, cible, cible_id, details)
    values (auth.uid(), 'DEMANDE_' || new.statut::text, 'pending_changes', new.id,
            jsonb_build_object('table', new.table_cible, 'action', new.action, 'motif', new.motif_rejet));
  end if;
  return new;
end $$;

create trigger pending_before_update before update on public.pending_changes
  for each row execute function public.trg_pending_before_update();

-- RPC pratique pour le front
create or replace function public.decider_demande(p_id uuid, p_decision public.pc_statut, p_motif text default null)
returns public.pending_changes
language plpgsql security invoker set search_path = public as $$
declare r public.pending_changes;
begin
  if p_decision not in ('APPROUVE', 'REJETE') then
    raise exception 'Décision invalide.';
  end if;
  update pending_changes
     set statut = p_decision,
         motif_rejet = case when p_decision = 'REJETE' then p_motif end
   where id = p_id
  returning * into r;
  if r.id is null then raise exception 'Demande introuvable ou accès refusé.'; end if;
  return r;
end $$;

-- ---------- Cotisations : calcul depuis le barème ----------------------------
create or replace function public.calculer_cotisations(p_annee text) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not is_staff() or is_impersonating() then raise exception 'Accès refusé.'; end if;

  with eleves as (
    select s.family_id,
           row_number() over (partition by s.family_id order by s.date_naissance nulls last, s.id) as rang
    from students s
    where s.statut = 'ACTIF'
      and exists (select 1 from class_students cs join classes c on c.id = cs.class_id
                  where cs.student_id = s.id and c.annee_scolaire = p_annee)
  ), du as (
    select e.family_id, sum(t.montant) as total
    from eleves e
    cross join lateral (
      select montant from tarifs t
      where t.annee_scolaire = p_annee and t.rang_enfant <= e.rang
      order by t.rang_enfant desc limit 1
    ) t
    group by e.family_id
  )
  insert into cotisations (family_id, annee_scolaire, montant_du)
  select family_id, p_annee, total from du
  on conflict (family_id, annee_scolaire) do update set montant_du = excluded.montant_du;

  get diagnostics n = row_count;
  return n;
end $$;

-- ---------- Impersonation -----------------------------------------------------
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
    'impersonating', is_impersonating(),
    'expires_at',    (select expires_at from impersonation_sessions
                      where admin_id = auth.uid() and ended_at is null and expires_at > now()
                      order by started_at desc limit 1))
  from profiles p
  where p.id = app_uid() and p.actif
$$;

create or replace function public.start_impersonation(p_target uuid, p_minutes integer default 30) returns json
language plpgsql security definer set search_path = public as $$
begin
  if real_role() is distinct from 'admin' then raise exception 'Accès refusé.'; end if;
  if not exists (select 1 from profiles where id = p_target and role <> 'admin' and actif) then
    raise exception 'Profil cible invalide (un administrateur ne peut pas être usurpé).';
  end if;
  update impersonation_sessions set ended_at = now() where admin_id = auth.uid() and ended_at is null;
  insert into impersonation_sessions (admin_id, target_id, expires_at)
  values (auth.uid(), p_target, now() + make_interval(mins => least(greatest(p_minutes, 5), 120)));
  insert into audit_log (acteur_id, impersonated_id, action) values (auth.uid(), p_target, 'IMPERSONATION_DEBUT');
  return whoami();
end $$;

create or replace function public.stop_impersonation() returns json
language plpgsql security definer set search_path = public as $$
begin
  update impersonation_sessions set ended_at = now() where admin_id = auth.uid() and ended_at is null;
  if found then
    insert into audit_log (acteur_id, action) values (auth.uid(), 'IMPERSONATION_FIN');
  end if;
  return whoami();
end $$;

-- ---------- Droits d'exécution ------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant  execute on all functions in schema public to authenticated;

-- Realtime : le panneau admin se met à jour à chaque nouvelle demande
alter publication supabase_realtime add table public.pending_changes;
