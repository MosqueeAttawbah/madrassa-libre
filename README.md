# Madrassa — application de gestion (type Pronote)

> **Votre école veut l'utiliser ?** Suivez le guide pas à pas : [docs/INSTALLER_SA_STRUCTURE.md](docs/INSTALLER_SA_STRUCTURE.md).
> Chaque structure a sa propre base de données et reçoit automatiquement les mises à jour. Licence libre **GNU AGPL v3** (fichier `LICENSE`).
>
> Mise à disposition **gratuitement et sans contrepartie**. Don possible, si vous le souhaitez : il est versé directement à une mosquée, sans intermédiaire : https://www.helloasso.com/associations/association-cultuelle-musulmane-vendomoise/formulaires/8

Gestion d'une madrassa, d'une école ou d'une structure associative (de quelques dizaines à quelques centaines de familles) : appel, notes, bulletins, vie scolaire,
cotisations (paiement en ligne HelloAsso ou PayPal), demandes des professeures validées par la direction / le secrétariat.

- **Front** : Vite + React + TypeScript + Tailwind, PWA ; **Android** : Capacitor (`android/`).
- **Back** : Supabase (Postgres + RLS + fonctions SQL `security definer`, fonctions Edge Deno dans `supabase/functions/`).
- Hébergement web : Vercel.

## Lancer sans aucun accès au serveur (données fictives)

```bash
npm install
npm run demo          # http://localhost:5173/?demo=u-prof3  (comptes : u-prof1 directeur, u-prof3 prof, u-fam-1 famille, u-sec, u-admin)
npm run test:sql      # migrations + tests des droits (RLS) sur une base PGlite en mémoire
```

## Pour une revue de sécurité

- `supabase/migrations/` : schéma, politiques RLS, fonctions `security definer` (droits par rôle : admin, secrétariat, professeur, famille).
- `supabase/functions/` : création de comptes, bascule prof ↔ famille (`changer-compte`), paiements HelloAsso (checkout + webhook),
  notifications, suppression de paiement à double validation.
- `supabase/tests/rls.test.mjs` : tests des droits.
- `docs/AUDIT_SECURITE.md` : audit déjà réalisé et corrections ; `docs/REGISTRE_TRAITEMENTS.md` : RGPD.

Les secrets (`.env`, `supabase/functions/.env`, clé de service, keystore Android, `google-services.json`) et toutes les données
réelles (exports, identifiants, sauvegardes) sont volontairement **absents** de ce dépôt.

## Publier une mise à jour

Toute modification de `main` est installée chez toutes les structures la nuit suivante : lire d'abord
[docs/MAINTENANCE_MISES_A_JOUR.md](docs/MAINTENANCE_MISES_A_JOUR.md).
