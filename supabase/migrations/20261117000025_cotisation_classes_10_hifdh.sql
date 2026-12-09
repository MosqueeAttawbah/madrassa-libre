-- =============================================================================
-- Madrassa — 25 : règle de cotisation validée par l'association (17/11)
-- • Classe « sans cotisation » (10A/10B) : l'élève n'est PAS compté, même s'il suit aussi une autre classe.
-- • Classe « complémentaire » (HIFDH) : ne donne pas lieu à cotisation par elle-même ; l'élève qui suit
--   aussi une classe ordinaire (1 à 9) est compté pour celle-ci.
-- Ré-exécutable sans risque.
-- =============================================================================

alter table public.classes add column if not exists complementaire boolean not null default false;
comment on column public.classes.complementaire is 'Classe complémentaire (ex. HIFDH) : seule, elle ne compte pas dans la cotisation';

create or replace function public.recalculer_cotisation(p_family uuid, p_annee text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_annee text := coalesce(p_annee, (select annee_courante from parametres where id = 1));
  n int;
  m numeric;
begin
  if p_family is null then return; end if;
  select count(*) into n from students s
  where s.family_id = p_family and s.statut = 'ACTIF'
    -- aucune classe « sans cotisation » cette année
    and not exists (select 1 from class_students cs join classes c on c.id = cs.class_id
                    where cs.student_id = s.id and c.annee_scolaire = v_annee and c.exempte_cotisation)
    -- et pas uniquement des classes complémentaires
    and (not exists (select 1 from class_students cs join classes c on c.id = cs.class_id
                     where cs.student_id = s.id and c.annee_scolaire = v_annee)
         or exists (select 1 from class_students cs join classes c on c.id = cs.class_id
                    where cs.student_id = s.id and c.annee_scolaire = v_annee and not c.complementaire));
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

-- Classe passée complémentaire (ou l'inverse) → recalcul des familles de ses élèves
drop trigger if exists classes_exemption on public.classes;
create trigger classes_exemption after update of exempte_cotisation, complementaire on public.classes
  for each row when (old.exempte_cotisation is distinct from new.exempte_cotisation or old.complementaire is distinct from new.complementaire)
  execute function public.trg_classes_exemption();

update public.classes set complementaire = true where upper(nom_classe) = 'HIFDH';
select count(public.recalculer_cotisation(id)) from public.families;
