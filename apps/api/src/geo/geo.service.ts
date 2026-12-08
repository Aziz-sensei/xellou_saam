import { BadRequestException, Injectable } from '@nestjs/common';
import {
  type LatLng,
  type Place,
  placeOf,
  type ZoneGeometry,
  type ZoneKind,
  type ZoneShape,
} from '@xellou/shared';
import { PrismaService } from '../prisma/prisma.service.js';

export interface ZoneOut extends ZoneGeometry {
  id: string;
  farmId: string;
  name: string;
  kind: ZoneKind;
  shape: ZoneShape;
  active: boolean;
  createdAt: Date;
}

export interface ZoneShapeInput {
  shape: ZoneShape;
  center?: LatLng | null;
  radiusM?: number | null;
  ring?: LatLng[] | null;
}

interface ZoneRow {
  id: string;
  farm_id: string;
  name: string;
  kind: ZoneKind;
  shape: ZoneShape;
  radius_m: number | null;
  active: boolean;
  created_at: Date;
  geojson: string;
  c_lat: number;
  c_lng: number;
}

export interface Position {
  ts: Date;
  lat: number;
  lng: number;
}

/** Nombre garanti fini avant d'entrer dans une requête SQL (défense en profondeur, en plus de zod). */
function f(v: number | null | undefined): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new BadRequestException({ message: 'Coordonnées invalides.', code: 'zone_invalid' });
  }
  return v;
}

/** Géographie (M6) : pâturages stockés dans PostGIS, positions lues dans la télémétrie. */
@Injectable()
export class GeoService {
  constructor(private readonly prisma: PrismaService) {}

  async zones(farmIds: string[]): Promise<ZoneOut[]> {
    if (!farmIds.length) return [];
    const rows = await this.prisma.$queryRaw<ZoneRow[]>`
      SELECT id, farm_id, name, kind::text AS kind, shape::text AS shape, radius_m, active, created_at,
             ST_AsGeoJSON(geom::geometry, 7) AS geojson,
             ST_Y(ST_Centroid(geom::geometry)) AS c_lat, ST_X(ST_Centroid(geom::geometry)) AS c_lng
      FROM zones WHERE farm_id = ANY(${farmIds}::uuid[])
      ORDER BY kind, created_at`;
    return rows.map((r) => {
      const g = JSON.parse(r.geojson) as { type: string; coordinates: number[][][] };
      const outer = g.type === 'Polygon' ? (g.coordinates[0] ?? []) : [];
      // GeoJSON répète le premier sommet à la fin : on le retire.
      const ring = outer.slice(0, -1).map(([lng, lat]) => ({ lat: lat!, lng: lng! }));
      return {
        id: r.id,
        farmId: r.farm_id,
        name: r.name,
        kind: r.kind,
        shape: r.shape,
        active: r.active,
        createdAt: r.created_at,
        radiusM: r.radius_m,
        center: { lat: r.c_lat, lng: r.c_lng },
        ring: r.shape === 'polygon' ? ring : null,
      };
    });
  }

  async zone(id: string): Promise<ZoneOut | null> {
    const row = await this.prisma.zone.findUnique({ where: { id }, select: { farmId: true } });
    if (!row) return null;
    return (await this.zones([row.farmId])).find((z) => z.id === id) ?? null;
  }

  /** Géométrie PostGIS (geography) d'une zone, contrôlée avant écriture. */
  private async geomSql(input: ZoneShapeInput): Promise<string> {
    if (input.shape === 'circle') {
      const c = input.center;
      return `ST_Buffer(ST_SetSRID(ST_MakePoint(${f(c?.lng)}, ${f(c?.lat)}), 4326)::geography, ${f(input.radiusM)}, 32)`;
    }
    const ring = input.ring ?? [];
    if (ring.length < 3) {
      throw new BadRequestException({ message: 'Il faut au moins 3 points.', code: 'zone_invalid' });
    }
    const pts = [...ring, ring[0]!].map((p) => `${f(p.lng)} ${f(p.lat)}`).join(', ');
    const wkt = `POLYGON((${pts}))`;
    const [check] = await this.prisma.$queryRaw<{ valid: boolean; area: number }[]>`
      SELECT ST_IsValid(ST_GeomFromText(${wkt}, 4326)) AS valid,
             ST_Area(ST_GeomFromText(${wkt}, 4326)::geography) AS area`;
    if (!check?.valid || check.area < 100) {
      throw new BadRequestException({
        message: 'Le contour du pâturage se croise ou est trop petit. Redessinez-le.',
        code: 'zone_invalid',
      });
    }
    return `ST_GeomFromText('${wkt}', 4326)::geography`;
  }

  async createZone(farmId: string, input: ZoneShapeInput & { name: string; kind: ZoneKind }) {
    const geom = await this.geomSql(input);
    const [row] = await this.prisma.$queryRawUnsafe<{ id: string }[]>(
      `INSERT INTO zones (id, farm_id, name, kind, shape, radius_m, geom)
       VALUES (gen_random_uuid(), $1::uuid, $2, $3::"ZoneKind", $4::"ZoneShape", $5, ${geom})
       RETURNING id`,
      farmId,
      input.name,
      input.kind,
      input.shape,
      input.shape === 'circle' ? Math.round(input.radiusM!) : null,
    );
    return row!.id;
  }

  async updateZone(
    id: string,
    input: Partial<ZoneShapeInput> & { name?: string; kind?: ZoneKind; active?: boolean },
  ) {
    if (input.shape) {
      const geom = await this.geomSql(input as ZoneShapeInput);
      await this.prisma.$executeRawUnsafe(
        `UPDATE zones SET shape = $2::"ZoneShape", radius_m = $3, geom = ${geom} WHERE id = $1::uuid`,
        id,
        input.shape,
        input.shape === 'circle' ? Math.round(input.radiusM!) : null,
      );
    }
    if (input.name !== undefined || input.kind !== undefined || input.active !== undefined) {
      await this.prisma.zone.update({
        where: { id },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.kind !== undefined ? { kind: input.kind } : {}),
          ...(input.active !== undefined ? { active: input.active } : {}),
        },
      });
    }
  }

  async farmCenter(farmId: string): Promise<LatLng | null> {
    const [r] = await this.prisma.$queryRaw<{ lat: number | null; lng: number | null }[]>`
      SELECT ST_Y(location::geometry) AS lat, ST_X(location::geometry) AS lng FROM farms WHERE id = ${farmId}::uuid`;
    return r?.lat != null && r.lng != null ? { lat: r.lat, lng: r.lng } : null;
  }

  async setFarmCenter(farmId: string, p: LatLng) {
    await this.prisma.$executeRaw`
      UPDATE farms SET location = ST_SetSRID(ST_MakePoint(${p.lng}, ${p.lat}), 4326)::geography
      WHERE id = ${farmId}::uuid`;
  }

  /** Dernière position connue de chaque bête (7 derniers jours). */
  async lastPositions(animalIds: string[]): Promise<Map<string, Position>> {
    if (!animalIds.length) return new Map();
    const rows = await this.prisma.$queryRaw<(Position & { animal_id: string })[]>`
      SELECT DISTINCT ON (animal_id) animal_id, ts, lat, lng
      FROM telemetry
      WHERE animal_id = ANY(${animalIds}::uuid[]) AND lat IS NOT NULL
        AND ts > now() - INTERVAL '7 days'
      ORDER BY animal_id, ts DESC`;
    return new Map(rows.map((r) => [r.animal_id, { ts: r.ts, lat: r.lat, lng: r.lng }]));
  }

  /** Trajet regroupé par tranches de 10 min (dernière position de chaque tranche). */
  async track(animalId: string, hours: number, since: Date | null = null): Promise<Position[]> {
    // Après une vente (RG‑13), l'acheteur ne voit pas les trajets faits chez l'ancien propriétaire.
    const floor = since ?? new Date(0);
    return this.prisma.$queryRaw<Position[]>`
      SELECT time_bucket(INTERVAL '10 minutes', ts) AS ts,
             last(lat, ts)::float8 AS lat, last(lng, ts)::float8 AS lng
      FROM telemetry
      WHERE animal_id = ${animalId}::uuid AND lat IS NOT NULL
        AND ts > now() - make_interval(hours => ${hours}::int) AND ts >= ${floor}
      GROUP BY 1 ORDER BY 1`;
  }

  /** Dernières positions d'une bête, de la plus récente à la plus ancienne. */
  async recentPositions(animalId: string, n: number): Promise<Position[]> {
    return this.prisma.$queryRaw<Position[]>`
      SELECT ts, lat, lng FROM telemetry
      WHERE animal_id = ${animalId}::uuid AND lat IS NOT NULL
      ORDER BY ts DESC LIMIT ${n}`;
  }

  place(p: LatLng | null | undefined, zones: ZoneGeometry[]): Place | null {
    return p ? placeOf(p, zones) : null;
  }
}
