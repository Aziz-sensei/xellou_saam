# XELLOU SAM — Livrable 3 · Risques, incohérences et points à clarifier

> Aucune spécification du CDC n'a été modifiée. Ce document signale ce qui doit être validé, étudié ou arbitré **avant** ou **pendant** le développement.
> Catégories : **① Défini** dans le CDC · **② Réalisable sous réserve** de validation · **③ Étude complémentaire** requise · **④ Contradiction / hypothèse risquée**.
> Criticité : 🔴 bloquant / structurant · 🟠 important · 🟡 à surveiller.

---

## 1. Synthèse

| ID | Sujet | Cat. | Crit. |
|---|---|---|---|
| R‑01 | Pas de modem cellulaire dans la BOM alors que SIM, SMS, « LoRa/GSM » et suspension SIM sont prévus | ④ | 🔴 |
| R‑02 | Couverture LoRa : aucune gateway ni réseau prévu dans la BOM et les coûts | ③ | 🔴 |
| R‑03 | Température cutanée au cou ≠ température corporelle ; seuil 39,5 °C | ④ | 🔴 |
| R‑04 | Détection de rumination incompatible avec le Deep Sleep « au repos » | ④ | 🔴 |
| R‑05 | RFID sous‑cutanée non lisible par un smartphone (NFC) | ④ | 🔴 |
| R‑06 | Erreurs de calcul dans la BOM et le bilan financier | ④ | 🟠 |
| R‑07 | « Autonomie indéfinie » solaire sur un animal | ③ | 🟠 |
| R‑08 | Écoute micro à distance : impossible en LoRa, enjeu légal | ④ | 🟠 |
| R‑09 | Sécurité du fermoir : validation cloud, lien Mobile Money, ouverture 9 V | ③ | 🟠 |
| R‑10 | Prélèvement automatique Wave / Orange Money | ③ | 🟠 |
| R‑11 | Prépaiement « aucun impayé » vs calendrier d'impayés | ④ | 🟠 |
| R‑12 | Calendriers de relance divergents (3 versions) | ④ | 🟡 |
| R‑13 | Alertes perdues hors couverture | ② | 🟠 |
| R‑14 | Désactiver les alertes santé pour impayé (J+5) | ③ | 🟠 |
| R‑15 | Réactivation < 30 s incluant la SIM | ② | 🟡 |
| R‑16 | Géolocalisation : précision, fréquence, énergie | ② | 🟠 |
| R‑17 | Boîtier PETG « IP67 » avec haut‑parleur et micro | ③ | 🟡 |
| R‑18 | Ergonomie et bien‑être animal (poids, panneau, contrepoids, petits ruminants) | ③ | 🟠 |
| R‑19 | Prix (100 000 FCFA + abonnement) vs valeur des animaux | ③ | 🟠 |
| R‑20 | Données personnelles, géolocalisation des scanneurs | ② | 🟠 |
| R‑21 | « PCB All‑in‑One » vs Heltec + breakouts | ④ | 🟡 |
| R‑22 | Google Maps (coût) | ② | 🟡 |
| R‑23 | Fréquence LoRa 868 MHz au Sénégal | ② | 🟡 |
| R‑24 | Interprétation des paliers tarifaires | ③ | 🟡 |

---

## 2. Détail

### R‑01 🔴 ④ Connectivité cellulaire absente de la BOM
- **CDC** : alerte via « LoRa/GSM » (§5A), « suspension de la carte SIM IoT » (§8, §9D), « gestion de la flotte de cartes SIM » (§9C), frais « SIM/Data Telecom » (§7C).
- **Constat** : la carte retenue (Heltec Wireless Tracker : ESP32‑S3 + SX1262 + UC6580) **n'a pas de modem cellulaire**. Aucune ligne de BOM pour un modem (LTE‑M/NB‑IoT/2G) ni pour une SIM.
- **Impact** : le kill switch J+10, l'écoute micro, la coupure SIM, et l'acheminement des alertes hors réseau LoRa n'existent pas en l'état.
- **À décider** : LoRa seul (+ réseau de gateways), cellulaire seul, ou hybride (coût, énergie, BOM +5 à +15 $ estimés pour un modem, à chiffrer).

### R‑02 🔴 ③ Infrastructure LoRa
- LoRa nécessite des **gateways** à portée (quelques km en zone dégagée) reliées à Internet, et un Network Server. Ni le matériel, ni l'installation, ni la maintenance, ni la stratégie de couverture (gateway par exploitation ? par commune ? partenariat opérateur ?) ne figurent au CDC.
- Le pastoralisme extensif (transhumance) éloigne les animaux de toute gateway fixe.
- **Étude** : cartographie de couverture, coût d'une gateway solaire, modèle (inclus dans l'offre coopérative ?).

### R‑03 🔴 ④ Fiabilité de la mesure de température
- Le TMP117 (±0,1 °C) est précis **sur ce qu'il mesure** : la température de son boîtier/contact, ici au contact de la peau du cou, sous une sangle, au soleil sahélien (> 40 °C ambiant fréquent).
- Le seuil 39,5 °C correspond à une **température rectale/corporelle**. La température cutanée du cou est différente et fortement influencée par l'ambiance, la laine/poil, le rayonnement solaire et l'échauffement du boîtier (panneau solaire, électronique).
- **Risque** : faux positifs massifs en saison chaude, faux négatifs la nuit.
- **Étude** : protocole de calibration terrain avec vétérinaires (mesure rectale de référence), compensation par T° ambiante (second capteur), seuils **relatifs à la ligne de base de chaque animal** plutôt qu'absolus. La plateforme doit rendre les seuils **paramétrables** (prévu dans l'architecture).

### R‑04 🔴 ④ TinyML vs stratégie Deep Sleep
- §3 : « Repos / Sommeil → maintien en Deep Sleep » ; §2E : réveil uniquement sur seuil d'accélération.
- Or les ruminants **ruminent principalement au repos**, couchés : mouvements de mâchoire de faible amplitude, qui ne franchiront pas un seuil de réveil réglé pour les chocs. La règle « T° élevée + mouvement quasi nul » (§10) exige aussi une mesure pendant l'immobilité.
- La rumination (0,8–1,2 Hz) demande un échantillonnage continu (≥ 10–25 Hz) ; le FIFO 32 niveaux du LIS3DH permet de bufferiser, mais l'ESP32 doit se réveiller régulièrement → **consommation très supérieure aux 2 µA + 10 µA annoncés**.
- Un collier au cou capte mal la mastication (littérature : capteurs de mâchoire/licol ou bolus plus adaptés) — l'hypothèse du contrepoids est à valider expérimentalement.
- **Étude** : jeu de données étiqueté (vidéo + accéléro), entraînement du modèle, budget énergétique réel, spécificité par espèce (bovin/ovin/caprin).

### R‑05 🔴 ④ RFID sous‑cutanée et lecture par l'application
- Les implants d'identification animale sont en **basse fréquence 134,2 kHz (ISO 11784/11785)**. Les smartphones lisent le **NFC 13,56 MHz** : ils **ne peuvent pas** lire ces implants (§9A : « scanner le tag RFID via l'application »).
- Il faut un lecteur LF (Bluetooth) dédié : coût, distribution aux comités de Loumas, non prévu.
- L'implantation est un acte vétérinaire ; l'alignement avec le futur **SNITB** (format d'identifiant national) est à vérifier.
- Le QR code sur le collier disparaît avec le collier arraché.

### R‑06 🟠 ④ Erreurs de calcul (BOM et bilan)
| Poste | CDC | Recalcul | Écart |
|---|---|---|---|
| BOM prototype (somme des lignes) | 42 700 FCFA | **41 700 FCFA** | −1 000 |
| BOM série (somme des lignes) | 26 300 FCFA | **26 800 FCFA** | +500 |
| BOM série en USD | 40,30 $ | **41,10 $** | +0,80 |
| Gain hardware 200 colliers (avec 26 300) | 16 000 000 | **14 740 000 FCFA** (20 000 000 − 5 260 000) | −1 260 000 |
| Gain hardware 200 colliers (avec 26 800) | — | **14 640 000 FCFA** | — |
| Bilan année 1 | 18 872 000 | **17 612 000** (ou 17 512 000) | ≈ −1,3 M |
| SaaS brut (20×42 000 + 60×30 000 + 70×21 600 + 50×14 400) | 4 872 000 | 4 872 000 ✔ | — |

Hypothèses à compléter : la « marge » est une **marge sur coût composants**, pas un gain net — manquent l'assemblage, la RFID, la SIM/modem, la douane et le transport, la certification, l'installation, le SAV/garantie, la distribution, l'acquisition client, le support. Le fermoir a le même prix en prototype et en série (4 500), à vérifier.
→ **À corriger dans le dossier d'investissement** (les investisseurs recalculent).

### R‑07 🟠 ③ Énergie
- Panneau 1,5–2 W sur un cou d'animal : orientation aléatoire, poussière, ombre de la tête, animal couché → rendement réel faible. Taille d'un panneau 2 W ≈ 15 × 12 cm : encombrant pour un mouton/une chèvre.
- Consommateurs lourds : GNSS (≈ 25–40 mA en acquisition), LoRa TX (≈ 100 mA+), audio, vibreur, LED, solénoïde, et éventuellement modem cellulaire.
- **Doublon PMIC** : AXP2101 (§2A) et MPPT CN3791 (§2E/BOM) — à clarifier.
- **Étude** : budget énergétique par mode, essais terrain saison sèche/hivernage. L'UI prévoit déjà l'affichage batterie + tendance de charge.

### R‑08 🟠 ④ Microphone d'écoute à distance
- Le débit LoRa (≈ 0,3–5 kbit/s, rapports cycliques limités à 1 % en EU868) **ne permet pas** de transmettre 30 s d'audio. Nécessite un lien cellulaire.
- L'écoute d'ambiance enregistre potentiellement des **personnes** : enjeu juridique (vie privée, loi 2008‑12), à valider avant d'exposer la fonction dans l'interface.

### R‑09 🟠 ③ Sécurité du fermoir électronique
- « Le serveur Cloud valide la transaction » (§5B) : en brousse, **pas de réseau** → l'éleveur ne pourrait pas ouvrir le collier. Prévoir un **jeton hors ligne** signé, pré‑délivré à l'appli, vérifié par le collier.
- « Code secret lié au compte Mobile Money » : Wave/Orange Money **n'offrent pas** de service d'authentification tiers ; à remplacer par une authentification propre (PIN + biométrie du téléphone).
- Ouverture de secours 9 V : sur un système 3,3 V, nécessite une régulation dédiée ; l'ordre d'ouverture reste authentifié (bon point), mais un fermoir fail‑secure batterie morte **sur une longue durée** pose une question de bien‑être animal (collier qu'on ne peut retirer en urgence vétérinaire) → prévoir une **procédure de retrait d'urgence** documentée (coupe mécanique par Xellou Sam/vétérinaire).
- Le Web ne doit **jamais** proposer l'ouverture du fermoir à distance (décision UX déjà appliquée aux maquettes).

### R‑10 🟠 ③ Prélèvement automatique Mobile Money
- Les API publiques connues reposent sur des **paiements initiés/validés par le client** (checkout, push USSD de confirmation). Un prélèvement récurrent sans validation n'est pas garanti chez Wave ni Orange Money.
- **Étude** : contrats marchands Wave Business et Orange Money (Sonatel), frais, délais de webhook, environnement de test.

### R‑11 🟠 ④ Prépaiement vs impayés
- §8.2 : « Aucun crédit n'est accordé : aucun risque d'impayé » (prépaiement crédit‑jours).
- §8.3 / §9D : rappels et sanctions à J+5, J+10 « impayé ».
- **Tranché le 07/12/2026** : crédit‑jours prépayé + délais de grâce (J0 = crédit épuisé, J+5 mode réduit, J+10 ligne suspendue).

### R‑12 🟡 ④ Calendriers de relance
- §8 : J‑3 à J+3 (SMS + vocal, Wolof/Pulaar/Français) · §9D : J‑3 à J (SMS + push + lien de paiement) · §9B : J‑5, J‑2, J (+ vocal Wolof/Pulaar/Sérère).
- **Tranché le 07/12/2026** : J‑5, J‑2, J0, J+3 (SMS avec lien de paiement) ; paramétrable au lot 9.

### R‑13 🟠 ② Alertes hors couverture
- Sabotage et vol surviennent souvent loin des zones couvertes. Une alerte non transmise n'existe pas pour l'éleveur.
- Mitigation : store‑and‑forward, watchdog de silence côté serveur (« collier muet depuis 2 h » = alerte), dernière position connue + horodatage affichés partout.

### R‑14 🟠 ③ Kill switch et santé animale
- Désactiver les alertes sanitaires à J+5 peut conduire à la **mort évitable d'animaux** (et à un risque réputationnel, voire juridique, en cas d'épizootie non signalée).
- Piste à arbitrer : conserver en mode dégradé les alertes **critiques** (fièvre + immobilité, sabotage) et retirer le confort (historiques, graphiques, rapports), comme le suggère d'ailleurs §9D (« seul le suivi GPS de base reste actif » ≠ §8 « désactivation des alertes de santé »).
- **Tranché le 07/12/2026** : les alertes critiques (sabotage, vol, santé grave) et la position restent actives en mode réduit ; courbes, rumination, fièvre seule et rappels de soins sont en pause.

### R‑15 🟡 ② Réactivation < 30 s
Réalisable pour la plateforme ; la réactivation SIM dépend de l'API de l'opérateur, et le collier ne reçoit l'ordre qu'au prochain contact réseau (LoRa classe A). À formuler : « services plateforme < 30 s ; collier au prochain contact ».

### R‑16 🟠 ② Géolocalisation et géofencing
- Précision GNSS ≈ 2–5 m dégagé, dégradée sous couvert. Une zone de 50 m avec bande de warning exige des fixes fréquents → conflit avec l'autonomie.
- Le CDC ne définit pas la **largeur de la zone de warning**, la fréquence des positions, ni l'hystérésis anti‑oscillation (animal qui longe la limite) → **à spécifier**.
- Effet Pavlovien : la voix doit être pré‑enregistrée en mémoire (pas de streaming).

### R‑17 🟡 ③ IP67
Un boîtier imprimé PETG avec haut‑parleur, micro, plots externes et passage de câbles de sangle est difficilement IP67 sans membranes, joints et essais. Moulage injecté probablement nécessaire en série (coût d'outillage absent de la BOM).

### R‑18 🟠 ③ Bien‑être et ergonomie animale
Poids cumulé (boîtier + batterie + panneau + contrepoids en plomb + sangle blindée) pour une chèvre de 25–35 kg ; le **plomb** pose une question sanitaire (préférer acier/laiton enrobé). Vibreur « sous la gorge » et boîtier « supéro‑latéral » : positions à réconcilier avec le contrepoids.

### R‑19 🟠 ③ Adéquation prix/marché
100 000 FCFA + jusqu'à 42 000 FCFA/an par animal : cohérent pour des **animaux de haute valeur** (Ladoum, reproducteurs, bovins), difficile pour un mouton ou une chèvre ordinaires. Segmenter la cible marketing et l'interface (palier particulier = éleveurs de Ladoum).

### R‑20 🟠 ② Données personnelles
Positions d'éleveurs, numéros, et **position des personnes qui scannent** un animal (§9A « transmet discrètement ») : base légale et information des utilisateurs requises (loi n° 2008‑12, CDP). Prévoir consentement, durée de conservation, droit d'accès.

### R‑21 🟡 ④ Carte « All‑in‑One »
§2A annonce un PCB unique « sans câblage volant » ; la BOM retient une carte de développement Heltec + modules LIS3DH/TMP117 séparés (avec un breakout déporté pour la sonde). Acceptable en prototype ; un PCB dédié sera nécessaire en série.

### R‑22 🟡 ② Google Maps
Coût par chargement de carte et conditions d'usage ; alternative MapLibre (voir D‑06).

### R‑23 🟡 ② Bande 868 MHz
Le Sénégal est généralement rattaché au plan **EU863‑870** dans les paramètres régionaux LoRaWAN ; **à confirmer auprès de l'ARTP** (puissance, duty cycle), d'autant que la Heltec existe en versions 868/915 MHz.

### R‑24 🟡 ③ Paliers tarifaires
Un éleveur avec 12 animaux paie‑t‑il 1 800 FCFA pour les 12, ou par tranches (3 × 3 500 + 7 × 2 500 + 2 × 1 800) ? Le « −28 % » calculé correspond au palier appliqué à tous ; à confirmer. Les maquettes affichent la lecture « palier unique ».
**Tranché le 07/12/2026** : palier unique appliqué à toutes les bêtes.

### R‑25 🟡 ③ Transfert de propriété du passeport (RG‑13)
Le cahier des charges ne dit qu'une ligne : « transfert de propriété du passeport via Mobile Money ». Qui paie quoi, à qui, et que devient le collier ?
**Tranché le 07/12/2026** : le vendeur propose la vente au numéro de l'acheteur ; l'acheteur accepte en payant des **frais de transfert de 500 FCFA** à Xellou Sam (Wave / Orange Money, réglables dans Paramètres) ; la bête change de propriétaire au paiement. Le prix de la bête se règle hors plateforme (pas de séquestre). **Le collier suit la bête** (facturé à l'acheteur, zones de la nouvelle ferme). Passeport PDF généré par le serveur, avec un code QR vers une page publique de vérification. Détails et valeurs proposées : docs/06 « Ajouts du lot 11 ».

---

## 3. Questions à trancher en priorité (avant la phase de développement)
1. Transport IoT : LoRa, cellulaire ou hybride ? (R‑01, R‑02)
2. Mode dégradé : quelles alertes restent actives après J+5 ? (R‑14)
3. Prépaiement pur ou abonnement avec délai de grâce ? Calendrier de relance unique ? (R‑11, R‑12)
4. Seuils sanitaires : absolus (39,5 °C) ou relatifs à la ligne de base ? (R‑03)
5. Lecture RFID sur le terrain : quel lecteur ? (R‑05)
6. Fonds de carte : Google Maps ou MapLibre ? (R‑22)
7. Écoute micro : maintenue dans la V1 ? (R‑08)
8. Rôles internes Xellou Sam (support, finance, technicien) : valider la liste.
