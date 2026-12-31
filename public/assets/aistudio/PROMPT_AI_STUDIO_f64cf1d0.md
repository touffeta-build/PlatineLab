# STE-Lab : nouvelle direction artistique

Site actuel : https://touffeta.github.io/ste-lab/

Images jointes : STE-Lab_01_bureau.png, _02_telephone.png, _03_cordons.png, _04_composants.png, _05_style.png. Les numéros et les encadrés autour des maquettes sont des explications : ne les reproduis pas dans le site.

Refais entièrement l’interface de mon site STE-Lab (simulateur de la platine LEYBOLD STE 576 74) avec la direction artistique « cahier froissé » des images jointes. Inspire-toi totalement de ces images : elles font autorité sur tout ce qui est visuel. Le style actuel disparaît complètement.

CE QUI NE CHANGE PAS
- Toute la logique : solveur (js/solver.js), catalogue (js/catalog.js), placement, rotation, polarité, Face A/B, montages types, multimètre réel et idéal, oscilloscope, alimentation DC/GBF, détection série/dérivation/mixte.
- HTML, CSS et JavaScript simples : pas de framework, pas d’étape de build. Le site reste utilisable hors ligne et sur GitHub Pages.
- Interface en français.
- Fonctions du site à garder, même si une image ne les montre pas : les montages types, cordons rouge / bleu / noir, retourner la platine, vue PC / mobile, Vider, onglets mobiles Platine / Composants / Instruments / Outils, recherche de modules, modes V DC / V AC / mA / Ω, ondes DC / Sinus / Carré / Triangle, réglages de tension et de fréquence, affichage du courant, RUN, base de temps et calibre de l’oscilloscope, bornes des instruments.
Si une maquette et le code se contredisent : le code décide du fonctionnement, la maquette décide de l’apparence. Les valeurs et le montage dessinés ne sont que des exemples.

DIRECTION ARTISTIQUE
- Couleurs : papier #F8F6F0, feuille #FFFEFB, encre #1B1B1F, cobalt #2563EB (sélection, action active), ambre #B45309 (CH1), cyan #0E7490 (CH2), alerte #E5484D. Platine gris crème #E6E3D9. LCD réel #A8D5A2, idéal #B8DCFF.
- Fond : lignes de cahier tous les 32 px (#D9DDE6), papier chiffonné (filtre SVG feTurbulence + feDiffuseLighting, mode multiply, opacité 0.3).
- Derrière le contenu : gribouillages au crayon gris #5F6068, opacité 0.32 (boucles, spirales, étoiles barrées, flèches, traits de résistance, zigzags), sans jamais gêner le texte ni les clics (pointer-events: none).
- Rien n’est parfaitement carré : cartes avec border 2px solid #1B1B1F, border-radius 255px 14px 225px 14px / 14px 225px 14px 255px, box-shadow 3px 4px 0 #1B1B1F, sans flou. Boutons : même principe, ombre 2px 3px 0.
- Typographie : Gochi Hand pour les titres, Patrick Hand pour l’interface, chiffres des instruments en chasse fixe (IBM Plex Mono). Héberge les polices en fichiers locaux pour le mode hors ligne. Les images utilisent une police de remplacement (Comic Relief) : respecte les noms ci-dessus.
- Pas de dégradé décoratif, pas de néon, pas de flou.

DISPOSITION
- Desktop : barre supérieure fine, puis 3 colonnes (modules 240 px, platine au centre, instruments 340 px).
- Mobile : barre compacte, télémétrie fixe (Alim ON/OFF, réel, idéal), onglets Platine / Composants / Instruments / Outils, bouton Vue globale, zoom, cibles tactiles d’au moins 44 px. Le câblage précis se fait après zoom.

CORDONS (le point le plus important)
- Par défaut, mode hybride : pastilles colorées aux bornes (+V, GND, V/Ω, COM, CH1, CH2) ; un seul fil net au survol ou au tap, routé à 90° dans les gouttières, sans traverser les boîtiers.
- Garde aussi les modes « PCB » (tous les fils orthogonaux) et « Transparents ».
- Les pastilles ne doivent jamais recouvrir le nom d’un module.

COMPOSANTS
Boîtiers blancs à l’encre, symboles IEC 60617 exacts (vérifie chacun, surtout l’interrupteur fermé). États : repos, sélectionné (contour cobalt épais), actif (fond jaune pâle), défaut (fond rose, contour rouge). Chaque état a aussi un texte ou un dessin, pas seulement une couleur.

MÉTHODE
Commence par le système de styles (variables CSS, cartes, boutons, fond), puis le desktop, puis le mobile. Vérifie à 1440 px et 400 px de large que rien ne déborde et que toutes les fonctions marchent encore.
