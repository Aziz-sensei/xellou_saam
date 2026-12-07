import { Injectable } from '@nestjs/common';
import { TELEMETRY_RANGES, type TelemetryRange } from '@xellou/shared';
import { PrismaService } from '../prisma/prisma.service.js';
import { SettingsService } from '../settings/settings.service.js';

interface BucketRow {
  t: Date;
  temp_avg: number | null;
  temp_max: number | null;
  rumination: number | null;
  activity: number | null;
  n: number;
}

interface DayRow {
  day: Date;
  rumination: number | null;
  n: number;
  span_min: number | null;
}

/** Historique des mesures d'une bête, regroupé par intervalles (M5 : courbes). */
@Injectable()
export class TelemetryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  async series(animal: { id: string; ruminationBaselineMin: number | null }, range: TelemetryRange) {
    const { hours, bucketMin } = TELEMETRY_RANGES[range];
    const now = new Date();
    const from = new Date(now.getTime() - hours * 3600_000);

    const buckets = await this.prisma.$queryRaw<BucketRow[]>`
      SELECT time_bucket(make_interval(mins => ${bucketMin}::int), ts) AS t,
             avg(temp_c)::float8 AS temp_avg,
             max(temp_c)::float8 AS temp_max,
             sum(rumination_min)::float8 AS rumination,
             avg(activity)::float8 AS activity,
             count(*)::int AS n
      FROM telemetry
      WHERE animal_id = ${animal.id}::uuid AND ts >= ${from} AND ts <= ${now}
      GROUP BY 1
      ORDER BY 1`;

    // Rumination par jour (heure du Sénégal = UTC), ramenée à 24 h si la journée est incomplète.
    const days = await this.prisma.$queryRaw<DayRow[]>`
      SELECT time_bucket(INTERVAL '1 day', ts) AS day,
             sum(rumination_min)::float8 AS rumination,
             count(rumination_min)::int AS n,
             (extract(epoch FROM max(ts) - min(ts)) / 60)::float8 AS span_min
      FROM telemetry
      WHERE animal_id = ${animal.id}::uuid AND ts >= ${new Date(now.getTime() - 7 * 86_400_000)}
        AND rumination_min IS NOT NULL
      GROUP BY 1
      ORDER BY 1`;

    const s = await this.settings.get();
    const round = (v: number | null, d = 1) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);
    return {
      range,
      bucketMin,
      from,
      to: now,
      thresholds: {
        feverTempC: s.feverTempC,
        ruminationDropPct: s.ruminationDropPct,
        immobileActivityMax: s.immobileActivityMax,
      },
      ruminationBaselineMin: animal.ruminationBaselineMin,
      points: buckets.map((b) => ({
        t: b.t,
        tempC: round(b.temp_avg),
        tempMaxC: round(b.temp_max),
        ruminationMin: round(b.rumination, 0),
        activity: round(b.activity, 0),
        n: b.n,
      })),
      ruminationByDay: days.map((d) => {
        const span = d.span_min ?? 0;
        // Moins de 6 h de mesures dans la journée : on ne fait pas d'estimation.
        const estimated =
          d.rumination !== null && d.n >= 3 && span >= 360
            ? (d.rumination / d.n) * ((24 * 60) / (span / (d.n - 1)))
            : null;
        return {
          day: d.day,
          minutes: estimated === null ? null : Math.round(Math.min(estimated, 24 * 60)),
          partial: span < 23 * 60,
        };
      }),
    };
  }
}
