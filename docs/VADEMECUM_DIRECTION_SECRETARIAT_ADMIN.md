# Vademecum secrétariat et administration

*L'application de l'école, en une page.* (Pour l'onglet **Vie scolaire** de la direction, voir le vademecum professeurs.)

## Se connecter

E-mail et mot de passe, puis **code à 6 chiffres** de votre application d'authentification (Google Authenticator, Microsoft Authenticator…). Elle est obligatoire pour le secrétariat et l'administrateur. Téléphone perdu : l'administrateur réinitialise votre double authentification.

## Secrétariat : les onglets

| Onglet | Ce que vous y faites |
|---|---|
| **Paiements** | Encaisser (famille, montant, mode, encaisseur) : le reçu est créé aussitôt (imprimer, PDF, partager). **Valider les paiements en ligne.** |
| **Familles** | Fiches familles, soldes, export CSV ; fiche d'inscription à imprimer. |
| **Élèves** | Fiches élèves, classes, informations manquantes. |
| **Relances** | Relancer en une fois les familles en retard : WhatsApp, SMS ou e-mail. |
| **Validation** | Demandes des familles (corrections de fiches), demandes d'accès, paiements HelloAsso reçus par le lien fixe à rattacher, virements à confirmer. |

### Valider les paiements en ligne (HelloAsso, PayPal)

Les paiements en ligne **arrivent tout seuls** et sont déjà comptés dans le solde de la famille. En haut de **Paiements**, le bloc **« paiements en ligne à valider »** les liste :
1. vérifiez le paiement sur le compte HelloAsso ou PayPal de l'association (montant, payeur) ;
2. cliquez **Valider**. Votre nom et la date sont enregistrés.
3. En cas d'erreur, ouvrez le reçu et demandez la suppression.

L'école ne voit ni ne manipule **aucune donnée bancaire** : la carte est saisie chez HelloAsso ou PayPal.

### Modifier ou supprimer un paiement

- **Modifier** (depuis le reçu) : motif obligatoire, l'historique est conservé.
- **Supprimer** : il faut la validation de **2 membres du secrétariat**, par un lien reçu par e-mail.

## Administrateur

Onglets : **Vue d'ensemble** (élèves, présence, encaissements, alertes) · **Validation** · **Comptes** · **Mode test**.

**Le menu ADMIN** (rond en haut à droite sur téléphone, barre de gauche sur ordinateur) ouvre tous les écrans :

| Écran | Usage |
|---|---|
| Familles · Élèves · Inscriptions | Fiches, réinscriptions et nouvelles inscriptions. |
| Classes | Créer les classes, choisir le professeur, répartir les élèves. |
| Cotisations | Le barème de l'année. |
| Structure | Nom, association, adresse, logos, règlement, encaisseurs habilités, **paiement en ligne proposé (HelloAsso, PayPal)**, partage des suggestions. |
| Import Excel | Importer familles, élèves et paiements avec le modèle fourni. |
| Planning & effectifs | Accueil, do'as, absences des professeurs. |
| Paiements · Relances · Appel · Vie scolaire | Les écrans du secrétariat et de la direction. |

- **Comptes** : créer un compte par personne (jamais partagé), changer un rôle, désactiver un compte qui part.
- **Mode test** : voir l'application comme un parent ou un professeur, en lecture seule.
- **Données** : elles sont dans **votre** base ; vous seul (titulaire des comptes Supabase, Vercel, GitHub) y avez accès.
