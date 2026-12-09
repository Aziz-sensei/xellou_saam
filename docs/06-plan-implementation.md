# XELLOU SAM — Plan d'implémentation de la plateforme Web

> Démarré le 6 décembre 2026, après validation du design (Sahel Premium · KISS).
> Périmètre : plateforme Web (Espace Éleveur + Espace Admin) et son backend. Pas d'application mobile, mais un backend réutilisable par une future application.
> Référence : `docs/01` (fonctionnel), `docs/02` (architecture), `docs/03` (risques), `docs/05` (principes KISS).

## 1. Inventaire des fonctionnalités du cahier des charges

Légende de priorité : **P1** indispensable au premier pilote · **P2** nécessaire au lancement commercial · **P3** plus tard.

| Module | Fonctionnalités | Règles | Priorité |
|---|---|---|---|
| M1 Comptes | Connexion éleveur par téléphone + code SMS ; connexion équipe par e‑mail + mot de passe + 2FA ; rôles et périmètres ; choix de la langue | — | P1 |
| M2 Exploitations | Créer / modifier une exploitation, localisation, propriétaires | — | P1 |
| M3 Cheptel & passeport | Bêtes avec photo, race, naissance, filiation, valeur, RFID ; carnet sanitaire ; statut VOLÉ ; transfert de propriété ; export PDF du passeport | RG‑12, RG‑13 | P1 (VOLÉ) · P2 (transfert, PDF) |
| M4 Flotte de colliers | Stock, association collier ↔ bête datée, batterie, signal, firmware, SIM, sangle et fermoir ; commandes (lumière, haut‑parleur) | RG‑05, RG‑06, RG‑11 | P1 |
| M5 Télémétrie & santé | Réception des mesures, température, rumination, activité ; historique et courbes | RG‑01 à RG‑04 | P1 |
| M6 Carte & pâturages | Position des bêtes, trajet, zones cercle / polygone, autorisée / interdite | RG‑09, RG‑10 | P1 |
| M7 Alertes | Moteur de règles, sévérité, workflow (nouvelle → en cours → résolue), assignation, historique ; temps réel | RG‑01 à RG‑06, RG‑11 | P1 |
| M8 Vétérinaires | Annuaire, horaires, garde, zone ; recherche des plus proches et disponibles ; partage de fiche | RG‑19 | P1 |
| M9 Abonnements & paiements | Paliers, crédit‑jours, paiement Wave / Orange Money, relances, mode réduit J+5, suspension J+10, réactivation < 30 s | RG‑15 à RG‑18 | P2 |
| M10 Notifications | In‑app, SMS, rappels vaccins J‑7 / J‑1 / J0, messages vocaux en langues locales | RG‑14, RG‑20 | P1 (in‑app, SMS) · P3 (vocal) |
| M11 Rapports | Statistiques, exports CSV / PDF | — | P2 |
| M12 Paramètres & audit | Seuils, délais, langues, journal d'audit des actions sensibles | — | P2 |
| Hors périmètre Web | Déverrouillage du fermoir (BLE/NFC, téléphone), registre public des loumas, espace vétérinaire | RG‑07, RG‑08 | P3 |

## 2. Découpage en lots

Chaque lot se termine par une démonstration et un point d'avancement. Le lot suivant ne démarre qu'après votre accord.

| Lot | Contenu | Livrable visible |
|---|---|---|
| **0 · Fondations** | Monorepo, outillage, package `shared` (règles métier testées), application Web avec design system, polices, langues, navigation des deux espaces | Application qui démarre en local, avec les deux espaces et les composants KISS |
| 1 · Backend de base | API NestJS, base PostgreSQL + PostGIS + TimescaleDB et Redis (Docker), schéma de données, données de démonstration | API documentée (OpenAPI), base remplie |
| 2 · Comptes & accès | Connexion téléphone + code (SMS simulé en développement), connexion équipe + 2FA, rôles, périmètres | Se connecter comme éleveur ou admin |
| 3 · Éleveurs, exploitations, cheptel | M1 à M3 de bout en bout (écrans + API), photos, passeport, déclaration de vol | Gérer ses bêtes pour de vrai |
| 4 · Colliers & télémétrie | M4 + M5, **simulateur de colliers** (en attendant le choix du réseau), courbes | Bêtes « vivantes » sur l'écran |
| 5 · Carte & pâturages | M6, carte, dessin des zones, sorties de zone | Carte du troupeau |
| 6 · Alertes & temps réel | M7 + M10 in‑app / SMS simulé, workflow admin | Alerte reçue en direct |
| 7 · Vétérinaires | M8, recherche par distance et disponibilité | « Appeler le vétérinaire » fonctionne |
| 8 · Abonnements & paiements | M9 avec paiement en mode bac à sable | Recharger, mode réduit, réactivation |
| 9 · Rapports, paramètres, audit | M11, M12 | Exports, réglages |
| 10 · Mise en production | Sécurité, performances, déploiement Docker, sauvegardes | Plateforme en ligne |
| 11 · Passeport complet | Passeport PDF avec code QR, vérification publique, vente d'une bête à un autre éleveur (RG‑13) | Vendre une bête, télécharger et vérifier son passeport |

## 3. Décisions nécessaires plus tard (non bloquantes pour les lots 0 à 4)

| Avant le lot | Décision | Référence |
|---|---|---|
| 5 | ~~Fond de carte~~ → **MapLibre + OpenStreetMap retenu** (fournisseur de tuiles à choisir avant le lot 10) | D‑06 |
| 6 → 10 | Fournisseur SMS (simulé en attendant ; à choisir avant la mise en ligne) | D‑07 |
| 8 | ~~Calendrier unique des relances ; alertes conservées en mode réduit~~ → **tranchés le 07/12/2026** (voir « Ajouts du lot 8 ») · comptes marchands Wave / Orange Money : avant la mise en ligne | R‑10, R‑11, R‑12, R‑14, R‑24 |
| Raccordement des vrais colliers | Réseau LoRaWAN ou cellulaire | D‑05, R‑01 |

## 4. Choix techniques confirmés pour le lot 0

- npm workspaces (déjà installé, pas d'outil global supplémentaire) : `apps/web`, `packages/shared` ; `apps/api` arrive au lot 1.
- TypeScript 7, React 19, Vite 8, Tailwind CSS 4, React Router 8, react‑i18next, TanStack Query, Vitest.
- Polices auto‑hébergées (`@fontsource`) : l'application fonctionne sans Google Fonts, utile avec une connexion faible.
- Icônes `lucide-react` (les mêmes que la maquette).

### Ajouts du lot 1

- API : NestJS 12, **TypeScript 6** (NestJS a besoin des métadonnées de décorateurs ; TypeScript 7 reste utilisé pour le Web et `shared`).
- Prisma 7.10 (dernière version stable ; la 8 est encore en préversion) avec l'adaptateur `pg`.
- Base : image `timescale/timescaledb-ha:pg17` (PostgreSQL 17, TimescaleDB 2.32, PostGIS 3.7), sur le port **5433** (un PostgreSQL local occupe déjà le 5432).
- PostGIS installé dans le schéma `extensions` ; mesures des colliers dans une hypertable TimescaleDB (tranches de 7 jours).
- Vitest 4.1 (la version 5 exige Node 22 ; la machine a Node 20.19).
- Erreurs d'API au format `application/problem+json` (RFC 9457).

### Ajouts du lot 2

- Sécurité sans dépendance lourde : mots de passe `scrypt`, double authentification TOTP (RFC 6238) et chiffrement AES-256-GCM via `node:crypto` ; `jose` pour les jetons, `cookie-parser`, `qrcode`.
- Jeton d'accès 15 min gardé en mémoire côté Web ; jeton de renouvellement dans un cookie `httpOnly`, `SameSite=Strict`, rotatif (30 jours éleveur, 12 h équipe) ; en-tête anti-CSRF.
- Codes SMS : 6 chiffres, 5 min, 5 essais, 1 envoi par minute, 5 par heure ; même réponse que le numéro soit inscrit ou non (on ne révèle pas qui possède des bêtes).
- Le fournisseur SMS réel se branchera au lot 6 derrière la même interface (`SmsProvider`).

### Ajouts du lot 3

- Photos des bêtes stockées sur disque (`STORAGE_DIR`), servies uniquement aux comptes autorisés ; format vérifié par le contenu du fichier (JPEG, PNG, WebP, 5 Mo maximum). Un stockage objet pourra remplacer le disque au lot 10 sans changer l'API.
- État d'une bête calculé par l'API à partir des alertes ouvertes et du collier : « urgent », « à surveiller », « va bien », « pas de signal », et « sans collier ».
- **Valeur proposée, à valider** : un collier est « hors ligne » après **120 min** sans mesure (le CDC prévoit un délai paramétrable, sans le chiffrer ; resté fixe au lot 9, voir « Ajouts du lot 9 »).
- Droits : le propriétaire et l'équipe (super admin, support) modifient ; un membre de la ferme consulte, complète le carnet sanitaire et peut déclarer un vol ; finance et technicien IoT consultent.
- Déclaration de vol (RG-12) en 2 étapes, tracée dans le journal d'audit, visible par l'équipe dans le « registre des vols ». Le scan d'une bête volée par un tiers reste hors périmètre Web (application mobile / registre public).
- Reporté, comme prévu au cahier des charges : transfert de propriété via Mobile Money (RG-13, P2, dépend du lot 8 — fait au lot 11), export PDF du passeport (P2 — fait au lot 11), position de la ferme sur la carte (lot 5), invitation de membres d'une ferme.

### Ajouts du lot 4

- **Porte d'entrée unique des colliers** (`POST /api/v1/ingest/uplinks`, clé `X-Ingest-Key`) : un format commun, indépendant du réseau. Quand le réseau sera choisi (LoRaWAN ou cellulaire, D‑05), un petit adaptateur traduira ses messages vers ce format ; rien d'autre ne changera.
- **Simulateur de colliers** (`npm run sim`) : il envoie des mesures par cette même porte d'entrée, et exécute puis acquitte les commandes. Scénarios disponibles : fièvre, baisse de rumination, collier muet, coupure de sangle, fermoir forcé.
- Mesures physiquement impossibles rejetées et journalisées (T° hors 30–45 °C, position nulle ou hors bornes, date future ou de plus de 7 jours) ; un message répété par le réseau n'est enregistré qu'une fois.
- Alertes levées par les colliers, sans doublon : sangle coupée (RG‑05), fermoir forcé (RG‑06), batterie < 15 % (RG‑11), fièvre (RG‑01), baisse de rumination et vétérinaire (RG‑02), état critique (RG‑03), collier muet. Une alerte de santé plus grave remplace une moins grave. Fermeture automatique quand la cause disparaît (le signal revient, la batterie est changée) ; les alertes de santé restent à traiter par une personne. Le traitement des alertes (prise en charge, temps réel, SMS) reste au lot 6.
- **Valeurs proposées, à valider** (le CDC ne les chiffre pas) :
  - « bête immobile » (RG‑03) : mouvement moyen **< 15 sur 100** pendant **6 h** ;
  - rumination comparée à la référence journalière de la bête sur les **24 dernières heures** (calcul fait seulement si au moins 12 h de mesures) ;
  - une commande non acquittée **expire après 24 h** ; la lumière clignote **5 min** ;
  - colliers muets vérifiés **toutes les 5 min**.
- Commandes depuis le Web : lumière et appel sonore (haut‑parleur), avec le suivi « en attente → envoyée → acquittée / expirée ». Le déverrouillage du fermoir n'est jamais proposé depuis le Web (R‑09).
- Pose datée d'un collier sur une bête : poser un nouveau collier remet l'ancien en stock ; un collier porté doit être retiré avant réparation ou retrait. SIM suspendue / réactivée, journalisée.
- Droits : super admin et technicien IoT gèrent le parc ; le support peut aussi faire clignoter ou sonner un collier ; finance consulte. L'éleveur, ou un membre de la ferme, fait clignoter ou sonner les colliers de ses bêtes.
- Signal radio (RSSI) ajouté au collier et aux mesures (migration `fleet_signal`).
- Courbes en SVG, sans bibliothèque ajoutée (ECharts reste possible si les volumes l'exigent) : température avec la ligne de fièvre, rumination par jour avec la ligne « habituel », mouvement. Éleveur : 24 h et 7 jours, sans réglage. Équipe : 24 h, 7 jours ou 30 jours.

### Ajouts du lot 5

- **Fond de carte : MapLibre + OpenStreetMap** (D‑06), gratuit et sans clé. La bibliothèque n'est chargée que sur les écrans de carte. ⚠️ Les tuiles publiques d'OpenStreetMap conviennent au développement, pas à un trafic de production : avant la mise en ligne (lot 10), il faudra un fournisseur de tuiles (hébergement propre ou service payant, quelques euros par mois). Le code ne change pas, seule l'adresse des tuiles change.
- Zones (RG‑09) : pâturages et zones interdites, en **cercle** (rayons proposés 50 m, 200 m, 500 m, 1 km) ou en **polygone**, stockés dans PostGIS. Un contour qui se croise ou une zone de moins de 100 m² sont refusés.
- Comme dans la maquette retenue, **l'équipe Xellou Sam dessine les zones** à l'installation (super admin, support, technicien IoT) ; **l'éleveur peut seulement agrandir ou déplacer son pâturage**, jamais le réduire sous sa taille de départ ni toucher aux zones interdites. Chaque modification est journalisée et envoyée aux colliers (commande « zones », évaluation embarquée, docs/02 §6.7).
- « Le lieu en mots » : dans le pâturage, près de la limite, hors de la zone · 1,4 km, dans une zone interdite. Jamais de coordonnées pour l'éleveur.
- Sortie de zone (RG‑10, côté serveur) : alerte « hors du pâturage » ou « dans une zone interdite », avec la distance ; close automatiquement quand la bête revient. La réaction du collier (voix, bip, vibreur) est embarquée ; le SMS reste au lot 6.
- **Valeurs proposées, à valider** (R‑16, le CDC ne les chiffre pas) :
  - bande d'avertissement : **30 m** à l'intérieur de la limite ;
  - anti‑oscillation : alerte après **2 positions consécutives** dehors ;
  - trajet affiché : **24 h**, une position toutes les 10 min.
- Carte éleveur : bandeau en une phrase (« Bamba est hors de la zone »), pastilles nommées colorées selon l'état, trajet de la bête choisie, « Allumer toutes les lumières », « Changer mon pâturage ». Fiche d'une bête : « Où est‑elle ? » et lien vers la carte.
- Carte équipe (par exploitation) : dessin des zones, activation / désactivation, suppression, position de la ferme, liste des bêtes hors zone en premier.

### Ajouts du lot 6

- **Temps réel : Socket.IO**, comme prévu dans docs/02 (§2, §6.6), à l'adresse `/api/v1/socket.io`. Les événements passent par Redis (pub/sub, avec ioredis déjà installé) pour atteindre toutes les instances de l'API. Paquets ajoutés : `@nestjs/websockets`, `@nestjs/platform-socket.io` (API) et `socket.io-client` (Web). Le navigateur s'authentifie avec son jeton ; les sessions sont revérifiées chaque minute (déconnexion, compte suspendu). Le canal est en lecture seule : toutes les actions passent par l'API REST.
- Salons : l'éleveur reçoit les alertes de ses fermes, l'équipe reçoit toutes les alertes, chacun reçoit ses messages. Les écrans se mettent à jour seuls (troupeau, carte, centre d'alertes, tableau de bord) et se rechargent aussi après une reconnexion, pour ne rien manquer sur un réseau faible.
- **Workflow des alertes** (A6) : nouvelle → en cours → résolue / fausse alerte, rouvrir si besoin. Actions de l'équipe : « Je m'en occupe », confier à une personne, commenter, escalader (un cran de sévérité), résolue, fausse alerte. Historique complet (« Ce qui s'est passé ») et journal d'audit des changements de statut. Deux personnes qui agissent en même temps ne s'écrasent pas : la seconde reçoit « l'alerte a changé entre-temps ».
- Droits : super admin, support et technicien IoT traitent les alertes ; finance consulte. L'éleveur peut seulement dire « J'ai vu » et, pour une sangle ou un fermoir, « C'est moi qui ai retiré le collier » (fausse alerte). Une déclaration de vol est notée dans l'alerte de sabotage ouverte. L'éleveur ne voit jamais les coordonnées ni le numéro de l'éleveur.
- **Notifications** (M10) : chaque alerte produit un message dans l'application pour le propriétaire et les membres de la ferme, et un SMS selon la sévérité. Journal d'envoi : en attente → envoyé / échec.
- **SMS simulés** derrière l'interface `SmsProvider` : le fournisseur réel (D‑07) se branchera sans autre changement. Le SMS d'une sortie de zone contient un lien de carte OpenStreetMap avec la position (RG‑10). Les SMS en attente d'une même personne partent ensemble toutes les 10 s, en un seul message ; une alerte critique part tout de suite.
- **Les SMS sont en français pour tous** en attendant les textes wolof, pulaar et sérère de locuteurs natifs (jamais de traduction automatique). La langue de chaque personne est déjà enregistrée avec le message.
- **Rappels de soins J‑7, J‑1, J0** (RG‑14), tirés des soins prévus au carnet : un message et un SMS par ferme, par soin et par jour, regroupant les bêtes (« Rappel : Vaccin PPR dans 7 jours pour Bamba, Teranga et 4 autres. »), jamais envoyés deux fois. Vérification toutes les heures.
- **Valeurs proposées, à valider** :
  - SMS pour les alertes **critiques et hautes** (sabotage, santé grave, fièvre, sortie de zone) ; message dans l'application seulement pour les **moyennes** (rumination, batterie, collier muet) ;
  - regroupement des SMS : **10 s** ;
  - un SMS de rappel à **chacune** des 3 étapes (J‑7, J‑1, J0) ;
  - un SMS de rappel cite **3 noms** au plus.
- Espace Éleveur : **écran rouge « Alerte urgente »** plein écran à l'arrivée d'une alerte critique (maquette retenue), avec un bip et la lecture du message, la carte, « Voir où est Sokhna », « Déclarer le vol de Sokhna » et « C'est moi qui ai retiré le collier ». La cloche ouvre **« Mes messages »** (B9) : alertes et rappels, pastille des non lus, écouter chaque message. Pas de 6ᵉ menu (règle KISS n°5).
- Espace Admin : **tableau de bord** (urgences à traiter, éleveurs, animaux suivis, colliers en ligne, encaissements, animaux équipés sur 12 mois, abonnements, animaux par région, état des colliers). Encaissements et abonnements affichent les données existantes ; ils prendront leur sens au lot 8. **Centre d'alertes** : filtres par gravité, ouvertes / mes alertes / closes, recherche, détail avec carte, historique et actions. Compteur dans le menu, cloche, bandeau à l'arrivée d'une alerte critique ou haute.
- Données de démonstration : un technicien IoT (technicien@xellou.test) et les messages de Moussa pour les 5 alertes existantes.

### Ajouts du lot 7

- **Choix du vétérinaire (RG‑19)**, dans cet ordre : d'abord ceux qui sont **disponibles** (ouverts maintenant, ou de garde la nuit hors horaires) **et** couvrent la ferme ; puis les disponibles qui ne la couvrent pas (affichés « loin de la ferme ») ; puis les fermés qui la couvrent ; puis les autres. Dans chaque groupe, le classement combine la distance, le délai de réponse et la note. Les horaires sont en heure de Dakar.
- **Valeurs proposées, à valider** : 1 point = 1 km ; 2 minutes de délai de réponse = 1 km ; un dixième de note au‑dessus de 4/5 = 0,5 km gagné (et perdu en dessous) ; sans information, délai de 30 min et note de 4/5 ; rayon couvert de 30 km par défaut, 150 km au plus.
- **Fiche de la bête envoyée au vétérinaire** quand l'éleveur appelle ou écrit sur WhatsApp, **par SMS** (simulé) : nom et espèce de la bête, problème en cours, dernière température, nom et téléphone de l'éleveur, ferme et lien de carte. Elle part seulement vers un numéro de portable (sinon le numéro WhatsApp). L'éleveur peut ne pas l'envoyer (bouton « Fiche envoyée / non envoyée »). Le SMS est en français, comme les autres (voir lot 6).
- **Journal des contacts** : chaque appel, message WhatsApp ou recherche de route est noté (vétérinaire, éleveur, ferme, bête, alerte, fiche envoyée ou non) ; l'historique de l'alerte indique « L'éleveur a contacté un vétérinaire ». Migration : table `vet_contacts`, colonnes `vets.fee_fcfa` (prix de la visite) et `vets.updated_at`.
- **Alertes santé (RG‑03)** : pour une santé grave ou « vétérinaire nécessaire », le SMS et le message de l'éleveur citent le vétérinaire le plus indiqué disponible et couvrant la ferme (« Vétérinaire disponible : Dr …, 77 … »), et l'historique de l'alerte le note.
- Espace Éleveur : écran **Vétérinaire** (B7, maquette retenue) — bandeau « Pour Coumba » (la bête malade, ou celle choisie depuis son alerte), cartes « Disponibles maintenant » (état, distance, langues, note, délai, prix), **Appeler**, **WhatsApp** (message de salutation prêt), **Voir la route** (OpenStreetMap) ; les fermés sont repliés en dessous. Les boutons « Appeler le vétérinaire » de l'alerte urgente, de l'accueil et de la fiche y mènent directement.
- Espace Admin : **annuaire** (A7) — partenaires et gardes de nuit, état du moment, recherche, filtre partenaires / inactifs, carte des zones couvertes ; **fiche** de création / modification : coordonnées, langues, garde de nuit, partenaire actif, prix, note, délai, horaires de la semaine (plusieurs créneaux par jour), emplacement à cliquer sur la carte avec le cercle couvert. Super admin et support modifient ; finance et technicien consultent. Chaque création / modification / activation / désactivation est inscrite au journal d'audit.
- Données de démonstration : un 5ᵉ vétérinaire (Dr Ousmane Sarr, Tivaouane, à 35 km, hors de la zone de la ferme) et un prix de visite pour chacun.

### Ajouts du lot 8

- **Décisions prises le 07/12/2026** sur les contradictions du cahier des charges (docs/03) :
  - **R‑11 — crédit‑jours prépayé avec délais de grâce** : J0 = crédit épuisé, **J+5 mode réduit**, **J+10 ligne des colliers suspendue** ;
  - **R‑12 — rappels de paiement J‑5, J‑2, J0 et J+3** (SMS avec lien de paiement + message dans l'application), jamais envoyés deux fois ; réglables au lot 9 ;
  - **R‑14 — en mode réduit, les alertes critiques restent actives** : sabotage (sangle, fermoir), vol (sortie de zone), santé grave (fièvre + immobilité), position, et l'état du collier (muet, batterie). Sont mis en pause : courbes, rumination, fièvre seule, « vétérinaire nécessaire », rappels de soins ;
  - **R‑24 — palier unique** : le prix du palier s'applique à toutes les bêtes équipées (12 bêtes × 1 800 FCFA = 21 600 FCFA/mois).
- **Valeurs proposées, à valider** :
  - une recharge = **1 mois (30 jours)**, comme la maquette « Ajouter 1 mois » ;
  - **bêtes facturées = bêtes actives qui portent un collier** ; le montant et les jours sont figés au lancement du paiement ;
  - **jours de grâce** : un paiement fait pendant le retard (avant J+10) repart de l'ancienne échéance (les jours de grâce ont été servis) ; après la coupure de ligne, il repart d'aujourd'hui ;
  - une demande de paiement non validée est réutilisée pendant **15 min** (pas de double débit au double clic) ;
  - droits : consulter les abonnements = super admin, finance, support ; **relancer** = les mêmes ; **ajuster des jours et rembourser** = super admin et finance, avec une raison obligatoire. Le technicien IoT n'a pas accès aux montants ;
  - revenu mensuel affiché = fermes à jour ou en simple retard (le mode réduit n'est plus compté).
- **Paiements Mobile Money en bac à sable** (comme prévu, aucun argent ne circule) derrière l'interface `PaymentGateway` (docs/02 §8) : demande de paiement, **notification signée HMAC‑SHA256 du corps brut** sur `/payments/webhooks/{wave|orange_money}`, **idempotence** (en‑tête `Idempotency-Key`, référence fournisseur unique, notification renvoyée sans effet), montant différent de la demande → refusé. Les adaptateurs Wave Business et Orange Money se brancheront ici après les contrats marchands (R‑10). Le bac à sable est interdit en production (vérifié au démarrage).
- **Grand livre des crédit‑jours** (append‑only) : paiement, ajustement, remboursement ; l'échéance est recalculée, chaque changement d'état est inscrit au journal d'audit.
- **Tâche planifiée** (toutes les heures et au démarrage) : états (en retard → mode réduit → ligne suspendue) et rappels. **Réactivation immédiate au paiement** (RG‑18) : état, lignes des colliers rétablies, écrans ouverts mis à jour en temps réel. Seules les lignes coupées par l'abonnement sont rallumées, jamais une coupure manuelle (collier volé). Ligne coupée : les messages du collier sont ignorés (en réel, rien n'arrive).
- Migration : `payments` reçoit la ferme, le payeur, les jours achetés, la raison d'un refus et la date de remboursement ; `devices.sim_billing_suspended`. Nouvelles variables : `PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_SECRET`, `PUBLIC_WEB_URL` (lien des SMS).
- Espace Éleveur : écran **Payer** (B8, maquette retenue) — jours payés et barre des 30 jours, « Ajouter 1 mois » avec **Payer avec Wave / Orange Money**, attente « Validez le paiement sur votre téléphone » (mise à jour automatique ; en démonstration, boutons « Simuler la validation / un refus »), « Mes paiements », « Comment le prix est-il calculé ? ». **Bandeau sur l'accueil** à partir de J‑5 et en cas de retard (un seul bouton « Payer »), courbes de santé remplacées par « en pause » en mode réduit, messages de paiement dans « Mes messages ». Les SMS restent en français en attendant les textes des locuteurs natifs.
- Espace Admin : écran **Abonnements** (A8, maquette retenue) — compteurs (payé, en retard, mode réduit, ligne suspendue), revenu mensuel et encaissé du mois, « Si l'éleveur ne paie pas », tarifs, liste par ferme (recherche, filtre par état, Relancer, Ajuster), derniers paiements (Rembourser).

### Ajouts du lot 9

- **Paramètres réglables (A10)** — seul le Super Admin les modifie, chaque changement est borné, appliqué aussitôt (API et écrans) et inscrit au journal d'audit (« avant → après »). Tant qu'un réglage n'a pas été changé, la valeur du cahier des charges (ou la valeur déjà documentée) s'applique ; revenir à cette valeur efface le réglage enregistré. Réglages et **limites de sécurité proposées, à valider** :

  | Réglage | Valeur actuelle | Limites |
  |---|---|---|
  | Fièvre à partir de (RG‑01) | 39,5 °C | 38,5 à 41,5 °C |
  | Durée de fièvre avant l'alerte (RG‑01) | 30 min | 10 à 240 min |
  | Baisse de rumination (RG‑02) | 30 % | 10 à 80 % |
  | Immobilité : activité sous (RG‑03) | 15 / 100 | 5 à 40 |
  | Batterie faible sous (RG‑11) | 15 % | 5 à 50 % |
  | Mode réduit après (RG‑17, R‑11) | J+5 | 1 à 30 jours |
  | Ligne coupée après (RG‑17, R‑11) | J+10 | 2 à 60 jours, toujours après le mode réduit |
  | Rappels de paiement (R‑12) | J‑5, J‑2, J0, J+3 | de J‑15 à J+10, 6 rappels au plus |

  **Non fait, documenté** : le délai « collier hors ligne » (120 min, lot 3) reste fixe : il sert à de nombreux calculs et sera rendu réglable plus tard si vous le souhaitez.
- **Rapports (A9)** sur 30 jours (par jour), 3 mois (par semaine) ou 12 mois (par mois) :
  - **finance** (super admin, finance, support) : encaissé, remboursé, net, revenu mensuel, part des paiements réussis, encaissé par tranche, par moyen de paiement, abonnements par état, liste des paiements ;
  - **santé du cheptel** (toute l'équipe) : alertes par tranche, par gravité et par type, délai médian de traitement, part de fausses alertes, vols déclarés, soins en retard ;
  - **équipements** (toute l'équipe) : colliers par état, en ligne, batterie moyenne, problèmes en cours, commandes confirmées par type, liste des colliers (problèmes d'abord).
  - **Exports CSV** lisibles par Excel en français (UTF‑8 avec BOM, séparateur « ; », virgule décimale ; cellules commençant par = + - @ neutralisées). **« Imprimer / PDF »** passe par l'impression du navigateur (mise en page dédiée, sans menus).
  - **Non fait, [PROPOSÉ] dans docs/01** : les rapports **planifiés** (envoi automatique). À trancher : destinataires, fréquence, canal (e‑mail) — un service d'e‑mail sera nécessaire.
- **Journal d'audit** (super admin, support) : filtres par objet, action, auteur et dates, pages de 25 lignes, export CSV (10 000 lignes au plus). Le journal ne peut pas être modifié depuis l'application.
- **Équipe et rôles** : le Super Admin change le rôle d'un membre de l'équipe ou suspend / réactive un compte (pas le sien) ; la personne est **déconnectée aussitôt** et le changement est audité. Le rôle d'un éleveur ne se change pas ici. Matrice des permissions affichée en lecture seule (décrit les protections de l'API). **Reporté** : la création de comptes de l'équipe depuis l'écran (aujourd'hui créés par l'administrateur technique) et les rapports par coopérative.
- **Langues** : état des traductions (français complet ; wolof, pulaar, seereer en attente de locuteurs natifs, jamais de traduction automatique). **Intégrations** : état des services (SMS simulé, paiement en bac à sable, cartes OpenStreetMap, réception des colliers), sans jamais afficher de clé.
- Migration : table `settings` (clé, valeur, date et auteur du changement). Nouvelles routes : `GET/PATCH /settings`, `GET /settings/integrations`, `GET /reports/{finance|health|equipment}` (+ `.csv`), `GET /audit`, `/audit/facets`, `/audit/export.csv`, `PATCH /users/:id`.
- L'écran provisoire « Bientôt disponible » est retiré : tous les écrans prévus jusqu'au lot 9 existent.

### Ajouts du lot 10

- **Décisions prises le 07/12/2026** :
  - **préproduction + production** : un mode « préproduction » en ligne (vraies sécurités, SMS et paiement simulés, bandeau « Démonstration » permanent) ; la production reste bloquée tant que les vrais fournisseurs ne sont pas branchés ;
  - **Caddy** pour HTTPS (certificats automatiques) ;
  - **sauvegardes chaque nuit**, 7 jours + 4 semaines, avec essai de restauration.
- **Mise en ligne par Docker Compose** (`deploy/`) : application Web servie par Caddy, API, migrations automatiques avant chaque démarrage, PostgreSQL + TimescaleDB + PostGIS, Redis protégé par mot de passe, sauvegardes. Seuls les ports 80 et 443 sont ouverts ; journaux des conteneurs bornés. Guide complet : **docs/07-exploitation.md**.
- **Configuration en ligne vérifiée au démarrage** (`APP_ENV` = local, staging ou production). L'API refuse :
  - en ligne, les secrets de développement, un cookie non sécurisé, une adresse non HTTPS et le mode test de connexion ;
  - en production, les SMS simulés et le bac à sable des paiements.
  - Les données de démonstration sont refusées en production, et en préproduction sans mot de passe d'administrateur propre.
- **Sécurité** :
  - en‑têtes sur l'application (politique de contenu stricte, HSTS, interdiction d'affichage dans un cadre) et sur l'API (`default-src 'none'`, rien en cache, `X-Powered-By` retiré) ;
  - **limite globale de 600 requêtes par minute et par adresse IP** (valeur proposée, réglable ; colliers et sonde de santé exclus), avec l'adresse réelle lue derrière Caddy ;
  - documentation de l'API coupée en production ;
  - l'API tourne sans droits d'administrateur dans son conteneur.
- **Premier compte en production** : script `create-admin` (mot de passe aléatoire affiché une seule fois, double authentification à la première connexion, action inscrite au journal) ; il sert aussi à réinitialiser le mot de passe d'un membre de l'équipe.
- **Performances** :
  - les mesures de plus de 30 jours sont compressées par TimescaleDB (nouvelle migration) ; **aucune suppression automatique** : la durée de conservation est à décider avec la déclaration CDP ;
  - essai de charge : **176 mesures de colliers par seconde** sans erreur, contre environ 17 nécessaires pour 10 000 colliers ; écrans de l'éleveur entre 57 et 190 ms en médiane (docs/07 §9).
- **Vérifié sur une préproduction complète lancée en local** :
  - HTTPS ;
  - connexion par code simulé, carte et tuiles sous la politique de contenu, paiement en bac à sable, bandeau « Démonstration » ;
  - sauvegarde, rotation et essai de restauration réussis ;
  - refus de démarrer en production avec des services simulés.
- **Images en Node 24 (LTS)**. Node 20, utilisé sur le poste de développement, n'est plus maintenu depuis avril 2026 : passer le poste en Node 24 est conseillé.
- **Reste à décider avant l'ouverture en production** (docs/07 §10) :
  - fournisseur SMS (D‑07) ;
  - comptes marchands Wave / Orange Money (R‑10) ;
  - **fournisseur de fonds de carte**, car les serveurs d'OpenStreetMap n'acceptent pas un usage intensif en production (D‑06) ;
  - hébergeur (D‑04) ;
  - stockage des sauvegardes hors du serveur ;
  - déclaration CDP et durée de conservation ;
  - réseau des colliers (D‑05).

### Ajouts du lot 11

- **Décisions prises le 07/12/2026** (docs/03 R‑25) :
  - **RG‑13 = frais de transfert** : le vendeur propose la vente au numéro de l'acheteur, l'acheteur accepte en payant des frais fixes à Xellou Sam, la bête change de propriétaire au paiement ; le prix de la bête se règle hors plateforme (pas de séquestre) ;
  - **frais : 500 FCFA**, nouveau réglage « Frais de transfert » dans Paramètres (de 100 à 10 000 FCFA) ; les frais sont figés au moment de la proposition ;
  - **le collier suit la bête** : il est compté dans l'abonnement de l'acheteur dès le transfert et reçoit les zones de sa ferme ;
  - **PDF généré par le serveur** avec un code QR vers une page publique de vérification.
- **Déroulé** :
  1. Sur la fiche de la bête, le propriétaire touche « Vendre » et tape le numéro de l'acheteur.
  2. L'acheteur reçoit un message et un SMS (en français), puis voit l'offre sur son accueil.
  3. Il paie les frais avec Wave ou Orange Money (bac à sable en préproduction), ou refuse.
  4. Au paiement :
     - la bête passe dans sa ferme, avec son carnet de santé et son historique de propriétaires ;
     - les alertes ouvertes chez le vendeur sont closes, avec la raison ;
     - le collier reçoit les nouvelles zones ;
     - les deux éleveurs sont prévenus ;
     - le changement est inscrit au journal d'audit.
- **Valeurs et choix proposés** [PROPOSÉ] :
  - une vente non payée **expire au bout de 7 jours** ;
  - une seule vente ouverte à la fois par bête ;
  - **l'acheteur doit déjà être un éleveur inscrit** (propriétaire d'une ferme), car la connexion par SMS refuse les numéros inconnus. Inscrire un acheteur à la volée reste à décider.
  - seul le propriétaire vend : ni les membres de la ferme, ni l'équipe ;
  - le vendeur ne peut pas annuler, ni l'acheteur refuser, pendant qu'un paiement est en cours de validation ;
  - une bête déclarée volée ne peut pas être vendue, et sa vente en cours est annulée ;
  - **les frais ne sont pas remboursables** une fois la bête transférée. Ils sont remboursables par l'équipe finance seulement si la vente a été annulée pendant la validation du paiement ;
  - après une vente, l'acheteur **ne voit pas les trajets faits chez le vendeur** (vie privée de l'ancien propriétaire), mais garde les courbes de santé, qui font partie du suivi de la bête.
- **Passeport PDF** :
  - généré par l'API, sans nouvelle dépendance ;
  - contenu : identité, statut (VOLÉ en rouge), propriétaire, filiation, collier, carnet de santé, changements de propriétaire, code QR de vérification ;
  - pas de numéro de téléphone dans le document ;
  - téléchargeable par le propriétaire, les membres de la ferme et l'équipe ; chaque téléchargement est inscrit au journal ;
  - la photo est intégrée si elle est en JPEG ; une photo PNG ou WebP est remplacée par un cadre portant le nom de l'espèce ;
  - **pas de signature électronique** du PDF : la page de vérification fait foi (mention imprimée sur le document).
- **Vérification publique** (`/verifier/<code>`, sans compte) :
  - indique en grand si le passeport est authentique, VOLÉ ou inconnu (icône, mot et couleur) ;
  - affiche l'espèce, la race, le sexe, l'année de naissance, la région, les **initiales** du propriétaire et la date depuis laquelle il possède la bête ;
  - le code du passeport (12 caractères) est attribué automatiquement à chaque bête, y compris les bêtes existantes (nouvelle migration).
- **Finance** : les frais de transfert apparaissent dans les rapports (« dont frais de transfert ») et dans l'export CSV (colonne « Objet »), mais pas dans l'historique des abonnements de l'éleveur.
- **Accès sans nouveau menu** (règle KISS des 5 menus) : bandeau sur l'accueil de l'acheteur, « Mes messages », et « Mes ventes et achats » dans Mon compte.

### Périmètre de la version pilote (décidé le 09/12/2026)

- **Paiements simulés** tant que les API Wave / Orange Money ne sont pas disponibles (mode préproduction, bandeau « Démonstration »).
- **Wolof, pulaar et sérère pas encore disponibles** (ni à l'écrit ni à la voix). Écran Langue : seules les langues traduites peuvent être choisies ; les autres sont affichées « Bientôt », sans bouton. Un ancien choix d'une langue non traduite repasse au français. La langue parlée de l'éleveur reste enregistrée dans sa fiche (utile pour le choix du vétérinaire et les futurs messages vocaux).
- **Bouton « Écouter »** : voix française du téléphone. S'il n'a aucune voix française, le bouton est masqué plutôt que de rester muet. À vérifier sur les téléphones du pilote.

## 5. Suivi d'avancement

| Lot | État | Date |
|---|---|---|
| 0 · Fondations | **Terminé** — monorepo, 33 tests des règles métier, application Web (2 espaces, accueil éleveur, choix de langue) | 06/12/2026 |
| 1 · Backend de base | **Terminé** — API NestJS documentée (OpenAPI), schéma de 22 tables couvrant les 12 modules, migration, données de démonstration (14 bêtes, 4 712 mesures, 5 alertes, 4 vétérinaires), 10 tests unitaires + 4 tests de bout en bout | 06/12/2026 |
| 2 · Comptes & accès | **Terminé** — connexion éleveur par téléphone + code SMS (simulé en développement), connexion équipe par e-mail + mot de passe + double authentification obligatoire, sessions sécurisées (renouvellement, détection de vol de jeton, déconnexion immédiate), rôles et périmètres ; écrans Connexion, Mon compte, Administration ; 13 nouveaux tests de bout en bout | 06/12/2026 |
| 3 · Éleveurs, exploitations, cheptel | **Terminé** — Espace Éleveur sur données réelles (accueil, Mes bêtes, fiche et passeport, photo, carnet de santé, ajout et modification, déclaration de vol en 2 étapes) ; Espace Admin (éleveurs : liste, inscription, fiche, suspension, exploitations ; animaux : liste, filtres, registre des vols, fiche) ; 15 nouveaux tests de bout en bout | 06/12/2026 |
| 4 · Colliers & télémétrie | **Terminé** — réception des mesures (tous réseaux), simulateur de colliers, alertes des colliers (RG‑01 à RG‑03, RG‑05, RG‑06, RG‑11, collier muet), commandes lumière / haut‑parleur ; Espace Éleveur : « Retrouver ma bête » et « Sa santé » (courbes) ; Espace Admin : parc de colliers (stock, pose datée, réparation, SIM, messages) et courbes ; 19 nouveaux tests de bout en bout | 07/12/2026 |
| 5 · Carte & pâturages | **Terminé** — carte MapLibre + OpenStreetMap, zones cercle / polygone autorisées / interdites (PostGIS), lieu en mots, trajet 24 h, alertes de sortie de zone avec anti‑oscillation, envoi des zones aux colliers ; Espace Éleveur : Carte (bandeau, retrouver une bête, toutes les lumières, agrandir / déplacer le pâturage) ; Espace Admin : dessin des zones par exploitation ; 11 nouveaux tests de bout en bout, 11 nouveaux tests de règles | 07/12/2026 |
| 6 · Alertes & temps réel | **Terminé** — temps réel Socket.IO + Redis, workflow des alertes (prise en charge, assignation, commentaires, escalade, clôture, historique), notifications dans l'application, SMS simulés regroupés avec lien de carte, rappels de soins J‑7 / J‑1 / J0 ; Espace Éleveur : écran rouge d'alerte en direct, « Mes messages » ; Espace Admin : tableau de bord et centre d'alertes ; 15 nouveaux tests de bout en bout, 11 nouveaux tests de règles | 07/12/2026 |
| 7 · Vétérinaires | **Terminé** — choix du vétérinaire (RG‑19), fiche de la bête envoyée par SMS, journal des contacts, vétérinaire proposé dans les alertes santé (RG‑03) ; Espace Éleveur : écran Vétérinaire (appeler, WhatsApp, route) ; Espace Admin : annuaire, carte des zones couvertes, fiche avec horaires ; 8 nouveaux tests de bout en bout, 9 nouveaux tests de règles | 07/12/2026 |
| 8 · Abonnements & paiements | **Terminé** — décisions R‑11, R‑12, R‑14, R‑24 appliquées ; crédit‑jours (grand livre), paiements Wave / Orange Money en bac à sable (signés, idempotents), rappels J‑5 / J‑2 / J0 / J+3, mode réduit J+5 (alertes critiques conservées), ligne suspendue J+10, réactivation immédiate ; Espace Éleveur : Payer, bandeau de l'accueil ; Espace Admin : Abonnements (relancer, ajuster, rembourser) ; 13 nouveaux tests de bout en bout, 6 nouveaux tests de règles | 07/12/2026 |
| 9 · Rapports, paramètres, audit | **Terminé** — paramètres réglables (seuils de santé, batterie, délais d'impayés, rappels) bornés et audités ; rapports finance, santé du cheptel et équipements (30 j / 3 mois / 12 mois) avec export CSV et impression PDF ; journal d'audit filtrable et exportable ; équipe et rôles (changer un rôle, suspendre), matrice des permissions, état des langues et des intégrations ; 13 nouveaux tests de bout en bout, 10 nouveaux tests de règles | 07/12/2026 |
| 10 · Mise en production | **Terminé (préproduction prête ; production en attente des fournisseurs)** — déploiement Docker Compose + Caddy (HTTPS), configuration vérifiée au démarrage (préproduction / production), en‑têtes de sécurité et limite anti‑abus, compression des mesures, sauvegardes nocturnes avec rotation et essai de restauration, script du premier administrateur, essai de charge, guide d'exploitation (docs/07) ; 4 nouveaux tests de bout en bout, 4 nouveaux tests de configuration | 07/12/2026 |
| 11 · Passeport complet | **Terminé** — vente d'une bête à un autre éleveur avec frais de transfert payés en Wave / Orange Money (RG‑13), le collier suit la bête ; passeport PDF généré par le serveur avec code QR ; page publique de vérification (authentique / VOLÉ) sans donnée personnelle ; frais dans les rapports finance ; 8 nouveaux tests de bout en bout, 4 tests du générateur PDF, 4 nouveaux tests de règles | 08/12/2026 |
