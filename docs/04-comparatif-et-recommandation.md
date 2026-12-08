# XELLOU SAM — Livrables 4, 5 et 6 · Concepts UX/UI, comparatif et recommandation

> Les maquettes sont dans `design/` (portail : `design/index.html`). Ce sont des **prototypes visuels isolés** (HTML statique, données fictives) et non une implémentation : aucune logique métier, aucune API, aucune dépendance installée.
> Les quatre concepts partagent les mêmes données fictives et les mêmes règles du CDC (seuils, paliers, cycle d'impayés) pour que la comparaison porte sur le design et pas sur le contenu.

## Livrable 4 — Les quatre directions

| | **1 · Sahel Premium** | **2 · Pulse Analytics** | **3 · Teranga** | **4 · Nexus** |
|---|---|---|---|---|
| Brief | AgriTech Premium | Smart Farming & Data | African Modern & Human-Centered | Next-Gen IoT & Futuristic |
| Philosophie | Le calme d'un SaaS haut de gamme : air, hiérarchie typographique, une seule couleur forte par écran | La donnée est l'interface : salle de contrôle dense, carte centrale, chiffres en mono | La *teranga* (hospitalité) : une phrase avant un chiffre, icône + mot + couleur, bouton « Écouter » | Chaque collier est un nœud vivant : fond profond, verre dépoli, halos lumineux, temps réel visible |
| Palette | Forêt `#0E3B2E`, Émeraude `#1C7C54`, Or du mil `#C2913A`, Toile `#F6F5F1` | Rail `#0E2338`, Bleu `#2563EB`, Sarcelle `#0E9F8E`, Rose `#DC2647` | Latérite `#B4532A`, Baobab `#2E6B3F`, Ocre `#D9962B`, Indigo `#283B6B`, Sable `#FBF4E8` | Vide `#05070D`, Lime `#B7F34A`, Cyan `#3DD6F5`, Violet `#8B7CF6`, Rouge `#FF4D6D` |
| Typographie | Fraunces (chiffres, titres) + Manrope | IBM Plex Sans + IBM Plex Mono | Bricolage Grotesque + **Atkinson Hyperlegible** | Space Grotesk + JetBrains Mono |
| Navigation | Barre latérale groupée par intention + bascule Admin/Éleveur | Rail d'icônes 64 px + barre de filtres globale | Éleveur : grands onglets icône + mot (barre du bas sur mobile) · Admin : barre latérale indigo | Dock flottant + palette de commandes (Ctrl K) |
| Signature | Bandeau d'accueil vert forêt, chiffres en serif | Carte opérationnelle, file de triage avec délais, matrice de flotte, carte thermique d'activité | Bandeau de statut en une phrase, silhouettes d'animaux, motif tissé, sélecteur de 4 langues | Radar du troupeau avec balayage, flux d'événements, téléscripteur de télémétrie |
| Base de texte | 14 px | 13 px | 16 px | 14 px |
| Cibles tactiles | 40 px | 32 px | **48–60 px** | 38 px |

Écrans livrés pour chaque concept : identité visuelle · dashboard Super Admin · dashboard Éleveur · cheptel · fiche animal (cas Teranga : fièvre + immobilité) · supervision des colliers · centre d'alertes · vétérinaires · abonnements et paiements.

## Livrable 5 — Comparatif

Notes sur 5. Ce sont des appréciations d'expert, pas des mesures : elles doivent être confirmées par des tests avec de vrais éleveurs.

| Critère | 1 · Sahel Premium | 2 · Pulse Analytics | 3 · Teranga | 4 · Nexus |
|---|:-:|:-:|:-:|:-:|
| Qualité esthétique | 5 | 4 | 4 | 5 |
| Ergonomie | 4,5 | 4 (admin) / 3 (éleveur) | 4,5 | 3,5 |
| Facilité de prise en main | 4 | 2,5 | **5** | 2,5 |
| Accessibilité (contraste, taille, faible littératie) | 4 | 3 | **5** | 2,5 |
| Pertinence pour le marché sénégalais | 3,5 | 3 | **5** | 2,5 |
| Cohérence entre les deux espaces | **5** | 4 | 4 | 4 |
| Lisibilité des données | 4,5 | **5** | 3,5 | 3,5 |
| Facilité d'évolution (design system, nouveaux modules) | **5** | 4,5 | 4 | 3,5 |
| Pertinence pour un produit AgriTech professionnel | **5** | 4,5 | 4 | 4 |
| **Total / 45** | **40,5** | **33,5–34,5** | **39** | **31,5** |

Lecture rapide :
- **Sahel Premium** : le plus équilibré et le plus facile à industrialiser ; crédible auprès des investisseurs, de l'État et de la FAO. Reste un peu « bureau » pour un éleveur peu à l'aise avec le numérique.
- **Pulse Analytics** : excellent pour la supervision (admin, techniciens, coopératives) ; trop dense pour l'éleveur particulier.
- **Teranga** : le seul pensé d'abord pour l'éleveur réel (langues, voix, phrases simples, grandes cibles) ; moins « startup tech » côté admin.
- **Nexus** : le plus spectaculaire en démonstration ou en salon ; le fond sombre et les halos posent des problèmes de lisibilité en plein soleil (usage sur téléphone dehors), et l'effet futuriste éloigne la cible.

## Livrable 6 — Recommandation (à votre décision)

**Recommandation : partir de *Sahel Premium* comme socle, et y intégrer les principes d'accessibilité de *Teranga* pour l'Espace Éleveur et la densité de *Pulse Analytics* pour certains écrans d'administration.**

Pourquoi :
1. **Un seul design system** (tokens, composants, grille) pour les deux espaces = moins de code, plus de cohérence, une mise en œuvre plus rapide avec Tailwind + Radix.
2. **L'Espace Éleveur est le vrai test du produit** : les principes de Teranga (une phrase avant un chiffre, icône + mot + couleur, bouton « Écouter », cibles de 48 px, Atkinson Hyperlegible pour le texte, sélecteur de langue visible, barre d'onglets en bas sur mobile) répondent directement aux contraintes du CDC (éleveurs qui ne lisent pas, Wolof/Pulaar/Sérère).
3. **La supervision a besoin de densité** : reprendre de Pulse la file de triage avec délais, les colonnes thermiques et la matrice de flotte pour le centre d'alertes et la supervision IoT.
4. **Nexus** peut servir de **mode « salle de contrôle »** optionnel (écran mural, démonstrations), pas de thème principal.

Améliorations proposées si cette direction est retenue :
- Réchauffer légèrement la palette Sahel (fond Sable de Teranga) pour l'Espace Éleveur.
- Bandeau de statut en une phrase (Teranga) en tête du tableau de bord éleveur.
- Carte de l'exploitation plus grande et toujours accompagnée de l'âge de la dernière position.
- Ajouter un mode sombre pour l'admin seulement (opérateurs de nuit).
- Tester avec 5 à 8 éleveurs (dont au moins 2 qui ne lisent pas) avant de figer le design system.

Autres combinaisons possibles :
- **Teranga partout** (si le positionnement « proximité » prime sur l'image « tech »).
- **Sahel pour les éleveurs + Pulse pour l'admin** (si l'équipe interne grossit vite).

## Décision (5 décembre 2026)

- **Retenu : concept 1 *Sahel Premium***, simplifié selon le principe **KISS** (« keep it simple, stupid ») : beaucoup d'éleveurs au Sénégal ne savent pas lire, et aucun ne doit être laissé de côté.
- **Écartés : concepts 2, 3 et 4.** Les fichiers sont archivés dans `design/_archives/` (avec la v1 de Sahel Premium), pas supprimés.
- Les apports de Teranga (phrase avant un chiffre, icône + mot + couleur, bouton « Écouter », Atkinson Hyperlegible, gros boutons) sont intégrés à la maquette retenue.
- Maquette : `design/concept-1-agritech-premium.html` (v2). Règles de design : `docs/05-principes-kiss.md`.

Changements par rapport à la v1 :

| | v1 | v2 KISS |
|---|---|---|
| Menus éleveur | 9 entrées groupées + bascule Admin/Éleveur | 5 entrées : Accueil, Mes bêtes, Carte, Vétérinaire, Payer |
| Identifier une bête | Nom + numéro de collier | Photo d'abord, anneau de couleur et pastille d'état |
| Afficher une alerte | Chiffres (T°, %, scores) | Une phrase (« Teranga est malade ») + un seul grand bouton |
| Données détaillées | Visibles d'emblée | Repliées dans « Plus d'informations » |
| Audio | Aucun | Bouton « Écouter » sur chaque message important |
| Langue | Dans les paramètres | Premier écran + bouton toujours visible |
| Texte / boutons | 14 px / 40 px | 17 px / 52 px (64 px pour l'action principale) |
| Alerte critique | Ligne dans une liste | Écran rouge plein écran, 2 choix |
| Déclaration de vol | 1 clic | 2 étapes avec explication |
| Police du texte | Manrope | Atkinson Hyperlegible |

À valider avant de figer : test avec 5 à 8 éleveurs (dont au moins 2 qui ne lisent pas), enregistrement des voix Wolof / Pulaar / Sérère, vraies photos d'animaux.

**Aucune implémentation (backend, base de données, API, paiements, IoT) ne démarre sans votre validation explicite.**

## Refonte (8 décembre 2026)

Après l'audit de `REDESIGN.md` (rendu jugé trop « généré » : cartes partout, carrés d'icônes teintés, tuiles de chiffres, dégradés, police Fraunces sur fond crème), deux directions ont été proposées (`design/refonte/`). **Retenue : A « La boucle »**. Le principe KISS et les fonctions ne changent pas ; seule l'apparence change. Détails : `docs/05-principes-kiss.md`, section « Refonte ».

