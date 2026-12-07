/**
 * Données de démonstration (développement uniquement) — reprend la ferme fictive de la maquette.
 * Relançable : vide les tables puis les remplit. Refuse de s'exécuter en production.
 * Lancer : npm run db:seed -w @xellou/api
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { ALERT_SEVERITY_BY_TYPE, monthlyTotalFcfa, type AlertType } from '@xellou/shared';
import { PrismaClient, type Species } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/auth/crypto.js';

/** Mot de passe du compte admin de démonstration (développement uniquement). */
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? 'XellouSam-dev-2026!';

// Données de démonstration : en local et en préproduction seulement (le seed efface tout).
const online = process.env.NODE_ENV === 'production';
if (online && process.env.APP_ENV !== 'staging') {
  console.error('Seed refusé : il efface toutes les données. Autorisé en local et en préproduction (APP_ENV=staging) seulement.');
  process.exit(1);
}
if (online && !process.env.SEED_ADMIN_PASSWORD) {
  console.error('Préproduction : indiquez SEED_ADMIN_PASSWORD (le mot de passe de développement est interdit en ligne).');
  process.exit(1);
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

/** Générateur pseudo-aléatoire déterministe : mêmes données à chaque exécution. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(2026);

const FARM = { lat: 14.7756, lng: -17.1102 }; // Keur Moussa (Thiès) — position fictive
const NOW = new Date();
const MIN = 60_000;
const STEP_MIN = 30;
const DAYS = 7;

type Scenario = 'normal' | 'fever' | 'strap_cut' | 'low_battery' | 'rumination' | 'offline';

const HERD: {
  name: string;
  species: Species;
  breed: string;
  sex: 'male' | 'female';
  value: number;
  scenario: Scenario;
}[] = [
  {
    name: 'Teranga',
    species: 'ovin',
    breed: 'Ladoum',
    sex: 'female',
    value: 850_000,
    scenario: 'fever',
  },
  {
    name: 'Bamba',
    species: 'ovin',
    breed: 'Ladoum',
    sex: 'male',
    value: 1_500_000,
    scenario: 'strap_cut',
  },
  {
    name: 'Mame Diarra',
    species: 'ovin',
    breed: 'Ladoum',
    sex: 'female',
    value: 700_000,
    scenario: 'low_battery',
  },
  {
    name: 'Coumba',
    species: 'bovin',
    breed: 'Gobra',
    sex: 'female',
    value: 450_000,
    scenario: 'rumination',
  },
  {
    name: 'Fatou',
    species: 'caprin',
    breed: 'Chèvre du Sahel',
    sex: 'female',
    value: 60_000,
    scenario: 'offline',
  },
  {
    name: 'Ndiaga',
    species: 'ovin',
    breed: 'Touabire',
    sex: 'male',
    value: 300_000,
    scenario: 'normal',
  },
  {
    name: 'Sokhna',
    species: 'ovin',
    breed: 'Ladoum',
    sex: 'female',
    value: 650_000,
    scenario: 'normal',
  },
  {
    name: 'Serigne',
    species: 'ovin',
    breed: 'Ladoum',
    sex: 'male',
    value: 1_200_000,
    scenario: 'normal',
  },
  {
    name: 'Yaay Boy',
    species: 'ovin',
    breed: 'Peul-peul',
    sex: 'female',
    value: 180_000,
    scenario: 'normal',
  },
  {
    name: 'Modou',
    species: 'bovin',
    breed: 'Zébu Gobra',
    sex: 'male',
    value: 550_000,
    scenario: 'normal',
  },
  {
    name: 'Awa',
    species: 'caprin',
    breed: 'Chèvre rousse',
    sex: 'female',
    value: 55_000,
    scenario: 'normal',
  },
  {
    name: 'Lamine',
    species: 'ovin',
    breed: 'Touabire',
    sex: 'male',
    value: 280_000,
    scenario: 'normal',
  },
  {
    name: 'Khady',
    species: 'ovin',
    breed: 'Ladoum',
    sex: 'female',
    value: 600_000,
    scenario: 'normal',
  },
  {
    name: 'Saliou',
    species: 'bovin',
    breed: 'Ndama',
    sex: 'male',
    value: 400_000,
    scenario: 'normal',
  },
];

const BASE_TEMP: Record<Species, number> = { ovin: 39.0, caprin: 39.1, bovin: 38.6 };
const BASE_RUMINATION_PER_STEP: Record<Species, number> = { ovin: 14, caprin: 13, bovin: 16 }; // min / 30 min

const TABLES = [
  'sessions',
  'audit_log',
  'notifications',
  'credit_ledger',
  'ownership_transfers',
  'payments',
  'subscriptions',
  'alert_events',
  'alerts',
  'telemetry',
  'device_commands',
  'device_assignments',
  'devices',
  'health_records',
  'vet_contacts',
  'vet_schedules',
  'vets',
  'animals',
  'zones',
  'farm_members',
  'farms',
  'users',
  'organizations',
];

/** Décalage en mètres → degrés autour de la ferme. */
function offset(dxM: number, dyM: number) {
  return {
    lat: FARM.lat + dyM / 111_320,
    lng: FARM.lng + dxM / (111_320 * Math.cos((FARM.lat * Math.PI) / 180)),
  };
}

async function main() {
  await prisma.$executeRawUnsafe(
    `TRUNCATE TABLE ${TABLES.map((t) => `"${t}"`).join(', ')} CASCADE`,
  );

  // ── Comptes
  const admin = await prisma.user.create({
    data: {
      fullName: 'Awa Diagne',
      email: 'admin@xellou.test',
      passwordHash: await hashPassword(ADMIN_PASSWORD),
      role: 'super_admin',
      language: 'fr',
    },
  });
  // Technicien IoT : quelqu'un à qui confier une alerte (lot 6). Même mot de passe de démonstration.
  await prisma.user.create({
    data: {
      fullName: 'Ibrahima Fall',
      email: 'technicien@xellou.test',
      passwordHash: await hashPassword(ADMIN_PASSWORD),
      role: 'iot_technician',
      language: 'fr',
    },
  });
  const moussa = await prisma.user.create({
    data: {
      fullName: 'Moussa Ndiaye',
      phone: '+221770000001',
      role: 'breeder_owner',
      language: 'wo',
    },
  });

  // ── Exploitation + pâturage (cercle de 400 m)
  const farm = await prisma.farm.create({
    data: {
      name: 'Ferme Keur Moussa',
      region: 'Thiès',
      commune: 'Keur Moussa',
      ownerId: moussa.id,
    },
  });
  await prisma.$executeRaw`UPDATE farms SET location = ST_SetSRID(ST_MakePoint(${FARM.lng}, ${FARM.lat}), 4326)::geography WHERE id = ${farm.id}::uuid`;
  await prisma.$executeRaw`
    INSERT INTO zones (id, farm_id, name, kind, shape, radius_m, geom)
    VALUES (gen_random_uuid(), ${farm.id}::uuid, 'Pâturage principal', 'allowed', 'circle', 400,
            ST_Buffer(ST_SetSRID(ST_MakePoint(${FARM.lng}, ${FARM.lat}), 4326)::geography, 400))`;
  // Zone interdite : champ cultivé du voisin, au sud-est du pâturage.
  {
    const kx = 111_320 * Math.cos((FARM.lat * Math.PI) / 180);
    const pt = (dx: number, dy: number) => `${FARM.lng + dx / kx} ${FARM.lat + dy / 110_574}`;
    const wkt = `POLYGON((${[pt(500, -150), pt(800, -150), pt(800, -500), pt(500, -500), pt(500, -150)].join(', ')}))`;
    await prisma.$executeRaw`
      INSERT INTO zones (id, farm_id, name, kind, shape, geom)
      VALUES (gen_random_uuid(), ${farm.id}::uuid, 'Champ de mil du voisin', 'forbidden', 'polygon',
              ST_GeomFromText(${wkt}, 4326)::geography)`;
  }

  // ── Bêtes, colliers, associations, mesures
  const telemetry: {
    deviceId: string;
    animalId: string;
    ts: Date;
    receivedAt: Date;
    lat: number;
    lng: number;
    tempC: number;
    ruminationMin: number;
    activity: number;
    batteryPct: number;
    rssi: number;
  }[] = [];
  const animals = new Map<string, { id: string; deviceId: string; lat: number; lng: number }>();

  for (const [k, h] of HERD.entries()) {
    const birth = new Date(Date.UTC(2021 + (k % 4), (k * 3) % 12, 1 + k));
    const animal = await prisma.animal.create({
      data: {
        farmId: farm.id,
        name: h.name,
        species: h.species,
        breed: h.breed,
        sex: h.sex,
        birthDate: birth,
        rfid: `250${String(268_000_000_000 + k * 7919).padStart(12, '0')}`,
        valueFcfa: h.value,
        ruminationBaselineMin: BASE_RUMINATION_PER_STEP[h.species] * 48,
      },
    });
    const battery = h.scenario === 'low_battery' ? 12 : 55 + Math.round(rand() * 40);
    const device = await prisma.device.create({
      data: {
        serial: `XS-${String(131 + k).padStart(4, '0')}`,
        radioId: `70B3D5E75E${String(1000 + k)}`,
        firmware: k % 5 === 0 ? '1.3.0' : '1.4.2',
        simIccid: `892210${String(4_400_000_000 + k)}`,
        state: 'active',
        batteryPct: battery,
        strapOk: h.scenario !== 'strap_cut',
      },
    });
    await prisma.deviceAssignment.create({
      data: {
        deviceId: device.id,
        animalId: animal.id,
        startedAt: new Date(NOW.getTime() - 90 * 24 * 60 * MIN),
      },
    });

    // Mesures toutes les 30 min sur 7 jours
    const steps = (DAYS * 24 * 60) / STEP_MIN;
    let x = (rand() - 0.5) * 300;
    let y = (rand() - 0.5) * 300;
    let lastSeen = NOW;
    let last = { lat: FARM.lat, lng: FARM.lng };
    for (let s = steps; s >= 0; s--) {
      const ts = new Date(NOW.getTime() - s * STEP_MIN * MIN);
      const hoursAgo = (s * STEP_MIN) / 60;
      if (h.scenario === 'offline' && hoursAgo < 3) continue; // collier muet depuis 3 h
      const hour = (ts.getUTCHours() + ts.getUTCMinutes() / 60) % 24;
      const circadian = 0.25 * Math.sin(((hour - 9) / 24) * 2 * Math.PI);
      let temp = BASE_TEMP[h.species] + circadian + (rand() - 0.5) * 0.2;
      let rum = BASE_RUMINATION_PER_STEP[h.species] * (0.85 + rand() * 0.3);
      let activity = Math.round((hour > 7 && hour < 19 ? 55 : 20) + rand() * 25);

      if (h.scenario === 'fever') {
        if (hoursAgo < 48) rum *= 0.6; // rumine moins depuis 2 jours
        if (hoursAgo < 8) activity = Math.round(5 + rand() * 6); // ne bouge presque plus
        if (hoursAgo < 2) temp = 40.0 + rand() * 0.4; // fièvre
      }
      if (h.scenario === 'rumination' && hoursAgo < 24) rum *= 0.65;

      x = Math.max(-350, Math.min(350, x + (rand() - 0.5) * 60));
      y = Math.max(-350, Math.min(350, y + (rand() - 0.5) * 60));
      let pos = offset(x, y);
      if (h.scenario === 'strap_cut' && hoursAgo < 1) {
        const f = 1 - hoursAgo; // s'éloigne jusqu'à ~1,8 km vers l'est
        pos = offset(400 + f * 1400, 150 + f * 200);
        activity = 85;
      }
      last = pos;
      lastSeen = ts;
      telemetry.push({
        deviceId: device.id,
        animalId: animal.id,
        ts,
        receivedAt: new Date(ts.getTime() + 4000),
        lat: pos.lat,
        lng: pos.lng,
        tempC: Math.round(temp * 100) / 100,
        ruminationMin: Math.round(rum * 10) / 10,
        activity,
        batteryPct: Math.min(100, battery + Math.round((s / steps) * 6)),
        rssi: Math.round(-85 - rand() * 25),
      });
    }
    await prisma.device.update({
      where: { id: device.id },
      data: { lastSeenAt: lastSeen, rssi: telemetry.at(-1)?.rssi ?? null },
    });
    animals.set(h.name, { id: animal.id, deviceId: device.id, ...last });
  }
  for (let i = 0; i < telemetry.length; i += 2000) {
    await prisma.telemetry.createMany({ data: telemetry.slice(i, i + 2000) });
  }

  // Stock : colliers non affectés
  await prisma.device.createMany({
    data: [0, 1, 2].map((k) => ({
      serial: `XS-${String(201 + k).padStart(4, '0')}`,
      firmware: '1.4.2',
      state: 'stock' as const,
    })),
  });

  // ── Alertes ouvertes (cohérentes avec les scénarios)
  const alertDefs: { name: string; type: AlertType; minutesAgo: number; details: object }[] = [
    { name: 'Bamba', type: 'strap_cut', minutesAgo: 4, details: { distanceKm: 1.8, moving: true } },
    {
      name: 'Teranga',
      type: 'critical_health',
      minutesAgo: 47,
      details: { tempC: 40.2, ruminationDropPct: 40, immobileSinceHours: 8 },
    },
    { name: 'Mame Diarra', type: 'low_battery', minutesAgo: 180, details: { batteryPct: 12 } },
    {
      name: 'Coumba',
      type: 'rumination_drop',
      minutesAgo: 300,
      details: { ruminationDropPct: 35 },
    },
    { name: 'Fatou', type: 'offline', minutesAgo: 120, details: { silentHours: 3 } },
  ];
  for (const a of alertDefs) {
    const an = animals.get(a.name)!;
    const created = await prisma.alert.create({
      data: {
        type: a.type,
        severity: ALERT_SEVERITY_BY_TYPE[a.type],
        farmId: farm.id,
        animalId: an.id,
        deviceId: an.deviceId,
        lat: an.lat,
        lng: an.lng,
        details: a.details,
        raisedAt: new Date(NOW.getTime() - a.minutesAgo * MIN),
        events: { create: [{ kind: 'raised', at: new Date(NOW.getTime() - a.minutesAgo * MIN) }] },
      },
      select: { id: true },
    });
    // Message dans l'application pour l'éleveur (centre de messages, lot 6) ; seuls les plus anciens sont lus.
    const at = new Date(NOW.getTime() - a.minutesAgo * MIN);
    await prisma.notification.create({
      data: {
        userId: moussa.id,
        channel: 'in_app',
        templateKey: `alert.${a.type}`,
        language: moussa.language,
        alertId: created.id,
        status: 'delivered',
        payload: {
          kind: 'alert',
          alertId: created.id,
          type: a.type,
          severity: ALERT_SEVERITY_BY_TYPE[a.type],
          animalId: an.id,
          animalName: a.name,
          details: a.details,
        },
        createdAt: at,
        sentAt: at,
        readAt: a.minutesAgo > 100 ? at : null,
      },
    });
  }

  // ── Carnet sanitaire de Teranga
  const teranga = animals.get('Teranga')!.id;
  await prisma.healthRecord.createMany({
    data: [
      {
        animalId: teranga,
        type: 'vaccine',
        label: 'Vaccin PPR',
        doneAt: new Date('2026-03-12T09:00:00Z'),
      },
      {
        animalId: teranga,
        type: 'deworming',
        label: 'Vermifuge',
        doneAt: new Date('2026-09-02T09:00:00Z'),
      },
      {
        animalId: teranga,
        type: 'vaccine',
        label: 'Rappel pasteurellose',
        dueAt: new Date(NOW.getTime() + 7 * 24 * 60 * MIN),
      },
    ],
  });

  // ── Vétérinaires (positions fictives autour de Thiès)
  const vets = [
    {
      name: 'Dr Aminata Diallo',
      clinic: 'Cabinet vétérinaire de Pout',
      dx: 6000,
      dy: 1500,
      night: true,
      rating: 4.8,
      resp: 12,
      langs: '{wo,fr}',
    },
    {
      name: 'Dr Ibrahima Sow',
      clinic: 'Clinique vétérinaire de Thiès',
      dx: 14000,
      dy: -2000,
      night: false,
      rating: 4.6,
      resp: 20,
      langs: '{ff,wo,fr}',
    },
    {
      name: 'Dr Mariama Faye',
      clinic: 'Poste vétérinaire de Keur Moussa',
      dx: -2500,
      dy: 3000,
      night: false,
      rating: 4.4,
      resp: 25,
      langs: '{srr,wo,fr}',
    },
    {
      name: 'Dr Cheikh Ba',
      clinic: 'Cabinet du Cayor',
      dx: 21000,
      dy: 9000,
      night: true,
      rating: 4.7,
      resp: 15,
      langs: '{wo,fr}',
    },
    {
      // Hors de la zone couverte depuis la ferme (35 km pour 30 km couverts).
      name: 'Dr Ousmane Sarr',
      clinic: 'Poste vétérinaire de Tivaouane',
      dx: 12000,
      dy: 33000,
      night: false,
      rating: 4.4,
      resp: 41,
      langs: '{wo,fr}',
    },
  ];
  const FEES = [10000, 15000, 7500, 12000, 8000];
  const COVERAGE = [40, 40, 40, 40, 30];
  for (const [k, v] of vets.entries()) {
    const p = offset(v.dx, v.dy);
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO vets (id, full_name, clinic, specialty, phone, whatsapp, location, coverage_km, languages, rating, response_min, night_duty, fee_fcfa)
      VALUES (gen_random_uuid(), ${v.name}, ${v.clinic}, 'Ruminants', ${`+22177000010${k}`}, ${`+22177000010${k}`},
              ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography, ${COVERAGE[k]!}, ${v.langs}::"Language"[], ${v.rating}, ${v.resp}, ${v.night}, ${FEES[k]!})
      RETURNING id`;
    const vetId = rows[0]!.id;
    await prisma.vetSchedule.createMany({
      data: [1, 2, 3, 4, 5, 6].map((weekday) => ({
        vetId,
        weekday,
        opens: '08:00',
        closes: weekday === 6 ? '13:00' : '18:00',
      })),
    });
  }

  // ── Abonnement : payé jusqu'au 23/12, deux paiements confirmés
  const monthly = monthlyTotalFcfa(HERD.length);
  const sub = await prisma.subscription.create({
    data: { farmId: farm.id, paidUntil: new Date('2026-12-23T00:00:00Z'), state: 'active' },
  });
  for (const [k, when] of ['2026-10-23T10:12:00Z', '2026-11-23T09:40:00Z'].entries()) {
    const pay = await prisma.payment.create({
      data: {
        subscriptionId: sub.id,
        farmId: farm.id,
        userId: moussa.id,
        days: 30,
        provider: k === 0 ? 'orange_money' : 'wave',
        amountFcfa: monthly,
        status: 'confirmed',
        externalRef: `DEMO-${k + 1}`,
        payerPhone: moussa.phone,
        createdAt: new Date(when),
        confirmedAt: new Date(when),
      },
    });
    await prisma.creditLedgerEntry.create({
      data: {
        subscriptionId: sub.id,
        deltaDays: 30,
        reason: 'payment',
        paymentId: pay.id,
        at: new Date(when),
      },
    });
  }

  // ── Deuxième éleveur (vérifie l'isolement : chacun ne voit que ses bêtes)
  const awa = await prisma.user.create({
    data: { fullName: 'Awa Sow', phone: '+221780000002', role: 'breeder_owner', language: 'ff' },
  });
  const farm2 = await prisma.farm.create({
    data: { name: 'Ferme Awa Sow', region: 'Louga', commune: 'Dahra', ownerId: awa.id },
  });
  await prisma.animal.createMany({
    data: [
      { farmId: farm2.id, name: 'Gaïndé', species: 'bovin', breed: 'Zébu Gobra', sex: 'male' },
      { farmId: farm2.id, name: 'Néné', species: 'ovin', breed: 'Peul-peul', sex: 'female' },
    ],
  });

  await prisma.auditLog.create({
    data: { actorId: admin.id, action: 'seed', entity: 'system', data: { animals: HERD.length } },
  });

  console.log(
    `Seed terminé : 2 fermes (Keur Moussa : ${HERD.length} bêtes, ${telemetry.length} mesures ; Awa Sow : 2 bêtes), ${alertDefs.length} alertes, ${vets.length} vétérinaires.\n` +
      `Connexion éleveur : 77 000 00 01 (Moussa) ou 78 000 00 02 (Awa) — admin : admin@xellou.test / ${online ? '(SEED_ADMIN_PASSWORD)' : ADMIN_PASSWORD}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
