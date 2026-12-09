# Mettre l'application « Madrassa » sur le Google Play Store : pas à pas

> `APP_URL` = l'adresse de votre site (voir docs/INSTALLER_SA_STRUCTURE.md).

Avant de commencer, il vous faut :
- le fichier à envoyer à Google (`.aab`) : construit par `scripts/build-apk.ps1 -Bundle` (voir docs/PLAY_STORE.md) ;
- votre clé de signature ;
- la page de confidentialité de votre site : `APP_URL/confidentialite.html` ;
- les images de la fiche (icône 512 × 512, bannière 1024 × 500, captures d'écran).

Il reste les étapes qui demandent **votre compte Google** et quelques réponses à des questionnaires.

> ⚠ **Sauvegardez dès maintenant** ces deux éléments sur une clé USB et dans un endroit sûr :
> - le fichier de votre clé de signature (`.jks`) ;
> - son mot de passe, rangé dans un coffre-fort de mots de passe.
>
> Sans eux, les mises à jour de l'application deviennent compliquées.

---

## Étape 1 : créer le compte développeur Google Play (une seule fois, 25 $)

1. Allez sur https://play.google.com/console/signup et connectez-vous avec **l'adresse e-mail de la structure**.
2. Choisissez le type de compte :
   - **« Organisation » (recommandé pour une association)**. Il faut un **numéro D-U-N-S**, gratuit, à demander sur https://www.dnb.com/fr-fr/ (comptez quelques jours à 2 semaines). Avec ce type de compte, vous pouvez publier directement.
   - **« Personnel »**. Plus rapide à créer, mais Google impose d'abord un **test fermé avec au moins 12 testeurs pendant 14 jours** avant toute publication publique (des parents ou des enseignants peuvent servir de testeurs).
3. Payez les 25 $ (une seule fois, à vie) et validez votre identité (pièce d'identité, et vérification de l'association pour un compte Organisation).

## Étape 2 : créer l'application

1. Dans la Play Console : **« Créer une application »**.
2. Remplissez :
   - nom : **le nom de votre école** ;
   - langue par défaut : **Français** ;
   - type : **Application** ;
   - prix : **Gratuite**.
3. Cochez les déclarations, puis **« Créer l'application »**.

## Étape 3 : la fiche du Play Store (*Croissance → Présence sur le Play Store → Fiche principale*)

Copiez-collez :

- **Description courte** (80 caractères maximum) :
  `Présences, notes et cotisation de la madrassa : tout le suivi de vos enfants.`
- **Description complète** :
  ```
  L'application officielle de la madrassa de [nom de votre structure] ([ville]).

  Pour les familles :
  • suivre les présences, retards et absences de vos enfants ;
  • consulter les notes et les appréciations des enseignants ;
  • voir l'état de votre cotisation et vos reçus ;
  • régler en ligne par carte bancaire, en une ou plusieurs fois (paiement sécurisé HelloAsso) ;
  • mettre à jour vos coordonnées.

  Pour les enseignants : appel rapide en début de cours, saisie des notes, contact direct des parents.

  Pour le secrétariat : encaissements, reçus et relances.

  L'accès est réservé aux familles inscrites et à l'équipe de la madrassa (identifiants fournis par l'école).
  ```
- **Images** : préparées par vos soins :
  - icône `icone-512.png` ;
  - bannière `banniere-1024x500.png` ;
  - captures d'écran `capture-1.png`, `capture-2.png`, etc.

## Étape 4 : « Contenu de l'application » (*Règles → Contenu de l'application*)

Répondez à chaque rubrique :

| Rubrique | Réponse |
|---|---|
| Règles de confidentialité | `APP_URL/confidentialite.html` |
| Accès à l'application | « Tout ou partie des fonctionnalités sont limitées ». Donnez le compte de test (voir ci-dessous). |
| Annonces | **Non**, l'application ne contient pas d'annonces. |
| Classification du contenu | Questionnaire : catégorie « Utilitaire / Productivité ». Répondez **Non** à tout (violence, etc.). |
| Public cible | **18 ans et plus** (l'application s'adresse aux parents et à l'équipe, pas aux enfants). |
| Sécurité des données | Voir le tableau ci-dessous. |
| Suppression de compte | URL : `APP_URL/confidentialite.html#suppression` |
| Application gouvernementale | Non |
| Fonctionnalités financières | « Mon application ne propose aucune de ces fonctionnalités » (le paiement est fait sur HelloAsso, hors de l'application). |

**Compte de test pour Google** : créez dans l'application (admin → Comptes) un compte « famille » de démonstration, par exemple avec l'identifiant `TEST-GOOGLE`, rattaché à une famille fictive. Donnez son identifiant et son mot de passe à Google, puis désactivez-le une fois l'application validée.

**Sécurité des données** : répondez comme suit.
- *L'application collecte-t-elle des données ?* **Oui**.
- *Les données sont-elles chiffrées en transit ?* **Oui**.
- *Les utilisateurs peuvent-ils demander la suppression ?* **Oui**.
- Types de données collectées (toutes « nécessaires au fonctionnement », **non partagées**, **non utilisées pour la publicité**) :
  - Informations personnelles : nom, adresse e-mail, numéro de téléphone, adresse postale ;
  - Activité / contenu : présences et notes des élèves ;
  - Informations financières : **historique d'achats** (paiements de cotisation). Les données de carte bancaire, elles, ne sont pas collectées : elles restent chez HelloAsso ;
  - Identifiants de l'appareil : identifiant pour les notifications.

## Étape 5 : envoyer l'application

1. *Tests → Tests internes → Créer une version*.
2. Acceptez **« Signature d'application par Google Play »** (proposé par défaut).
3. Glissez le fichier **votre fichier `.aab`**.
4. Nom de la version : `1.1` ; notes de version : « Première version. »
5. **Enregistrer → Examiner la version → Lancer le déploiement**.
6. Ajoutez votre adresse e-mail comme testeur, puis installez l'application depuis le lien de test pour vérifier qu'elle fonctionne.

Ensuite :
- **Compte Organisation** : *Production → Créer une version*, puis réutilisez la même version.
- **Compte Personnel** : *Tests fermés*, avec 12 testeurs pendant 14 jours, puis demande d'accès à la production.

Google vérifie l'application (de quelques heures à quelques jours) avant la publication.

## En attendant le Play Store

L'APK (lien « Télécharger l'application Android » de votre site) s'installe directement sur n'importe quel téléphone Android :
1. envoyez-le par WhatsApp ou par e-mail ;
2. sur le téléphone, ouvrez-le ;
3. autorisez « Installer des applications inconnues ».

Les iPhone utilisent la version web : votre APP_URL (Safari → Partager → « Sur l'écran d'accueil »).

## Mises à jour futures

Je reconstruis l'application avec un numéro de version supérieur (`-VersionCode 2 -VersionName 1.1`). Vous n'avez ensuite qu'à envoyer le nouveau fichier `.aab` (étape 5).
