-- =============================================================================
-- Madrassa — 21 : groupes « grands / petits », nom de classe personnel, calendrier des vacances,
--                 paiements reçus par le lien HelloAsso fixe (à rattacher à une famille)
-- =============================================================================

-- ---------- Classes : groupe (discret) -------------------------------------------------
-- Grands le matin et petits l'après-midi le samedi et pendant les vacances ; l'inverse le mercredi.
alter table public.classes add column groupe text check (groupe in ('GRANDS', 'PETITS'));

drop function public.modifier_classe(uuid, text, uuid);
create function public.modifier_classe(p_class uuid, p_nom text, p_teacher uuid, p_groupe text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_nom   text := trim(p_nom);
  v_avant classes;
begin
  if not can_write() or not (a_droits_direction() or is_admin()) then raise exception 'Accès refusé.'; end if;
  select * into v_avant from classes where id = p_class;
  if v_avant.id is null then raise exception 'Classe introuvable.'; end if;
  if coalesce(v_nom, '') = '' or length(v_nom) > 40 then raise exception 'Nom de classe invalide.'; end if;
  if p_groupe is not null and p_groupe not in ('GRANDS', 'PETITS') then raise exception 'Groupe invalide.'; end if;
  if exists (select 1 from classes where annee_scolaire = v_avant.annee_scolaire and id <> p_class
             and sans_accents(nom_classe) = sans_accents(v_nom)) then
    raise exception 'Une autre classe s''appelle déjà « % ».', v_nom;
  end if;
  if p_teacher is not null and not exists (select 1 from profiles where id = p_teacher and role = 'professeur' and actif) then
    raise exception 'Professeur introuvable.';
  end if;
  update classes set nom_classe = v_nom, teacher_id = p_teacher, groupe = p_groupe where id = p_class;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'CLASSE_MODIFIEE', 'classes', p_class,
          jsonb_build_object('avant', jsonb_build_object('nom', v_avant.nom_classe, 'prof', v_avant.teacher_id, 'groupe', v_avant.groupe),
                             'apres', jsonb_build_object('nom', v_nom, 'prof', p_teacher, 'groupe', p_groupe)));
end $$;
revoke execute on function public.modifier_classe(uuid, text, uuid, text) from public, anon;
grant execute on function public.modifier_classe(uuid, text, uuid, text) to authenticated;

-- ---------- Nom de classe personnel : chaque professeur nomme ses classes comme il veut (visible de lui seul)
create table public.classes_alias (
  prof_id  uuid not null references public.profiles (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  alias    text not null check (length(trim(alias)) between 1 and 40),
  primary key (prof_id, class_id)
);
alter table public.classes_alias enable row level security;
create policy classes_alias_own on public.classes_alias for all to authenticated
  using (prof_id = (select app_uid()))
  with check (prof_id = auth.uid() and (select can_write()));

-- ---------- Calendrier : périodes de vacances et jours de cours -------------------------
-- Hors vacances : cours le samedi et le mercredi. Pendant une période de vacances, seuls les jours
-- cochés par la direction ont cours. Sans précision, l'appel reste possible le jour même (l'application
-- prend en compte le jour concerné).
create table public.periodes_vacances (
  id     uuid primary key default gen_random_uuid(),
  nom    text not null check (length(trim(nom)) between 1 and 60),
  debut  date not null,
  fin    date not null,
  check (fin >= debut and fin - debut <= 120)
);
create table public.jours_cours (
  periode_id uuid not null references public.periodes_vacances (id) on delete cascade,
  jour       date not null,
  primary key (periode_id, jour)
);
alter table public.periodes_vacances enable row level security;
alter table public.jours_cours enable row level security;
create policy periodes_select on public.periodes_vacances for select to authenticated using (true);
create policy jours_cours_select on public.jours_cours for select to authenticated using (true);
create policy periodes_write on public.periodes_vacances for all to authenticated
  using ((select can_write()) and ((select a_droits_direction()) or (select is_admin())))
  with check ((select can_write()) and ((select a_droits_direction()) or (select is_admin())));
create policy jours_cours_write on public.jours_cours for all to authenticated
  using ((select can_write()) and ((select a_droits_direction()) or (select is_admin())))
  with check ((select can_write()) and ((select a_droits_direction()) or (select is_admin()))
              and exists (select 1 from periodes_vacances p where p.id = periode_id and jour between p.debut and p.fin));

-- ---------- Paiements reçus par le lien HelloAsso fixe -------------------------------------
-- Écrits par la fonction « helloasso-webhook » (commande relue auprès de l'API HelloAsso) ;
-- le secrétariat ou l'administrateur confirme la famille, et le paiement est enregistré.
create table public.paiements_helloasso_libres (
  id             uuid primary key default gen_random_uuid(),
  order_id       bigint not null unique,
  form_slug      text not null,
  montant        numeric(10, 2) not null check (montant > 0),
  date_paiement  timestamptz not null,
  payeur         text not null,
  email          text,
  details        text,                                   -- champs du formulaire (ex. nom de l'enfant)
  family_suggeree uuid references public.families (id) on delete set null,
  statut         text not null default 'A_RATTACHER' check (statut in ('A_RATTACHER', 'RATTACHE', 'IGNORE')),
  family_id      uuid references public.families (id) on delete set null,
  payment_id     uuid references public.payments (id),
  traite_par     uuid references public.profiles (id) on delete set null,
  traite_le      timestamptz,
  recu_le        timestamptz not null default now()
);
alter table public.paiements_helloasso_libres enable row level security;
create policy paiements_libres_select on public.paiements_helloasso_libres for select to authenticated using ((select is_staff()));

create or replace function public.rattacher_paiement_helloasso(p_id uuid, p_family uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v    paiements_helloasso_libres;
  v_pay uuid; v_ref text;
begin
  if not (is_staff() and can_write()) then raise exception 'Accès refusé.'; end if;
  select * into v from paiements_helloasso_libres where id = p_id for update;
  if v.id is null then raise exception 'Paiement introuvable.'; end if;
  if v.statut <> 'A_RATTACHER' then raise exception 'Ce paiement a déjà été traité.'; end if;
  if p_family is null then
    update paiements_helloasso_libres set statut = 'IGNORE', traite_par = auth.uid(), traite_le = now() where id = p_id;
    return json_build_object('reference', null);
  end if;
  if not exists (select 1 from families where id = p_family) then raise exception 'Famille introuvable.'; end if;
  -- Paiement réellement encaissé par HelloAsso (commande relue auprès de l'API) : marqueur de confiance local à la transaction
  perform set_config('madrassa.webhook_helloasso', 'on', true);
  insert into payments (family_id, annee_scolaire, date_paiement, montant, mode_paiement, encaisse_par_nom, commentaire)
  values (p_family, (select annee_courante from parametres where id = 1), v.date_paiement, v.montant, 'HELLOASSO', '',
          format('HelloAsso (lien fixe) · commande %s · %s', v.order_id, v.payeur))
  returning id, reference_recu into v_pay, v_ref;
  perform set_config('madrassa.webhook_helloasso', '', true);
  update paiements_helloasso_libres set statut = 'RATTACHE', family_id = p_family, payment_id = v_pay, traite_par = auth.uid(), traite_le = now()
  where id = p_id;
  return json_build_object('reference', v_ref);
end $$;
revoke execute on function public.rattacher_paiement_helloasso(uuid, uuid) from public, anon;
grant execute on function public.rattacher_paiement_helloasso(uuid, uuid) to authenticated;

-- Nouvelle commande sur le lien fixe → secrétariat et administrateur prévenus
create or replace function public.trg_notifier_paiement_libre() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (profile_id, titre, corps, lien)
  select id, 'Paiement HelloAsso à rattacher',
         format('%s a payé %s € par le lien HelloAsso. Confirmez la famille pour l''enregistrer.', new.payeur,
                replace(to_char(new.montant, 'FM999990.00'), '.', ',')), '/validation'
  from profiles where actif and role in ('secretariat', 'admin');
  return null;
end $$;
create trigger paiements_libres_notifier after insert on public.paiements_helloasso_libres
  for each row execute function public.trg_notifier_paiement_libre();
