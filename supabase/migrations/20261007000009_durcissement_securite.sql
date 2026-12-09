-- =============================================================================
-- Madrassa — 9 : durcissement de la sécurité (suite à l'audit, voir docs/AUDIT_SECURITE.md)
-- =============================================================================

-- ---------- F1 (critique) : fonctions internes appelables depuis le client -----
-- Supabase accorde par défaut EXECUTE sur toute nouvelle fonction aux rôles anon/authenticated.
-- appliquer_demande() (SECURITY DEFINER) pouvait ainsi être appelée directement pour contourner la modération.
-- Correctif : on retire tout, puis on ré-accorde une liste blanche explicite.
revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Fonctions utilisées par les politiques RLS (évaluées avec les droits de l'appelant)
grant execute on function
  public.real_role(), public.active_impersonation_target(), public.app_uid(), public.is_impersonating(),
  public.app_role(), public.is_admin(), public.is_staff(), public.can_write(), public.my_family_id(),
  public.teaches_class(uuid), public.in_my_class(uuid, uuid), public.teaches_student(uuid),
  public.teaches_family(uuid), public.family_owns_student(uuid), public.sans_accents(text)
to authenticated;

-- RPC appelées par l'application (chacune vérifie elle-même le rôle)
grant execute on function
  public.whoami(), public.start_impersonation(uuid, integer), public.stop_impersonation(),
  public.decider_demande(uuid, public.pc_statut, text), public.calculer_cotisations(text), public.stats_admin(),
  public.importer_donnees(jsonb), public.supprimer_famille(uuid)
to authenticated;

-- Réservées aux fonctions Edge (clé de service) : jamais au client
grant execute on function public.enregistrer_paiement_helloasso(bigint, bigint, bigint, integer, timestamptz) to service_role;
-- appliquer_demande(), recalculer_cotisation() et les fonctions de trigger : aucun accès direct (les triggers s'exécutent quand même).

-- ---------- F2 : notes internes visibles des familles et des professeurs -------
-- La RLS filtre des LIGNES, pas des colonnes : notes_internes était lisible par la famille elle-même.
create table public.family_private (
  family_id  uuid primary key references public.families (id) on delete cascade,
  notes      text
);
insert into public.family_private (family_id, notes) select id, notes_internes from public.families where notes_internes is not null;
alter table public.families drop column notes_internes;
alter table public.family_private enable row level security;
create policy family_private_staff on public.family_private for all to authenticated
  using ((select is_staff()))
  with check ((select is_staff()) and (select can_write()));

-- ---------- F3 : minimisation des données pour les professeurs (RGPD) ---------
-- Les professeurs lisaient la fiche famille complète (adresse, e-mail…). Ils n'ont besoin que des noms et téléphones.
drop policy families_select on public.families;
create policy families_select on public.families for select to authenticated
  using ((select is_staff()) or id = (select my_family_id()));

create or replace function public.roster_classe(p_class uuid)
returns table (id uuid, nom text, prenom text, family jsonb)
language sql stable security definer set search_path = public as $$
  select s.id, s.nom, s.prenom,
         case when f.id is null then null else jsonb_build_object(
           'id', f.id, 'nom_famille', f.nom_famille,
           'resp1_prenom', f.resp1_prenom, 'resp1_nom', f.resp1_nom, 'resp1_lien', f.resp1_lien, 'resp1_tel', f.resp1_tel,
           'resp2_prenom', f.resp2_prenom, 'resp2_nom', f.resp2_nom, 'resp2_lien', f.resp2_lien, 'resp2_tel', f.resp2_tel) end
  from class_students cs
  join students s on s.id = cs.student_id
  left join families f on f.id = s.family_id
  where cs.class_id = p_class and s.statut = 'ACTIF'
    and (teaches_class(p_class) or is_staff())
  order by s.nom, s.prenom
$$;
grant execute on function public.roster_classe(uuid) to authenticated;

-- ---------- F4 : champs d'audit falsifiables depuis le client -----------------
create or replace function public.trg_force_saisi_par() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then new.saisi_par := auth.uid(); end if;
  return new;
end $$;
create trigger attendance_saisi_par before insert or update on public.attendance for each row execute function public.trg_force_saisi_par();
create trigger grades_saisi_par before insert or update on public.grades for each row execute function public.trg_force_saisi_par();

-- ---------- F5 : bornes sur les paiements saisis --------------------------------
alter table public.payments add constraint montant_plausible check (montant <= 10000);
create or replace function public.trg_payment_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.date_paiement > now() + interval '1 day' then
    raise exception 'Date de paiement dans le futur refusée.';
  end if;
  -- Marqueur posé uniquement par enregistrer_paiement_helloasso() (non appelable par le client)
  if new.mode_paiement = 'HELLOASSO' and coalesce(current_setting('madrassa.webhook_helloasso', true), '') <> 'on' then
    raise exception 'Un paiement HelloAsso ne peut être enregistré que par la confirmation automatique.';
  end if;
  new.reference_recu := 'R' || left(new.annee_scolaire, 4) || '-' || lpad(nextval('public.recu_seq')::text, 5, '0');
  new.encaisse_par   := coalesce(auth.uid(), new.encaisse_par);
  if coalesce(trim(new.encaisse_par_nom), '') = '' then
    select trim(coalesce(prenom, '') || ' ' || nom) into new.encaisse_par_nom from profiles where id = new.encaisse_par;
  end if;
  new.annule := false; new.annule_motif := null; new.annule_par := null; new.annule_le := null;
  return new;
end $$;

-- ---------- F6 : taille des demandes (anti-abus) -------------------------------
alter table public.pending_changes add constraint donnees_taille check (octet_length(donnees_proposees::text) < 20000);
alter table public.pending_changes add constraint commentaire_taille check (commentaire_auteur is null or length(commentaire_auteur) <= 1000);
