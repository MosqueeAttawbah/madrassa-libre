# Réinscriptions, non-réinscriptions et nouvelles inscriptions (07/12/2026, migration 43)

Écran : **Inscriptions** (`/inscriptions`). Accès : administration (menu Administration), secrétariat (bandeau en haut de « Élèves »), direction (bandeau en haut de « Vie scolaire »). Familles : carte « Réinscription » sur l'accueil pendant la campagne.

## Déroulé

1. **Mise en ligne** (administrateur) : « Mettre en ligne les inscriptions AAAA-AAAA » (année suivante). Fermer / remettre en ligne à tout moment.
2. **Date limite** : fixée par l'administrateur, le secrétariat ou la direction. Après cette date, les familles ne peuvent plus répondre ; le secrétariat, l'administration et la direction peuvent toujours saisir.
3. **Réponses** : pour chaque enfant, « Réinscrire » ou « Ne continue pas » ; « Inscrire un nouvel enfant ». Saisie possible par la famille, le secrétariat, l'administration ou la direction (« Saisir pour une famille »).
4. **LISTE D'ATTENTE** : si la famille a un impayé sur l'année en cours, la demande (réinscription ou nouvelle inscription) passe en liste d'attente avec le motif. Notification « LISTE D'ATTENTE » à la famille, au secrétariat et à l'administration **avec le montant**, à la direction **sans le montant** (la base ne le lui donne pas).
5. **Validation** (secrétariat / administration) : une réinscription sans impayé est validée d'office ; une nouvelle inscription doit être validée (l'élève est alors créé) ; « Valider (lever la liste d'attente) » une fois l'impayé réglé ; « Refuser ».
6. **Affectation** : rubrique « Nouvel élève » (direction, administration, secrétariat) et « Passage de classe » des réinscrits (direction ou administration, selon le niveau). Élève sans classe : **rouge pâle** ; affecté : **grisé** avec la pastille « V (validé) affecté à [classe] ». On choisit parmi les classes de cette année : elles sont reconduites à l'identique l'an prochain.
7. **Passage à l'année suivante** (administrateur, quand tout est affecté) : classes reconduites (même nom, professeur, créneaux), élèves inscrits dans leur nouvelle classe, non-réinscrits et refusés archivés, barème reconduit s'il n'existe pas, cotisations recalculées, nouvelle année courante.

Dans « Élèves », tout élève actif sans classe de l'année en cours apparaît en rouge pâle.

## Notice RGPD : signature électronique simple (migration 44)

- Avant toute réinscription ou nouvelle inscription, la famille coche « J'ai pris connaissance de la notice » (obligatoire) et, si elle veut, le partage des informations de santé avec les professeurs. Sans validation, la demande est refusée par la base. La non-réinscription reste possible sans validation.
- Saisie par le secrétariat ou la direction : case « La famille a signé la notice » (notice papier : page /notice-rgpd.html du site, à imprimer).
- Preuve conservée : compte, date et heure, version de la notice (parametres.notice_rgpd_version), réponses. Changer la notice = augmenter cette version : chaque famille devra valider à nouveau.
- Fiche famille : pastille « Notice validée / signée le … · santé : oui/non ».

## Inscription en ligne HelloAsso (option)

La procédure n'est pas encore arrêtée ; tout est prêt côté application :

1. Créer sur HelloAsso un formulaire (billetterie ou adhésion) avec **un participant par enfant** et les champs : « Prénom de l'enfant », « Nom de l'enfant », « Date de naissance », « Sexe » (Fille / Garçon), « Téléphone », « Adresse », et deux cases : « J'ai lu la notice sur la protection des données » (obligatoire) et « J'accepte le partage des informations de santé avec les professeurs » (facultative).
2. Déclarer son identifiant (slug) dans Supabase → Edge Functions → Secrets : `HELLOASSO_FORM_INSCRIPTION=<slug>`, puis redéployer `helloasso-webhook`.
3. Chaque commande crée une demande « Nouvelle · HelloAsso » dans « Nouvel élève » (famille reconnue par son e-mail, sinon nouvelle famille). À la validation, **la fiche famille et l'élève sont créés automatiquement**.

## Règles techniques

Toutes les règles sont dans la base (fonctions `ouvrir_campagne`, `fixer_date_limite`, `demander_inscription`, `decider_inscription`, `affecter_inscription`, `liste_inscriptions`, `familles_pour_inscription`, `inscription_helloasso`, `basculer_annee`) et couvertes par `npm run test:sql`.
