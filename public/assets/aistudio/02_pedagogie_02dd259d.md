# STE-Lab, cahier des charges 2/5 : Pédagogie

## Contexte
STE-Lab simule la platine LEYBOLD STE 576 74 : https://touffeta.github.io/ste-lab/
Code d’origine : HTML, CSS et JavaScript sans framework. `js/app.js` (état `state`, interface, instruments), `js/catalog.js` (`MODULE_GROUPS`, `getSymbolSvg`), `js/solver.js` (analyse nodale MNA, chaque module relie `sockA` et `sockB`), `js/mobile-nav.js`. Lis le code avant de modifier ; si la structure a changé, repère l’équivalent.

## Règles
- Ne casse aucune fonction existante et ne refais pas le design : garde le style « cahier froissé » (encre noire, coins irréguliers, ombres pleines).
- Pas de framework ni d’étape de build. Hors ligne et GitHub Pages.
- Interface en français, ordinateur et téléphone, cibles tactiles d’au moins 44 px, aucun nouvel onglet mobile.
- Ajoute **une fonction à la fois**, dans l’ordre ci-dessous. Après chacune, dis ce qui a changé, comment le tester, puis attends mon accord.

## Objectif
Relier la platine au schéma, et guider l’élève.

## 1. Schéma électrique automatique
- SVG généré à partir des modules et cordons, symboles IEC 60617, mis à jour en direct.
- Toucher un élément le surligne sur le schéma et sur la platine.
- Commence par les montages série et dérivation. Si un réseau est trop complexe à dessiner proprement, dis-le à l’écran au lieu d’afficher un schéma faux.

## 2. Travaux pratiques guidés
- Quatre TP : loi d’Ohm, pont diviseur, charge et décharge d’un condensateur, redressement.
- Chaque TP : objectif, matériel, étapes, vérification automatique d’après la topologie (et non la position des cases), indice, conclusion. TP décrits en données dans un fichier à part.

## 3. Animation du courant
- Activable, sens conventionnel, vitesse liée à l’intensité (bornée). Désactivée si `prefers-reduced-motion`.

## 4. Tableau de mesures
- Bouton « Noter la mesure » (U, I, valeur réglée), courbe U(I), suppression d’une ligne, export CSV (séparateur `;`, virgule décimale).

## 5. Compte rendu
- Page imprimable (schéma, mesures, courbe, conclusion saisie par l’élève), enregistrée en PDF par l’impression du navigateur.

## Recette (à vérifier avant de conclure)
- Pont diviseur 9 V avec deux résistances de 1 kΩ : 4,5 V sur chacune, schéma en série correct.
- Un TP se valide quel que soit l’endroit du montage sur la platine.
- Le CSV s’ouvre correctement dans un tableur français.
- Les montages types, les deux faces, les cordons et les instruments fonctionnent toujours.
- Aucun débordement à 1440 px et à 400 px de large, aucune erreur dans la console.
