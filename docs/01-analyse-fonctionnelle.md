# XELLOU SAM — Livrable 1 · Analyse fonctionnelle de la plateforme Web

> Phase 0 — Analyse & conception. Source unique : `Xellou_Sam_Document_Strategique.pdf` (v4.0, 18 pages).
> Convention : **[CDC]** = explicitement écrit dans le cahier des charges · **[DÉDUIT]** = conséquence logique nécessaire d'un élément du CDC · **[PROPOSÉ]** = complément suggéré, à valider (non documenté dans le CDC).

---

## 0. État du workspace (étape 2)

| Élément | Constat |
|---|---|
| Dossier `c:\Users\hp\Desktop\xellou_sam` | **Vide** au démarrage (aucun fichier, aucun dossier, pas de dépôt Git). |
| Configuration / dépendances | Aucune (`package.json`, `.env`, configs… inexistants). |
| Ressources graphiques | Aucune (pas de logo, charte, photos). |
| Le PDF de référence | Fourni en pièce jointe de la conversation, **absent du workspace**. Recommandé : le copier dans `docs/reference/`. |
| Outils présents sur la machine | Node.js 20.19.5 · npm 10.8.2 · Git 2.50 · Python 3.13 (constat, rien n'a été installé). |

Fichiers créés pendant cette phase (conception uniquement, aucune implémentation produit) :

```
docs/   01-analyse-fonctionnelle.md · 02-architecture-technique.md
        03-risques-et-clarifications.md · 04-comparatif-et-recommandation.md
design/ index.html (portail) · concept-1..4-*.html · shared/ (données fictives + kit graphique)
```

---

## 1. Vision, problème, objectifs

### 1.1 Vision [CDC]
Transformer « le silence en alerte, la vulnérabilité en traçabilité » : un collier connecté abordable + une plateforme SaaS, **pensés pour le pastoralisme sénégalais** (langues locales, Mobile Money, énergie solaire), et **intégrables aux dispositifs publics** (SNITB, CLCVB, coalition FAO) plutôt que concurrents.

### 1.2 Problèmes adressés [CDC]
| Problème | Données du CDC | Réponse Xellou Sam |
|---|---|---|
| Vol de bétail | > 2 Md FCFA/an ; 1 062 têtes volées janv.–mai 2025 | Sangle blindée active, fermoir connecté, RFID, passeport « VOLÉ », registre anti-recel des Loumas |
| Maladies détectées trop tard | PPR : morbidité jusqu'à 100 %, mortalité jusqu'à 90 % | Température (TMP117) + rumination (LIS3DH / TinyML) → alertes + mise en relation vétérinaire |
| Divagation / sortie de zone | — | Clôture virtuelle graduée sans douleur (voix → bip → vibration → alerte) |
| Outils inadaptés | Solutions importées chères, en anglais, carte bancaire | Multilingue (Wolof, Pulaar, Sérère, Français), Mobile Money, prépaiement |

### 1.3 Objectifs de la plateforme Web
1. **Superviser** l'ensemble du parc (éleveurs, exploitations, animaux, colliers, alertes) — Espace Admin.
2. **Donner à chaque éleveur** une vue simple et actionnable de son troupeau — Espace Éleveur.
3. **Traiter les alertes** vite et de façon traçable (priorité, statut, responsable).
4. **Sécuriser le revenu récurrent** (abonnements, prépaiement, relances, mode dégradé).
5. **Servir de référentiel d'identité** (passeport numérique, transfert de propriété, statut VOLÉ).
6. **Exposer un backend unique** réutilisable par la future application mobile.

---

## 2. Profils d'utilisateurs

| Profil | Statut | Espace | Besoins clés |
|---|---|---|---|
| **Super Admin** (équipe Xellou Sam) | [CDC] (dashboard admin §9C) | A | Vision globale, gestion des comptes, flotte SIM, rapports, paramétrage |
| **Éleveur particulier** (1–3 animaux, ex. Ladoum) | [CDC] (palier tarifaire) | B | Savoir que « tout va bien », être alerté, payer simplement |
| **Ferme moyenne / grande ferme** (4–25) | [CDC] | B | Vue troupeau, filtres, historique, géofencing multi-zones |
| **Coopérative / grand compte** (> 25) | [CDC] (§7B, §9C) | B (+ vues agrégées) | Rapports globaux, plusieurs membres/exploitations |
| **Vétérinaire partenaire** | [CDC] (§9C, §10) | Annuaire (A) ; espace propre **hors périmètre phase 1** | Recevoir les cas, accéder à la fiche partagée |
| **Comité de vigilance / acheteur au Louma** | [CDC] (§9A registre public) | Page publique de vérification (**hors périmètre**, à prévoir) | Vérifier le statut d'un animal (QR/RFID) |
| **Opérateur support, Finance, Technicien IoT** | [PROPOSÉ] | A (rôles restreints) | Séparer les permissions au sein de l'équipe Xellou Sam |

Contraintes humaines [CDC] : une partie des éleveurs **ne lit pas** (rappels vocaux prévus) → l'Espace Éleveur doit reposer sur des icônes, des couleurs d'état doublées de texte, des libellés courts, la langue locale, et des actions évidentes.

---

## 3. Modèle de domaine (entités et relations)

```
Organisation (coopérative, optionnelle)
   └── Éleveur (compte, téléphone, langue)  1─n  Exploitation (localisation, zones)
                                                     └── Animal  1─1  Passeport numérique
                                                            │          ├── Identité (RFID, photo, race, filiation, valeur)
                                                            │          ├── Carnet sanitaire (vaccins, vermifuges, traitements, poids)
                                                            │          └── Historique de propriété / statut (actif, VOLÉ, vendu, décédé)
                                                            ├── Collier (IMEI/MAC, firmware, SIM, batterie)  ← association datée (n‑n dans le temps)
                                                            │      └── Télémétrie (position, T°, rumination, activité, batterie)
                                                            └── Alertes (type, priorité, statut, traitement)
Zone (géofence : cercle | polygone ; autorisée | interdite ; bande de warning)
Vétérinaire (cabinet, zone de couverture, horaires, garde, langues, note)
Offre tarifaire (paliers) → Abonnement (par animal/collier) → Crédit‑jours → Paiements (Wave, Orange Money)
Notification (canal : in‑app, push, SMS, vocal ; langue ; statut d'envoi)
```

Points structurants :
- **Le collier et l'animal sont deux entités distinctes** : un collier peut être réaffecté (panne, vente, décès). L'association doit être historisée. [DÉDUIT de §9A « association triple »]
- **Le passeport appartient à l'animal**, pas au collier : il survit à l'arrachage (rôle de la puce RFID). [CDC §5]
- **L'abonnement est facturé par animal** selon la taille du cheptel équipé. [CDC §7B]

---

## 4. Règles de gestion relevées dans le CDC

| # | Règle | Source |
|---|---|---|
| RG‑01 | Alerte **fièvre** si T° > **39,5 °C** pendant **> 30 min** | §9B |
| RG‑02 | Alerte **rumination** si chute > **30 %** ; **alerte vétérinaire** si chute > 30 % **et** T° > 39,5 °C | §3, §9B |
| RG‑03 | Alerte **critique** (priorité maximale, vigilance nocturne) : T° anormale prolongée **+** mouvement quasi nul → déclenche la recherche de vétérinaires | §10 |
| RG‑04 | Rumination = signal cyclique **0,8–1,2 Hz** (axes Y/X) ; pâturage = inclinaison Z ; choc = pics 3 axes → réveil INT1 | §3 |
| RG‑05 | **Sabotage sangle** : rupture de la boucle conductrice détectée en < 5 ms → alerte critique « SABOTAGE / COUPURE DE SANGLE » + position | §5A |
| RG‑06 | **Ouverture frauduleuse** : fermoir écarté sans commande officielle (capteur Hall) → alerte maximale + GPS | §5B |
| RG‑07 | Déverrouillage du fermoir : BLE/NFC chiffré + authentification (biométrie ou code) + **validation serveur** → loquet ouvert 5 s | §5B |
| RG‑08 | Fermoir **fail‑secure** : reste verrouillé batterie à 0 % ; ouverture de secours par alimentation externe (9 V, 3 s) + ordre via appli | §2F |
| RG‑09 | Géofencing : zones **cercle** (rayon paramétrable : 50 m, 200 m, 1 km…) ou **polygone** ; autorisée / interdite | §4 |
| RG‑10 | Correction graduée : approche → voix de l'éleveur ; franchissement → bip + vibration + push + SMS avec coordonnées | §4 |
| RG‑11 | **Batterie faible** < **15 %** | §9B |
| RG‑12 | Statut **VOLÉ** : déclaration en 1 clic par l'éleveur ; scan d'un animal VOLÉ → alerte rouge + position du scan transmise au propriétaire | §9A |
| RG‑13 | Transfert de propriété du passeport via Mobile Money | §9A |
| RG‑14 | Rappels vaccination/vermifugation : **J‑7, J‑1 (24 h), J0** | §9B |
| RG‑15 | Paliers : 1–3 animaux **3 500**, 4–10 **2 500**, 11–25 **1 800**, > 25 **1 200** FCFA/mois/animal | §7B |
| RG‑16 | Prépaiement « crédit‑jours » (type Woyofal) ; prélèvement automatique Mobile Money | §8 |
| RG‑17 | Impayés : rappels (J‑3→J+3 **ou** J‑3→J **ou** J‑5/J‑2/J — *incohérence, voir Livrable 3*) ; **J+5** mode dégradé (TinyML/santé désactivés, GPS conservé) ; **J+10** suspension SIM | §8, §9B, §9D |
| RG‑18 | Réactivation complète < **30 s** après confirmation du paiement | §8, §9D |
| RG‑19 | Matching vétérinaire : distance (Haversine) → filtre disponibilité (ouvert / garde) → pondération note + temps de réponse | §10C |
| RG‑20 | Rappels vocaux en Wolof, Pulaar, Sérère (Sérère absent en §8) | §8, §9B |

Toute règle non listée ici (ex. seuils de warning géofence, durée d'historique, rôles internes) est **à définir** — aucune n'a été inventée dans les maquettes au‑delà de valeurs d'exemple signalées comme telles.

---

## 5. Modules de la plateforme et interactions

### 5.1 Cartographie des modules

| Module | Espace A (Admin) | Espace B (Éleveur) |
|---|---|---|
| M1 Identité & comptes | Gestion éleveurs, rôles, permissions | Profil, langue, sécurité |
| M2 Exploitations | CRUD, localisation, propriétaires | Mon exploitation, zones |
| M3 Cheptel & Passeport | Tous les animaux, passeports, export PDF officiel | Mes animaux, fiche, carnet sanitaire, VOLÉ, transfert |
| M4 Flotte IoT | Colliers, connectivité, batterie, firmware, SIM, dysfonctionnements | État de mes colliers, LED à distance, haut‑parleur |
| M5 Télémétrie & Santé | Rapports sanitaires globaux | Courbes T°/rumination/activité, anomalies |
| M6 Géolocalisation & Géofencing | Carte globale | Carte du troupeau, zones, historique de trajet |
| M7 Centre d'alertes | Supervision, priorisation, assignation, historique | Mes alertes, accusé de réception, actions |
| M8 Vétérinaires | Annuaire, partenaires, zones, horaires | « Vétérinaires à proximité », appel / WhatsApp / itinéraire, partage de fiche |
| M9 Abonnements & Paiements | Offres, abonnements, paiements, impayés, réactivation | Offre, crédit‑jours, recharges, historique |
| M10 Notifications | Modèles, canaux, journal d'envoi | Centre de notifications, rappels |
| M11 Rapports & exports | Statistiques, finance, santé, équipements | (Coopératives) rapports de leur périmètre |
| M12 Paramètres | Seuils, services externes, langues | Préférences |

### 5.2 Flux inter‑modules majeurs

```
[Collier] ──télémétrie──► M5 Santé ──règle RG‑01/02/03──► M7 Alertes ──► M10 Notifications (push/SMS/vocal)
                                                              │
                                                              └─(critique)──► M8 Matching vétérinaire ──► Éleveur (liste + 1 clic)
[Collier] ──position────► M6 Géofencing ──RG‑10──► M7 Alertes (sortie de zone) + downlink voix/bip/vibreur
[Collier] ──rupture sangle / Hall──► M7 Alerte CRITIQUE ──► M3 Passeport → statut VOLÉ (manuel ou suggéré) ──► registre public
M9 Paiements ──webhook Wave/OM──► crédit‑jours ──échéance──► M10 rappels ──J+5──► M5/M7 désactivés ──J+10──► M4 SIM suspendue
                                                                         └─paiement──► réactivation < 30 s (M4, M5, M7)
M4 Flotte ──batterie < 15 % / silence radio──► M7 Alertes techniques
M3 Passeport ◄── M5 (épisodes fébriles) + saisies vétérinaires (vaccins, traitements)
```

### 5.3 Dépendance critique
Le module M9 **pilote l'état fonctionnel** de M4/M5/M7 (mode dégradé). C'est la seule règle qui fait dépendre la sécurité sanitaire du paiement : elle doit être conçue avec précaution (voir risques R‑14).

---

## 6. Espace A — Administration (Super Admin)

| # | Écran / fonction | Contenu à afficher | Actions | Source |
|---|---|---|---|---|
| A1 | **Dashboard général** | KPI : éleveurs, exploitations, animaux suivis, colliers connectés / hors ligne, alertes ouvertes par sévérité, abonnements (actifs, dégradés, suspendus), MRR/encaissements ; carte de densité ; tendances | Accès direct aux alertes critiques | [CDC]+[DÉDUIT] |
| A2 | Éleveurs | Liste (nom, téléphone, région, langue, nb animaux, palier, statut paiement), profil, exploitations, activité | Créer, éditer, suspendre, réinitialiser l'accès | [DÉDUIT] |
| A3 | Exploitations | Nom, propriétaire, localisation GPS, région/commune, zones, nb animaux | Créer, éditer, réaffecter | [DÉDUIT] |
| A4 | Animaux & passeports | Liste filtrable (espèce, race, statut, santé), fiche complète, association collier | Associer/dissocier collier, export passeport PDF officiel | [CDC §9A, §9C] |
| A5 | **Supervision IoT** | Collier, animal, connectivité (dernier message), batterie, signal, firmware, dernière position, SIM, état sangle/fermoir, historique des communications | Ping, LED, maintenance, suspendre/réactiver SIM | [CDC §9C] + [DÉDUIT] |
| A6 | **Centre d'alertes** | Type, priorité, animal, éleveur, lieu, âge de l'alerte, statut (nouvelle, en cours, résolue, fausse alerte), historique | Assigner, commenter, escalader, clore | [CDC]+[PROPOSÉ : workflow de statut] |
| A7 | Vétérinaires | Fiche §10A complète, zone de couverture sur carte, horaires, garde, langues, tarif indicatif, note, temps de réponse | CRUD, activer/désactiver partenaire | [CDC §10] |
| A8 | Abonnements & paiements | Offres, abonnements par statut, échéancier, transactions Wave/OM, impayés par étape (J+5, J+10) | Relancer, réactiver, rembourser [PROPOSÉ], ajuster | [CDC §7, §8] |
| A9 | Rapports | Finance, santé du cheptel, équipements, exports CSV/PDF | Générer, planifier [PROPOSÉ] | [CDC §9C] |
| A10 | Paramètres | Rôles & permissions, seuils (T°, rumination, batterie), délais d'impayés, langues, intégrations (SMS, paiement, cartes) | Configurer | [DÉDUIT] |

Besoins complémentaires identifiés [PROPOSÉ] : **journal d'audit** (qui a ouvert un fermoir, qui a déclaré un vol, qui a réactivé un service — indispensable pour un système anti‑vol), **gestion du stock de colliers** (en stock, affecté, en panne, retourné), **registre des déclarations VOLÉ** consultable par l'admin.

## 7. Espace B — Éleveur

| # | Écran | Contenu | Principe UX |
|---|---|---|---|
| B1 | **Tableau de bord** | Statut global en une phrase (« Tout va bien » / « 2 animaux à surveiller »), nb animaux, alertes récentes, carte miniature, colliers (batterie, hors ligne), crédit‑jours restant | Une réponse immédiate à « mes bêtes vont‑elles bien ? » |
| B2 | Cheptel | Liste/cartes : photo, nom, race, état santé, dernière position, batterie | Ajout guidé, association de collier par scan/ID |
| B3 | Passeport | Identité (RFID, photo, race, naissance, filiation, valeur), propriété, carnet sanitaire, historique | Bouton « Déclarer volé » très visible mais protégé (confirmation) |
| B4 | Géolocalisation | Carte, positions, dernière position connue avec âge (« il y a 12 min »), trajet | Toujours afficher la fraîcheur de la donnée |
| B5 | Santé | Courbes T° et rumination, épisodes, anomalies, alertes | Seuils dessinés sur les courbes ; vocabulaire simple |
| B6 | Sécurité & géofencing | Dessin des zones (cercle/polygone), alertes de sortie, événements sangle/fermoir, déclaration de vol | Création de zone en 3 étapes |
| B7 | Vétérinaires | Liste triée (distance, disponibilité), appel / WhatsApp / itinéraire, partage de fiche | Mis en avant automatiquement lors d'une alerte critique |
| B8 | Abonnement | Palier, prix/animal, crédit‑jours, échéance, recharges Wave/OM, historique | Gros bouton « Recharger » |
| B9 | Notifications | Alertes, rappels vétérinaires, rappels de paiement | Filtre par type ; lecture audio [PROPOSÉ] |

Actions matérielles exposées dans le Web [CDC §9C] : LED de balisage à distance, écoute micro 30 s, haut‑parleur. **Le déverrouillage du fermoir reste réservé à la proximité BLE/NFC (téléphone)** : il ne doit pas être proposé depuis le Web (voir R‑09).

---

## 8. Informations à afficher : principes transverses
1. **Fraîcheur de la donnée** sur chaque mesure (horodatage relatif) — les colliers peuvent être hors couverture.
2. **États doublés** : couleur + icône + mot (accessibilité, daltonisme, faible littératie).
3. **Sévérité unifiée** sur toute la plateforme : Critique (sabotage, ouverture frauduleuse, fièvre + immobilité) · Haute (fièvre, sortie de zone) · Moyenne (rumination, batterie < 15 %, hors ligne prolongé) · Info (rappels). *Proposition de hiérarchie à valider.*
4. **Unités locales** : FCFA, format `12 500 FCFA`, dates `jj/mm/aaaa`, 24 h, fuseau Africa/Dakar (UTC+0).
5. **Multilingue** dès la conception : textes non codés en dur, prévoir +30 % de longueur.
