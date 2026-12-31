# STE-Lab, cahier des charges 3/5 : Nouveaux composants

## Contexte
STE-Lab simule la platine LEYBOLD STE 576 74 : https://touffeta.github.io/ste-lab/
Code d’origine : HTML, CSS et JavaScript sans framework. `js/app.js` (état `state`, interface, instruments), `js/catalog.js` (`MODULE_GROUPS`, `getSymbolSvg`), `js/solver.js` (analyse nodale MNA, chaque module relie `sockA` et `sockB`), `js/mobile-nav.js`. Lis le code avant de modifier ; si la structure a changé, repère l’équivalent.

## Règles
- Ne casse aucune fonction existante et ne refais pas le design : garde le style « cahier froissé » (encre noire, coins irréguliers, ombres pleines).
- Pas de framework ni d’étape de build. Hors ligne et GitHub Pages.
- Interface en français, ordinateur et téléphone, cibles tactiles d’au moins 44 px, aucun nouvel onglet mobile.
- Ajoute **une fonction à la fois**, dans l’ordre ci-dessous. Après chacune, dis ce qui a changé, comment le tester, puis attends mon accord.

## Objectif
Élargir la bibliothèque avec des modèles simples mais justes.

Pour chaque composant : entrée dans `MODULE_GROUPS`, symbole IEC 60617 dans `getSymbolSvg`, modèle dans `solver.js`, fiche, états visuels, présence dans le schéma et la sauvegarde s’ils existent. Les valeurs ci-dessous sont des valeurs pédagogiques proposées.

## Lot A (deux bornes)
- DEL jaune (Vf ≈ 2,1 V) et bleue (Vf ≈ 3,0 V).
- Diode Schottky (Vf ≈ 0,3 V).
- Résistance réglable 10 kΩ.
- CTN et CTP avec curseur de température. CTN : 10 kΩ à 25 °C, B = 3950 K.
- Buzzer 6 V : indication visuelle, son activable et coupé par défaut.

## Lot B (deux bornes, comportement)
- Photodiode avec curseur de lumière.
- Moteur à courant continu : rotation liée au courant et à son sens.

## Lot C (trois bornes ou plus)
Le solveur ne connaît que `sockA` et `sockB`. **Propose d’abord un plan** pour gérer plusieurs bornes (modèle de données, placement, rotation, solveur, anciennes sauvegardes) et attends mon accord.
- Ensuite, dans cet ordre : inverseur, pont de diodes, transistors NPN et PNP, relais, MOSFET, transformateur, amplificateur opérationnel, NE555.

## Recette (à vérifier avant de conclure)
- Chaque symbole est comparé à la norme.
- DEL bleue sous 9 V avec 1 kΩ : environ 6 mA.
- La CTN vaut 10 kΩ à 25 °C et diminue quand la température monte.
- Les montages sans nouveau composant donnent les mêmes résultats qu’avant.
- Les montages types, les deux faces, les cordons et les instruments fonctionnent toujours.
- Aucun débordement à 1440 px et à 400 px de large, aucune erreur dans la console.
