# STE-Lab, cahier des charges 1/5 : Confort

## Contexte
STE-Lab simule la platine LEYBOLD STE 576 74 : https://touffeta.github.io/ste-lab/
Code d’origine : HTML, CSS et JavaScript sans framework. `js/app.js` (état `state`, interface, instruments), `js/catalog.js` (`MODULE_GROUPS`, `getSymbolSvg`), `js/solver.js` (analyse nodale MNA, chaque module relie `sockA` et `sockB`), `js/mobile-nav.js`. Lis le code avant de modifier ; si la structure a changé, repère l’équivalent.

## Règles
- Ne casse aucune fonction existante et ne refais pas le design : garde le style « cahier froissé » (encre noire, coins irréguliers, ombres pleines).
- Pas de framework ni d’étape de build. Hors ligne et GitHub Pages.
- Interface en français, ordinateur et téléphone, cibles tactiles d’au moins 44 px, aucun nouvel onglet mobile.
- Ajoute **une fonction à la fois**, dans l’ordre ci-dessous. Après chacune, dis ce qui a changé, comment le tester, puis attends mon accord.

## Objectif
Pouvoir se tromper, garder son travail et comprendre ce qui ne va pas.

## 1. Annuler / Rétablir
- Historique d’au moins 50 actions : poser, déplacer, pivoter, inverser, retirer, câbler, régler, vider, charger un montage, retourner la platine.
- Boutons visibles, Ctrl+Z et Ctrl+Maj+Z. Un glissement de curseur compte pour une seule action.

## 2. Sauvegarde
- Sauvegarde automatique dans `localStorage` (face, modules, cordons, réglages), avec numéro de version. Restauration au démarrage.
- Montages nommés : enregistrer, ouvrir, renommer, supprimer (avec confirmation).
- Ne stocke pas les tampons de l’oscilloscope ni les caches.

## 3. Partage
- Export et import d’un fichier `.json`, et lien avec le montage encodé après `#`.
- Valide tout contenu importé (types connus, emplacements libres) sans jamais l’injecter en HTML. Message clair si le fichier est invalide.

## 4. Fiche du composant
- Étends `renderInspector` : nom, symbole, valeur, tension, courant, puissance, avec les unités.

## 5. Diagnostic en clair
- Une phrase et le composant concerné surligné : circuit ouvert (et où), court-circuit, DEL ou diode à l’envers, fusible grillé, puissance ou tension maximale dépassée, instrument mal branché (ampèremètre en dérivation).

## Recette (à vérifier avant de conclure)
- Je vide la platine, j’annule : tout revient.
- Je recharge la page : mon montage est là.
- Un lien ouvert dans un autre navigateur reproduit le même montage.
- Chaque cas de diagnostic affiche la bonne phrase.
- Les montages types, les deux faces, les cordons et les instruments fonctionnent toujours.
- Aucun débordement à 1440 px et à 400 px de large, aucune erreur dans la console.
