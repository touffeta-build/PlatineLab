# STE-Lab, cahier des charges 5/5 : Rester simple

## Contexte
STE-Lab simule la platine LEYBOLD STE 576 74 : https://touffeta.github.io/ste-lab/
Code d’origine : HTML, CSS et JavaScript sans framework. `js/app.js` (état `state`, interface, instruments), `js/catalog.js` (`MODULE_GROUPS`, `getSymbolSvg`), `js/solver.js` (analyse nodale MNA, chaque module relie `sockA` et `sockB`), `js/mobile-nav.js`. Lis le code avant de modifier ; si la structure a changé, repère l’équivalent.

## Règles
- Ne casse aucune fonction existante et ne refais pas le design : garde le style « cahier froissé » (encre noire, coins irréguliers, ombres pleines).
- Pas de framework ni d’étape de build. Hors ligne et GitHub Pages.
- Interface en français, ordinateur et téléphone, cibles tactiles d’au moins 44 px, aucun nouvel onglet mobile.
- Ajoute **une fonction à la fois**, dans l’ordre ci-dessous. Après chacune, dis ce qui a changé, comment le tester, puis attends mon accord.

## Objectif
Beaucoup de possibilités, sans encombrer le débutant.

## 1. Mode Débutant / Avancé
- Débutant par défaut : composants de base, réglages essentiels. Avancé : tout.
- Changer de mode ne supprime rien. Un montage avec des composants avancés reste affiché et fonctionnel. Choix mémorisé.

## 2. Bibliothèque
- Familles repliables, recherche existante conservée (sans tenir compte des accents), favoris et derniers utilisés en tête.

## 3. Rangement
- Les nouveautés vont dans les onglets existants. Les actions rares vont dans « Outils ». Une seule action principale visible par écran.

## 4. Première visite
- Guide en 3 étapes (poser, câbler, mesurer), que l’on peut passer et revoir depuis « Outils ».

## Recette (à vérifier avant de conclure)
- Un nouvel utilisateur allume une lampe sans aide extérieure.
- Tout reste accessible au clavier, et l’état ne dépend jamais de la seule couleur.
- Les montages types, les deux faces, les cordons et les instruments fonctionnent toujours.
- Aucun débordement à 1440 px et à 400 px de large, aucune erreur dans la console.
