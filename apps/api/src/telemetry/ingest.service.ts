import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  currentFeverDurationMin,
  evaluateHealth,
  FLEET_RULES,
  GEOFENCE_RULES,
  placeOf,
  isLowBattery,
  ruminationDropPct,
  type TelemetrySample,
  telemetryProblems,
} from '@xellou/shared';
import { AlertRaiser } from '../alerts/alert-raiser.service.js';
import { GeoService } from '../geo/geo.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { RealtimeService } from '../realtime/realtime.service.js';

export type DeviceEventType = 'strap_cut' | 'strap_restored' | 'clasp_forced' | 'clasp_locked';

export interface Uplink {
  /** Identifiant radio (DevEUI / IMEI) ou numéro de série du collier. */
  radioId?: string;
  serial?: string;
  firmware?: string;
  samples: TelemetrySample[];
  events?: { type: DeviceEventType; ts: Date; lat?: number | null; lng?: number | null }[];
  /** Commandes exécutées par le collier depuis le message précédent. */
  acks?: string[];
}

const MIN = 60_000;

/**
 * Réception des messages des colliers (M4, M5), indépendante du réseau (LoRaWAN ou cellulaire) :
 * un adaptateur par réseau traduira son format vers celui-ci. En attendant, le simulateur l'utilise.
 */
@Injectable()
export class IngestService {
  private readonly log = new Logger('Réception');

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertRaiser,
    private readonly geo: GeoService,
    private readonly realtime: RealtimeService,
    private readonly settings: SettingsService,
  ) {}

  async ingest(up: Uplink, now = new Date()) {
    const device = await this.prisma.device.findFirst({
      where: up.radioId ? { radioId: up.radioId } : { serial: up.serial },
      select: {
        id: true,
        serial: true,
        state: true,
        lastSeenAt: true,
        firmware: true,
        simActive: true,
        assignments: {
          where: { endedAt: null },
          take: 1,
          select: {
            animal: { select: { id: true, farmId: true, ruminationBaselineMin: true } },
          },
        },
      },
    });
    if (!device) {
      throw new NotFoundException({ message: 'Collier inconnu.', code: 'device_unknown' });
    }
    if (device.state === 'retired') {
      throw new ConflictException({ message: 'Collier retiré du service.', code: 'device_retired' });
    }
    // Ligne coupée (abonnement J+10 ou coupure manuelle) : en réel rien n'arrive ; le simulateur est ignoré.
    if (!device.simActive) return { accepted: 0, rejected: [], raised: [], commands: [], simSuspended: true };
    const animal = device.assignments[0]?.animal ?? null;

    // 1. Validation : les mesures impossibles sont rejetées et journalisées, les autres gardées.
    const rejected: { index: number; problems: string[] }[] = [];
    const accepted: TelemetrySample[] = [];
    up.samples.forEach((s, index) => {
      const problems = telemetryProblems(s, now);
      if (problems.length) rejected.push({ index, problems });
      else accepted.push(s);
    });
    if (rejected.length) {
      this.log.warn(
        `${device.serial} : ${rejected.length} mesure(s) rejetée(s) — ${rejected
          .map((r) => r.problems.join(', '))
          .join(' ; ')}`,
      );
    }

    if (accepted.length) {
      await this.prisma.telemetry.createMany({
        data: accepted.map((s) => ({
          deviceId: device.id,
          animalId: animal?.id ?? null,
          ts: s.ts,
          receivedAt: now,
          lat: s.lat ?? null,
          lng: s.lng ?? null,
          tempC: s.tempC ?? null,
          ruminationMin: s.ruminationMin ?? null,
          activity: s.activity ?? null,
          batteryPct: s.batteryPct ?? null,
          rssi: s.rssi ?? null,
        })),
        skipDuplicates: true, // un message répété par le réseau n'est compté qu'une fois
      });
    }

    // 2. État du collier : dernière mesure, batterie, signal, sangle et fermoir.
    const latest = [...accepted].sort((a, b) => b.ts.getTime() - a.ts.getTime())[0];
    const events = [...(up.events ?? [])].sort((a, b) => a.ts.getTime() - b.ts.getTime());
    const newer = latest && (!device.lastSeenAt || latest.ts > device.lastSeenAt);
    const lastEvent = (types: DeviceEventType[]) =>
      [...events].reverse().find((e) => types.includes(e.type));
    const strap = lastEvent(['strap_cut', 'strap_restored']);
    const clasp = lastEvent(['clasp_forced', 'clasp_locked']);
    await this.prisma.device.update({
      where: { id: device.id },
      data: {
        ...(newer
          ? {
              lastSeenAt: latest.ts,
              ...(latest.batteryPct != null ? { batteryPct: latest.batteryPct } : {}),
              ...(latest.rssi != null ? { rssi: latest.rssi } : {}),
            }
          : {}),
        ...(up.firmware && up.firmware !== device.firmware ? { firmware: up.firmware } : {}),
        ...(strap ? { strapOk: strap.type === 'strap_restored' } : {}),
        ...(clasp ? { claspState: clasp.type === 'clasp_forced' ? 'forced' : 'locked' } : {}),
      },
    });

    // 3. Commandes : acquittements reçus, puis commandes en attente remises au collier.
    if (up.acks?.length) {
      await this.prisma.deviceCommand.updateMany({
        where: { id: { in: up.acks }, deviceId: device.id, status: { in: ['pending', 'sent'] } },
        data: { status: 'acknowledged' },
      });
    }
    const pending = await this.prisma.deviceCommand.findMany({
      where: {
        deviceId: device.id,
        status: 'pending',
        createdAt: { gte: new Date(now.getTime() - FLEET_RULES.commandExpireAfterMin * MIN) },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, type: true, payload: true },
    });
    if (pending.length) {
      await this.prisma.deviceCommand.updateMany({
        where: { id: { in: pending.map((c) => c.id) } },
        data: { status: 'sent' },
      });
    }

    // 4. Alertes : seulement pour un collier porté par une bête (une alerte appartient à une ferme).
    const raised: string[] = [];
    if (animal) {
      const base = { farmId: animal.farmId, animalId: animal.id, deviceId: device.id };
      for (const e of events) {
        if (e.type !== 'strap_cut' && e.type !== 'clasp_forced') continue;
        const pos = e.lat != null ? e : latest;
        const id = await this.alerts.raise({
          ...base,
          type: e.type,
          lat: pos?.lat ?? null,
          lng: pos?.lng ?? null,
          details: {},
          at: e.ts,
        });
        if (id) raised.push(e.type);
      }
      if (newer && latest.batteryPct != null) {
        if (isLowBattery(latest.batteryPct, (await this.settings.get()).lowBatteryPct)) {
          const id = await this.alerts.raise({
            ...base,
            type: 'low_battery',
            details: { batteryPct: latest.batteryPct },
            at: latest.ts,
          });
          if (id) raised.push('low_battery');
        } else {
          await this.alerts.autoResolve(device.id, 'low_battery', 'Batterie rechargée ou changée');
        }
      }
      if (accepted.length) {
        await this.alerts.autoResolve(device.id, 'offline', 'Le collier donne de nouveau des nouvelles');
        const health = await this.health(animal, now);
        if (health) {
          const id = await this.alerts.raise({
            ...base,
            type: health.type,
            lat: latest?.lat ?? null,
            lng: latest?.lng ?? null,
            details: health.details,
            at: latest?.ts ?? now,
          });
          if (id) raised.push(health.type);
        }
      }
      if (accepted.some((s) => s.lat != null)) {
        const exit = await this.geofence(animal.farmId, animal.id, device.id);
        if (exit) raised.push(exit);
      }
    }

    if (animal && accepted.length) this.realtime.herdChanged(animal.farmId);

    return {
      accepted: accepted.length,
      rejected,
      raised,
      commands: pending.map((c) => ({ id: c.id, type: c.type, payload: c.payload })),
    };
  }

  /**
   * Sortie de pâturage (RG-09, RG-10) : alerte après plusieurs positions consécutives dehors
   * (anti-oscillation), close automatiquement quand la bête revient dans le pâturage.
   */
  private async geofence(farmId: string, animalId: string, deviceId: string) {
    const zones = await this.geo.zones([farmId]);
    if (!zones.length) return null;
    const recent = await this.geo.recentPositions(animalId, GEOFENCE_RULES.exitConfirmPositions);
    const last = recent[0];
    if (!last) return null;
    const place = placeOf(last, zones);
    if (place.kind === 'inside' || place.kind === 'near') {
      await this.alerts.autoResolve(deviceId, 'geofence_exit', 'La bête est revenue dans le pâturage');
      return null;
    }
    if (place.kind === 'nozone') return null;
    const confirmed =
      recent.length >= GEOFENCE_RULES.exitConfirmPositions &&
      recent.every((p) => ['outside', 'forbidden'].includes(placeOf(p, zones).kind));
    if (!confirmed) return null;
    const id = await this.alerts.raise({
      type: 'geofence_exit',
      farmId,
      animalId,
      deviceId,
      lat: last.lat,
      lng: last.lng,
      at: last.ts,
      details: {
        forbidden: place.kind === 'forbidden',
        zoneName: place.zoneName,
        ...(place.distanceM !== null ? { distanceKm: Math.round(place.distanceM / 100) / 10 } : {}),
      },
    });
    return id ? 'geofence_exit' : null;
  }

  /** Règles de santé RG-01 à RG-03 sur les dernières mesures de la bête. */
  private async health(
    animal: { id: string; ruminationBaselineMin: number | null },
    now: Date,
  ) {
    const R = FLEET_RULES;
    const S = await this.settings.get();
    const since = new Date(now.getTime() - R.ruminationWindowMin * MIN);
    const rows = await this.prisma.telemetry.findMany({
      where: { animalId: animal.id, ts: { gte: since, lte: now } },
      orderBy: { ts: 'asc' },
      select: { ts: true, tempC: true, ruminationMin: true, activity: true },
    });
    if (!rows.length) return null;

    const feverFrom = now.getTime() - R.feverWindowMin * MIN;
    const temps = rows
      .filter((r) => r.tempC !== null && r.ts.getTime() >= feverFrom)
      .map((r) => ({ ts: r.ts.getTime(), tempC: r.tempC! }));
    const feverMin = currentFeverDurationMin(temps, R.feverMaxGapMin, S.feverTempC);
    const fever = feverMin > S.feverMinDurationMin;

    // Rumination ramenée à 24 h, seulement si les mesures couvrent au moins la moitié de la fenêtre.
    const rum = rows.filter((r) => r.ruminationMin !== null);
    let drop = 0;
    if (animal.ruminationBaselineMin && rum.length >= 3) {
      const span = (rum.at(-1)!.ts.getTime() - rum[0]!.ts.getTime()) / MIN;
      if (span >= R.ruminationWindowMin / 2) {
        const step = span / (rum.length - 1);
        const perDay =
          (rum.reduce((n, r) => n + r.ruminationMin!, 0) / rum.length) * (24 * 60 / step);
        drop = ruminationDropPct(perDay, animal.ruminationBaselineMin);
      }
    }

    const immobileFrom = now.getTime() - R.immobileWindowMin * MIN;
    const act = rows.filter((r) => r.activity !== null && r.ts.getTime() >= immobileFrom);
    const immobile =
      act.length >= 3 && act.reduce((n, r) => n + r.activity!, 0) / act.length < S.immobileActivityMax;

    const type = evaluateHealth({ fever, ruminationDropPct: drop, immobile }, S.ruminationDropPct);
    if (!type) return null;
    const lastTemp = temps.at(-1)?.tempC;
    return {
      type,
      details: {
        ...(fever && lastTemp !== undefined ? { tempC: Math.round(lastTemp * 10) / 10 } : {}),
        ...(drop > 0 ? { ruminationDropPct: Math.round(drop) } : {}),
        ...(immobile ? { immobileSinceHours: Math.round(R.immobileWindowMin / 60) } : {}),
      },
    };
  }
}
