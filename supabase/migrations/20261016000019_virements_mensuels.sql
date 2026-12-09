-- =============================================================================
-- Madrassa — 19 : virements mensuels (virements permanents des familles)
--   * le secrétariat note, pour les familles concernées, le montant et le jour du virement mensuel ;
--   * chaque mois, le virement attendu apparaît dans « Valider les virements automatiques » ;
--   * il n'est enregistré comme paiement (mode VIREMENT, reçu, notification à la famille) qu'une fois
--     la réception confirmée sur le relevé bancaire. « Non reçu » est noté, et peut être corrigé ensuite.
-- =============================================================================

create table public.virements_permanents (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families (id) on delete cascade,
  montant     numeric(10, 2) not null check (montant > 0),
  jour        smallint not null check (jour between 1 and 31),     -- jour du mois du virement
  date_debut  date not null default current_date,
  date_fin    date,
  titulaire   text check (titulaire is null or length(titulaire) <= 120),   -- nom affiché sur le relevé
  note        text check (note is null or length(note) <= 300),
  actif       boolean not null default true,
  cree_par    uuid references public.profiles (id) on delete set null,
  cree_le     timestamptz not null default now(),
  check (date_fin is null or date_fin >= date_debut)
);
create index virements_permanents_family_idx on public.virements_permanents (family_id);

create table public.virements_recus (
  virement_id    uuid not null references public.virements_permanents (id) on delete cascade,
  echeance       date not null,                        -- date à laquelle le virement était attendu
  statut         text not null check (statut in ('RECU', 'NON_RECU')),
  montant        numeric(10, 2),
  date_reception date,
  payment_id     uuid references public.payments (id),
  decide_par     uuid references public.profiles (id) on delete set null,
  decide_le      timestamptz not null default now(),
  primary key (virement_id, echeance)
);

alter table public.virements_permanents enable row level security;
alter table public.virements_recus enable row level security;
create policy virements_select on public.virements_permanents for select to authenticated
  using ((select is_staff()) or family_id = (select my_family_id()));
create policy virements_write on public.virements_permanents for all to authenticated
  using ((select is_staff()) and (select can_write())) with check ((select is_staff()) and (select can_write()));
create policy virements_recus_select on public.virements_recus for select to authenticated
  using ((select is_staff()) or exists (select 1 from virements_permanents v where v.id = virement_id and v.family_id = (select my_family_id())));
-- Écritures de virements_recus : uniquement par valider_virement()

create or replace function public.trg_virement_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.cree_par := auth.uid(); new.cree_le := now(); end if;
  new.titulaire := nullif(trim(new.titulaire), '');
  new.note := nullif(trim(new.note), '');
  return new;
end $$;
create trigger virements_before_write before insert or update on public.virements_permanents
  for each row execute function public.trg_virement_before_write();

-- ---------- Échéances : un virement attendu par mois, du début à aujourd'hui ----------
create or replace function public.echeances_virement(v public.virements_permanents, p_jusqua date default current_date)
returns setof date language sql stable set search_path = public as $$
  select e from (
    -- jour 31 en avril → 30 avril ; jour 30 en février → dernier jour de février
    select m::date + least(v.jour, extract(day from (m + interval '1 month' - interval '1 day'))::int) - 1 e
    from generate_series(date_trunc('month', v.date_debut::timestamp), date_trunc('month', least(p_jusqua, coalesce(v.date_fin, p_jusqua))::timestamp),
                         interval '1 month') g(m)
  ) x
  where e >= v.date_debut and e <= p_jusqua and (v.date_fin is null or e <= v.date_fin)
$$;

create or replace function public.virements_a_valider()
returns table (virement_id uuid, family_id uuid, nom_famille text, code_famille text, resp1_prenom text, titulaire text,
               echeance date, montant numeric, statut text)
language sql stable security definer set search_path = public as $$
  select v.id, f.id, f.nom_famille, f.code_famille, f.resp1_prenom, v.titulaire, e.e, v.montant, r.statut
  from virements_permanents v
  join families f on f.id = v.family_id
  cross join lateral echeances_virement(v) e(e)
  left join virements_recus r on r.virement_id = v.id and r.echeance = e.e
  where is_staff() and v.actif and (r.statut is null or r.statut = 'NON_RECU')
  order by r.statut nulls first, e.e, f.nom_famille
$$;

-- ---------- Validation : reçu → paiement enregistré ; non reçu → noté ----------
create or replace function public.valider_virement(p_virement uuid, p_echeance date, p_recu boolean,
                                                   p_montant numeric default null, p_date date default null)
returns json language plpgsql security definer set search_path = public as $$
declare
  v       virements_permanents;
  v_deja  text;
  v_pay   uuid;
  v_ref   text;
  v_mont  numeric := coalesce(p_montant, 0);
begin
  if not (is_staff() and can_write()) then raise exception 'Accès refusé.'; end if;
  select * into v from virements_permanents where id = p_virement;
  if v.id is null then raise exception 'Virement introuvable.'; end if;
  if not exists (select 1 from echeances_virement(v) e where e = p_echeance) then
    raise exception 'Ce virement n''est pas attendu à cette date.';
  end if;
  select statut into v_deja from virements_recus where virement_id = p_virement and echeance = p_echeance for update;
  if v_deja = 'RECU' then raise exception 'Ce virement a déjà été enregistré.'; end if;

  if p_recu then
    if p_montant is null then v_mont := v.montant; end if;
    if v_mont <= 0 then raise exception 'Montant invalide.'; end if;
    insert into payments (family_id, annee_scolaire, date_paiement, montant, mode_paiement, encaisse_par_nom, commentaire)
    values (v.family_id, (select annee_courante from parametres where id = 1), coalesce(p_date, p_echeance)::timestamptz + interval '12 hours',
            v_mont, 'VIREMENT', '', format('Virement mensuel du %s', to_char(p_echeance, 'DD/MM/YYYY')))
    returning id, reference_recu into v_pay, v_ref;
  end if;

  insert into virements_recus (virement_id, echeance, statut, montant, date_reception, payment_id, decide_par)
  values (p_virement, p_echeance, case when p_recu then 'RECU' else 'NON_RECU' end,
          case when p_recu then v_mont end, case when p_recu then coalesce(p_date, p_echeance) end, v_pay, auth.uid())
  on conflict (virement_id, echeance) do update set statut = excluded.statut, montant = excluded.montant,
    date_reception = excluded.date_reception, payment_id = excluded.payment_id, decide_par = excluded.decide_par, decide_le = now();

  insert into audit_log (acteur_id, action, cible, cible_id, details)
  values (auth.uid(), case when p_recu then 'VIREMENT_RECU' else 'VIREMENT_NON_RECU' end, 'virements_permanents', p_virement,
          jsonb_build_object('echeance', p_echeance, 'montant', case when p_recu then v_mont end, 'reference', v_ref));
  return json_build_object('payment_id', v_pay, 'reference', v_ref);
end $$;

revoke execute on function public.echeances_virement(public.virements_permanents, date) from public, anon;
revoke execute on function public.virements_a_valider() from public, anon;
revoke execute on function public.valider_virement(uuid, date, boolean, numeric, date) from public, anon;
grant execute on function public.echeances_virement(public.virements_permanents, date) to authenticated;
grant execute on function public.virements_a_valider() to authenticated;
grant execute on function public.valider_virement(uuid, date, boolean, numeric, date) to authenticated;
