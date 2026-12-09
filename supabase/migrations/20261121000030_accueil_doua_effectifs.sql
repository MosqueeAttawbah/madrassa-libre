-- 30 (21/11/2026) — demandes de l'association :
--   • À chaque demi-journée de cours : une professeure arrive en avance pour l'ACCUEIL, une autre fait les DO'AS.
--     Celles qui font la journée complète (matin ET après-midi ce jour-là) en sont exclues. Répartition équilibrée.
--     La professeure désignée est prévenue la veille (notification dans l'appli + e-mail si on le connaît).
--   • Planning sur plusieurs semaines, recalculé dès qu'un emploi du temps, une absence ou le calendrier change
--     (les choix faits à la main par la direction sont conservés).
--   • Gestion des effectifs (direction, professeurs avec les mêmes droits, admin) : professeur absent, remplacée ou non ;
--     une remplaçante qui a déjà une classe au même créneau = les deux classes fusionnent (exceptionnel).

-- ---------- Jours de cours (même règle que l'application) -----------------------------
-- Hors vacances : mercredi et samedi. Pendant les vacances : les jours cochés par la direction (emploi du temps du samedi).
create or replace function public.jours_de_cours(p_debut date, p_fin date)
returns table (jour date, type_jour smallint)
language sql stable security definer set search_path = public as $$
  select d::date,
         case when exists (select 1 from periodes_vacances v where d::date between v.debut and v.fin) then 6
              else extract(dow from d)::smallint end
  from generate_series(p_debut, least(p_fin, p_debut + 200), interval '1 day') d
  where case when exists (select 1 from periodes_vacances v where d::date between v.debut and v.fin)
             then exists (select 1 from jours_cours j where j.jour = d::date)
             else extract(dow from d) in (3, 6) end
$$;
grant execute on function public.jours_de_cours(date, date) to authenticated;

-- ---------- Emploi du temps des professeurs ------------------------------------------
-- jour : 3 = mercredi, 6 = samedi (les jours de vacances suivent l'emploi du temps du samedi)
create table if not exists public.emploi_du_temps (
  prof_id   uuid not null references public.profiles (id) on delete cascade,
  jour      smallint not null check (jour in (3, 6)),
  creneau   text not null check (creneau in ('MATIN', 'APRES_MIDI')),
  class_id  uuid references public.classes (id) on delete set null,
  primary key (prof_id, jour, creneau)
);
alter table public.emploi_du_temps enable row level security;
create policy edt_select on public.emploi_du_temps for select to authenticated using ((select is_staff()) or (select est_professeur()));
create policy edt_write on public.emploi_du_temps for all to authenticated
  using ((select can_write()) and ((select a_droits_direction()) or (select is_admin())))
  with check ((select can_write()) and ((select a_droits_direction()) or (select is_admin())));
grant select, insert, update, delete on public.emploi_du_temps to authenticated;

-- ---------- Absences et remplacements -------------------------------------------------
create table if not exists public.absences_profs (
  id              uuid primary key default gen_random_uuid(),
  prof_id         uuid not null references public.profiles (id) on delete cascade,
  date_absence    date not null,
  creneau         text not null check (creneau in ('MATIN', 'APRES_MIDI')),
  motif           text check (motif is null or length(motif) <= 200),
  remplacante_id  uuid references public.profiles (id) on delete set null,   -- null = non remplacée
  cree_par        uuid references public.profiles (id) on delete set null default auth.uid(),
  cree_le         timestamptz not null default now(),
  unique (prof_id, date_absence, creneau),
  check (remplacante_id is distinct from prof_id)
);
alter table public.absences_profs enable row level security;
create policy absences_select on public.absences_profs for select to authenticated using ((select is_staff()) or (select est_professeur()));
create policy absences_write on public.absences_profs for all to authenticated
  using ((select can_write()) and ((select a_droits_direction()) or (select is_admin())))
  with check ((select can_write()) and ((select a_droits_direction()) or (select is_admin())));
grant select, insert, update, delete on public.absences_profs to authenticated;

-- Professeurs présents sur un créneau (emploi du temps − absentes + remplaçantes), avec la classe tenue
create or replace function public.profs_presents(p_date date, p_creneau text)
returns table (prof_id uuid, class_id uuid, remplace uuid)
language sql stable security definer set search_path = public as $$
  with j as (select type_jour from jours_de_cours(p_date, p_date))
  select e.prof_id, e.class_id, null::uuid from emploi_du_temps e, j
   where e.jour = j.type_jour and e.creneau = p_creneau
     and not exists (select 1 from absences_profs a where a.prof_id = e.prof_id and a.date_absence = p_date and a.creneau = p_creneau)
  union all
  select a.remplacante_id, e.class_id, a.prof_id from absences_profs a
    join emploi_du_temps e on e.prof_id = a.prof_id and e.creneau = a.creneau
    join j on e.jour = j.type_jour
   where a.date_absence = p_date and a.creneau = p_creneau and a.remplacante_id is not null
$$;
grant execute on function public.profs_presents(date, text) to authenticated;

-- ---------- Planning accueil / do'a ------------------------------------------------------
create table if not exists public.permanences (
  id          uuid primary key default gen_random_uuid(),
  date_seance date not null,
  creneau     text not null check (creneau in ('MATIN', 'APRES_MIDI')),
  role        text not null check (role in ('ACCUEIL', 'DOUA')),
  prof_id     uuid references public.profiles (id) on delete set null,   -- null = personne de disponible
  manuel      boolean not null default false,                             -- choisi par la direction : conservé
  notifie_le  timestamptz,
  unique (date_seance, creneau, role)
);
alter table public.permanences enable row level security;
create policy permanences_select on public.permanences for select to authenticated using ((select is_staff()) or (select est_professeur()));
grant select on public.permanences to authenticated;

/** Professeures pouvant faire l'accueil / les do'as : présentes sur ce créneau, mais PAS sur l'autre créneau du même jour. */
create or replace function public.profs_eligibles(p_date date, p_creneau text)
returns setof uuid
language sql stable security definer set search_path = public as $$
  select distinct p.prof_id from profs_presents(p_date, p_creneau) p
  join profiles pr on pr.id = p.prof_id and pr.actif and pr.role = 'professeur'
  where p.prof_id not in (select prof_id from profs_presents(p_date, case p_creneau when 'MATIN' then 'APRES_MIDI' else 'MATIN' end) where prof_id is not null)
$$;

/**
 * (Re)calcule le planning de p_debut à p_fin (au plus tôt aujourd'hui) : les créneaux passés et les choix manuels
 * sont gardés ; sinon on prend la professeure éligible qui en a fait le moins depuis le début de l'année
 * (accueil + do'as, puis ce rôle), puis celle dont la dernière permanence est la plus ancienne.
 */
create or replace function public.generer_permanences(p_debut date default current_date, p_fin date default current_date + 63)
returns int
language plpgsql security definer set search_path = public as $$
declare
  d record; c text; r text; v_prof uuid; v_debut_annee date; n int := 0; v_autre uuid; v_ancien uuid;
begin
  p_debut := greatest(p_debut, current_date);
  v_debut_annee := make_date(case when extract(month from current_date) >= 9 then extract(year from current_date)::int
                                  else extract(year from current_date)::int - 1 end, 9, 1);
  -- créneaux qui ne sont plus des jours de cours
  delete from permanences pm where pm.date_seance between p_debut and p_fin and not pm.manuel
     and not exists (select 1 from jours_de_cours(p_debut, p_fin) j where j.jour = pm.date_seance);
  for d in select * from jours_de_cours(p_debut, p_fin) order by 1 loop
    foreach c in array array['MATIN', 'APRES_MIDI'] loop
      foreach r in array array['ACCUEIL', 'DOUA'] loop
        select prof_id into v_ancien from permanences where date_seance = d.jour and creneau = c and role = r;
        if exists (select 1 from permanences where date_seance = d.jour and creneau = c and role = r and manuel) then continue; end if;
        select prof_id into v_autre from permanences where date_seance = d.jour and creneau = c and role <> r;
        select e into v_prof from profs_eligibles(d.jour, c) e
         where e is distinct from v_autre
         order by (select count(*) from permanences x where x.prof_id = e and x.date_seance >= v_debut_annee
                     and (x.date_seance < d.jour or (x.date_seance = d.jour and x.creneau = 'MATIN' and c = 'APRES_MIDI'))),
                  (select count(*) from permanences x where x.prof_id = e and x.role = r and x.date_seance >= v_debut_annee and x.date_seance < d.jour),
                  (select max(x.date_seance) from permanences x where x.prof_id = e and x.date_seance < d.jour) nulls first,
                  (select nom || coalesce(prenom, '') from profiles where id = e)
         limit 1;
        insert into permanences (date_seance, creneau, role, prof_id) values (d.jour, c, r, v_prof)
        on conflict (date_seance, creneau, role) do update set prof_id = excluded.prof_id,
          notifie_le = case when permanences.prof_id is distinct from excluded.prof_id then null else permanences.notifie_le end;
        if v_ancien is distinct from v_prof then n := n + 1; end if;
      end loop;
    end loop;
  end loop;
  return n;
end $$;
revoke execute on function public.generer_permanences(date, date) from public, anon, authenticated;

-- Recalcul automatique quand l'emploi du temps, une absence ou le calendrier change
create or replace function public.trg_recalculer_permanences() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform generer_permanences(); return null; end $$;
drop trigger if exists edt_recalcul on public.emploi_du_temps;
create trigger edt_recalcul after insert or update or delete on public.emploi_du_temps for each statement execute function public.trg_recalculer_permanences();
drop trigger if exists absences_recalcul on public.absences_profs;
create trigger absences_recalcul after insert or update or delete on public.absences_profs for each statement execute function public.trg_recalculer_permanences();
drop trigger if exists jours_cours_recalcul on public.jours_cours;
create trigger jours_cours_recalcul after insert or update or delete on public.jours_cours for each statement execute function public.trg_recalculer_permanences();
drop trigger if exists vacances_recalcul on public.periodes_vacances;
create trigger vacances_recalcul after insert or update or delete on public.periodes_vacances for each statement execute function public.trg_recalculer_permanences();

-- La direction recalcule à la demande, ou choisit elle-même (choix conservé ; prof null = rendre au calcul automatique)
create or replace function public.recalculer_permanences() returns int
language plpgsql security definer set search_path = public as $$
begin
  if not can_write() or not (a_droits_direction() or is_admin()) then raise exception 'Réservé à la direction.'; end if;
  return generer_permanences();
end $$;
grant execute on function public.recalculer_permanences() to authenticated;

create or replace function public.choisir_permanence(p_date date, p_creneau text, p_role text, p_prof uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_write() or not (a_droits_direction() or is_admin()) then raise exception 'Réservé à la direction.'; end if;
  if p_creneau not in ('MATIN', 'APRES_MIDI') or p_role not in ('ACCUEIL', 'DOUA') then raise exception 'Créneau invalide.'; end if;
  if p_date < current_date then raise exception 'Créneau passé.'; end if;
  if p_prof is null then
    update permanences set manuel = false where date_seance = p_date and creneau = p_creneau and role = p_role;
    perform generer_permanences(p_date, p_date);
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
grant execute on function public.choisir_permanence(date, text, text, uuid) to authenticated;

-- Contacts des professeurs (e-mail / téléphone pour les rappels) : direction et admin
create or replace function public.maj_contact_prof(p_prof uuid, p_email text, p_tel text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_write() or not (a_droits_direction() or is_admin() or is_staff()) then raise exception 'Accès refusé.'; end if;
  if nullif(trim(p_email), '') is not null and trim(p_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail invalide.'; end if;
  update profiles set email_contact = nullif(trim(p_email), ''), telephone = nullif(trim(p_tel), '')
   where id = p_prof and role = 'professeur';
end $$;
grant execute on function public.maj_contact_prof(uuid, text, text) to authenticated;

-- Contacts lisibles par la direction (e-mail de contact, téléphone) pour l'écran effectifs
create or replace function public.contacts_profs()
returns table (id uuid, prenom text, nom text, telephone text, email_contact text, statut_prof text, actif boolean)
language sql stable security definer set search_path = public as $$
  select id, prenom, nom, telephone, email_contact, statut_prof, actif from profiles
  where role = 'professeur' and (a_droits_direction() or is_admin() or is_staff())
  order by nom, prenom
$$;
grant execute on function public.contacts_profs() to authenticated;

-- ---------- Rappel la veille (notification dans l'appli + e-mail) ------------------------
alter table public.notifications add column if not exists par_email boolean not null default false;

create or replace function public.rappeler_permanences() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform generer_permanences();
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
revoke execute on function public.rappeler_permanences() from public, anon, authenticated;

-- Tous les jours à 17 h UTC (18 h / 19 h heure de Paris) ; et un recalcul chaque nuit
do $$ begin
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('rappel-permanences', '0 17 * * *', 'select public.rappeler_permanences();');
exception when others then raise notice 'pg_cron indisponible (tests locaux ?) : %', sqlerrm;
end $$;

-- Emploi du temps de départ : chaque professeur principal sur les deux demi-journées du mercredi et du samedi
-- n'est PAS deviné (on ne sait pas qui vient quand) : la direction le remplit dans « Effectifs ».

-- Planning lisible par tous les professeurs (avec les noms)
create or replace function public.planning_permanences(p_debut date, p_fin date)
returns table (date_seance date, creneau text, role text, prof_id uuid, prof text, manuel boolean)
language sql stable security definer set search_path = public as $$
  select pm.date_seance, pm.creneau, pm.role, pm.prof_id, trim(coalesce(p.prenom, '') || ' ' || coalesce(p.nom, '')), pm.manuel
  from permanences pm left join profiles p on p.id = pm.prof_id
  where pm.date_seance between p_debut and least(p_fin, p_debut + 200) and (est_professeur() or is_staff())
  order by pm.date_seance, pm.creneau desc, pm.role
$$;
grant execute on function public.planning_permanences(date, date) to authenticated;

-- Nombre d'accueils / do'as depuis le début de l'année (équité), y compris prévus
create or replace function public.compteurs_permanences()
returns table (prof_id uuid, prof text, accueils int, douas int, faits int)
language sql stable security definer set search_path = public as $$
  with debut as (select make_date(case when extract(month from current_date) >= 9 then extract(year from current_date)::int
                                       else extract(year from current_date)::int - 1 end, 9, 1) d)
  select p.id, trim(coalesce(p.prenom, '') || ' ' || p.nom),
         count(*) filter (where pm.role = 'ACCUEIL')::int, count(*) filter (where pm.role = 'DOUA')::int,
         count(*) filter (where pm.date_seance < current_date)::int
  from profiles p join permanences pm on pm.prof_id = p.id, debut
  where pm.date_seance >= debut.d and (est_professeur() or is_staff())
  group by p.id, p.prenom, p.nom
  order by 2
$$;
grant execute on function public.compteurs_permanences() to authenticated;
