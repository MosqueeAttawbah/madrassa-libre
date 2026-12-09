-- Migration 35 (04/12/2026) : une évaluation enregistre tous les élèves de la classe ;
-- note ET palier vides = « non noté » (champ laissé vide par le professeur). Les moyennes ignorent ces lignes.
alter table public.grades drop constraint if exists note_ou_palier;
