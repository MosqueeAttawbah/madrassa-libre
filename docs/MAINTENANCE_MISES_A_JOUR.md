# Publier une mise à jour sans casser les structures installées

Chaque nuit, toutes les structures installées (docs/INSTALLER_SA_STRUCTURE.md) récupèrent automatiquement la branche `main`.
Leur action GitHub « Mise à jour automatique » fait alors, dans cet ordre :
1. les tests `npm run test:sql` ;
2. `supabase db push` : les migrations pas encore appliquées ;
3. `supabase functions deploy` : toutes les fonctions ;
4. `git push`, qui fait republier le site par Vercel ;
5. l'appli Android se met à jour depuis le site au démarrage suivant.

**Tout ce qui arrive sur `main` est donc installé chez tout le monde la nuit suivante.** Les règles ci-dessous sont obligatoires.

## Règles

1. **Rien de propre à une structure dans le dépôt.** Cela vaut pour le nom, l'adresse, l'e-mail, l'IBAN, les liens HelloAsso, les logos, le règlement et les adresses de site. Tout passe par :
   - les **réglages en base** : `parametres`, écran Administration → Structure, migration 45 ;
   - ou les **variables de build** (`VITE_*`, avec une valeur par défaut neutre) ;
   - ou les **secrets** Supabase.

   Vérification avant de pousser :
   `git grep -n -i "<nom, ville, e-mail, IBAN de votre propre structure>"` → ne doit rien trouver.
2. **Migrations : on ajoute, on ne modifie jamais.**
   - Une migration déjà publiée ne doit plus être touchée : elle est déjà appliquée chez les autres.
   - Une correction = une nouvelle migration, numérotée après la dernière (`AAAAMMJJ0000NN_nom.sql`).
3. **La base passe avant le site.** Chez les structures, la migration est appliquée **avant** la publication du nouveau site, mais l'ancien site tourne encore quelques minutes. Il faut donc :
   - une migration qui reste compatible avec l'ancien site : ajouter une colonne ou une fonction, oui ; renommer ou supprimer, non ;
   - pour un changement qui exige d'abord le nouveau site (exemple : la double authentification, migration 42) : le répartir sur **deux versions**, la seconde publiée au moins un jour après la première.
4. **Les tests doivent passer** : `npm run test:sql` et `npm run build`. Une migration qui casse les tests bloque la mise à jour chez tout le monde, et n'installe rien.
5. **Partie Android** (`android/`, `capacitor.config.ts`, plugins natifs) : toute modification déclenche une nouvelle APK chez chaque structure. À regrouper et à éviter autant que possible.
6. **Nouvelle fonction Edge sans jeton** (webhook, lien d'e-mail) : la déclarer dans `supabase/config.toml` (`verify_jwt = false`). Sinon, elle sera déployée avec contrôle du jeton chez les structures.
7. **Nouveau secret obligatoire** : la fonction doit fonctionner, ou échouer proprement avec un message clair, tant que le secret manque. Ajouter aussi le secret au guide d'installation.
8. **Ne jamais modifier les fichiers `.github/workflows`** sans nécessité. Les structures dont le JETON_GITHUB a expiré ne pourraient plus se mettre à jour.

## Chez nous (dépôt d'origine)

Le site de l'association est publié par `npx vercel --prod`. La base est mise à jour par `npx supabase db push --remote --yes`, après avoir tout vérifié localement.

L'historique des migrations du projet Supabase est à jour depuis le 08/12/2026 : les migrations 42 à 44, appliquées à la main, y ont été enregistrées. Ne plus appliquer de migration par l'éditeur SQL : utiliser `db push`, sinon l'historique se décale.
