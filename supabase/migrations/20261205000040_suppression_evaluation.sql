-- Migration 40 (05/12/2026) : une évaluation créée par erreur peut être supprimée en entier par les mêmes
-- personnes que celles qui peuvent la modifier (professeurs de la classe, administrateur), et plus seulement
-- par l'auteur de chaque note.
drop policy if exists grades_delete on public.grades;
create policy grades_delete on public.grades for delete to authenticated
  using ((select can_write()) and ((select is_admin()) or in_my_class(class_id, student_id)));
