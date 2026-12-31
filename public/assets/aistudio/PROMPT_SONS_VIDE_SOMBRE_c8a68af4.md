# PlatineLab : sons, platine vide et mode sombre

Site en ligne : https://platinelab.onrender.com/

Ajoute les trois fonctions ci-dessous **une par une**. Après chacune, dis comment la tester et attends mon accord. Ne casse rien, ne change pas le style « cahier froissé ». HTML, CSS et JavaScript statiques, sans framework. Conserve dans `index.html` les balises de référencement et `google-site-verification`. À chaque mise en ligne, change les numéros `?v=` et la version du cache du service worker.

## 1. Platine vide à l’arrivée
- À chaque ouverture, la platine est vide : aucun module, aucun cordon, sur les deux faces. Supprime le chargement automatique du pont diviseur (il reste dans la liste des montages types).
- Ne perds pas le travail précédent : s’il existe une sauvegarde automatique non vide, affiche un bouton discret « Reprendre mon dernier montage ». La platine vide ne doit pas écraser cette sauvegarde tant que je n’ai rien posé. Au moment où je pose un premier élément sans avoir repris, garde l’ancien montage récupérable dans les montages enregistrés.
- Un lien de partage ouvre toujours le montage partagé.

## 2. Petits sons satisfaisants
- Sons très courts (moins de 150 ms) et doux, créés avec Web Audio, sans fichier audio : prise d’un module (léger « pop »), pose réussie (« clac »), emplacement refusé (ton grave), rotation (petit clic), retrait (son descendant), branchement d’un cordon (double « tic »), interrupteur, fusible grillé.
- Aucun son au chargement ni en continu pendant un glissement. Un seul `AudioContext`, créé après le premier geste.
- Bouton « Sons » activé par défaut, volume discret, choix mémorisé. Ce réglage reste distinct de celui du buzzer et du bip de continuité.

## 3. Mode sombre « cahier de nuit »
- Bouton soleil / lune, visible sur ordinateur et dans « Outils » sur téléphone. Au premier passage, suis `prefers-color-scheme`, puis mémorise mon choix. Pas de flash clair au chargement.
- Couleurs par variables CSS : papier #16181F, feuille #1F222C, encre et contours #EDEAE0, lignes #2B303D, cobalt #5B8CFF, ambre #F5A524, cyan #4CD7F6, alerte #FF6B6F. Ombres pleines #000.
- Platine gris ardoise #343844, boîtiers #F1EFE8 avec symboles noirs, gribouillages discrets.
- Vérifie aussi les fenêtres, TP, schéma, oscilloscope, guide et cordons noirs (liseré clair). L’impression reste toujours claire.

## Recette
Test à 1440 px et 400 px, dans les deux thèmes, sons activés puis coupés, avec et sans sauvegarde précédente. Ne déclare rien réussi sans l’avoir exécuté.
