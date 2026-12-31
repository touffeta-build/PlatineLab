# STE-Lab, cahier des charges 4/5 : Instruments

## Contexte
STE-Lab simule la platine LEYBOLD STE 576 74 : https://touffeta.github.io/ste-lab/
Code d’origine : HTML, CSS et JavaScript sans framework. `js/app.js` (état `state`, interface, instruments), `js/catalog.js` (`MODULE_GROUPS`, `getSymbolSvg`), `js/solver.js` (analyse nodale MNA, chaque module relie `sockA` et `sockB`), `js/mobile-nav.js`. Lis le code avant de modifier ; si la structure a changé, repère l’équivalent.

## Règles
- Ne casse aucune fonction existante et ne refais pas le design : garde le style « cahier froissé » (encre noire, coins irréguliers, ombres pleines).
- Pas de framework ni d’étape de build. Hors ligne et GitHub Pages.
- Interface en français, ordinateur et téléphone, cibles tactiles d’au moins 44 px, aucun nouvel onglet mobile.
- Ajoute **une fonction à la fois**, dans l’ordre ci-dessous. Après chacune, dis ce qui a changé, comment le tester, puis attends mon accord.

## Objectif
Mesurer comme au laboratoire.

Le pas de simulation dépend aujourd’hui de la base de temps (`dt` dans `tick`). Vérifie que les mesures ne changent pas quand on change de calibre, et signale-le avant de corriger.

## 1. Oscilloscope
- Mesures automatiques par voie : fréquence, période, Vpp, moyenne, efficace.
- Déclenchement : voie, niveau, front montant ou descendant, modes auto et normal.
- Deux curseurs de temps et deux de tension, avec les écarts, utilisables au doigt.
- Mode XY (CH1 en X, CH2 en Y).

## 2. Multimètre
- Test de diode (tension de seuil), continuité (bip sous 30 Ω, coupé par défaut), capacimètre.
- Ohmmètre et capacimètre : avertir si le composant est encore alimenté.
- Garde le double affichage réel et idéal.

## 3. Alimentation
- Limitation de courant réglable de 10 mA à 1 A (aujourd’hui fixée à 1 A), avec voyant CV / CC.

## Recette (à vérifier avant de conclure)
- Sinus à 25 Hz : période 40 ms, et valeur efficace = amplitude crête / 1,414.
- Le signal déclenché reste immobile à l’écran.
- Limite à 20 mA sur 100 Ω sous 9 V : 20 mA et environ 2 V, voyant CC.
- Les montages types, les deux faces, les cordons et les instruments fonctionnent toujours.
- Aucun débordement à 1440 px et à 400 px de large, aucune erreur dans la console.
