# Registre des activités de traitement (article 30 du RGPD) — MODÈLE

> Modèle à recopier et à compléter par chaque structure (les passages entre crochets). Il décrit les traitements
> réalisés par l'application ; le registre lui-même est un document interne de l'association, à conserver hors du dépôt.

**Responsable du traitement** : [nom de l'association], [adresse]. Contact : [e-mail de contact]
**Représentant / référent RGPD** : le président de l'association (à défaut, l'administrateur de l'application).
**Tenu à jour le** : [date]. À relire à chaque nouvelle fonctionnalité qui touche aux données personnelles.

---

## Traitement 1 : gestion scolaire de la madrassa

| Rubrique | Contenu |
|---|---|
| Finalités | Inscriptions, classes, appel (présences, retards), évaluations, communication avec les familles. |
| Base légale | Exécution de l'inscription (contrat avec les familles). |
| Personnes concernées | Élèves (mineurs), responsables légaux, enseignants, secrétariat. |
| Données | Identité des élèves (nom, prénom, date de naissance, genre), classe, présences, évaluations ; identité et coordonnées des responsables (téléphones, e-mail, adresse) ; personnes autorisées à récupérer l'enfant. |
| Destinataires | Famille : ses propres données. Enseignant : élèves de ses classes et fiche de leurs familles. Direction, secrétariat, administrateur : toutes les fiches. Accès appliqués par la base de données (RLS). |
| Sous-traitants | Supabase (base de données, Paris – eu-west-3) ; Vercel (hébergement des pages, aucune donnée stockée) ; Google Firebase (notifications Android : identifiant d'appareil). |
| Transferts hors UE | Vercel et Google (sociétés américaines), encadrés par le Data Privacy Framework UE–États-Unis et les clauses contractuelles types. Les données scolaires restent en France (Supabase Paris). |
| Durées de conservation | Pendant la scolarité, puis suppression automatique 3 ans après la radiation (tâche hebdomadaire `purge-rgpd-hebdo`). |
| Sécurité | Voir « Mesures de sécurité » ci-dessous. |

## Traitement 2 : informations de santé des élèves (données sensibles, art. 9)

| Rubrique | Contenu |
|---|---|
| Finalités | Sécurité de l'enfant pendant les cours (allergie, traitement, asthme, handicap). |
| Base légale | Accord explicite des parents (art. 9.2.a). Mention affichée sous le champ de saisie et dans la politique de confidentialité. Retrait à tout moment en effaçant le champ. |
| Personnes concernées | Élèves mineurs. |
| Données | Champ libre « Informations importantes », 500 caractères au maximum, facultatif. |
| Destinataires | Professeurs de l'élève, direction, secrétariat, administrateur. Jamais les autres familles. |
| Durée de conservation | Comme la fiche élève : supprimée 3 ans après la radiation, ou immédiatement si les parents effacent le champ. |
| Règle interne | N'indiquer que ce qui est utile à la sécurité de l'enfant ; aucun diagnostic détaillé. |

## Traitement 3 : cotisations et paiements

| Rubrique | Contenu |
|---|---|
| Finalités | Calcul des cotisations, encaissements, reçus, relances, paiement en ligne. |
| Base légale | Exécution de l'inscription ; obligation légale comptable pour la conservation des pièces. |
| Personnes concernées | Responsables légaux (payeurs). |
| Données | Montants dus et payés, date, mode, n° de chèque, n° de reçu ; pour le paiement en ligne : nom, e-mail, montant. Aucune donnée de carte bancaire. |
| Destinataires | Secrétariat, administrateur ; la famille pour ses propres paiements. |
| Sous-traitants | HelloAsso (paiement en ligne, France) ; Brevo (SMS et e-mails de relance, France) ; Vercel (relais technique vers HelloAsso, sans conservation). |
| Durées de conservation | Pièces comptables : 10 ans. Après 3 ans d'inactivité, coordonnées effacées automatiquement (seuls le nom du foyer et du responsable restent sur les reçus). Historique des relances : 3 ans. |

## Traitement 4 : comptes et sécurité

| Rubrique | Contenu |
|---|---|
| Finalités | Connexion à l'application, demandes d'accès, journal des actions sensibles, notifications. |
| Base légale | Intérêt légitime (sécurité, prévention des fraudes) ; consentement pour les notifications. |
| Données | Identifiant de connexion (e-mail, code famille ou téléphone), mot de passe (stocké chiffré par Supabase Auth, jamais lisible), journal d'audit, jeton de notification de l'appareil, demandes d'accès (nom, téléphone, e-mail). |
| Durées de conservation | Journal d'audit, demandes d'accès traitées, envois d'identifiants par e-mail, sessions « mode test », appareils inactifs : 1 an. Comptes : supprimés avec la famille (3 ans d'inactivité) ou sur demande. |

---

## Mesures de sécurité (art. 32)

- Hébergement des données en France (Supabase, Paris), chiffrement en transit (HTTPS / HSTS) et au repos (Supabase).
- Cloisonnement par la base de données (Row Level Security) : chaque rôle ne voit que ce qui lui revient ; plus de 120 tests automatiques, dont des tentatives d'attaque (`npm run test:sql`).
- Aucun accès anonyme aux données ni aux fonctions, sauf le formulaire de demande d'accès (limité en nombre de demandes) ; re-verrouillage automatique chaque semaine.
- Inscriptions publiques désactivées : seuls l'administrateur et le secrétariat créent des comptes.
- Journal d'audit des actions sensibles (paiements annulés, imports, suppressions, mode test).
- Application Android : sauvegarde des données désactivée, trafic non chiffré interdit.
- Secrets (HelloAsso, Brevo, clé de service) uniquement côté serveur ; publication bloquée si l'un d'eux apparaît dans l'application.

## Droits des personnes

Demandes à [e-mail de contact], réponse sous 30 jours au plus. Rectification des coordonnées possible directement dans l'application (onglet « Profil »). Suppression : procédure décrite dans la politique de confidentialité (`/confidentialite.html#suppression`).

## Violation de données

En cas de fuite ou d'accès non autorisé : prévenir immédiatement l'administrateur, changer les secrets concernés, consigner l'incident, et notifier la CNIL sous 72 heures si les personnes sont exposées à un risque (notifications.cnil.fr) ; informer les familles si le risque est élevé.
