-- =============================================================================
-- 07/12/2026 — Signature électronique simple de la notice RGPD
-- À l'inscription / réinscription, la famille valide la notice (case obligatoire) et, si elle le souhaite,
-- le partage des informations de santé avec les professeurs (case facultative). On garde la preuve :
-- compte, date et heure, version de la notice, réponses. Nouvelle version de la notice = nouvelle validation.
-- Saisie par le secrétariat / la direction : « notice papier signée ». Inscription HelloAsso : case du formulaire.
-- =============================================================================

alter table public.parametres add column if not exists notice_rgpd_version text not null default '2026-12-07';

create table public.consentements_rgpd (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families (id) on delete cascade,
  version     text not null,
  sante_ok    boolean not null default false,
  mode        text not null check (mode in ('APPLI', 'PAPIER', 'HELLOASSO')),
  profile_id  uuid references public.profiles (id) on delete set null,   -- compte qui a validé (parent) ou saisi (papier)
  cree_le     timestamptz not null default now()
);
create index consentements_rgpd_famille on public.consentements_rgpd (family_id, cree_le desc);
alter table public.consentements_rgpd enable row level security;
create policy consentements_select on public.consentements_rgpd for select to authenticated
  using ((select is_staff()) or family_id = (select my_family_id()));
grant select on public.consentements_rgpd to authenticated;
revoke insert, update, delete on public.consentements_rgpd from anon, authenticated;
revoke all on public.consentements_rgpd from anon;

-- Dernière validation de la famille et si elle porte sur la version en vigueur
create or replace function public.notice_famille(p_family uuid) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'version_en_vigueur', p.notice_rgpd_version,
    'a_jour', coalesce(c.version = p.notice_rgpd_version, false),
    'version', c.version, 'sante_ok', c.sante_ok, 'mode', c.mode, 'cree_le', c.cree_le,
    'par', (select trim(coalesce(prenom, '') || ' ' || nom) from profiles where id = c.profile_id))
  from parametres p
  left join lateral (select * from consentements_rgpd where family_id = p_family order by cree_le desc limit 1) c on true
  where p.id = 1 and (is_staff() or a_droits_direction() or p_family = my_family_id())
$$;

create or replace function public.notice_a_jour(p_family uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from consentements_rgpd c join parametres p on p.id = 1
                 where c.family_id = p_family and c.version = p.notice_rgpd_version)
$$;

-- Famille : validation dans l'application ; secrétariat / administration / direction : notice papier signée
create or replace function public.accepter_notice(p_family uuid, p_sante boolean default false) returns json
language plpgsql security definer set search_path = public as $$
declare v_mode text;
begin
  if not can_write() then raise exception 'Accès refusé.'; end if;
  if real_role() = 'famille' and p_family = my_family_id() then v_mode := 'APPLI';
  elsif is_staff() or a_droits_direction() then v_mode := 'PAPIER';
  else raise exception 'Accès refusé.'; end if;
  insert into consentements_rgpd (family_id, version, sante_ok, mode, profile_id)
  values (p_family, (select notice_rgpd_version from parametres where id = 1), coalesce(p_sante, false), v_mode, auth.uid());
  return notice_famille(p_family);
end $$;

-- Toute demande d'inscription exige la notice en vigueur validée
create or replace function public.trg_demande_notice() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.family_id is not null and new.source = 'APPLI' and new.statut <> 'NON_REINSCRIT' and not notice_a_jour(new.family_id) then
    raise exception 'La notice sur la protection des données doit d''abord être validée (ou signée sur papier).';
  end if;
  return new;
end $$;
-- BEFORE INSERT se déclenche aussi pour « insert … on conflict do update » (nouvelle réponse de la famille)
create trigger demandes_inscription_notice before insert on public.demandes_inscription
  for each row when (new.statut <> 'NON_REINSCRIT' and new.source = 'APPLI')
  execute function public.trg_demande_notice();

-- HelloAsso : la case « notice » du formulaire est obligatoire ; la preuve est enregistrée à la validation
create or replace function public.trg_inscription_validee_notice() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.source = 'HELLOASSO' and new.statut = 'VALIDEE' and new.family_id is not null
     and coalesce(new.famille_proposee ->> 'notice', '') = 'true' and not notice_a_jour(new.family_id) then
    insert into consentements_rgpd (family_id, version, sante_ok, mode, profile_id)
    values (new.family_id, (select notice_rgpd_version from parametres where id = 1),
            coalesce(new.famille_proposee ->> 'sante', '') = 'true', 'HELLOASSO', null);
  end if;
  return new;
end $$;
create trigger demandes_inscription_notice_helloasso after update of statut on public.demandes_inscription
  for each row when (new.source = 'HELLOASSO') execute function public.trg_inscription_validee_notice();

revoke execute on function public.notice_a_jour(uuid), public.trg_demande_notice(), public.trg_inscription_validee_notice() from public, anon, authenticated;
revoke execute on function public.notice_famille(uuid), public.accepter_notice(uuid, boolean) from public, anon;
grant execute on function public.notice_famille(uuid), public.accepter_notice(uuid, boolean) to authenticated;
