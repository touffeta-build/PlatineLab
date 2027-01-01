# PlatineLab : schémas mixtes et valeurs réglables

Site : https://platinelab.onrender.com/

Fais les deux évolutions **une par une**, en attendant mon accord entre les deux. Ne casse rien, garde le style « cahier froissé » clair et sombre, HTML, CSS et JavaScript statiques. Change les numéros `?v=` et la version du cache du service worker. Ne déclare rien réussi sans l’avoir testé.

## 1. Le schéma électrique doit tracer les montages mixtes
Aujourd’hui, le dessin ne gère que les montages simples.
- Construis le schéma à partir des **nœuds électriques réels** (bornes reliées par cordons, contacts de la platine), jamais à partir de la position des modules.
- Décompose récursivement en groupes série et parallèle, avec toute profondeur d’imbrication. Calcule la place de chaque branche pour que rien ne se chevauche, avec des points aux dérivations.
- Réseau non réductible (pont de Wheatstone, pont de diodes) : dessine-le par nœuds et branches au lieu d’abandonner.
- Affiche les symboles IEC, les repères (R1, R2…), les valeurs et la polarité. Les appareils de mesure ne changent pas le type de montage.
- Le schéma défile ou zoome sur téléphone.
- Ajoute un montage type « Mixte : R en série avec deux R en parallèle ».

Recette, sous 9 V :
- 100 Ω en série avec (470 Ω // 1 kΩ) : environ 21,4 mA, 2,14 V sur 100 Ω, 6,86 V sur le groupe.
- (1 kΩ + 1 kΩ) // 1 kΩ : environ 13,5 mA au total.
- Les mêmes circuits posés ailleurs sur la platine donnent le même schéma.

## 2. Valeurs modifiables des résistances et des lampes
Dans la fiche du composant sélectionné :
- **Résistance** : saisie libre de 1 Ω à 10 MΩ, unités Ω / kΩ / MΩ, virgule acceptée, raccourcis 10, 47, 100, 220, 470 Ω, 1, 4,7, 10, 100 kΩ.
- **Lampe** : tension nominale de 1,5 à 24 V et puissance nominale de 0,1 à 10 W, préréglages 6 V et 12 V. Résistance déduite R = U²/P ; luminosité selon la puissance reçue. Garde la règle actuelle de surcharge, appliquée à la nouvelle valeur nominale.
- La valeur change seulement le module sélectionné. Elle se met à jour sur le boîtier, le schéma, les mesures, et suit Annuler, sauvegarde, export et lien de partage.
- Valeur invalide : message clair, ancienne valeur conservée. Les anciennes sauvegardes s’ouvrent à l’identique.

## Aussi
L’en-tête affiche encore « STE-Lab » : remplace les titres visibles par « PlatineLab » (garde la mention de la platine STE 576 74).
