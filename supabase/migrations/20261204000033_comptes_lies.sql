-- Migration 33 (04/12/2026) : comptes liés prof <-> famille.
-- Une mouallima dont l'e-mail est aussi celui de sa famille se connecte avec cet e-mail sur son compte PROF
-- (par défaut) ; le compte famille passe sur l'identifiant code famille (F012…) et les deux comptes sont liés.
-- Bandeau « MODE PROF » / « MODE FAMILLE » + bouton de bascule (fonction Edge changer-compte).
-- Seul l'administrateur écrit dans profiles (politique profiles_write) : un utilisateur ne peut pas se lier lui-même.

alter table public.profiles add column if not exists compte_lie uuid references public.profiles (id) on delete set null;
alter table public.profiles drop constraint if exists compte_lie_pas_soi;
alter table public.profiles add constraint compte_lie_pas_soi check (compte_lie is null or compte_lie <> id);

-- Compte lié du compte RÉELLEMENT connecté (pas l'identité du mode test) ; liaison réciproque et compte actif exigés.
create or replace function public.mon_compte_lie()
returns table (id uuid, role public.app_role, prenom text, nom text)
language sql stable security definer set search_path = public as $$
  select l.id, l.role, l.prenom, l.nom
    from profiles p join profiles l on l.id = p.compte_lie and l.compte_lie = p.id
   where p.id = auth.uid() and l.actif
$$;
revoke all on function public.mon_compte_lie() from public, anon;
grant execute on function public.mon_compte_lie() to authenticated;
