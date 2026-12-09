-- =============================================================================
-- Madrassa — 4 : compléments exigés par la spec UX (SPEC-madrassa.md)
--   - minutes de retard (bottom sheet « Retard »)
--   - évaluations avec intitulé, barème et coefficient (saisie de notes)
--   - horaire structuré des classes (badge « Appel à faire », prochain créneau)
--   - commentaire obligatoire en cas de refus d'une demande
-- =============================================================================

alter table public.attendance
  add column minutes_retard smallint check (minutes_retard is null or minutes_retard between 1 and 240);

alter table public.grades
  add column intitule    text,
  add column bareme      numeric(5, 2) not null default 20 check (bareme > 0),
  add column coefficient numeric(4, 2) not null default 1  check (coefficient > 0);
alter table public.grades drop constraint grades_note_check;
alter table public.grades add constraint grades_note_bareme check (note is null or (note >= 0 and note <= bareme));
create index grades_eval_idx on public.grades (class_id, date, intitule);

alter table public.classes
  add column jour_semaine smallint check (jour_semaine between 0 and 6),   -- 0 = dimanche (comme JS Date.getDay)
  add column heure_debut  time,
  add column heure_fin    time;

create or replace function public.decider_demande(p_id uuid, p_decision public.pc_statut, p_motif text default null)
returns public.pending_changes
language plpgsql security invoker set search_path = public as $$
declare r public.pending_changes;
begin
  if p_decision not in ('APPROUVE', 'REJETE') then
    raise exception 'Décision invalide.';
  end if;
  if p_decision = 'REJETE' and coalesce(trim(p_motif), '') = '' then
    raise exception 'Un commentaire est obligatoire pour refuser une demande.';
  end if;
  update pending_changes
     set statut = p_decision,
         motif_rejet = case when p_decision = 'REJETE' then trim(p_motif) end
   where id = p_id
  returning * into r;
  if r.id is null then raise exception 'Demande introuvable ou accès refusé.'; end if;
  return r;
end $$;

-- Vue d'ensemble admin (une seule requête)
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
    'encaisse_mois', (
      select coalesce(sum(montant), 0) from payments
      where not annule and date_paiement >= date_trunc('month', now())),
    'reste_a_recouvrer', (select coalesce(sum(greatest(solde, 0)), 0) from family_balance),
    'demandes_en_attente', (select count(*) from pending_changes where statut = 'EN_ATTENTE'),
    'encaissements_par_mois', (
      select coalesce(json_agg(m order by m.mois), '[]'::json) from (
        select to_char(date_trunc('month', date_paiement), 'YYYY-MM') as mois, sum(montant) as total
        from payments where not annule and annee_scolaire = annee
        group by 1) m),
    'presence_par_semaine', (
      select coalesce(json_agg(s order by s.semaine), '[]'::json) from (
        select to_char(date_trunc('week', date_seance), 'YYYY-MM-DD') as semaine,
               round(100.0 * count(*) filter (where statut in ('PRESENT', 'RETARD')) / count(*), 1) as taux
        from attendance where date_seance > current_date - 84
        group by 1) s)
  ) into res;
  return res;
end $$;

revoke execute on function public.stats_admin() from public, anon;
grant execute on function public.stats_admin() to authenticated;
