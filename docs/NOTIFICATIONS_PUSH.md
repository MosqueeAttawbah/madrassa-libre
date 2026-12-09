# Notifications push (Firebase Cloud Messaging, gratuit)

**Envois automatiques** (générés par la base, migration 10) :
- **Absence non justifiée** du jour ou de la veille → aux comptes de la famille. Un appel rattrapé plus tard ne déclenche rien.
- **Paiement enregistré** (secrétariat ou HelloAsso, y compris chaque échéance) → confirmation à la famille, avec le n° de reçu.

## Mise en place (environ 20 minutes)

1. Sur https://console.firebase.google.com, créer un projet puis ajouter une **application Android** avec l'identifiant `fr.madrassa.gestion`.
2. Télécharger `google-services.json` et le placer dans `android/app/`. Ce fichier est exclu de Git.
3. Dans `.env`, ajouter `VITE_PUSH_ENABLED=true`. Le script de build **refuse** cette option si le fichier précédent est absent, car l'application planterait au démarrage.
4. Dans Firebase, *Paramètres du projet → Comptes de service → Générer une nouvelle clé privée*. Copier tout le contenu JSON **sur une seule ligne** dans `FCM_SERVICE_ACCOUNT` de `supabase/functions/.env`. C'est un secret serveur : il ne doit jamais aller dans l'application.
5. Déployer :
   ```bash
   npx supabase secrets set --env-file supabase/functions/.env
   npx supabase functions deploy envoyer-notifications --no-verify-jwt
   ```
6. Dans Supabase, *Database → Webhooks → Create* :
   - table `notifications` ;
   - événement `INSERT` ;
   - type « Supabase Edge Function » → `envoyer-notifications` ;
   - en-tête HTTP `x-cle` = la valeur de `NOTIFICATIONS_SECRET` (dans `supabase/functions/.env`).

   Filet de sécurité facultatif : une tâche planifiée (*Integrations → Cron*) qui appelle la même fonction chaque minute, pour rattraper un envoi manqué.

## Fonctionnement
- Au premier lancement après connexion, l'application Android demande l'autorisation (obligatoire depuis Android 13). Elle enregistre ensuite le jeton de l'appareil, lié au compte connecté (RPC `enregistrer_appareil`).
- À la déconnexion, le jeton est retiré. Sur un téléphone partagé, le jeton appartient au dernier compte connecté.
- Un jeton périmé (application désinstallée) est supprimé automatiquement lors d'un envoi.
- Chaque notification est conservée dans la table `notifications`, avec son statut : `ENVOYEE`, `SANS_APPAREIL` ou `ECHEC`.
- Toucher la notification ouvre l'écran concerné (Présences ou Scolarité).
- iPhone (version web) : les notifications web ne sont pas activées. La famille retrouve l'information dans l'application.
