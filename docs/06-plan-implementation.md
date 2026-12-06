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

## 3. Décisions nécessaires plus tard (non bloquantes pour les lots 0 à 4)

| Avant le lot | Décision | Référence |
|---|---|---|
| 5 | Fond de carte : MapLibre + OpenStreetMap (gratuit) ou Google Maps (payant) | D‑06 |
| 6 | Fournisseur SMS | D‑07 |
| 8 | Comptes marchands Wave / Orange Money ; calendrier unique des relances ; alertes conservées en mode réduit | R‑12, R‑13, R‑14 |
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
- **Valeur proposée, à valider** : un collier est « hors ligne » après **120 min** sans mesure (le CDC prévoit un délai paramétrable, sans le chiffrer ; réglable au lot 9).
- Droits : le propriétaire et l'équipe (super admin, support) modifient ; un membre de la ferme consulte, complète le carnet sanitaire et peut déclarer un vol ; finance et technicien IoT consultent.
- Déclaration de vol (RG-12) en 2 étapes, tracée dans le journal d'audit, visible par l'équipe dans le « registre des vols ». Le scan d'une bête volée par un tiers reste hors périmètre Web (application mobile / registre public).
- Reporté, comme prévu au cahier des charges : transfert de propriété via Mobile Money (RG-13, P2, dépend du lot 8), export PDF du passeport (P2), position de la ferme sur la carte (lot 5), invitation de membres d'une ferme.

## 5. Suivi d'avancement

| Lot | État | Date |
|---|---|---|
| 0 · Fondations | **Terminé** — monorepo, 33 tests des règles métier, application Web (2 espaces, accueil éleveur, choix de langue) | 06/12/2026 |
| 1 · Backend de base | **Terminé** — API NestJS documentée (OpenAPI), schéma de 22 tables couvrant les 12 modules, migration, données de démonstration (14 bêtes, 4 712 mesures, 5 alertes, 4 vétérinaires), 10 tests unitaires + 4 tests de bout en bout | 06/12/2026 |
| 2 · Comptes & accès | **Terminé** — connexion éleveur par téléphone + code SMS (simulé en développement), connexion équipe par e-mail + mot de passe + double authentification obligatoire, sessions sécurisées (renouvellement, détection de vol de jeton, déconnexion immédiate), rôles et périmètres ; écrans Connexion, Mon compte, Administration ; 13 nouveaux tests de bout en bout | 06/12/2026 |
| 3 · Éleveurs, exploitations, cheptel | **Terminé** — Espace Éleveur sur données réelles (accueil, Mes bêtes, fiche et passeport, photo, carnet de santé, ajout et modification, déclaration de vol en 2 étapes) ; Espace Admin (éleveurs : liste, inscription, fiche, suspension, exploitations ; animaux : liste, filtres, registre des vols, fiche) ; 15 nouveaux tests de bout en bout | 06/12/2026 |
| 4 · Colliers & télémétrie | En attente de votre accord | — |
