# Publication : Google Play Store et version web

## 1. Version web (secrétariat, administration, familles sur iPhone)

- **Vercel** : importer le dépôt, puis ajouter les variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`. Le fichier `vercel.json` gère déjà le routage de l'application et les en-têtes de sécurité (CSP stricte, HSTS, anti-iframe).
- **Netlify / Cloudflare Pages** : mêmes règles via `public/_redirects` et `public/_headers`.
- Dans Supabase, *Authentication → URL Configuration* : déclarer l'URL du site (liens magiques). Dans les secrets des fonctions, définir `APP_URL`, l'adresse de retour après un paiement HelloAsso.

## 2. Clé de signature (une seule fois)

```powershell
.\scripts\creer-keystore.ps1        # RSA 4096, valable 30 ans → %USERPROFILE%\madrassa-keystore\madrassa-upload.jks
```
- **Activer la signature d'application par Google Play** à la première publication (proposé par défaut). Le fichier ci-dessus devient alors une simple *clé d'importation* : en cas de perte, Google permet de la réinitialiser.
- Sauvegarder le `.jks` et son mot de passe **hors de l'ordinateur**. Ne jamais le mettre dans Git : `.gitignore` exclut déjà `*.jks` et `*.keystore`.

## 3. Construire le bundle `.aab`

```powershell
$env:MADRASSA_KEYSTORE = "$env:USERPROFILE\madrassa-keystore\madrassa-upload.jks"
$env:MADRASSA_KEY_ALIAS = 'madrassa'
$env:MADRASSA_KEYSTORE_PASSWORD = '…'          # à saisir, ne pas l'écrire dans un fichier
.\scripts\build-apk.ps1 -Bundle -VersionCode 1 -VersionName 1.0
# → livrables\Madrassa-1.0-1.aab ; à chaque mise à jour : VersionCode + 1
```
Le script **bloque la publication** si un secret serveur (clé de service Supabase, secret HelloAsso, clé Brevo) apparaît dans `.env` ou dans le bundle.

| Exigence Google Play | État |
|---|---|
| Format Android App Bundle | `bundleRelease` → `.aab` |
| API cible récente | `targetSdkVersion = 36`, `compileSdk = 36` (`android/variables.gradle`) |
| 64 bits | Pas de code natif propre : Capacitor est en Java/Kotlin, donc compatible arm64 / x86_64 d'office |
| Plein écran, sans interface Chrome | WebView Capacitor, thème `NoActionBar`, barre d'état superposée |
| Permissions minimales | **Uniquement `INTERNET`**. Les liens `tel:`, `sms:` et `mailto:` ouvrent le composeur ou la messagerie **sans** `CALL_PHONE` ni accès aux contacts (bloc `<queries>`, exigé par Android 11+) |
| Pas de trafic HTTP en clair | `usesCleartextTraffic="false"` |
| Aucune sauvegarde du jeton de session | `allowBackup="false"` + `data_extraction_rules.xml` |

## 4. Fiche Play Console : points sensibles

- **Public cible** : *adultes 18 ans et plus* (parents, enseignants, secrétariat). L'application **n'est pas destinée aux enfants**, ce qui évite les exigences du programme « Familles ». Les données d'élèves sont saisies par les adultes.
- **Sécurité des données** (Data safety), à déclarer :
  - données collectées : nom, adresse e-mail, téléphone, adresse postale, informations sur les élèves (présences, notes) ;
  - finalité : fonctionnement de l'application ;
  - **aucun partage** à des fins publicitaires ;
  - chiffrement en transit (HTTPS) ;
  - suppression possible sur demande.

  Les données de carte bancaire ne sont **jamais** traitées par l'application : elles restent chez HelloAsso.
- **Règles de confidentialité** : une URL publique est obligatoire (page du site de l'association).
- **Compte de test** pour les testeurs Google : créer un compte « famille » de démonstration, puis le désactiver après validation.

## 5. Paiements : pourquoi HelloAsso est conforme aux règles de facturation Google

La règle *Paiements* de Google Play impose son système de facturation pour l'achat de **contenus ou services numériques consommés dans l'application** (abonnements premium, crédits de jeu…). Elle **exclut explicitement** les paiements de **biens physiques ou de services fournis dans le monde réel**.

La cotisation de la madrassa rémunère des **cours dispensés en présentiel**, un service réel fourni hors de l'application. L'application ne vend aucune fonctionnalité numérique : elle donne seulement accès au suivi scolaire et facilite le règlement. Le paiement HelloAsso entre donc dans l'exception « services physiques ». La « contribution volontaire » proposée par HelloAsso est un don à une plateforme associative, versé sur la page HelloAsso et non dans l'application.

À faire avant soumission :
1. Relire la règle à jour : *Centre d'aide Play Console → Règles relatives aux paiements* (les exemples d'exception évoluent).
2. Mentionner dans la description : « Le règlement de la cotisation (cours en présentiel) s'effectue via HelloAsso, plateforme de paiement des associations. »
3. Ouvrir la page de paiement dans un onglet sécurisé (Custom Tab, déjà en place) et non dans une WebView intégrée, ce qui est conforme aux recommandations HelloAsso et Google.
