# STE-Lab : corrections après recette

Une recette dans Chromium (1440×900 et mobile) a relevé les points ci-dessous. Corrige-les **un par un**, dans cet ordre. Lis le code avant de modifier : les numéros de ligne sont indicatifs.

## Règles
- Corrections ciblées : ne change ni le design « cahier froissé » ni les autres fonctions.
- HTML, CSS et JavaScript côté navigateur. Ne déclare jamais un test réussi si tu ne l’as pas exécuté : écris « à vérifier ».

## 1. Bloquant : erreur au chargement dans `js/scope.js`
`ReferenceError: state is not defined` dans `syncControlsFromState` (vers la ligne 451), appelée depuis `bindEvents` (vers 597, 602, 615).
Cause : `state` est déclaré dans `js/app.js` et n’est pas visible depuis `scope.js`.
Correction : donner à `scope.js` un accès explicite au seul état dont il a besoin (paramètre d’initialisation ou petite API partagée), appelé après la création de cet état. Ne masque pas l’erreur avec un `try/catch`. Cherche les autres accès du même genre dans tous les fichiers.
Recette : console vide après rechargement, avec et sans montage sauvegardé ; les modes, le déclenchement, les curseurs, les mesures et XY réagissent et se mettent à jour.

## 2. Majeur : retourner la platine efface le montage
Dans `doFlipBoard` (ou le gestionnaire de `flipBoardBtn`), modules et cordons sont vidés.
Les emplacements des faces A et B ne correspondent pas : **ne tente pas de convertir un montage d’une face à l’autre**. Garde un montage séparé par face (modules et cordons). Retourner la platine affiche celui de l’autre face, et revenir retrouve le premier intact.
Intègre ces deux montages à Annuler/Rétablir, à la sauvegarde, à l’export et au lien de partage. Les anciennes sauvegardes à une seule face doivent toujours s’ouvrir. « Vider » ne vide que la face affichée.
Recette : charger un montage, retourner deux fois, tout est identique ; recharger la page, les deux faces sont conservées.

## 3. Hébergement statique
La recette a lancé le projet avec un serveur Express et des dépendances. Le site doit rester publiable sur GitHub Pages (`/ste-lab/`), sans serveur ni installation. Vérifie que `index.html` fonctionne avec de simples fichiers statiques et des chemins relatifs. S’il dépend du serveur pour une fonction, dis-moi laquelle avant de la modifier.

## Ne pas changer
Le montage « Pont diviseur » à 10 V et son chargement au premier démarrage viennent du code d’origine.

## À la fin
Liste les fichiers modifiés, la cause de chaque bug et les gestes exacts pour vérifier.
