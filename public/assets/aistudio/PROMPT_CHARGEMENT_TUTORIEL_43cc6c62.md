# PlatineLab : écran de chargement et visite guidée

Ajoute les deux fonctions ci-dessous **une par une**, en attendant mon accord entre les deux. Garde le style « cahier froissé » (clair et sombre), HTML, CSS et JavaScript statiques sans bibliothèque, hors ligne, balises de référencement intactes. Change les numéros `?v=` et la version du cache du service worker. Ne déclare rien réussi sans l’avoir testé.

## 1. Écran de chargement
- Au centre : `logo.svg`, le nom « PlatineLab » et une barre dessinée à la main qui se remplit en hachures.
- HTML et CSS de l’écran placés directement dans `index.html`, pour qu’il s’affiche immédiatement, dans le bon thème.
- La barre suit le vrai démarrage (scripts, polices, platine prête), puis disparaît en fondu. Durée visible : 0,6 s au minimum, sans attente artificielle au-delà.
- Sécurité : il disparaît au bout de 6 s au plus, même en cas d’erreur. Aucun son. Respecte `prefers-reduced-motion`.

## 2. Visite guidée à la première visite
Remplace le guide en 3 étapes actuel (n’en garde pas deux).
- Le reste de l’écran est assombri, l’élément expliqué est entouré au crayon, et une **flèche dessinée à la main** le relie à une bulle.
- Bulle : titre, une phrase simple, « 3 / 8 », boutons Précédent, Suivant, Passer.
- Étapes, dans l’ordre :
  1. Bibliothèque : choisir un composant.
  2. Platine : glisser le composant, ou le toucher puis toucher une case.
  3. Cordons : relier deux bornes.
  4. Alimentation : allumer et régler la tension.
  5. Multimètre : lire la valeur réelle et l’idéale.
  6. Oscilloscope : voir le signal.
  7. Montages types et TP : partir d’un exemple.
  8. Annuler, sauvegarde, sons et mode sombre.
- Adapte le texte aux boutons qui existent réellement.
- Sur téléphone, ouvre le bon onglet avant chaque étape. La bulle et ses boutons ne sortent jamais de l’écran et ne cachent pas l’élément montré.
- La flèche et le contour suivent le redimensionnement, le défilement et la rotation.
- Elle démarre après le chargement, une seule fois (choix mémorisé), jamais par-dessus un lien de partage. Bouton « Revoir la visite » dans « Outils ». Échap ferme ; navigation possible au clavier.
- La visite ne modifie jamais le montage.

## Recette
Stockage effacé, à 1440 px et 400 px, en clair et en sombre : chargement, les 8 étapes, Passer, rechargement (la visite ne revient pas), puis « Revoir la visite ».
