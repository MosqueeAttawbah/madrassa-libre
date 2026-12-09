-- 31 (21/11/2026) — l'accueil et les do'as ne sont PLUS désignés automatiquement.
-- C'est le directeur (ou une professeure qui a ses droits) qui ajoute / modifie la personne en charge.
-- Le rappel de la veille (notification + e-mail) reste envoyé à la personne choisie.

-- Plus de calcul automatique : les désignations non choisies par la direction sont retirées
delete from public.permanences where not manuel and date_seance >= current_date;
delete from public.permanences where prof_id is null;

create or replace function public.generer_permanences(p_debut date default current_date, p_fin date default current_date + 63)
returns int language sql as $$ select 0 $$;   -- conservée pour compatibilité, ne désigne plus personne

drop trigger if exists edt_recalcul on public.emploi_du_temps;
drop trigger if exists absences_recalcul on public.absences_profs;
drop trigger if exists jours_cours_recalcul on public.jours_cours;
drop trigger if exists vacances_recalcul on public.periodes_vacances;
drop function if exists public.trg_recalculer_permanences();

-- Ajouter / modifier / retirer (p_prof null) la personne en charge
create or replace function public.choisir_permanence(p_date date, p_creneau text, p_role text, p_prof uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_write() or not (a_droits_direction() or is_admin()) then raise exception 'Réservé à la direction.'; end if;
  if p_creneau not in ('MATIN', 'APRES_MIDI') or p_role not in ('ACCUEIL', 'DOUA') then raise exception 'Créneau invalide.'; end if;
  if p_date < current_date then raise exception 'Créneau passé.'; end if;
  if p_prof is null then
    delete from permanences where date_seance = p_date and creneau = p_creneau and role = p_role;
    return;
  end if;
  if not exists (select 1 from profiles where id = p_prof and role = 'professeur' and actif) then raise exception 'Professeur inconnu.'; end if;
  if exists (select 1 from permanences where date_seance = p_date and creneau = p_creneau and role <> p_role and prof_id = p_prof) then
    raise exception 'Elle fait déjà l''autre rôle sur ce créneau.';
  end if;
  insert into permanences (date_seance, creneau, role, prof_id, manuel) values (p_date, p_creneau, p_role, p_prof, true)
  on conflict (date_seance, creneau, role) do update set prof_id = p_prof, manuel = true,
    notifie_le = case when permanences.prof_id is distinct from p_prof then null else permanences.notifie_le end;
end $$;

-- Le rappel n'appelle plus le calcul automatique
create or replace function public.rappeler_permanences() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with a as (
    update permanences pm set notifie_le = now()
     where pm.date_seance = current_date + 1 and pm.notifie_le is null and pm.prof_id is not null
    returning pm.*
  )
  insert into notifications (profile_id, titre, corps, lien, par_email)
  select a.prof_id,
         case a.role when 'ACCUEIL' then 'Demain : accueil' else 'Demain : do''as' end,
         format('Rappel : demain %s (%s), c''est vous qui %s. Merci d''arriver un peu en avance. Qu''Allah vous récompense.',
                to_char(a.date_seance, 'DD/MM'), case a.creneau when 'MATIN' then 'matin' else 'après-midi' end,
                case a.role when 'ACCUEIL' then 'faites l''accueil' else 'faites les do''as' end),
         '/planning', true
  from a;
  get diagnostics n = row_count;
  return n;
end $$;

-- Présence d'une professeure à une demi-journée (calendrier vert / rouge) : présente = on retire l'absence
create or replace function public.definir_presence_prof(p_prof uuid, p_date date, p_creneau text, p_present boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_write() or not (a_droits_direction() or is_admin()) then raise exception 'Réservé à la direction.'; end if;
  if p_creneau not in ('MATIN', 'APRES_MIDI') then raise exception 'Créneau invalide.'; end if;
  if p_present then
    delete from absences_profs where prof_id = p_prof and date_absence = p_date and creneau = p_creneau;
  else
    insert into absences_profs (prof_id, date_absence, creneau) values (p_prof, p_date, p_creneau)
    on conflict (prof_id, date_absence, creneau) do nothing;
  end if;
end $$;
grant execute on function public.definir_presence_prof(uuid, date, text, boolean) to authenticated;
