# XELLOU SAM — Livrable 2 · Architecture technique proposée (plateforme Web)

> Proposition à valider. Rien n'est installé ni initialisé. Principe directeur : **un monolithe modulaire bien découpé**, peu de technologies, toutes éprouvées, et un backend unique servant le Web aujourd'hui et le mobile demain.

---

## 1. Vue d'ensemble

```
                         ┌────────────────────────── Navigateurs (desktop / tablette / mobile) ──┐
                         │  apps/web — React + TypeScript (SPA, responsive, i18n FR/WO/FF/SRR)  │
                         └───────────────┬───────────────────────────────┬──────────────────────┘
                                 HTTPS REST /api/v1                 WebSocket (Socket.IO)
                                         │                               │
  Future appli mobile ──────────────────►│   apps/api — Node.js + NestJS (monolithe modulaire)
  (même API, même auth)                  │   Auth · Éleveurs · Exploitations · Cheptel/Passeport · Flotte
                                         │   Télémétrie · Géofencing · Alertes · Vétérinaires · Billing
                                         │   Notifications · Rapports · Admin/Audit
                                         │
                ┌────────────────────────┼───────────────────────┬─────────────────────────┐
                ▼                        ▼                       ▼                         ▼
     PostgreSQL 16 + PostGIS      Redis (cache, files       Stockage objet S3‑compatible   Fournisseurs externes
     + TimescaleDB (télémétrie)   BullMQ, pub/sub WS)       (photos, PDF passeports)       SMS · Wave · Orange Money
                ▲                        ▲                                                  · Cartographie · Push
                │                        │
        apps/worker — même code NestJS, processus séparé :
        ingestion IoT · moteur de règles d'alertes · relances & kill switch · envois de notifications
                ▲
                │  uplinks (MQTT / webhook HTTP)          downlinks (LED, voix, zones, config)
      ┌─────────┴───────────────────────────────────────────────────────────┐
      │  Couche de connectivité (adaptateur) — À TRANCHER (voir Livrable 3)  │
      │  LoRaWAN : gateways + Network Server (ChirpStack / TTN)  ou          │
      │  Cellulaire LTE‑M/NB‑IoT/2G : broker MQTT TLS (EMQX / Mosquitto)     │
      └─────────────────────────────────────────────────────────────────────┘
                                       ▲
                                  Colliers Xellou Sam
```

## 2. Choix technologiques et justifications

| Couche | Choix proposé | Pourquoi | Alternative écartée |
|---|---|---|---|
| Langage | **TypeScript** partout | Un seul langage front/back, types partagés (contrats d'API), recrutement facile | JS pur (moins sûr), Python/Go (2 langages) |
| Frontend | **React 18 + Vite** (SPA) | Orientation du CDC (§9C) ; plateforme authentifiée → pas besoin de SSR/SEO ; build rapide | Next.js : utile seulement pour les pages publiques (registre anti‑recel), ajoutable plus tard |
| UI | **Tailwind CSS + composants Radix/shadcn** | Accessibilité native (focus, ARIA, clavier), thème par design tokens → applique fidèlement le concept choisi | Material UI (look générique difficile à personnaliser) |
| Données client | **TanStack Query** + React Router | Cache, re‑fetch, états de chargement/erreur standardisés | Redux (verbeux pour ce besoin) |
| Formulaires | React Hook Form + **Zod** | Schémas Zod partagés avec le backend (validation identique) | — |
| Graphiques | **Apache ECharts** (ou Recharts) | Séries temporelles longues (télémétrie), zoom, performant | Chart.js (moins adapté aux gros volumes) |
| Cartographie | **MapLibre GL JS** + fonds OSM/satellite (MapTiler) **ou** Google Maps (cité au CDC) | MapLibre : open source, coûts maîtrisés, dessin de polygones (terra‑draw), clustering. Google Maps : imagerie satellite de qualité mais facturation à l'usage | **Décision à prendre** (D‑06) |
| i18n | **react‑i18next** | Wolof, Pulaar, Sérère, Français ; pluriels ; chargement par langue | — |
| Backend | **Node.js 20 LTS + NestJS** | Orientation Node du CDC ; modules, injection de dépendances, guards RBAC, WebSocket gateway, intégration BullMQ native → structure claire pour une équipe | Express nu (structure à réinventer), microservices (prématuré) |
| ORM | **Prisma** (ou Drizzle) | Migrations versionnées, typage ; requêtes PostGIS en SQL brut si nécessaire | TypeORM (moins fiable) |
| Base | **PostgreSQL + PostGIS + TimescaleDB** | Une seule base : relationnel (comptes, passeports, billing), géospatial (zones, `ST_Contains`, `ST_DWithin`, distance vétérinaire), séries temporelles (hypertables, compression, agrégats continus) | MongoDB + base TS séparée (3 moteurs à opérer) |
| Files & cache | **Redis + BullMQ** | Jobs planifiés (rappels J‑7/J‑1, relances, J+5/J+10), retries, pub/sub pour Socket.IO multi‑instances | RabbitMQ/Kafka (surdimensionné au départ) |
| Temps réel | **Socket.IO** | Push des alertes et positions vers les dashboards, rooms par exploitation/rôle, reconnexion auto | SSE (unidirectionnel, suffisant mais moins souple) |
| Fichiers | Stockage objet S3‑compatible (MinIO auto‑hébergé ou cloud) | Photos d'animaux, PDF passeports signés | Disque local (non scalable) |
| Monorepo | **pnpm workspaces** : `apps/web`, `apps/api`, `apps/worker`, `packages/shared` (types, schémas Zod, constantes métier) | Contrats partagés, un seul dépôt | Dépôts séparés |
| Déploiement | Docker Compose sur un VPS au départ → orchestration plus tard | Simple, peu coûteux ; hébergement au Sénégal possible (souveraineté des données) | Kubernetes dès le départ |
| Observabilité | Logs structurés (pino) + Sentry ; métriques Prometheus/Grafana en phase 2 | Diagnostiquer vite | — |

## 3. Organisation du backend (modules NestJS)

| Module | Responsabilité | Données principales |
|---|---|---|
| `auth` | Connexion, OTP, JWT, sessions, 2FA admin | users, sessions, otp |
| `iam` | Rôles, permissions, périmètres (tenant), audit | roles, permissions, audit_log |
| `breeders` / `farms` | Éleveurs, organisations, exploitations | breeders, organizations, farms |
| `livestock` | Animaux, passeports, carnet sanitaire, propriété, statut VOLÉ | animals, passports, health_records, ownership_history |
| `fleet` | Colliers, SIM, firmware, associations datées, commandes (downlinks) | devices, sims, device_assignments, commands |
| `telemetry` | Ingestion, normalisation, stockage série temporelle, agrégats | telemetry (hypertable), daily_aggregates |
| `geofencing` | Zones (cercle/polygone, autorisée/interdite), évaluation, trajets | zones (geometry), zone_events |
| `alerts` | Moteur de règles (RG‑01→06, RG‑11), déduplication, priorités, workflow | alerts, alert_events |
| `vets` | Annuaire, zones de couverture, horaires, matching (RG‑19) | vets, vet_schedules, vet_coverage (geometry) |
| `billing` | Offres, abonnements, crédit‑jours, paiements, relances, kill switch | plans, subscriptions, credit_ledger, payments |
| `notifications` | Orchestration multicanal, modèles multilingues, journal | notification_templates, notifications |
| `reports` | Agrégats, exports CSV/PDF | vues matérialisées |

Règle d'architecture : un module n'accède jamais aux tables d'un autre ; il passe par son service ou par un **événement de domaine** (`TelemetryReceived`, `AlertRaised`, `PaymentConfirmed`, `SubscriptionDegraded`…). Cela permettra d'extraire un module en service séparé si la charge l'impose, sans réécriture.

## 4. API

- **REST JSON versionnée** `/api/v1/...`, documentée en **OpenAPI** (généré par NestJS) → client typé pour le Web et le futur mobile.
- Ressources : `/breeders`, `/farms`, `/animals`, `/animals/:id/passport`, `/animals/:id/telemetry?from&to&metric`, `/devices`, `/devices/:id/commands`, `/zones`, `/alerts`, `/vets?near=lat,lng&available=now`, `/subscriptions`, `/payments`, `/notifications`, `/reports/...`
- Pagination par curseur, filtres explicites, tri.
- **Erreurs normalisées** (RFC 7807 `application/problem+json`) : `type`, `title`, `status`, `detail`, `code` métier traduisible côté client.
- **Idempotence** (`Idempotency-Key`) sur paiements et commandes collier.
- Webhooks entrants (paiements, network server) sur des routes dédiées, signature vérifiée.

## 5. Authentification, rôles, permissions

| Population | Méthode |
|---|---|
| Éleveurs | **Numéro de téléphone + OTP SMS** (beaucoup n'ont pas d'e‑mail), session longue sur appareil de confiance, code PIN optionnel |
| Équipe Xellou Sam | E‑mail + mot de passe + **2FA TOTP obligatoire** |
| Vétérinaires (plus tard) | Téléphone + OTP |

- **JWT d'accès court (15 min)** + **refresh token rotatif** en cookie `httpOnly; Secure; SameSite=Strict` pour le Web ; stockage sécurisé natif pour le mobile.
- **RBAC + périmètre** : une permission (`animals:read`) s'applique dans un périmètre (plateforme, organisation, exploitation). Un éleveur ne voit que ses exploitations ; un admin coopérative voit celles de ses membres.
- Rôles initiaux proposés : `super_admin`, `support`, `finance`, `iot_technician`, `breeder_owner`, `breeder_member` [PROPOSÉ].
- **Journal d'audit immuable** pour les actions sensibles : déclaration VOLÉ, transfert de propriété, commande de déverrouillage, réactivation manuelle, changement de seuils.

## 6. Communication IoT et temps réel

1. **Adaptateur de connectivité** : l'ingestion ne dépend pas du transport. Un adaptateur LoRaWAN (webhook/MQTT du Network Server) et/ou un adaptateur MQTT cellulaire produisent le même message normalisé `{deviceId, ts, type, payload}`. Cela protège la plateforme de l'incertitude matérielle actuelle (R‑01).
2. **Charge utile compacte** (LoRa : quelques dizaines d'octets) : encodage binaire (CBOR/Protobuf ou format fixe), agrégats calculés **sur le collier** (minutes de rumination/heure, T° moyenne/max, activité) plutôt que données brutes.
3. **Horodatage côté collier** + **store‑and‑forward** : les messages hors couverture sont renvoyés plus tard ; le serveur distingue `ts_mesure` et `ts_réception` → affichage honnête de la fraîcheur.
4. **Watchdog de silence** : un collier muet au‑delà d'un délai paramétrable passe « hors ligne » (alerte technique), ce qui est aussi un signal antivol.
5. **Downlinks** (LED, voix, mise à jour des zones, seuils) : file de commandes avec statut (`en attente → envoyée → acquittée → expirée`) ; en LoRaWAN classe A, la commande part après le prochain uplink → l'UI doit l'indiquer.
6. **Temps réel Web** : le worker publie `alert.raised`, `device.position` sur Redis → la gateway Socket.IO pousse vers les rooms `farm:{id}` / `admin`.
7. **Géofencing à deux niveaux** : évaluation **embarquée** (réaction voix/vibreur immédiate, sans réseau) + évaluation **serveur** (alerte, historique). Les zones sont synchronisées vers le collier par downlink.

## 7. Notifications

Service unique, piloté par événements : chaque alerte produit une intention de notification → règles de canal selon la sévérité et les préférences → envoi via adaptateurs :
- In‑app (WebSocket) et Web Push (navigateur) ; **FCM** pour le mobile plus tard ;
- **SMS** via un agrégateur local / API Orange SMS (à choisir) ;
- **Appels vocaux** pré‑enregistrés en Wolof/Pulaar/Sérère (fournisseur IVR à choisir, phase ultérieure).
Déduplication et regroupement (ex. 1 SMS pour 5 sorties de zone simultanées), journal d'envoi, retries.

## 8. Paiements Mobile Money (intégration future)

- **Adaptateur par fournisseur** (Wave, Orange Money) derrière une interface `PaymentProvider` : `createCheckout`, `verifyWebhook`, `getStatus`.
- **Modèle prépayé** (crédit‑jours) recommandé comme source de vérité : un **grand livre** (`credit_ledger`) append‑only ; le solde de jours est calculé, jamais écrasé.
- Webhooks idempotents, réconciliation quotidienne avec les relevés fournisseurs.
- Le **kill switch** est un job planifié qui lit le solde et déclenche les transitions d'état (`actif → rappel → dégradé → suspendu → actif`) ; chaque transition est un événement audité. La réactivation < 30 s est atteignable côté plateforme ; côté SIM elle dépend de l'API opérateur (R‑15).

## 9. Sécurité

- TLS partout ; côté collier : identité unique par appareil (clés LoRaWAN AppKey ou certificats X.509 en MQTT), rotation possible.
- Commande de déverrouillage : **jamais exécutée sur la seule foi du Web** ; jeton signé, à usage unique, courte durée, lié à l'appareil et à l'utilisateur, vérifié par le collier (voir R‑09).
- Chiffrement au repos des données personnelles sensibles ; minimisation (position des scanneurs du registre public).
- Conformité **loi sénégalaise n° 2008‑12** sur les données personnelles (déclaration CDP).
- Rate limiting, protection CSRF (cookies), en‑têtes de sécurité, dépendances scannées.

## 10. Gestion des erreurs et robustesse

- Frontend : états vide / chargement / erreur / hors ligne systématiquement dessinés ; bannière « données datant de… » ; retry automatique TanStack Query.
- Backend : exceptions métier typées → problem+json ; jobs avec retries exponentiels et dead‑letter queue ; circuit breaker sur fournisseurs externes (SMS, paiement).
- Télémétrie : validation stricte des payloads, rejet des valeurs physiquement impossibles (T° < 30 ou > 45 °C, positions aberrantes), journalisation des rejets.

## 11. Scalabilité

Ordres de grandeur : 10 000 colliers × 1 message / 10 min ≈ 17 msg/s — largement absorbable par une seule instance. La montée en charge se fait par étapes : (1) workers d'ingestion multiples, (2) agrégats continus Timescale + rétention/compression des données brutes, (3) réplicas en lecture, (4) extraction éventuelle de l'ingestion en service autonome. L'API est sans état (JWT) → scalable horizontalement derrière un load balancer.

## 12. Ce qui permet d'ajouter le mobile sans refonte
API REST versionnée + OpenAPI · auth OTP téléphone commune · refresh tokens compatibles mobile · notifications multicanal déjà abstraites (ajout FCM) · BLE/NFC du fermoir géré **dans l'appli mobile**, le serveur ne fournissant que le jeton signé.

## 13. Décisions techniques à valider
| ID | Décision | Recommandation |
|---|---|---|
| D‑01 | NestJS vs Express | NestJS |
| D‑02 | Prisma vs Drizzle | Prisma |
| D‑03 | ECharts vs Recharts | ECharts |
| D‑04 | Auto‑hébergement (VPS Sénégal) vs cloud international | VPS d'abord, à arbitrer avec la contrainte de souveraineté |
| D‑05 | Transport IoT (LoRaWAN / cellulaire / hybride) | **Bloquant côté matériel**, l'architecture reste neutre (adaptateur) |
| D‑06 | Google Maps (CDC) vs MapLibre + MapTiler/OSM | MapLibre (coût), Google si l'imagerie satellite est jugée indispensable |
| D‑07 | Fournisseur SMS / voix | À consulter (Orange, agrégateurs locaux) |
