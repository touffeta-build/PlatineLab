# STE-Lab : corrections, deuxième passe

Corrige les points un par un, sans changer le design ni les autres fonctions. Ne déclare jamais un test réussi si tu ne l’as pas exécuté.

## 1. Erreur encore présente au premier chargement
`ReferenceError: state is not defined` dans `syncControlsFromState`, `js/scope.js` (vers la ligne 451). Vue au premier chargement à froid, pas à chaque fois.
- Vérifie l’ordre de chargement des scripts et les appels faits avant la création de `state`. `scope.js` doit recevoir l’état explicitement, à l’initialisation. Pas de `try/catch` ni de délai pour masquer le problème.
- Change le numéro `?v=` des scripts modifiés dans `index.html`, pour éviter un ancien fichier en cache.
- Recette : dix rechargements sans cache, console vide à chaque fois.

## 2. Montage par face : à vérifier
La recette n’a pas prouvé que les modules et cordons restent après Face A → Face B → Face A. Vérifie dans le code que chaque face garde les siens, y compris après rechargement, Annuler, export et import. Corrige si nécessaire.

## 3. Diagnostic contradictoire en court-circuit
Le message annonce un court-circuit entre +V et GND, mais la topologie affiche « Circuit ouvert ». Affiche « Court-circuit » dans les deux cas concernés.

## 4. Fonctionnement hors ligne
- Ouvert en `file://`, le navigateur bloque les polices WOFF2 : intègre-les en base64 dans une feuille CSS.
- Sur GitHub Pages, ajoute un service worker pour recharger le site sans réseau : chemins relatifs (`/ste-lab/`), stratégie « réseau d’abord, cache en secours », nom de cache versionné, aucun enregistrement en `file://`.
- Recette : une visite en ligne, puis rechargement réseau coupé, tout s’affiche. Après une mise à jour, la nouvelle version apparaît bien.

## À vérifier sans modifier d’avance
Un condensateur de 10 µF avec une résistance de 1 kΩ, importé par fichier, a été classé « Dérivation ». Vérifie avec un vrai câblage en série. Ne corrige que si la détection est fausse.

## À la fin
Liste les fichiers modifiés, la cause trouvée et les gestes pour vérifier.
