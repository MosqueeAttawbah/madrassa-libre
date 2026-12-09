-- Madrassa — 46 (09/12/2026) : renommer une évaluation déjà créée (intitulé, matière, date), notes conservées.
-- Mêmes droits que la suppression (migration 41) : le professeur qui l'a créée, ou l'administrateur.
create or replace function public.modifier_evaluation(
  p_class uuid, p_date date, p_matiere text, p_intitule text,
  p_nouvel_intitule text, p_nouvelle_matiere text, p_nouvelle_date date
) returns int
language plpgsql security definer set search_path = public as $$
declare v_createur uuid; n int;
  v_int text := nullif(trim(coalesce(p_nouvel_intitule, '')), '');
  v_mat text := trim(coalesce(p_nouvelle_matiere, ''));
begin
  if not can_write() then raise exception 'Accès refusé.'; end if;
  if length(v_mat) not between 1 and 80 then raise exception 'Matière invalide.'; end if;
  if v_int is not null and length(v_int) > 120 then raise exception 'Intitulé trop long.'; end if;
  if p_nouvelle_date is null or p_nouvelle_date > current_date + 1 then raise exception 'Date invalide.'; end if;
  select cree_par into v_createur from grades
   where class_id = p_class and date = p_date and matiere = p_matiere and intitule is not distinct from p_intitule
   order by created_at, id limit 1;
  if not found then raise exception 'Évaluation introuvable.'; end if;
  if real_role() <> 'admin' and v_createur is distinct from auth.uid() then
    raise exception 'Seul le professeur qui a créé cette évaluation peut la modifier.';
  end if;
  if (p_nouvelle_date, v_mat, v_int) is distinct from (p_date, p_matiere, p_intitule)
     and exists (select 1 from grades where class_id = p_class and date = p_nouvelle_date and matiere = v_mat
                 and intitule is not distinct from v_int) then
    raise exception 'Une autre évaluation porte déjà ce nom, cette matière et cette date dans la classe.';
  end if;
  update grades set intitule = v_int, matiere = v_mat, date = p_nouvelle_date
   where class_id = p_class and date = p_date and matiere = p_matiere and intitule is not distinct from p_intitule;
  get diagnostics n = row_count;
  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), 'EVALUATION_MODIFIEE', 'classes', p_class,
          jsonb_build_object('avant', jsonb_build_object('date', p_date, 'matiere', p_matiere, 'intitule', p_intitule),
                             'apres', jsonb_build_object('date', p_nouvelle_date, 'matiere', v_mat, 'intitule', v_int), 'lignes', n));
  return n;
end $$;
revoke execute on function public.modifier_evaluation(uuid, date, text, text, text, text, date) from public, anon;
grant execute on function public.modifier_evaluation(uuid, date, text, text, text, text, date) to authenticated;
