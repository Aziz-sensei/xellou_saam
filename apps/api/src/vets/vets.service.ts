import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  ageInMonths,
  type AlertType,
  compareSeverity,
  isSenegalMobile,
  type LatLng,
  OPEN_ALERT_STATUSES,
  rankVets,
  vetAvailability,
  vetShareText,
  type VetSlot,
} from '@xellou/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/types.js';
import { AccessService } from '../access/access.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { GeoService } from '../geo/geo.service.js';
import { SMS_PROVIDER, type SmsProvider } from '../auth/sms.provider.js';

export interface VetInput {
  fullName: string;
  clinic: string;
  specialty?: string | null;
  phone: string;
  whatsapp?: string | null;
  location: LatLng;
  coverageKm: number;
  languages: ('wo' | 'ff' | 'srr' | 'fr')[];
  rating?: number | null;
  responseMin?: number | null;
  nightDuty: boolean;
  isPartner: boolean;
  feeFcfa?: number | null;
  schedules: VetSlot[];
}

interface VetRow {
  id: string;
  full_name: string;
  clinic: string;
  specialty: string | null;
  phone: string;
  whatsapp: string | null;
  lat: number;
  lng: number;
  coverage_km: number;
  languages: string[];
  rating: string | null;
  response_min: number | null;
  night_duty: boolean;
  is_partner: boolean;
  fee_fcfa: number | null;
}

const NOT_FOUND = () => new NotFoundException({ message: 'Vétérinaire introuvable.', code: 'vet_not_found' });

/** Le problème de la bête dit au vétérinaire, en français (fiche partagée). */
const PROBLEM: Partial<Record<AlertType, string>> = {
  critical_health: 'Fièvre prolongée et ne bouge presque plus',
  vet_needed: 'Fièvre et rumination en baisse',
  fever: 'Fièvre',
  rumination_drop: 'Rumine moins que d’habitude',
};
const SPECIES: Record<string, string> = { ovin: 'Ovin', bovin: 'Bovin', caprin: 'Caprin' };

/** Annuaire des vétérinaires (M8) et choix des plus proches disponibles (RG‑19). */
@Injectable()
export class VetsService {
  private readonly log = new Logger('Vétérinaires');

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly geo: GeoService,
    @Inject(SMS_PROVIDER) private readonly sms: SmsProvider,
  ) {}

  private async rows(where: { id?: string; partnersOnly?: boolean; q?: string }) {
    const q = where.q ? `%${where.q}%` : null;
    return this.prisma.$queryRaw<VetRow[]>`
      SELECT id, full_name, clinic, specialty, phone, whatsapp,
             ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng,
             coverage_km, languages::text[] AS languages, rating::text AS rating, response_min,
             night_duty, is_partner, fee_fcfa
      FROM vets
      WHERE (${where.id ?? null}::uuid IS NULL OR id = ${where.id ?? null}::uuid)
        AND (${where.partnersOnly ?? false} = false OR is_partner)
        AND (${q}::text IS NULL OR full_name ILIKE ${q} OR clinic ILIKE ${q} OR phone ILIKE ${q})
      ORDER BY full_name`;
  }

  private async schedules(ids: string[]) {
    const all = await this.prisma.vetSchedule.findMany({
      where: { vetId: { in: ids } },
      orderBy: [{ weekday: 'asc' }, { opens: 'asc' }],
      select: { vetId: true, weekday: true, opens: true, closes: true },
    });
    const map = new Map<string, VetSlot[]>();
    for (const s of all) map.set(s.vetId, [...(map.get(s.vetId) ?? []), { weekday: s.weekday, opens: s.opens, closes: s.closes }]);
    return map;
  }

  private out(r: VetRow, slots: VetSlot[], now: Date) {
    return {
      id: r.id,
      fullName: r.full_name,
      clinic: r.clinic,
      specialty: r.specialty,
      phone: r.phone,
      whatsapp: r.whatsapp,
      location: { lat: r.lat, lng: r.lng },
      coverageKm: r.coverage_km,
      languages: r.languages,
      rating: r.rating === null ? null : Number(r.rating),
      responseMin: r.response_min,
      nightDuty: r.night_duty,
      isPartner: r.is_partner,
      feeFcfa: r.fee_fcfa,
      schedules: slots,
      availability: vetAvailability(slots, r.night_duty, now),
    };
  }

  /** Équipe : tout l'annuaire, avec la disponibilité du moment. */
  async list(q: { q?: string; partner?: 'yes' | 'no' }, now = new Date()) {
    const rows = (await this.rows({ q: q.q })).filter((r) =>
      q.partner === 'yes' ? r.is_partner : q.partner === 'no' ? !r.is_partner : true,
    );
    const slots = await this.schedules(rows.map((r) => r.id));
    const items = rows.map((r) => this.out(r, slots.get(r.id) ?? [], now));
    return {
      items,
      partners: items.filter((v) => v.isPartner).length,
      onDutyTonight: items.filter((v) => v.isPartner && v.nightDuty).length,
    };
  }

  async get(id: string, now = new Date()) {
    const [r] = await this.rows({ id });
    if (!r) throw NOT_FOUND();
    const slots = await this.schedules([id]);
    const contacts = await this.prisma.vetContact.count({ where: { vetId: id } });
    return { ...this.out(r, slots.get(id) ?? [], now), contacts };
  }

  /** Les vétérinaires partenaires pour une ferme, du plus indiqué au moins indiqué (RG‑19). */
  async nearby(farmId: string, now = new Date()) {
    const farm = await this.farmPoint(farmId);
    const rows = await this.rows({ partnersOnly: true });
    const slots = await this.schedules(rows.map((r) => r.id));
    const vets = rows.map((r) => this.out(r, slots.get(r.id) ?? [], now));
    const ranked = rankVets(farm, vets);
    return {
      farmLocated: !!farm,
      farm,
      items: ranked.map(({ score: _s, ...v }) => v),
    };
  }

  /** Le meilleur vétérinaire disponible pour une ferme (alertes graves, RG‑03). */
  async best(farmId: string, now = new Date()) {
    const { items } = await this.nearby(farmId, now);
    const v = items[0];
    return v && v.available && v.covers ? v : null;
  }

  async create(user: AuthUser, body: VetInput) {
    const [row] = await this.prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO vets (id, full_name, clinic, specialty, phone, whatsapp, location, coverage_km, languages,
                        rating, response_min, night_duty, is_partner, fee_fcfa, updated_at)
      VALUES (gen_random_uuid(), ${body.fullName}, ${body.clinic}, ${body.specialty ?? null}, ${body.phone},
              ${body.whatsapp ?? null}, ST_SetSRID(ST_MakePoint(${body.location.lng}, ${body.location.lat}), 4326)::geography,
              ${body.coverageKm}, ${`{${body.languages.join(',')}}`}::"Language"[], ${body.rating ?? null},
              ${body.responseMin ?? null}, ${body.nightDuty}, ${body.isPartner}, ${body.feeFcfa ?? null}, now())
      RETURNING id`;
    const id = row!.id;
    await this.setSchedules(id, body.schedules);
    await this.audit(user, 'vet.created', id, { name: body.fullName });
    return this.get(id);
  }

  async update(user: AuthUser, id: string, body: Partial<VetInput>) {
    const [cur] = await this.rows({ id });
    if (!cur) throw NOT_FOUND();
    const set = (v: unknown) => v !== undefined;
    await this.prisma.$executeRaw`
      UPDATE vets SET
        full_name = COALESCE(${body.fullName ?? null}, full_name),
        clinic = COALESCE(${body.clinic ?? null}, clinic),
        specialty = CASE WHEN ${set(body.specialty)} THEN ${body.specialty ?? null} ELSE specialty END,
        phone = COALESCE(${body.phone ?? null}, phone),
        whatsapp = CASE WHEN ${set(body.whatsapp)} THEN ${body.whatsapp ?? null} ELSE whatsapp END,
        location = CASE WHEN ${set(body.location)}
          THEN ST_SetSRID(ST_MakePoint(${body.location?.lng ?? 0}, ${body.location?.lat ?? 0}), 4326)::geography
          ELSE location END,
        coverage_km = COALESCE(${body.coverageKm ?? null}, coverage_km),
        languages = CASE WHEN ${set(body.languages)} THEN ${`{${(body.languages ?? []).join(',')}}`}::"Language"[] ELSE languages END,
        rating = CASE WHEN ${set(body.rating)} THEN ${body.rating ?? null}::numeric ELSE rating END,
        response_min = CASE WHEN ${set(body.responseMin)} THEN ${body.responseMin ?? null}::int ELSE response_min END,
        night_duty = COALESCE(${body.nightDuty ?? null}, night_duty),
        is_partner = COALESCE(${body.isPartner ?? null}, is_partner),
        fee_fcfa = CASE WHEN ${set(body.feeFcfa)} THEN ${body.feeFcfa ?? null}::int ELSE fee_fcfa END,
        updated_at = now()
      WHERE id = ${id}::uuid`;
    if (body.schedules) await this.setSchedules(id, body.schedules);
    const action = body.isPartner === false && cur.is_partner ? 'vet.deactivated' : body.isPartner && !cur.is_partner ? 'vet.activated' : 'vet.updated';
    await this.audit(user, action, id, { fields: Object.keys(body) });
    return this.get(id);
  }

  /**
   * L'éleveur appelle, écrit (WhatsApp) ou cherche la route d'un vétérinaire.
   * Avec « envoyer la fiche », le vétérinaire reçoit par SMS l'essentiel sur la bête (B7).
   */
  async contact(
    user: AuthUser,
    vetId: string,
    body: { channel: 'call' | 'whatsapp' | 'directions'; animalId?: string; farmId?: string; share: boolean },
  ) {
    const [vet] = await this.rows({ id: vetId, partnersOnly: true });
    if (!vet) throw NOT_FOUND();
    let animal: Awaited<ReturnType<typeof this.animalForShare>> | null = null;
    if (body.animalId) {
      animal = await this.animalForShare(body.animalId);
      if (!animal || !(await this.access.canAccessFarm(user, animal.farmId))) {
        throw new NotFoundException({ message: 'Bête introuvable.', code: 'animal_not_found' });
      }
    }
    const farmId = animal?.farmId ?? body.farmId ?? null;
    if (farmId && !(await this.access.canAccessFarm(user, farmId))) {
      throw new NotFoundException({ message: 'Exploitation introuvable.', code: 'farm_not_found' });
    }
    // La fiche part par SMS sur un mobile du vétérinaire (le fixe d'un cabinet ne reçoit pas de SMS).
    const smsTo = isSenegalMobile(vet.phone) ? vet.phone : vet.whatsapp && isSenegalMobile(vet.whatsapp) ? vet.whatsapp : null;
    const share = body.share && !!animal && !!smsTo && body.channel !== 'directions';
    let text: string | null = null;
    if (share && animal) {
      const months = ageInMonths(animal.birthDate, new Date());
      text = vetShareText({
        animalName: animal.name,
        species: SPECIES[animal.species] ?? animal.species,
        breed: animal.breed,
        ageText: months === null ? null : months < 24 ? `${months} mois` : `${Math.floor(months / 12)} ans`,
        problem: animal.topAlert ? (PROBLEM[animal.topAlert] ?? null) : null,
        tempC: animal.tempC,
        farmName: animal.farmName,
        breederName: animal.ownerName,
        breederPhone: animal.ownerPhone,
        farm: await this.farmPoint(animal.farmId),
      });
      try {
        await this.sms.send(smsTo!, text);
      } catch (e) {
        this.log.warn(`Fiche non envoyée : ${(e as Error).message}`);
        throw new ConflictException({ message: 'La fiche n’a pas pu être envoyée.', code: 'share_failed' });
      }
    }
    const alertId = animal?.topAlertId ?? null;
    await this.prisma.vetContact.create({
      data: { vetId, userId: user.id, farmId, animalId: animal?.id ?? null, alertId, channel: body.channel, shared: share },
    });
    // L'équipe voit dans l'alerte que l'éleveur a contacté un vétérinaire.
    if (alertId && body.channel !== 'directions') {
      await this.prisma.alertEvent.create({
        data: { alertId, kind: 'vet_contacted', actorId: user.id, note: `${vet.full_name}${share ? ' — fiche envoyée' : ''}` },
      });
    }
    return { shared: share, text };
  }

  // ───────────── outils ─────────────

  private async farmPoint(farmId: string): Promise<LatLng | null> {
    const center = await this.geo.farmCenter(farmId);
    if (center) return center;
    const pasture = (await this.geo.zones([farmId])).find((z) => z.kind === 'allowed' && z.active);
    return pasture?.center ?? null;
  }

  private async animalForShare(id: string) {
    const a = await this.prisma.animal.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        species: true,
        breed: true,
        birthDate: true,
        farmId: true,
        farm: { select: { name: true, owner: { select: { fullName: true, phone: true } } } },
        alerts: {
          where: { status: { in: [...OPEN_ALERT_STATUSES] } },
          select: { id: true, type: true, severity: true },
        },
      },
    });
    if (!a) return null;
    const top = [...a.alerts].sort((x, y) => compareSeverity(x.severity, y.severity))[0] ?? null;
    const [t] = await this.prisma.$queryRaw<{ temp_c: number | null }[]>`
      SELECT tm.temp_c FROM telemetry tm
      JOIN device_assignments da ON da.device_id = tm.device_id AND da.animal_id = ${id}::uuid
        AND tm.ts >= da.started_at AND (da.ended_at IS NULL OR tm.ts < da.ended_at)
      WHERE tm.temp_c IS NOT NULL AND tm.ts > now() - interval '24 hours'
      ORDER BY tm.ts DESC LIMIT 1`;
    return {
      id: a.id,
      name: a.name,
      species: a.species,
      breed: a.breed,
      birthDate: a.birthDate,
      farmId: a.farmId,
      farmName: a.farm.name,
      ownerName: a.farm.owner.fullName,
      ownerPhone: a.farm.owner.phone,
      topAlert: (top?.type ?? null) as AlertType | null,
      topAlertId: top?.id ?? null,
      tempC: t?.temp_c == null ? null : Math.round(Number(t.temp_c) * 10) / 10,
    };
  }

  private async setSchedules(vetId: string, slots: VetSlot[]) {
    await this.prisma.$transaction([
      this.prisma.vetSchedule.deleteMany({ where: { vetId } }),
      this.prisma.vetSchedule.createMany({ data: slots.map((s) => ({ vetId, ...s })) }),
    ]);
  }

  private audit(user: AuthUser, action: string, id: string, data: Prisma.InputJsonValue) {
    return this.prisma.auditLog.create({ data: { actorId: user.id, action, entity: 'vet', entityId: id, data } });
  }
}
