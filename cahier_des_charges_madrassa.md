# CAHIER DES CHARGES COMPLET : APPLICATION DE GESTION MADRASSA (TYPE PRONOTE)

## 0. DIRECTIVE D'EXPERTISE ET RECOMMANDATIONS (POUR CLAUDE)
En tant qu'architecte logiciel full-stack :
1. Analyse ce cahier des charges et respecte scrupuleusement les règles métier énoncées.
2. **Challenge les choix techniques :** Si tu juges qu'une stack ou qu'une approche architecturale est plus robuste, plus rapide à déployer, plus économique ou plus simple à maintenir (ex. Supabase vs Firebase vs PostgreSQL custom, Capacitor vs TWA/Bubblewrap, Next.js vs Vite/React), propose tes recommandations argumentées avant ou pendant la génération du code.
3. Propose d'éventuelles améliorations fonctionnelles (sécurité des données, notifications push pour les absences/cotisations, gestion des justificatifs) si cela apporte une réelle valeur ajoutée sans complexifier inutilement le système.

---

## 1. CONTEXTE ET OBJECTIF
Développer une solution unifiée de gestion administrative, pédagogique et financière pour une madrassa d'environ :
- 100 familles (~150 à 250 élèves)
- 15 enseignants
- 1 compte secrétariat
- 1 compte administrateur

L'outil doit offrir une expérience hybride parfaite :
- **Sur PC / Bureau :** Interface tableau de bord complète et aérée, optimisée pour le secrétariat et l'administration.
- **Sur Mobile (Android) :** Livrable sous forme de fichier **APK autonome sans interface ni barre d'adresse de navigateur (plein écran / standalone)**, ergonomique et rapide pour les profs et les familles.

---

## 2. MODÈLE DE DONNÉES & RELATIONS MÉTIER

### A. Foyer & Responsables (`Family`)
- `id` (UUID)
- `nom_famille` (Texte)
- `adresse_postale` (Texte)
- `email_principal` (Texte)
- **Responsable 1 :** Nom, Prénom, Lien (Père/Mère/Tuteur), N° Téléphone (cliquable format `tel:`).
- **Responsable 2 (optionnel) :** Nom, Prénom, Lien, N° Téléphone (cliquable format `tel:`).
- **Finances rattachées :** Calcul automatique (Total des cotisations dues pour l'année, Total réglé, Solde restant).

### B. Élèves (`Student`)
- `id` (UUID)
- `family_id` (Clé étrangère vers `Family`, relation 1:N -> une famille peut avoir plusieurs élèves).
- `nom`, `prenom`, `date_naissance`, `genre`
- `statut` (Actif, Archivé/Radié)

### C. Classes & Inscriptions (`Class`, `Class_Student`)
- `id` (UUID)
- `nom_classe` (Ex. : Débutant 1, Coran Niveau 3, etc.)
- `annee_scolaire` (Ex. : 2026-2027)
- `teacher_id` (Clé étrangère vers le profil Enseignant)
- Table d'association `Class_Student` (`class_id`, `student_id`) pour lier les élèves à leur classe.

### D. Feuilles de présence (`Attendance`)
- `id` (UUID)
- `student_id`, `class_id`, `date_seance`, `creneau`
- `statut` : Présent | Absent Justifié | Absent Non Justifié | En Retard
- `saisi_par` (ID enseignant)
- `remarque` (optionnelle)

### E. Carnet d'évaluations (`Grade`)
- `id` (UUID)
- `student_id`, `class_id`, `date`
- `matiere` (Mémorisation Coran, Lecture, Langue arabe, Éducation islamique, etc.)
- `note` (Sur 20, ou palier d'évaluation : Acquis / En cours / Non acquis)
- `appreciation` (Commentaire de l'enseignant)

### F. Encaissements & Règlements (`Payment`)
- `id` (UUID)
- `family_id` (Clé étrangère)
- `date_paiement` (Horodatage)
- `montant` (Décimal)
- `mode_paiement` (Espèces, Chèque, Virement, CB)
- `encaisse_par` (Nom ou ID de la personne du secrétariat ou admin ayant reçu les fonds)
- `reference_recu` (Numéro de reçu généré)

### G. File d'attente de modération (`Pending_Changes`)
- `id` (UUID)
- `table_cible` (`Family`, `Student`, `Class_Student`)
- `record_id` (ID de l'élément concerné, ou null si création)
- `action` (CREATION, MODIFICATION, SUPPRESSION, TRANSFERT_CLASSE)
- `donnees_proposees` (JSON contenant les champs modifiés ou le nouvel enregistrement)
- `auteur_id`, `role_auteur`
- `statut` : EN_ATTENTE | APPROUVE | REJETE
- `date_demande`, `date_decision`, `admin_id`

---

## 3. PROFILS UTILISATEURS & PERMISSIONS (MATRICE RBAC)

### 1. Compte Famille (~100 comptes)
- Authentification unique par identifiant/mot de passe ou lien magique.
- Accès restreint uniquement à sa propre fiche et à ses propres enfants.
- **Consultation :**
  - Calendrier et historique des présences/absences/retards de ses enfants.
  - Bulletins / notes et appréciations des enseignants.
  - État de la cotisation familiale (Total dû, paiements enregistrés avec dates et montants, reste à payer).
- **Action :**
  - Modification des informations de contact (téléphones, adresse, mail).
  - *Règle stricte :* Toute modification soumise ne s'applique pas immédiatement en base, elle alimente la table `Pending_Changes` pour validation admin.

### 2. Compte Professeur (~15 comptes)
- Interface pensée pour smartphone : accès rapide en début de cours.
- Vue sur ses classes assignées et les listes d'élèves.
- Accès aux fiches élèves et fiches familles associées.
- **Bouton d'action directe :** Clic sur le numéro d'un responsable = déclenchement immédiat de l'appel téléphonique (`<a href="tel:...">`).
- **Pédagogie :**
  - Pointage rapide des présences/absences par élève (boutons tactiles simples : P / A / R).
  - Saisie et consultation des notes et commentaires par matière.
- **Gestion de classe (soumise à modération admin) :**
  - Demande d'ajout d'un nouvel élève.
  - Demande de retrait d'un élève de la classe.
  - Demande de déplacement d'un élève vers une autre classe.
  *(Ces trois actions créent une requête dans `Pending_Changes`).*

### 3. Compte Secrétariat (1 compte)
- Vue orientée administration et comptabilité sur grand écran (PC/Tablette).
- Recherche globale par famille ou par élève.
- Visualisation de toutes les fiches familles et du suivi financier global de l'établissement.
- **Enregistrement des paiements :** Saisie d'un versement (sélection de la famille, saisie du montant, sélection de la date, mode de règlement, mention automatique ou manuelle de l'encaisseur).
- **Communication & Relance :**
  - Génération de messages préformatés pour validation d'encaissement (reçu).
  - Modèles de messages de relance personnalisés (solde restant) exportables en SMS / WhatsApp / Email.

### 4. Compte Administrateur (1 compte)
- Accès super-utilisateur total sur toutes les tables et paramètres.
- **Centre de validation / Modération :** Écran dédié regroupant toutes les requêtes en attente (`Pending_Changes`) :
  - Modifications de coordonnées demandées par les familles.
  - Mouvements d'élèves (ajouts, retraits, transferts de classe) demandés par les professeurs.
  - Boutons d'action en 1 clic : "Approuver" (applique la mutation en base de données) ou "Rejeter" (annule la demande).
- **Mode Test / Impersonation ("Se faire passer pour") :**
  - Possibilité de sélectionner n'importe quel profil (un prof spécifique, une famille donnée, ou le secrétariat) et d'afficher l'interface exactement comme cet utilisateur la voit, sans avoir besoin de son mot de passe.
  - Permet le diagnostic immédiat en cas de bug ou de réclamation.

---

## 4. EXPÉRIENCE UTILISATEUR (UI/UX) & RESPONSIVE DESIGN

### A. Mode Mobile (Smartphones - Professeurs et Familles)
- Navigation simplifiée (bottom nav bar).
- Cartes d'élèves tactiles, polices lisibles, gros boutons d'appel (`tel:06...`).
- Interface de pointage "swipe" ou sélecteur radio rapide pour les présences.

### B. Mode Bureau / PC (Secrétariat et Administration)
- Mise en page dashboard multi-colonnes.
- Tableaux de données denses avec filtres rapides, recherche instantanée et pagination.
- Raccourcis clavier pour la saisie rapide des encaissements.

---

## 5. CONTRAINTES DE DÉPLOIEMENT & PACKAGING ANDROID (APK)

1. **Architecture "Code unique" (Web + App) :**
   - L'application web doit être responsive et installable sous forme d'**APK Android**.
2. **Comportement APK :**
   - L'APK doit tourner en plein écran absolu (**Standalone**).
   - **Aucune barre d'adresse de navigateur visible**, pas de navigation Google Chrome apparente.
   - Icône personnalisée sur l'écran d'accueil du smartphone.
3. **Méthode d'emballage suggérée :**
   - Utiliser soit **Capacitor**, soit une **Trusted Web Activity (TWA via Bubblewrap)**, soit une **WebView optimisée**. Fournir les scripts et configurations nécessaires pour builder le fichier `.apk`.

---

## 6. LIVRABLES ATTENDUS DE CLAUDE

1. **Retour critique et architecture préconisée :** Analyse de la stack optimale (frontend, backend, base de données, auth).
2. **Schéma de base de données complet :** Scripts SQL (tables, contraintes, relations, index, triggers d'approbation et politiques RLS).
3. **Logique de sécurité et d'usurpation (Impersonation) :** Méthode sécurisée pour le mode test de l'admin.
4. **Composants clés (Code source initial) :**
   - Module de pointage de présence mobile (Professeur).
   - Fiche d'encaissement et suivi cotisation desktop (Secrétariat).
   - Panneau de validation des changements (Admin).
5. **Configuration du packaging APK :** Fichier `manifest.json`, configuration Capacitor ou TWA pour générer l'APK sans barre Chrome.
