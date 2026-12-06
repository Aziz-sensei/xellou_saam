/* XELLOU SAM — Données FICTIVES pour les maquettes de la phase 0.
   Aucune donnée réelle. Noms, numéros et valeurs inventés à des fins d'illustration.
   Seuils métier repris du CDC : fièvre > 39,5 °C > 30 min · rumination −30 % · batterie < 15 %. */
window.XS = (function () {
  const animals = [
    { id: 'XS-0142', name: 'Ndiaga',      species: 'ovin',   breed: 'Ladoum',          sex: 'Bélier',  age: '3 ans',   temp: 39.1, rum: 468, rumDelta: 2,   act: 72, bat: 86, status: 'ok',    seen: 'il y a 4 min',  collar: 'C-1042', rfid: '686 0000 1420 0142', x: 440, y: 250, value: 2500000, weight: 112 },
    { id: 'XS-0143', name: 'Teranga',     species: 'ovin',   breed: 'Ladoum',          sex: 'Brebis',  age: '2 ans',   temp: 40.2, rum: 278, rumDelta: -38, act: 9,  bat: 64, status: 'alert', seen: 'il y a 2 min',  collar: 'C-1043', rfid: '686 0000 1420 0143', x: 405, y: 330, value: 1800000, weight: 78,  alert: 'Fièvre + immobilité' },
    { id: 'XS-0144', name: 'Sokhna',      species: 'ovin',   breed: 'Ladoum',          sex: 'Brebis',  age: '4 ans',   temp: 38.9, rum: 455, rumDelta: -3,  act: 64, bat: 91, status: 'ok',    seen: 'il y a 6 min',  collar: 'C-1044', rfid: '686 0000 1420 0144', x: 480, y: 210, value: 1500000, weight: 81 },
    { id: 'XS-0145', name: 'Mame Diarra', species: 'ovin',   breed: 'Touabire',        sex: 'Brebis',  age: '3 ans',   temp: 39.0, rum: 441, rumDelta: -5,  act: 58, bat: 12, status: 'watch', seen: 'il y a 9 min',  collar: 'C-1045', rfid: '686 0000 1420 0145', x: 330, y: 205, value: 350000,  weight: 64,  alert: 'Batterie 12 %' },
    { id: 'XS-0146', name: 'Serigne',     species: 'ovin',   breed: 'Ladoum',          sex: 'Bélier',  age: '5 ans',   temp: 39.2, rum: 472, rumDelta: 4,   act: 69, bat: 77, status: 'ok',    seen: 'il y a 3 min',  collar: 'C-1046', rfid: '686 0000 1420 0146', x: 520, y: 300, value: 3200000, weight: 124 },
    { id: 'XS-0147', name: 'Yaay Boy',    species: 'ovin',   breed: 'Peul-Peul',       sex: 'Brebis',  age: '2 ans',   temp: 38.8, rum: 430, rumDelta: 1,   act: 61, bat: 83, status: 'ok',    seen: 'il y a 5 min',  collar: 'C-1047', rfid: '686 0000 1420 0147', x: 300, y: 330, value: 180000,  weight: 47 },
    { id: 'XS-0148', name: 'Gaïndé',      species: 'bovin',  breed: 'Zébu Gobra',      sex: 'Taureau', age: '6 ans',   temp: 38.6, rum: 510, rumDelta: 0,   act: 55, bat: 95, status: 'ok',    seen: 'il y a 7 min',  collar: 'C-1048', rfid: '686 0000 1420 0148', x: 610, y: 190, value: 900000,  weight: 420 },
    { id: 'XS-0149', name: 'Coumba',      species: 'bovin',  breed: 'Zébu Gobra',      sex: 'Vache',   age: '4 ans',   temp: 39.4, rum: 389, rumDelta: -31, act: 33, bat: 71, status: 'watch', seen: 'il y a 4 min',  collar: 'C-1049', rfid: '686 0000 1420 0149', x: 600, y: 370, value: 650000,  weight: 365, alert: 'Rumination −31 %' },
    { id: 'XS-0150', name: 'Ndèye',       species: 'caprin', breed: 'Chèvre du Sahel', sex: 'Chèvre',  age: '2 ans',   temp: 39.3, rum: 402, rumDelta: -6,  act: 70, bat: 68, status: 'ok',    seen: 'il y a 8 min',  collar: 'C-1050', rfid: '686 0000 1420 0150', x: 360, y: 420, value: 75000,   weight: 32 },
    { id: 'XS-0151', name: 'Lamine',      species: 'ovin',   breed: 'Ladoum',          sex: 'Agneau',  age: '7 mois',  temp: 39.3, rum: 362, rumDelta: 3,   act: 81, bat: 88, status: 'ok',    seen: 'il y a 2 min',  collar: 'C-1051', rfid: '686 0000 1420 0151', x: 455, y: 280, value: 600000,  weight: 38 },
    { id: 'XS-0152', name: 'Bamba',       species: 'ovin',   breed: 'Touabire',        sex: 'Bélier',  age: '3 ans',   temp: 39.0, rum: 450, rumDelta: 0,   act: 96, bat: 58, status: 'alert', seen: 'il y a 1 min',  collar: 'C-1052', rfid: '686 0000 1420 0152', x: 905, y: 180, value: 450000,  weight: 72,  alert: 'Sangle sectionnée' },
    { id: 'XS-0153', name: 'Fatou',       species: 'caprin', breed: 'Chèvre du Sahel', sex: 'Chèvre',  age: '3 ans',   temp: null, rum: null, rumDelta: null, act: null, bat: 41, status: 'off', seen: 'il y a 3 h', collar: 'C-1053', rfid: '686 0000 1420 0153', x: 265, y: 260, value: 70000, weight: 34, alert: 'Hors ligne 3 h' },
    { id: 'XS-0154', name: 'Diogo',       species: 'bovin',  breed: 'Ndama',           sex: 'Bœuf',    age: '5 ans',   temp: 38.7, rum: 498, rumDelta: 2,   act: 52, bat: 79, status: 'ok',    seen: 'il y a 6 min',  collar: 'C-1054', rfid: '686 0000 1420 0154', x: 650, y: 280, value: 550000,  weight: 310 },
    { id: 'XS-0155', name: 'Awa',         species: 'ovin',   breed: 'Ladoum',          sex: 'Brebis',  age: '1 an',    temp: 39.0, rum: 421, rumDelta: -2,  act: 66, bat: 93, status: 'ok',    seen: 'il y a 3 min',  collar: 'C-1055', rfid: '686 0000 1420 0155', x: 500, y: 410, value: 900000,  weight: 58 },
  ];

  animals.forEach(a => { a.t7 = a.temp == null ? null : (a.temp > 39.5 ? [38.9, 39.0, 38.9, 39.1, 39.0, 39.6, a.temp] : [0, .1, -.05, .05, -.1, .05, 0].map(d => +(a.temp + d).toFixed(2))); });

  const alerts = [
    { id: 'AL-7781', sev: 'critical', type: 'Sabotage — sangle sectionnée',   icon: 'scissors',      animal: 'Bamba',      animalId: 'XS-0152', breeder: 'Moussa Ndiaye',  farm: 'Ferme Keur Moussa', region: 'Thiès',   ago: '4 min',  status: 'Nouvelle', detail: 'Boucle conductrice rompue · position transmise · 1,8 km hors zone' },
    { id: 'AL-7779', sev: 'critical', type: 'Fièvre + immobilité',            icon: 'thermometer',   animal: 'Teranga',    animalId: 'XS-0143', breeder: 'Moussa Ndiaye',  farm: 'Ferme Keur Moussa', region: 'Thiès',   ago: '12 min', status: 'En cours', detail: '40,2 °C depuis 47 min · rumination −38 % · 3 vétérinaires disponibles' },
    { id: 'AL-7776', sev: 'critical', type: 'Ouverture frauduleuse du fermoir', icon: 'lock-keyhole', animal: 'Boy Sérère', animalId: 'XS-0388', breeder: 'Abdou Ndiop',    farm: 'Élevage Ndiop',     region: 'Kaolack', ago: '26 min', status: 'Nouvelle', detail: 'Capteur à effet Hall · aucune commande officielle' },
    { id: 'AL-7771', sev: 'high',     type: 'Sortie de zone',                 icon: 'fence',         animal: 'Lion',       animalId: 'XS-0907', breeder: 'Aïssatou Sow',   farm: 'Ferme Sow & Fils',  region: 'Louga',   ago: '38 min', status: 'En cours', detail: 'Zone « Parcours nord » franchie de 240 m' },
    { id: 'AL-7768', sev: 'high',     type: 'Fièvre 39,8 °C',                 icon: 'thermometer',   animal: 'Rakhma',     animalId: 'XS-1204', breeder: 'Ibrahima Ba',    farm: 'Bergerie Ba',       region: 'Matam',   ago: '1 h',    status: 'Nouvelle', detail: '> 39,5 °C depuis 34 min' },
    { id: 'AL-7762', sev: 'medium',   type: 'Rumination −31 %',               icon: 'activity',      animal: 'Coumba',     animalId: 'XS-0149', breeder: 'Moussa Ndiaye',  farm: 'Ferme Keur Moussa', region: 'Thiès',   ago: '2 h',    status: 'En cours', detail: 'Baisse par rapport à la moyenne sur 7 jours' },
    { id: 'AL-7758', sev: 'medium',   type: 'Batterie faible 12 %',           icon: 'battery-low',   animal: 'Mame Diarra', animalId: 'XS-0145', breeder: 'Moussa Ndiaye', farm: 'Ferme Keur Moussa', region: 'Thiès',   ago: '3 h',    status: 'Nouvelle', detail: 'Charge solaire insuffisante depuis 3 jours' },
    { id: 'AL-7755', sev: 'medium',   type: 'Collier hors ligne 3 h',         icon: 'wifi-off',      animal: 'Fatou',      animalId: 'XS-0153', breeder: 'Moussa Ndiaye',  farm: 'Ferme Keur Moussa', region: 'Thiès',   ago: '3 h',    status: 'Nouvelle', detail: 'Dernière position connue : enclos ouest' },
    { id: 'AL-7749', sev: 'info',     type: 'Rappel vaccin PPR (J‑7)',        icon: 'syringe',       animal: '6 animaux',  animalId: '',        breeder: 'Fatou Diop',     farm: 'Ferme Diop',        region: 'Diourbel', ago: '5 h',   status: 'Planifiée', detail: 'Échéance le 12/12/2026' },
  ];

  const collars = [
    { id: 'C-1052', animal: 'Bamba',       breeder: 'M. Ndiaye', fw: '1.4.2', bat: 58, rssi: -97,  link: 'LoRa', last: '1 min',  solar: 'Charge',  strap: 'Rompue',  lock: 'Verrouillé', state: 'alert' },
    { id: 'C-1043', animal: 'Teranga',     breeder: 'M. Ndiaye', fw: '1.4.2', bat: 64, rssi: -88,  link: 'LoRa', last: '2 min',  solar: 'Charge',  strap: 'OK',      lock: 'Verrouillé', state: 'online' },
    { id: 'C-0388', animal: 'Boy Sérère',  breeder: 'A. Ndiop',  fw: '1.4.1', bat: 47, rssi: -102, link: 'LoRa', last: '26 min', solar: 'Repos',   strap: 'OK',      lock: 'Forcé',      state: 'alert' },
    { id: 'C-1045', animal: 'Mame Diarra', breeder: 'M. Ndiaye', fw: '1.4.2', bat: 12, rssi: -91,  link: 'LoRa', last: '9 min',  solar: 'Faible',  strap: 'OK',      lock: 'Verrouillé', state: 'warn' },
    { id: 'C-1053', animal: 'Fatou',       breeder: 'M. Ndiaye', fw: '1.4.2', bat: 41, rssi: null, link: '—',    last: '3 h',    solar: '—',       strap: 'OK',      lock: 'Verrouillé', state: 'offline' },
    { id: 'C-0907', animal: 'Lion',        breeder: 'A. Sow',    fw: '1.3.9', bat: 73, rssi: -94,  link: 'LoRa', last: '4 min',  solar: 'Charge',  strap: 'OK',      lock: 'Verrouillé', state: 'online' },
    { id: 'C-1204', animal: 'Rakhma',      breeder: 'I. Ba',     fw: '1.4.2', bat: 88, rssi: -85,  link: 'LoRa', last: '6 min',  solar: 'Charge',  strap: 'OK',      lock: 'Verrouillé', state: 'online' },
    { id: 'C-0611', animal: '— (stock)',   breeder: '—',         fw: '1.4.2', bat: 100, rssi: null, link: '—',   last: '—',      solar: '—',       strap: '—',       lock: '—',          state: 'stock' },
    { id: 'C-0733', animal: 'Mbossé',      breeder: 'F. Diop',   fw: '1.3.9', bat: 9,  rssi: -104, link: 'LoRa', last: '41 min', solar: 'Faible',  strap: 'OK',      lock: 'Verrouillé', state: 'warn' },
    { id: 'C-0519', animal: 'Ngoné',       breeder: 'O. Faye',   fw: '1.4.2', bat: 0,  rssi: null, link: '—',    last: '2 j',    solar: '—',       strap: 'OK',      lock: 'Verrouillé', state: 'maint' },
  ];

  const vets = [
    { name: 'Dr Abdoulaye Diallo', cabinet: 'Cabinet Vétérinaire Rural de Thiès', dist: 6.2,  open: 'Ouvert',  until: 'jusqu\'à 19 h',  night: true,  spec: 'Bovins & ovins',      langs: ['Wolof', 'Français', 'Pulaar'], rating: 4.7, resp: '18 min', phone: '+221 77 100 00 01', fee: '10 000 FCFA', x: 300, y: 300 },
    { name: 'Dr Mariama Faye',     cabinet: 'Clinique Vétérinaire de Pout',        dist: 9.8,  open: 'De garde', until: 'garde de nuit', night: true,  spec: 'Ovins · Ladoums',     langs: ['Wolof', 'Français', 'Sérère'], rating: 4.8, resp: '22 min', phone: '+221 77 100 00 02', fee: '12 000 FCFA', x: 210, y: 420 },
    { name: 'Dr Ousmane Sarr',     cabinet: 'Poste vétérinaire de Tivaouane',      dist: 21.4, open: 'Fermé',    until: 'ouvre à 8 h',   night: false, spec: 'Mixte',               langs: ['Wolof', 'Français'],           rating: 4.4, resp: '41 min', phone: '+221 77 100 00 03', fee: '8 000 FCFA',  x: 560, y: 120 },
    { name: 'Dr Khady Ndour',      cabinet: 'Cabinet Vétérinaire Saloum-Mbour',    dist: 34.0, open: 'Ouvert',   until: 'jusqu\'à 20 h', night: false, spec: 'Caprins & ovins',     langs: ['Sérère', 'Wolof', 'Français'], rating: 4.6, resp: '35 min', phone: '+221 77 100 00 04', fee: '15 000 FCFA', x: 120, y: 540 },
  ];

  const plans = [
    { name: 'Particulier',     range: '1 à 3 animaux',   month: 3500, year: 42000, save: null },
    { name: 'Ferme moyenne',   range: '4 à 10 animaux',  month: 2500, year: 30000, save: '−28 %' },
    { name: 'Grande ferme',    range: '11 à 25 animaux', month: 1800, year: 21600, save: '−48 %' },
    { name: 'Coopérative',     range: 'Plus de 25',      month: 1200, year: 14400, save: '−65 %' },
  ];

  const payments = [
    { ref: 'WV-88213', who: 'Moussa Ndiaye',  amount: 25200, method: 'Wave',         date: '05/12/2026 09:14', status: 'Confirmé',   days: 30 },
    { ref: 'OM-55102', who: 'Aïssatou Sow',   amount: 54000, method: 'Orange Money', date: '05/12/2026 08:51', status: 'Confirmé',   days: 30 },
    { ref: 'WV-88207', who: 'Ibrahima Ba',    amount: 7000,  method: 'Wave',         date: '04/12/2026 19:30', status: 'En attente', days: 0 },
    { ref: 'OM-55097', who: 'Abdou Ndiop',    amount: 17500, method: 'Orange Money', date: '04/12/2026 16:02', status: 'Échoué',     days: 0 },
    { ref: 'WV-88196', who: 'Coop. Linguère', amount: 432000, method: 'Wave',        date: '04/12/2026 11:47', status: 'Confirmé',   days: 30 },
    { ref: 'WV-88190', who: 'Fatou Diop',     amount: 10500, method: 'Wave',         date: '03/12/2026 18:20', status: 'Confirmé',   days: 30 },
  ];

  const farmerPayments = [
    { date: '05/12/2026', amount: 25200, method: 'Wave',         days: 30, status: 'Confirmé' },
    { date: '05/11/2026', amount: 25200, method: 'Wave',         days: 30, status: 'Confirmé' },
    { date: '06/10/2026', amount: 23400, method: 'Orange Money', days: 30, status: 'Confirmé' },
    { date: '04/09/2026', amount: 23400, method: 'Wave',         days: 30, status: 'Confirmé' },
  ];

  const activity = [
    { icon: 'user-plus',   text: 'Nouvel éleveur inscrit : <b>Ousmane Faye</b> (Fatick)', ago: '8 min' },
    { icon: 'link',        text: 'Collier <b>C-1061</b> associé à <b>Penda</b> (Ladoum)', ago: '21 min' },
    { icon: 'wallet',      text: 'Paiement Wave confirmé · <b>Coop. Linguère</b> · 432 000 FCFA', ago: '1 h' },
    { icon: 'refresh-cw',  text: 'Services réactivés en 12 s · <b>Bergerie Ba</b>', ago: '2 h' },
    { icon: 'shield-alert', text: 'Statut <b>VOLÉ</b> déclaré · XS-0611 · Louma de Dahra notifié', ago: '5 h' },
    { icon: 'cpu',         text: 'Firmware 1.4.2 déployé sur <b>312</b> colliers', ago: 'hier' },
  ];

  const timeline = [
    { icon: 'thermometer', sev: 'critical', text: 'Fièvre détectée : 40,2 °C pendant 47 min', ago: 'aujourd\'hui 04:12' },
    { icon: 'activity',    sev: 'medium',   text: 'Rumination en baisse de 38 %',             ago: 'aujourd\'hui 03:40' },
    { icon: 'syringe',     sev: 'info',     text: 'Vaccin PPR administré · Dr Diallo',         ago: '14/11/2026' },
    { icon: 'scale',       sev: 'info',     text: 'Pesée : 78 kg (+3 kg)',                      ago: '02/11/2026' },
    { icon: 'link',        sev: 'info',     text: 'Collier C-1043 associé',                     ago: '20/06/2026' },
  ];

  const health = [
    { date: '14/11/2026', type: 'Vaccin',     label: 'Peste des petits ruminants (PPR)', by: 'Dr A. Diallo', next: '14/11/2027' },
    { date: '28/09/2026', type: 'Vermifuge',  label: 'Albendazole',                       by: 'Éleveur',      next: '28/12/2026' },
    { date: '03/07/2026', type: 'Vaccin',     label: 'Pasteurellose',                     by: 'Dr A. Diallo', next: '03/07/2027' },
    { date: '12/05/2026', type: 'Traitement', label: 'Oxytétracycline (5 j)',             by: 'Dr M. Faye',   next: '—' },
  ];

  // Séries
  const hours = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0') + 'h');
  const days7 = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
  const months = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];

  return {
    animals, alerts, collars, vets, plans, payments, farmerPayments, activity, timeline, health,
    labels: { hours, days7, months },
    admin: {
      breeders: 412, breedersDelta: 9.4,
      farms: 486, farmsDelta: 7.1,
      animals: 2318, animalsDelta: 10.1,
      online: 2204, offline: 114,
      alertsOpen: 37, critical: 4, high: 11, medium: 22,
      subs: { active: 2041, reminder: 96, degraded: 112, suspended: 69 },
      mrr: 4380000, mrrDelta: 6.8, collected: 3920000,
      growth: [180, 260, 410, 590, 760, 980, 1210, 1430, 1660, 1890, 2105, 2318],
      revenue: [0.32, 0.48, 0.77, 1.1, 1.42, 1.83, 2.27, 2.68, 3.12, 3.55, 3.96, 4.38],
      alerts14: { health: [6, 8, 5, 9, 7, 11, 8, 6, 10, 12, 9, 7, 13, 11], security: [2, 1, 3, 2, 4, 2, 1, 3, 2, 5, 3, 2, 4, 3], tech: [9, 7, 8, 11, 6, 7, 9, 8, 7, 6, 8, 10, 7, 6] },
      uplinks24: [612, 590, 571, 560, 548, 552, 640, 788, 842, 860, 871, 866, 858, 849, 862, 870, 865, 851, 820, 760, 712, 680, 652, 630],
      battery: [{ l: '0–15 %', v: 47 }, { l: '15–40 %', v: 168 }, { l: '40–70 %', v: 702 }, { l: '70–100 %', v: 1287 }],
      regions: [
        { name: 'Thiès', v: 612, alerts: 9 }, { name: 'Louga', v: 431, alerts: 6 }, { name: 'Dakar', v: 288, alerts: 2 },
        { name: 'Kaolack', v: 276, alerts: 5 }, { name: 'Saint-Louis', v: 254, alerts: 3 }, { name: 'Matam', v: 198, alerts: 6 },
        { name: 'Diourbel', v: 162, alerts: 2 }, { name: 'Fatick', v: 97, alerts: 4 },
      ],
      species: [{ l: 'Ovins', v: 1452 }, { l: 'Bovins', v: 538 }, { l: 'Caprins', v: 328 }],
    },
    farmer: {
      name: 'Moussa Ndiaye', farm: 'Ferme Keur Moussa', place: 'Pout · Thiès',
      total: 14, ok: 10, watch: 2, alert: 2, offline: 1,
      plan: 'Grande ferme', perAnimal: 1800, monthly: 25200, creditDays: 18, nextDue: '23/12/2026',
      temp7: [38.9, 39.0, 38.9, 39.1, 39.0, 39.6, 40.2],
      tempDay: [38.8, 38.8, 38.7, 38.7, 39.0, 39.6, 40.1, 40.2, 40.2, 40.1, 40.0, 39.9, 39.9, 40.0, 40.1, 40.2, 40.2, 40.1, 40.0, 40.1, 40.2, 40.2, 40.2, 40.2],
      rum7: [462, 470, 455, 468, 451, 352, 278],
      rumBase: 460,
      herdRum7: [452, 458, 449, 461, 455, 431, 418],
      act24: [12, 8, 6, 5, 7, 18, 46, 72, 81, 77, 64, 40, 28, 33, 58, 74, 79, 70, 52, 31, 20, 15, 12, 10],
    },
  };
})();
