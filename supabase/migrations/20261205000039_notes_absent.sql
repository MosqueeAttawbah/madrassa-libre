-- Migration 39 (05/12/2026) : élève absent à une évaluation. La note reste vide ; « abs » au lieu de « non noté »
-- (bulletin : « abs » dans une matière où l'élève a été absent à toutes les évaluations notées). Les moyennes l'ignorent.
alter table public.grades add column if not exists absent boolean not null default false;
alter table public.grades add constraint absent_sans_note check (not absent or note is null);
