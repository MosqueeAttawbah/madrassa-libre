-- 2e e-mail de la famille (les relances partent aux deux adresses) — demande de l'association, 21/11/2026
alter table public.families add column if not exists email_secondaire text
  check (email_secondaire is null or email_secondaire ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');

create or replace view public.family_balance with (security_invoker = true) as
with p as (select annee_courante from public.parametres where id = 1)
select
  f.id                                                    as family_id,
  f.nom_famille,
  f.resp1_prenom,
  f.resp1_nom,
  f.resp1_tel,
  f.resp2_prenom,
  f.resp2_tel,
  f.email_principal,
  p.annee_courante                                        as annee_scolaire,
  coalesce(c.montant_du - c.remise, 0)                    as total_du,
  coalesce(r.total, 0)                                    as total_regle,
  coalesce(c.montant_du - c.remise, 0) - coalesce(r.total, 0) as solde,
  r.dernier_paiement,
  (select count(*) from public.students s where s.family_id = f.id and s.statut = 'ACTIF') as nb_eleves,
  f.resp2_nom,
  f.code_famille,
  f.email_secondaire
from public.families f
cross join p
left join public.cotisations c on c.family_id = f.id and c.annee_scolaire = p.annee_courante
left join lateral (
  select sum(pa.montant) as total, max(pa.date_paiement) as dernier_paiement
  from public.payments pa
  where pa.family_id = f.id and pa.annee_scolaire = p.annee_courante and not pa.annule
) r on true;
