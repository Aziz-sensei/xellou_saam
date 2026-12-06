/** Formats locaux (docs/01 §8.4) : FCFA, jj/mm/aaaa, 24 h, fuseau Africa/Dakar. */
export const TIMEZONE = 'Africa/Dakar';

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/** 25200 → « 25 200 FCFA » (espaces insécables). */
export function formatFcfa(amount: number): string {
  return `${nf.format(amount)}\u00a0FCFA`.replace(/\u202f/g, '\u00a0');
}

export function formatDate(d: Date): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatTime(d: Date): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(d);
}
