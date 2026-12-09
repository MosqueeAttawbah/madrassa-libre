# Audit de sécurité : rapport de durcissement (07/10/2026)

**Périmètre** :
- base de données : RLS, fonctions, triggers ;
- fonctions Edge ;
- application web / APK ;
- configuration Android.

**Données sensibles** : mineurs (présences, notes), finances, coordonnées.

**Méthode** :
- relecture du code avec une approche d'attaquant ;
- tests d'attaque automatisés (`npm run test:sql`, sections « tentatives d'attaque »), exécutés sur PostgreSQL (PGlite) avec **les mêmes droits par défaut que Supabase** ;
- vérification du bundle de production.

## 1. Vulnérabilités trouvées et corrigées

| # | Gravité | Constat | Correctif | Preuve |
|---|---|---|---|---|
| F1 | **Critique** | Supabase accorde par défaut `EXECUTE` sur toute fonction aux rôles `anon` et `authenticated`. La fonction interne `appliquer_demande()` (SECURITY DEFINER) était donc appelable directement : **une famille pouvait créer ou modifier des données sans validation de l'administrateur**. Reproduit sur l'état d'avant correctif. Via l'API REST, l'appel est très probablement possible aussi (PostgREST accepte les arguments composites en JSON). | Migration 9 : retrait de tous les droits, puis **liste blanche** explicite ; fermeture par défaut des futures fonctions (`alter default privileges`). `appliquer_demande()` refuse en outre tout appel hors trigger (`pg_trigger_depth`). | Tests « appel direct de appliquer_demande », « recalculer_cotisation », « anonyme : aucune fonction » |
| F2 | Élevée | `families.notes_internes` (notes du secrétariat) était **lisible par la famille concernée** : la RLS filtre des lignes, pas des colonnes. | Notes déplacées dans `family_private`, réservée au personnel. | Test « notes internes » |
| F3 | Moyenne (RGPD) | Les professeurs lisaient la fiche famille complète de leurs élèves. | **Révisé (migration 10), sur décision du responsable** : l'accès complet en lecture est voulu (adresse, e-mail, deux responsables), mais **limité aux familles de leurs propres élèves**, sans notes internes ni droit d'écriture. À mentionner dans l'information RGPD donnée aux familles. | Tests « fiche famille de SES élèves », « famille dont il n'a aucun élève », « jamais les notes internes » |
| F4 | Moyenne | APK : `allowBackup="true"`, donc le **jeton de session** pouvait être extrait par sauvegarde (cloud ou adb). | `allowBackup="false"`, `data_extraction_rules.xml` excluant tout, `usesCleartextTraffic="false"`. | Manifeste |
| F5 | Moyenne | Paiement en ligne : sans garde-fou, un membre du personnel aurait pu saisir à la main un paiement « HelloAsso » fictif. | Mode `HELLOASSO` accepté **uniquement** depuis `enregistrer_paiement_helloasso()`, elle-même réservée à la clé de service. | Tests HelloAsso |
| F6 | Faible | Champ `saisi_par` (présences, notes) falsifiable par le client. | Forcé à l'identité réelle par un trigger. | Test « saisi_par forcé » |
| F7 | Faible | Paiements datés dans le futur ou aux montants aberrants acceptés. | Refus au-delà de J+1 et au-delà de 10 000 €. | Tests dédiés |
| F8 | Faible | **Injection de formules** dans l'export CSV : une adresse commençant par `=` s'exécutait dans Excel. | Préfixe `'` sur les valeurs non numériques commençant par `= + - @`. | `exportBalancesCsv` |
| F9 | Faible | Demandes de modification de taille illimitée (déni de service, stockage). | Limite de 20 ko pour les données et 1 000 caractères pour le commentaire. | Test « demande surdimensionnée » |

## 2. Points vérifiés et conformes

- **Étanchéité inter-familles** : une famille ne lit ni ne modifie les élèves, présences, notes, paiements, demandes ou relances d'une autre famille, **même en visant directement un identifiant**. Couvert par environ 15 tests.
- **Mode test (impersonation)** :
  - aucun jeton n'est fabriqué ni transmis ;
  - l'admin garde son propre jeton, et la base applique les droits de la cible en **lecture seule stricte** ;
  - durée de 30 minutes au maximum ;
  - impossible d'usurper un autre admin ;
  - chaque session est journalisée.

  Il n'existe aucune porte dérobée côté client : tout est décidé par la base à partir du jeton.
- **Finances** :
  - un paiement saisi ne peut plus être modifié (seulement annulé, avec motif) ;
  - le numéro de reçu est généré par la base ;
  - le solde est **calculé par la base** ;
  - le paiement en ligne est plafonné au solde côté serveur ;
  - dans les relances, les montants sont recalculés par le serveur ;
  - la confirmation HelloAsso est revérifiée auprès de l'API, avec une écriture idempotente.
- **Secrets** :
  - le bundle de production a été inspecté : il ne contient que l'URL et la clé publique `anon`, prévues pour être publiques et protégées par la RLS ;
  - les secrets HelloAsso et Brevo et la clé de service n'existent que dans les secrets des fonctions Edge ;
  - le script de build **bloque** la publication si l'un d'eux apparaît dans `.env` ou dans le bundle ;
  - le jeton OAuth HelloAsso est stocké dans une table sans aucun droit client.
- **Injections** :
  - aucune requête SQL n'est construite par concaténation : PostgREST et les RPC sont paramétrés, et `format()` n'est utilisé que pour des messages ;
  - React échappe tout affichage, et le code ne contient aucun `dangerouslySetInnerHTML` ;
  - les liens WhatsApp, SMS et mailto sont encodés (`encodeURIComponent`) ;
  - les entrées sont validées par zod côté client **et** par des contraintes SQL côté serveur.
- **Webhook** : secret d'URL comparé en temps constant, et le contenu reçu n'est pas cru (relecture via l'API HelloAsso).
- **Web** : CSP stricte (`script-src 'self'`, `frame-ancestors 'none'`), HSTS, `nosniff`, `Permissions-Policy` (`vercel.json`, `_headers`).

## 3. Recommandations restantes (configuration ou organisation, hors code)

1. **Supabase Auth** :
   - activer la **double authentification (TOTP)** pour les comptes admin et secrétariat ;
   - activer la protection contre les mots de passe compromis ;
   - imposer 10 caractères minimum ;
   - garder les limites de tentatives par défaut.
2. **Désactiver les inscriptions publiques**, ce qui était déjà prévu.
3. **Sauvegardes** : plan Pro avec restauration à un instant donné (PITR), ou export SQL hebdomadaire chiffré.
4. **RGPD** :
   - tenir un registre des traitements ;
   - informer les parents (mentions dans l'application et au moment de l'inscription) ;
   - fixer une durée de conservation, par exemple suppression des élèves radiés après 3 ans (tâche planifiée à ajouter) ;
   - héberger dans l'UE.
5. **Rotation des secrets** (HelloAsso, Brevo, clé de service) au moindre départ d'un membre du bureau. Pour HelloAsso : le Client Secret a été communiqué dans une conversation avec un assistant, donc une régénération par précaution est conseillée à terme.
6. **APK** : ajouter une CSP par `<meta>` pour l'application packagée (la CSP actuelle couvre la version web).
7. **Journal d'audit** : le consulter régulièrement (modes test, annulations de paiements, imports, suppressions).

## 4. Contre-audit du 13/11/2026

**Méthode** : avertissements de sécurité Supabase sur la production (`supabase db advisors`), sondage en direct de l'API avec la clé publique (sans connexion), relecture des fonctions Edge et du relais Vercel, `npm audit`, vérification de ce qui est envoyé chez Vercel.

| # | Gravité | Constat | Correctif | Preuve |
|---|---|---|---|---|
| G1 | **Élevée** | `envoyer-identifiants` (appelable sans connexion) : l'e-mail saisi servait de motif `ilike` sans échapper `%` et `_`. « a%@gmail.com » visait toutes les familles en a…@gmail.com et **réinitialisait leurs mots de passe** (identifiants envoyés à une adresse inexistante → familles bloquées). | `%` et `\` refusés, jokers échappés. | Test sur le code réel du fichier |
| G2 | Moyenne | Régression de F1 : les fonctions créées depuis la migration 13 étaient exécutables **sans connexion** (31 fonctions). Cause : `alter default privileges IN SCHEMA … revoke` ne peut pas retirer le droit global accordé à PUBLIC. Leurs contrôles internes tenaient (sondage en direct : rien d'exploitable), mais une seule barrière. | Migration 22 : forme globale du `revoke`, verrouillage de toutes les fonctions (sauf `demander_acces`), plus aucun droit anonyme sur les tables, fonctions de déclencheur non appelables par l'API ; re-verrouillage hebdomadaire automatique. | Tests « anonyme : aucune fonction… », « fonction créée après coup… » |
| G3 | Moyenne | Une sauvegarde (`sauvegardes/…/functions.env`) contenant **tous les secrets serveur** était envoyée chez Vercel à chaque déploiement (non publique : 404, sources protégées par le compte Vercel). | `.vercelignore` : `sauvegardes`, `*.env`, `*.jks`. **Rotation des secrets conseillée.** | Test HTTP 404 |
| G4 | Faible | Statistiques Capgo (identifiant d'appareil) envoyées à plugin.capgo.app. | `statsUrl` / `channelUrl` vides (APK 1.9). | Code du plugin |
| G5 | Faible | zod < 4.6.6 : épuisement mémoire sur collections surdimensionnées. | zod 4.6.7, `npm audit` : 0 vulnérabilité. | |
| G6 | Faible | `config.toml` local : inscriptions ouvertes, mots de passe de 6 caractères (un `supabase config push` les aurait appliqués). Production vérifiée : inscriptions fermées. | Fichier aligné : inscriptions fermées, 10 caractères minimum, application et `creer-compte` à 10. | |
| G7 | Faible | `est_present`, `trg_set_updated_at` : `search_path` non figé. | Figé (migration 22). | Avertissements Supabase |

**Conforme** : relais Vercel (secret en temps constant, chemins HelloAsso uniquement), webhook HelloAsso, `creer-compte`, `envoyer-relances`, `helloasso-checkout` (contrôle du rôle), manifeste Android, aucune injection HTML, bundle sans secret, en-têtes HTTP (CSP, HSTS, X-Frame-Options…), région Supabase eu-west-3 (Paris).

**Reste à faire (réglages de comptes, hors code)** : protection contre les mots de passe compromis (avertissement Supabase `auth_leaked_password_protection`) et longueur minimale à 10 dans Supabase → Authentication ; double authentification des comptes Supabase, Vercel, HelloAsso, Brevo et Gmail de l'association ; rotation des secrets (G3) ; CSP `<meta>` de l'APK à tester sur téléphone avant activation ; `pg_trgm` dans le schéma public (avertissement sans risque pratique, déplacement non fait pour ne pas casser la recherche).
