/**
 * Simulateur de colliers (lot 4) — en attendant le choix du réseau (LoRaWAN ou cellulaire).
 *
 * Chaque collier porté envoie une mesure à intervalle régulier par la vraie porte d'entrée de l'API
 * (POST /ingest/uplinks), exactement comme le fera la passerelle réseau : validation, alertes,
 * commandes (lumière, haut-parleur) et acquittements passent par le même chemin.
 *
 * Usage (depuis la racine) :
 *   npm run sim                                  mesures toutes les 60 s
 *   npm run sim -- --every 10                    toutes les 10 s
 *   npm run sim -- --once                        un seul envoi puis arrêt
 *   npm run sim -- --scenario XS-0133=fever      fièvre + rumination en baisse + immobilité
 *   npm run sim -- --scenario XS-0134=rumination rumination en baisse
 *   npm run sim -- --event XS-0132=strap_cut     coupure de sangle au prochain envoi
 *   npm run sim -- --event XS-0132=clasp_forced  ouverture forcée du fermoir
 *   npm run sim -- --silent XS-0136              ce collier se tait
 *
 * Par défaut, chaque bête garde l'état préparé par les données de démonstration
 * (fièvre en cours, collier muet, batterie faible…).
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

type Scenario = 'normal' | 'fever' | 'rumination' | 'silent';
type EventType = 'strap_cut' | 'strap_restored' | 'clasp_forced' | 'clasp_locked';

const API = process.env.SIM_API_URL ?? `http://localhost:${process.env.PORT ?? 3000}/api/v1`;
const KEY = process.env.INGEST_KEY ?? 'dev-only-ingest-key-change-me';

const BASE_TEMP = { ovin: 39.0, caprin: 39.1, bovin: 38.6 } as const;
/** Minutes de rumination par heure, au repos habituel. */
const RUMINATION_PER_HOUR = { ovin: 28, caprin: 26, bovin: 32 } as const;

function args() {
  const a = process.argv.slice(2);
  const out = {
    every: 60,
    once: false,
    scenario: new Map<string, Scenario>(),
    event: new Map<string, EventType>(),
    silent: new Set<string>(),
  };
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    const v = a[i + 1] ?? '';
    const pair = () => {
      i++;
      const [serial = '', val = ''] = v.split('=');
      return [serial.toUpperCase(), val] as const;
    };
    if (k === '--every') {
      out.every = Math.max(2, Number(v) || 60);
      i++;
    } else if (k === '--once') out.once = true;
    else if (k === '--scenario') {
      const [s, val] = pair();
      out.scenario.set(s, val as Scenario);
    } else if (k === '--event') {
      const [s, val] = pair();
      out.event.set(s, val as EventType);
    } else if (k === '--silent') {
      out.silent.add(v.toUpperCase());
      i++;
    }
  }
  return out;
}

interface Collar {
  id: string;
  serial: string;
  radioId: string | null;
  animal: string;
  species: keyof typeof BASE_TEMP;
  scenario: Scenario;
  battery: number;
  anchor: { lat: number; lng: number };
  pos: { lat: number; lng: number };
  acks: string[];
  pendingEvent?: EventType;
}

const opts = args();
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function load(): Promise<Collar[]> {
  const devices = await prisma.device.findMany({
    where: { state: 'active', assignments: { some: { endedAt: null } } },
    orderBy: { serial: 'asc' },
    select: {
      id: true,
      serial: true,
      radioId: true,
      batteryPct: true,
      assignments: {
        where: { endedAt: null },
        take: 1,
        select: {
          animal: {
            select: {
              name: true,
              species: true,
              alerts: { where: { status: { in: ['new', 'in_progress'] } }, select: { type: true } },
            },
          },
        },
      },
    },
  });
  const out: Collar[] = [];
  for (const d of devices) {
    const animal = d.assignments[0]!.animal;
    const last = await prisma.telemetry.findFirst({
      where: { deviceId: d.id, lat: { not: null } },
      orderBy: { ts: 'desc' },
      select: { lat: true, lng: true },
    });
    const pos = last ? { lat: last.lat!, lng: last.lng! } : { lat: 14.7756, lng: -17.1102 };
    const open = new Set(animal.alerts.map((a) => a.type));
    // État de départ : celui préparé par les données de démonstration.
    const preset: Scenario =
      open.has('offline')
        ? 'silent'
        : open.has('critical_health') || open.has('vet_needed') || open.has('fever')
          ? 'fever'
          : open.has('rumination_drop')
            ? 'rumination'
            : 'normal';
    const scenario = opts.silent.has(d.serial)
      ? 'silent'
      : (opts.scenario.get(d.serial) ?? preset);
    out.push({
      id: d.id,
      serial: d.serial,
      radioId: d.radioId,
      animal: animal.name,
      species: animal.species,
      scenario,
      battery: d.batteryPct ?? 80,
      anchor: pos,
      pos,
      acks: [],
      pendingEvent: opts.event.get(d.serial),
    });
  }
  return out;
}

/** Une mesure plausible pour l'instant présent, selon le scénario de la bête. */
function sample(c: Collar, now: Date, intervalMin: number) {
  const hour = now.getUTCHours() + now.getUTCMinutes() / 60; // Sénégal = UTC
  const circadian = 0.25 * Math.sin(((hour - 9) / 24) * 2 * Math.PI);
  let temp = BASE_TEMP[c.species] + circadian + (Math.random() - 0.5) * 0.2;
  let rum = (RUMINATION_PER_HOUR[c.species] / 60) * intervalMin * (0.85 + Math.random() * 0.3);
  let activity = Math.round((hour > 7 && hour < 19 ? 55 : 20) + Math.random() * 25);
  if (c.scenario === 'fever') {
    temp = 40.0 + Math.random() * 0.4;
    rum *= 0.5;
    activity = Math.round(4 + Math.random() * 6);
  } else if (c.scenario === 'rumination') {
    rum *= 0.6;
  }
  // Marche au hasard, rappelée vers le pâturage (~ quelques centaines de mètres).
  const step = activity / 100 / 3000;
  c.pos = {
    lat: c.pos.lat + (Math.random() - 0.5) * step + (c.anchor.lat - c.pos.lat) * 0.05,
    lng: c.pos.lng + (Math.random() - 0.5) * step + (c.anchor.lng - c.pos.lng) * 0.05,
  };
  c.battery = Math.max(0, c.battery - (Math.random() < 0.02 ? 1 : 0));
  return {
    ts: now.toISOString(),
    lat: Math.round(c.pos.lat * 1e6) / 1e6,
    lng: Math.round(c.pos.lng * 1e6) / 1e6,
    tempC: Math.round(temp * 100) / 100,
    ruminationMin: Math.round(rum * 100) / 100,
    activity,
    batteryPct: c.battery,
    rssi: Math.round(-85 - Math.random() * 25),
  };
}

const ICON: Record<string, string> = {
  led_on: 'clignote',
  led_off: 'éteint sa lumière',
  voice: 'joue l’appel de l’éleveur',
};

async function tick(collars: Collar[]) {
  const now = new Date();
  let sent = 0;
  for (const c of collars) {
    if (c.scenario === 'silent') continue;
    const s = sample(c, now, opts.every / 60);
    const body = {
      ...(c.radioId ? { radioId: c.radioId } : { serial: c.serial }),
      samples: [s],
      ...(c.pendingEvent ? { events: [{ type: c.pendingEvent, ts: s.ts, lat: s.lat, lng: s.lng }] } : {}),
      ...(c.acks.length ? { acks: c.acks } : {}),
    };
    try {
      const res = await fetch(`${API}/ingest/uplinks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Ingest-Key': KEY },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        console.error(`[ÉCHEC] ${c.serial} (${c.animal}) : ${res.status} ${await res.text()}`);
        continue;
      }
      const out = (await res.json()) as {
        rejected: unknown[];
        raised: string[];
        commands: { id: string; type: string }[];
      };
      sent++;
      c.acks = [];
      if (c.pendingEvent) console.log(`[ÉVÉNEMENT] ${c.serial} (${c.animal}) : événement ${c.pendingEvent} envoyé`);
      c.pendingEvent = undefined;
      for (const a of out.raised) console.log(`[ALERTE] ${c.serial} (${c.animal}) : alerte ${a} levée`);
      for (const cmd of out.commands) {
        console.log(`[COMMANDE] ${c.serial} (${c.animal}) ${ICON[cmd.type] ?? cmd.type}`);
        c.acks.push(cmd.id); // acquitté au prochain envoi
      }
    } catch (e) {
      console.error(`[ÉCHEC] API injoignable (${API}) : ${(e as Error).message}`);
      return;
    }
  }
  console.log(`${now.toLocaleTimeString('fr-FR')} · ${sent} collier(s) ont envoyé une mesure`);
}

async function main() {
  const collars = await load();
  if (!collars.length) {
    console.log('Aucun collier porté : lancez « npm run db:seed » ou posez un collier sur une bête.');
    return;
  }
  console.log(`Simulateur : ${collars.length} colliers, une mesure toutes les ${opts.every} s → ${API}`);
  for (const c of collars) {
    if (c.scenario !== 'normal') console.log(`  ${c.serial} (${c.animal}) : ${c.scenario}`);
  }
  await tick(collars);
  if (opts.once) return;
  const timer = setInterval(() => void tick(collars), opts.every * 1000);
  process.on('SIGINT', () => {
    clearInterval(timer);
    void prisma.$disconnect().then(() => process.exit(0));
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => {
    if (opts.once) void prisma.$disconnect();
  });
