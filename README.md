# Mes-Absences
# Mes absences — guide

## Installer sur votre téléphone Android
L'application doit d'abord être mise en ligne (adresse en https). Seul le code est en ligne : vos absences restent sur le téléphone.

### 1. Mise en ligne avec GitHub Pages (gratuit)
1. Décompressez l'archive.
2. Créez un compte sur github.com, puis un dépôt « public » nommé `mes-absences`.
3. Dans le dépôt : « Add file » > « Upload files ». Déposez **le contenu** du dossier `app` (index.html doit être à la racine), puis « Commit changes ».
4. « Settings » > « Pages » > Source « Deploy from a branch », branche `main`, dossier `/ (root)`, « Save ».
5. Après une à deux minutes, l'adresse s'affiche : https://VOTRE-NOM.github.io/mes-absences/

Un dépôt public montre le code à tous, mais aucune de vos données. N'y déposez jamais vos fichiers de sauvegarde.

### 2. Installation
1. Ouvrez l'adresse dans Chrome sur le téléphone.
2. Menu ⋮ > « Installer l'application » (ou « Ajouter à l'écran d'accueil »).
3. L'icône « Absences » apparaît et l'application fonctionne hors ligne.
Un appui long sur l'icône propose « Nouvelle absence ».

## Premiers réglages (onglet Réglages)
1. « Début du suivi » : 1er jour du mois qui suit votre dernier bulletin de paie.
2. Congés payés : saisissez le reliquat et l'acquis en cours du bulletin, vérifiez le taux (25 jours par an par défaut).
3. RTT : le taux par défaut (10 jours par an) est un exemple, mettez le vôtre.

## Règles de calcul
- Jours ouvrés du lundi au vendredi, 11 jours fériés de métropole exclus (lundi de Pentecôte réglable).
- Acquisition ajoutée le dernier jour de chaque mois. Les absences ne la réduisent pas.
- Congés payés : période du 1er juin au 31 mai, report sans limite, le plus ancien est consommé d'abord.
- « Accepté » est déduit du solde, même si la date est à venir. « Prévu » et « Demandé » sont « en attente ». « Refusé » est ignoré.
- Ces calculs sont indicatifs : le bulletin de paie et votre convention collective font foi.

## Limites
- Pas de widget d'écran d'accueil.
- Notifications application fermée non garanties : utilisez « Ajouter à mon agenda ».
- Le verrouillage protège l'écran, il ne chiffre pas les données.
- Effacer les données du site dans Chrome efface vos absences : sauvegardez régulièrement (Réglages > Sauvegarde).

## Modifier l'application
Après un changement, augmentez `VERSION` dans `sw.js` (v1 → v2), sinon le téléphone garde l'ancienne version.
Tests : `node --test tests/*.test.js` et `python3 tests/e2e.py` (Playwright).

