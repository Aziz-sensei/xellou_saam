/**
 * Rapports (écran A9, lot 9) : périodes, regroupement dans le temps et export CSV.
 * Heure de Dakar = UTC toute l'année (pas d'heure d'été), donc les découpages se font en UTC.
 */

export const REPORT_KINDS = ['finance', 'health', 'equipment'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** 30 jours (par jour), 3 mois (par semaine), 12 mois (par mois). */
export const REPORT_PERIODS = ['30d', '3m', '12m'] as const;
export type ReportPeriod = (typeof REPORT_PERIODS)[number];

export interface ReportBucket {
  /** Début de la tranche : `AAAA-MM-JJ` (jour, semaine) ou `AAAA-MM` (mois). */
  key: string;
  start: Date;
  end: Date;
}

const DAY = 86_400_000;
const midnight = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Tranches de temps de la période, de la plus ancienne à la plus récente ; la dernière contient `now`. */
export function reportBuckets(period: ReportPeriod, now: Date): ReportBucket[] {
  const out: ReportBucket[] = [];
  if (period === '12m') {
    for (let i = 11; i >= 0; i--) {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
      out.push({ key: start.toISOString().slice(0, 7), start, end });
    }
    return out;
  }
  const [count, size] = period === '30d' ? [30, 1] : [13, 7];
  const tomorrow = midnight(now).getTime() + DAY;
  for (let i = count; i >= 1; i--) {
    const start = new Date(tomorrow - i * size * DAY);
    out.push({ key: start.toISOString().slice(0, 10), start, end: new Date(start.getTime() + size * DAY) });
  }
  return out;
}

/** Début de la période (début de la première tranche). */
export const reportStart = (period: ReportPeriod, now: Date) => reportBuckets(period, now)[0]!.start;

/** Indice de la tranche qui contient `at`, ou -1 hors période. */
export function bucketIndex(buckets: readonly ReportBucket[], at: Date): number {
  const t = at.getTime();
  return buckets.findIndex((b) => t >= b.start.getTime() && t < b.end.getTime());
}

/** Médiane (null si vide). */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

export type CsvCell = string | number | boolean | Date | null | undefined;

/**
 * CSV lisible par Excel en français : BOM UTF‑8, séparateur « ; », fins de ligne CRLF,
 * dates ISO. Les cellules qui commencent par = + - @ sont préfixées d'une apostrophe
 * pour qu'un tableur ne les exécute jamais comme formules.
 */
export function toCsv(headers: readonly string[], rows: readonly (readonly CsvCell[])[]): string {
  const cell = (v: CsvCell): string => {
    if (v === null || v === undefined) return '';
    if (v instanceof Date) return v.toISOString();
    if (typeof v === 'number') return Number.isFinite(v) ? String(v).replace('.', ',') : '';
    if (typeof v === 'boolean') return v ? 'oui' : 'non';
    let s = v;
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers, ...rows].map((r) => r.map(cell).join(';'));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
