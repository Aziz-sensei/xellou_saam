# Xellou Sam — plateforme Web

**Élevage intelligent & connecté.** Ce projet combine plusieurs domaines : IoT, intelligence artificielle embarquée (TinyML), géolocalisation, sécurité du bétail, santé animale et plateforme SaaS.

Ce dépôt contient la plateforme Web : suivi du bétail par colliers connectés (Sénégal), avec un Espace Éleveur (pensé pour les éleveurs qui ne lisent pas) et un Espace Admin.

## Démarrer

Prérequis : Node.js 20.19 ou plus récent, Docker Desktop.

```bash
npm install
cp apps/api/.env.example apps/api/.env   # première fois seulement
docker compose up -d                     # PostgreSQL 17 + TimescaleDB + PostGIS, Redis
npm run db:migrate                       # crée les tables
npm run db:seed                          # ferme de démonstration (14 bêtes, 7 jours de mesures)
npm run dev:api                          # API : http://127.0.0.1:3000/api/v1 — docs : /api/docs
npm run dev                              # Web : http://127.0.0.1:5173
npm test                                 # tests unitaires
npm run test:e2e                         # tests de bout en bout (base et Redis démarrés)
npm run typecheck
npm run lint                             # ESLint (TypeScript + règles React)
npm run build
```

Les tests de bout en bout lisent les mesures des dernières 24 h : si la base a été remplie il y a plusieurs jours, relancez `npm run db:seed` avant.

ESLint utilise TypeScript 6 (paquet `typescript6`) car typescript-eslint n'est pas encore compatible avec TypeScript 7 ; la vérification des types et le build restent en TypeScript 7 (voir `eslint.config.mjs`).

## Comptes de démonstration (développement)

| Espace | Connexion |
|---|---|
| Éleveur — http://127.0.0.1:5173/connexion | **77 000 00 01** (Moussa Ndiaye, 14 bêtes) ou **78 000 00 02** (Awa Sow, 2 bêtes). Aucun SMS n'est envoyé : le code s'affiche dans le bandeau « Mode démo ». |
| Équipe — http://127.0.0.1:5173/admin/connexion | **admin@xellou.test** / **XellouSam-dev-2026!**, puis activation de la double authentification avec une application (Google Authenticator, Microsoft Authenticator…). Un technicien IoT, **technicien@xellou.test** (même mot de passe), permet d'essayer « Confier à… » dans le centre d'alertes. |

**Mode test** : avec `DEV_LOGIN_ANY=true` dans `apps/api/.env`, n'importe quel e-mail et mot de passe ouvrent l'administration en Super Admin (sans double authentification), et n'importe quel numéro et code ouvrent l'espace éleveur (un numéro inconnu ouvre la ferme de Moussa). L'API refuse de démarrer en production si ce réglage est activé, et les tests automatiques le coupent toujours.

**Simulateur de colliers** : `npm run sim` (avec l'API lancée) fait envoyer une mesure par minute à chaque collier porté, en gardant l'état prévu par les données de démonstration. Options : `--every 10` (toutes les 10 s), `--once`, `--scenario XS-0133=fever` (ou `rumination`), `--event XS-0132=strap_cut` (ou `clasp_forced`), `--silent XS-0136`. Le simulateur exécute aussi les ordres « Faire clignoter » et « Faire sonner » envoyés depuis l'écran.

**Alertes en direct** : laissez l'espace éleveur (Moussa) ouvert dans un onglet et le centre d'alertes de l'équipe dans un autre, puis lancez `npm run sim -- --once --event XS-0137=strap_cut`. L'écran rouge « La sangle de Sokhna a été coupée » s'ouvre chez l'éleveur et un bandeau apparaît chez l'équipe, sans recharger la page. Les SMS sont simulés : ils s'affichent dans le journal de l'API (`SMS (simulation)`), regroupés toutes les 10 s, et envoyés tout de suite pour une alerte critique.

**Vétérinaire** : dans l'espace éleveur (Moussa), menu « Vétérinaire » : Coumba (fièvre) est en tête, les vétérinaires disponibles et couvrant la ferme d'abord. « Appeler » note le contact et envoie la fiche de Coumba au vétérinaire par SMS simulé (visible dans le journal de l'API). L'annuaire et les horaires se gèrent dans l'espace équipe, menu « Vétérinaires ».

**Payer (bac à sable)** : dans l'espace éleveur, menu « Payer », « Payer avec Wave » puis « Simuler la validation » : +30 jours, message et SMS simulé « paiement reçu ». Aucun argent ne circule. Pour voir le **mode réduit**, dans l'espace équipe, menu « Abonnements », « Ajuster » avec un nombre de jours négatif (par exemple −52) : l'accueil de l'éleveur affiche « Suivi santé en pause », les courbes sont en pause, les alertes graves continuent. Un nouveau paiement relance tout aussitôt. `npm run db:seed` remet les données de démonstration.

**Rapports et paramètres** : dans l'espace équipe, menu « Rapports » (finance, santé du cheptel, équipements ; 30 jours, 3 mois ou 12 mois ; « Exporter (CSV) » et « Imprimer / PDF »). Menu « Paramètres » : seuils de santé, batterie faible, délais d'impayés et rappels (Super Admin seulement, appliqués aussitôt), équipe et rôles, langues, intégrations et journal d'audit. Par exemple, passer « Batterie faible sous » à 50 % fait apparaître plus de colliers en « Batterie faible » ; « Revenir à cette valeur » remet le cahier des charges.

**Vendre une bête et passeport** : connecté comme Moussa, ouvrez une bête (« Mes bêtes ») puis, sous « Passeport », « Vendre … » avec le numéro **78 000 00 02**. Connecté ensuite comme Awa, l'offre apparaît sur l'accueil : « Payer avec Wave » puis « Simuler la validation » (500 FCFA de frais, bac à sable). La bête et son collier passent chez Awa. « Télécharger le passeport (PDF) » produit le passeport avec un code QR ; ce code mène à la page publique `/verifier/<code>` (sans compte), qui dit si le passeport est authentique ou VOLÉ.

**Carte** : fond OpenStreetMap (connexion Internet nécessaire pour les tuiles en développement). Les pâturages se dessinent dans l'administration : Éleveurs → fiche → « Pâturages et carte ».

Les photos des bêtes déposées en développement sont rangées dans `apps/api/storage/` (jamais versionné).

## Mise en ligne

Préproduction ou production sur un serveur, avec Docker Compose et Caddy (HTTPS automatique), et sauvegardes chaque nuit :

```
cp deploy/.env.example deploy/.env   # puis remplir (jamais commité)
docker compose -f deploy/compose.yml --env-file deploy/.env up -d --build
```

Tout est détaillé dans `docs/07-exploitation.md` : installation, premier administrateur, mises à jour, sauvegardes et restauration, surveillance, et ce qu'il reste à décider avant la production.

## Organisation

| Dossier | Rôle |
|---|---|
| `apps/web` | Application Web React (Vite, Tailwind, React Router, i18next) |
| `packages/shared` | Types du domaine et règles du cahier des charges (fièvre, paliers, impayés…), testés |
| `apps/api` | API NestJS + Prisma (PostgreSQL / PostGIS / TimescaleDB), documentation OpenAPI |
| `docs/` | Analyse, architecture, risques, principes KISS, plan d'implémentation, guide d'exploitation |
| `deploy/` | Mise en ligne : images Docker, Caddy, Compose, sauvegardes |
| `design/` | Maquettes HTML de référence |

Avancement : voir `docs/06-plan-implementation.md`.
