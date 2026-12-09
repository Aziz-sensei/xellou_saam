# XELLOU SAM — Principes de design KISS (Espace Éleveur)

> Règle d'or : **si un écran ne peut pas être compris sans lire, il n'est pas terminé.**
> Ces règles s'appliquent d'abord à l'Espace Éleveur. L'Espace Admin (équipe interne) peut être plus dense, mais garde le même vocabulaire et les mêmes couleurs d'état.
> Version visuelle : `design/concept-1-agritech-premium.html#principes`.

## Les 10 règles

1. **Une phrase avant un chiffre.** « Teranga est malade » plutôt que « T° 40,2 °C ». Les chiffres restent dans « Plus d'informations ».
2. **Icône + mot + couleur.** Jamais la couleur seule (daltonisme, plein soleil).

   | État | Couleur | Icône | Mot |
   |---|---|---|---|
   | Normal | Vert `#1C7C54` | coche dans un cercle | Va bien |
   | Attention | Orange `#B45309` | point d'exclamation | À surveiller |
   | Urgence | Rouge `#B42318` | sirène | Urgent |
   | Sans données | Gris `#6B7570` | wifi barré | Pas de signal |

3. **Tout peut s'écouter.** Bouton « Écouter » (bleu `#1E5AA8`) sur chaque message important. En production : voix **enregistrées** en Wolof, Pulaar, Sérère et Français (la synthèse vocale automatique ne couvre pas ces langues de façon fiable). Les mêmes messages servent pour l'appel vocal d'alerte.
4. **La photo d'abord.** Chaque bête est reconnue par sa photo (prise à la pose du collier). Le nom et le numéro viennent ensuite.
5. **5 menus, pas plus.** Accueil · Mes bêtes · Carte · Vétérinaire · Payer. Toujours au même endroit : à gauche sur ordinateur, en bas sur téléphone.
6. **Une action principale par alerte.** Un seul grand bouton évident (« Appeler le vétérinaire », « Voir où il est »).
7. **Gros boutons.** 52 px minimum, 64 px pour l'action principale. Texte de base 17 px.
8. **Le lieu en mots.** « Dans le pâturage », « Hors de la zone · 1,8 km » plutôt que des coordonnées.
9. **Confirmer ce qui est grave.** Déclarer un vol se fait en 2 étapes, avec l'explication de ce qui va se passer.
10. **Un humain à portée.** Bouton « Appeler l'aide » toujours visible.

## Typographie

- Titres, chiffres et phrases d'état : **Barlow Condensed** 600/700 (refonte « La boucle », 8 décembre 2026 ; remplace Fraunces).
- Texte : **Atkinson Hyperlegible** (conçue pour la lecture difficile : I / l / 1 et O / 0 bien distincts).

## Refonte « La boucle » (8 décembre 2026)

Maquette : `design/refonte/direction-a.html`. Jetons : `apps/web/src/styles.css`.

- **Logo du projet** (fourni le 8 décembre 2026) : bœuf, bélier et chèvre à collier sur la carte du Sénégal (`apps/web/src/assets/logo*.webp`, fond détouré). L'icône d'onglet reste la boucle : l'illustration est illisible à 16 px.
- **Signature : la boucle d'oreille** (or `#E0AE4A`, toujours cernée d'encre). Elle porte le numéro du collier de la bête (XS‑0132 → « 0132 ») sur la photo, la liste, la fiche et l'alerte plein écran.
- Palette (alignée sur le logo le 8 décembre 2026) : papier crème `#F3EFE7`, encre bleu-noir `#1E2430`, **bleu nuit `#294159`** (actions et menu), **terre cuite `#9A5039`** (titres de section seulement : trop proche de « à surveiller » pour servir ailleurs), **or `#E0AE4A`** (la boucle). Les couleurs d'état gardent leur sens et ne viennent pas du logo : va bien `#1E7A46`, à surveiller `#A95600`, urgent `#C1271D`, écouter `#1F5AA6`.
- Traits fins au lieu de cartes, arrondis de 6 px, pas d'ombre sauf ce qui flotte, pas de dégradé.
- L'état d'une bête est dit une seule fois (étiquette icône + mot + couleur), plus en triple (anneau + pastille + étiquette).
- **Étiquettes seulement pour les exceptions** dans l'espace équipe : pas de « En service », « Actif », « Confirmé », « Nouvelle » ou « OK » répétés sur chaque ligne. Côté éleveur, l'état de chaque bête reste affiché (règle n°2).
- **Pas d'animation en boucle** (ni clignotement de chargement, ni roue qui tourne) ; pas d'emoji : des icônes Lucide.
- **Arrondis concentriques** : un élément collé dans un cadre prend l'arrondi du cadre moins la bordure et l'écart (jeton `--radius-xs` = 2 px dans un cadre de 6 px).
- **Têtes d'espèce** (9 décembre 2026) : une photo type de tête par espèce (bélier, chèvre, vache ; images fournies par le porteur du projet), recadrée au carré en 320 px, WebP, dans `apps/web/src/assets/species/`. Fond du bélier fondu dans le crème des vignettes ovines. Elles s'affichent tant que la bête n'a pas sa vraie photo, et dans le choix de l'espèce. **Point à vérifier sur le terrain** : qu'un éleveur ne prenne pas la photo type pour la photo de sa propre bête. Pour une netteté parfaite sur la grande photo de la fiche, fournir des originaux d'au moins 512 px.
- **Badges côté éleveur** (9 décembre 2026) : l'état de la bête (icône + mot + couleur, liseré fin) apparaît dans « À faire maintenant » avec l'heure de l'alerte, et sous chaque vignette du bandeau « Mes bêtes ». Deux tailles : normale (en-têtes) et petite (listes).
- **Responsive** : menu latéral de l'éleveur à partir de 1024 px ; en dessous (téléphone et tablette), menu en bas et pleine largeur. Grille « Mes bêtes » selon la place disponible (colonnes d'au moins 18 rem). Vérifié sans débordement de 320 à 1280 px sur toutes les pages.

**Écart assumé avec « À éviter » ci-dessous :** le numéro sur la boucle est un code. Il est montré sans préfixe, sur la forme que l'éleveur connaît (la boucle d'oreille réelle), comme un repère visuel à reconnaître et non un texte à lire ; le nom et la photo restent premiers. À valider pendant le test terrain avec les éleveurs (points ouverts).

## À éviter dans l'Espace Éleveur

- Tableaux, graphiques non expliqués, abréviations (T°, RSSI, ACT), codes internes (XS-0143, RG-03).
- Menus cachés (hamburger), gestes non visibles (balayage, appui long).
- Deux boutons de même poids pour une même alerte.

## Points ouverts

- Vraies photos d'animaux et pictogrammes testés sur le terrain.
- Enregistrement des voix (qui, quel budget, combien de messages).
- Test d'utilisabilité avec 5 à 8 éleveurs, dont au moins 2 qui ne lisent pas, avant de figer le design system.
