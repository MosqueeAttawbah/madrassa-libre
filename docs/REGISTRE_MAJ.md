# Registre des mises à jour

Chaque mise à jour de dépendance ou de configuration est notée ici : date, contenu, vérifications faites.
Règle : jamais de mise à jour directement en production. D'abord en local (build + `npm run test:sql` + APK de test), puis déploiement de prévisualisation Vercel, puis production.
`npm audit` est relancé chaque mois.

## 07/12/2026 — suite à l'audit de sécurité externe

| Élément | Avant | Après | Remarque |
| --- | --- | --- | --- |
| react-router-dom | 7.18.4 | 7.18.7 | Corrige les 2 alertes « élevées » (non exploitables ici : pas de rendu serveur) |
| @capacitor/cli | 8.6.2 | 8.6.3 | Outil de développement ; cross-spawn passe en 7.1.2 (alerte critique corrigée), minimatch corrigé |
| @capacitor/android, @capacitor/core | 8.5.2 | 8.6.3 | Même version majeure |
| @capgo/capacitor-updater | 8.53.0 | 8.54.2 | Même version majeure |
| @supabase/supabase-js | 2.117.2 | 2.120.0 | Même version majeure |
| react, react-dom | 19.3.0 | 19.3.1 | Correctif |
| vite, tailwindcss, @vitejs/plugin-react, lucide-react, react-hook-form, zod, pglite, etc. | — | dernière version compatible | Aucune version majeure changée |
| xlsx 0.20.3 | téléchargé depuis cdn.sheetjs.com | copie locale `vendor/xlsx-0.20.3.tgz` | Empreinte sha512 identique ; le build ne dépend plus du CDN |
| index.html | zoom bloqué | zoom autorisé + meta description | Accessibilité (WCAG 1.4.4) |
| Pages connexion / mot de passe / validation suppression | pas de repère `main` | `<main>` | Accessibilité |
| vercel.json | — | `Cross-Origin-Opener-Policy: same-origin` ; Trusted Types en mode observation (`Content-Security-Policy-Report-Only`) | Passer Trusted Types en mode bloquant après une période sans alerte dans la console |

Vérifications : `npm run build` OK, `npm run test:sql` (étanchéité RLS) OK, APK de test compilée.

Reste signalé par `npm audit` : tar 7.5.24 (élevée), utilisé uniquement par l'outil @capacitor/cli pour décompresser ses propres modèles. La correction impose tar 8, que @capacitor/cli 8 n'accepte pas : à reprendre lors du passage à Capacitor 9.

Non fait volontairement (versions majeures, à tester séparément) : Capacitor 9, @hookform/resolvers 7, pglite 0.6.

## 07/12/2026 — double authentification administration / secrétariat

- Migration 42 : un compte admin ou secrétariat connecté avec son seul mot de passe n'a plus aucun droit (app_uid / real_role nuls) tant que le code de l'application d'authentification n'est pas saisi (session aal2).
- Écran `DoubleAuthPage` : enregistrement du téléphone (QR code, lien ou clé) la première fois, puis code à 6 chiffres à chaque connexion.
- Téléphone perdu : Supabase → Authentication → Users → le compte → supprimer le facteur MFA.
- Tests : `npm run test:sql` vérifie le blocage sans code et l'absence d'effet sur professeurs et familles.
- Ordre de mise en ligne : site d'abord (sans effet tant que la migration n'est pas appliquée), puis migration 42.

## 07/12/2026 — inscriptions, notice RGPD

- Migration 43 + écran « Inscriptions », carte « Réinscription » côté famille, formulaire HelloAsso d'inscription (option) : voir `docs/REINSCRIPTIONS.md`.
- Élèves actifs sans classe en rouge pâle dans « Élèves ».
- Politique de confidentialité complétée (accès des professeurs aux coordonnées, direction, double authentification, Gmail, transferts hors UE, inscriptions) ; notice d'une page aux parents : `docs/NOTICE_RGPD_PARENTS.html`.
- Mise en ligne : site (Vercel) d'abord, puis migrations 42 (blocage sans double authentification) et 43, puis fonction `helloasso-webhook`.
- Migration 44 : validation (signature électronique simple) de la notice RGPD à l'inscription / réinscription, preuve horodatée et versionnée ; notice papier saisie par le secrétariat ; case HelloAsso.

## 08/12/2026

- Accueil professeur et choix de classe (Appel / Notes) : filtre « Classes affichées » (toutes cochées par défaut) et pastille de couleur par classe (10 tons pâles LPC + nuancier libre). Réglage propre à chaque compte, mémorisé sur l'appareil. Aucune migration.
- Version **marque blanche** (migration 45) : tout ce qui est propre à une structure (nom, association, adresse, contact, IBAN, lien de paiement, logos, règlement intérieur) se règle dans Administration → Structure ; adresse du site, nom et identifiant Android par variables de build (`VITE_APP_URL`, `VITE_NOM_APPLI`, `VITE_ANDROID_ID`). Politique de confidentialité et notice RGPD (`/notice-rgpd.html`) remplies automatiquement. Licence AGPL v3.
- Mises à jour automatiques des autres structures : actions GitHub « Mise à jour automatique » (chaque nuit : tests, migrations, fonctions, site) et « Application Android (APK) ». Guide : `docs/INSTALLER_SA_STRUCTURE.md` ; règles pour publier : `docs/MAINTENANCE_MISES_A_JOUR.md`.
- Historique des migrations du projet Supabase réparé (42-44 enregistrées) : désormais `npx supabase db push --remote`.
