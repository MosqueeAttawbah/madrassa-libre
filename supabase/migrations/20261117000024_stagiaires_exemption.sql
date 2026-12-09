-- =============================================================================
-- Madrassa — 24 : professeurs stagiaires (assistantes « Ustadha ») + règle d'exemption
-- 1) profiles.stagiaire : statut affiché dans l'écran Comptes, réglé par l'administrateur.
-- 2) Cotisation : un élève n'est exempté que si TOUTES ses classes de l'année sont
--    « sans cotisation » (une élève de 9A qui suit aussi la 10B est comptée).
-- Ré-exécutable sans risque.
-- =============================================================================

alter table public.profiles add column if not exists stagiaire boolean not null default false;
comment on column public.profiles.stagiaire is 'Professeur stagiaire (assistante), réglé par l''administrateur';

create or replace function public.definir_stagiaire(p_profile uuid, p_stagiaire boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if real_role() is distinct from 'admin' or not can_write() then raise exception 'Accès refusé.'; end if;
  if not exists (select 1 from profiles where id = p_profile and role = 'professeur') then
    raise exception 'Seul un professeur peut être stagiaire.';
  end if;
  update profiles set stagiaire = coalesce(p_stagiaire, false) where id = p_profile;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), case when p_stagiaire then 'STAGIAIRE' else 'STAGIAIRE_RETIRE' end, 'profiles', p_profile, null);
end $$;
revoke execute on function public.definir_stagiaire(uuid, boolean) from public, anon;
grant execute on function public.definir_stagiaire(uuid, boolean) to authenticated;

create or replace function public.recalculer_cotisation(p_family uuid, p_annee text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_annee text := coalesce(p_annee, (select annee_courante from parametres where id = 1));
  n int;
  m numeric;
begin
  if p_family is null then return; end if;
  -- Exempté = inscrit cette année, et uniquement dans des classes sans cotisation
  select count(*) into n from students s
  where s.family_id = p_family and s.statut = 'ACTIF'
    and not (exists (select 1 from class_students cs join classes c on c.id = cs.class_id
                     where cs.student_id = s.id and c.annee_scolaire = v_annee)
             and not exists (select 1 from class_students cs join classes c on c.id = cs.class_id
                             where cs.student_id = s.id and c.annee_scolaire = v_annee and not c.exempte_cotisation));
  if n = 0 then
    m := 0;
  else
    select montant into m from bareme_cotisation
    where annee_scolaire = v_annee and nb_enfants <= n order by nb_enfants desc limit 1;
    if m is null then return; end if;          -- pas de barème défini pour cette année
  end if;
  insert into cotisations (family_id, annee_scolaire, montant_du) values (p_family, v_annee, m)
  on conflict (family_id, annee_scolaire) do update set montant_du = excluded.montant_du;
end $$;

select count(public.recalculer_cotisation(id)) from public.families;
