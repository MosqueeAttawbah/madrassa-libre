# Mise en service : paiement HelloAsso et relances SMS / e-mail

Les secrets ci-dessous restent **côté serveur** (Supabase → *Edge Functions → Secrets*). Ils ne doivent jamais apparaître dans `.env` ni dans l'application.

## 1. HelloAsso (0 % de frais pour l'association)

> Identifiants à créer dans HelloAsso (Mon compte → Intégrations et API) puis à enregistrer comme secrets Supabase : voir docs/INSTALLER_SA_STRUCTURE.md, section 8.

**Paiement en plusieurs fois** (règles de l'association) :
- la famille choisit **le montant total ou le montant par mois**, la **durée** (1 à 12 mois) et la **date de la 2e échéance** (de demain à J+60) ; les suivantes tombent le même jour des mois suivants (le 28 au plus tard) ;
- contrainte HelloAsso : la **1re échéance est prélevée immédiatement** au moment du paiement ;
- **total ≤ solde dû + 10 €**, pour permettre des mensualités rondes (ex. 655 € dus → 10 × 66 €). L'excédent apparaît comme un avoir (solde négatif) ;
- 1 € minimum par échéance, et somme exacte au centime : le reliquat est porté par la 1re échéance.

Le serveur recalcule et valide l'échéancier (`_shared/echeancier.ts`), puis envoie à HelloAsso `initialAmount` (prélevé tout de suite) et `terms` (prélevés automatiquement). Chaque prélèvement notifié devient une ligne de paiement avec son reçu (« Échéance 2/10 »). L'intention passe de `EN_COURS` à `PAYE` quand le cumul atteint le total.

1. **Essai d'abord** : créer un compte sur l'environnement de test, https://www.helloasso-sandbox.com.
2. Dans le back-office de l'association : *Mon compte → Intégrations et API*, récupérer le **Client ID** et le **Client Secret**. Le **slug** de l'association est la partie de l'URL `helloasso.com/associations/<slug>`.
3. Secrets (déjà renseignés dans `supabase/functions/.env`, sauf `APP_URL`) — envoi en une commande : `npx supabase secrets set --env-file supabase/functions/.env`. Détail :
   ```bash
   supabase secrets set HELLOASSO_CLIENT_ID=… HELLOASSO_CLIENT_SECRET=… HELLOASSO_ORG_SLUG=…
   supabase secrets set HELLOASSO_API_URL=https://api.helloasso-sandbox.com   # en production : https://api.helloasso.com
   supabase secrets set HELLOASSO_WEBHOOK_SECRET=$(openssl rand -hex 32) APP_URL=https://<votre-site>
   ```
4. Déploiement :
   ```bash
   supabase functions deploy helloasso-checkout
   supabase functions deploy helloasso-webhook --no-verify-jwt     # HelloAsso n'envoie pas de jeton Supabase
   ```
5. Dans HelloAsso, *Intégrations et API → Notifications*, déclarer l'URL de notification :
   `https://<projet>.supabase.co/functions/v1/helloasso-webhook?cle=<HELLOASSO_WEBHOOK_SECRET>`

### Fonctionnement et garanties
| Étape | Où | Garantie |
|---|---|---|
| La famille choisit un montant (total ou partiel) | App → `helloasso-checkout` | Montant **plafonné au solde calculé par la base**. Une famille ne peut payer que pour elle-même. |
| Paiement sur la page HelloAsso | Onglet sécurisé (Android) ou redirection (web) | Aucune donnée de carte ne transite par l'application |
| Confirmation | `helloasso-webhook`, plus une vérification au retour de l'utilisateur | Le contenu de la notification n'est **jamais cru** : l'état du paiement est relu auprès de l'API HelloAsso |
| Enregistrement | RPC `enregistrer_paiement_helloasso` (clé de service uniquement) | Transaction atomique, idempotente (identifiant HelloAsso unique), montant identique à l'intention, reçu `R2026-xxxxx` généré |
| Côté secrétariat | Liste des paiements | Badge « En ligne », mode « CB en ligne (HelloAsso) », reçu consultable |

Correspondance avec la mission : la route `/api/payments/helloasso/checkout` correspond à la fonction Edge `helloasso-checkout`, et `/api/payments/helloasso/webhook` à `helloasso-webhook`. Le backend du projet repose sur des fonctions Edge Supabase et non sur un serveur Node.

> **À vérifier lors du premier paiement réel** (je n'ai pas pu appeler l'API HelloAsso depuis ce poste) : le format exact des notifications (`eventType` « Order » ou « Payment », emplacement de `checkoutIntentId` et de `metadata`). La fonction s'appuie sur nos propres métadonnées (`paiement_id`) et revérifie toujours via l'API, ce qui la rend tolérante aux variations de format.

## 2. Relances groupées par SMS et/ou e-mail (Brevo)

1. Créer un compte https://www.brevo.com : l'e-mail transactionnel est gratuit jusqu'à environ 300 messages par jour, et les SMS sont achetés par crédits (environ 0,05 à 0,08 € par SMS en France).
2. *Expéditeurs et domaines* : **vérifier le domaine** de l'adresse d'envoi (enregistrements DNS SPF et DKIM), sinon les e-mails arrivent en indésirables.
3. *SMS* : choisir un nom d'expéditeur de 11 caractères maximum, par exemple `MADRASSA`.
4. Secrets et déploiement :
   ```bash
   supabase secrets set BREVO_API_KEY=… BREVO_EXPEDITEUR_EMAIL=secretariat@<domaine> BREVO_SMS_EXPEDITEUR=MADRASSA
   supabase functions deploy envoyer-relances
   ```

### Fonctionnement
- Écran *Relances*, mode **Envoi groupé** : cocher **SMS** et/ou **E-mail**, sélectionner les familles et ajuster le message.
- Variables disponibles : `{prenom}`, `{famille}`, `{solde}`, `{du}`, `{regle}`, `{annee}`, `{etablissement}`. Elles sont remplies **par le serveur** avec les montants de la base au moment de l'envoi.
- Les familles déjà à jour sont automatiquement exclues. Chaque envoi est historisé (table `relances`), et la date de la dernière relance s'affiche pour chaque famille.
- **Coût des SMS** : l'écran indique le nombre de SMS facturés. Les caractères ê, â, î, ô, ç font passer le message en Unicode (70 caractères au lieu de 160). Le bouton « Remplacer les caractères spéciaux » les supprime.
- Le mode **Un par un** (WhatsApp, ou SMS et e-mail depuis le téléphone) reste disponible, sans aucun coût.
