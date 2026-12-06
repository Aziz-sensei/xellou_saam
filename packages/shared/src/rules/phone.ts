/**
 * Numéros de téléphone sénégalais (identifiant de connexion des éleveurs).
 * Plan de numérotation : 9 chiffres ; mobiles 70, 71, 75, 76, 77, 78 ; fixes 33.
 * Accepte les saisies courantes : « 77 000 00 01 », « 770000001 », « +221 77… », « 00221 77… ».
 */
const MOBILE_PREFIXES = ['70', '71', '75', '76', '77', '78'];

/** Retourne le numéro au format international E.164 (+221XXXXXXXXX) ou null s'il est invalide. */
export function normalizeSenegalPhone(input: string): string | null {
  let digits = input.replace(/[\s.\-()]/g, '');
  if (digits.startsWith('+221')) digits = digits.slice(4);
  else if (digits.startsWith('00221')) digits = digits.slice(5);
  else if (digits.startsWith('221') && digits.length === 12) digits = digits.slice(3);
  if (!/^\d{9}$/.test(digits)) return null;
  const prefix = digits.slice(0, 2);
  if (!MOBILE_PREFIXES.includes(prefix) && prefix !== '33') return null;
  return `+221${digits}`;
}

/** Les éleveurs reçoivent des SMS : seuls les mobiles sont acceptés pour la connexion. */
export function isSenegalMobile(e164: string): boolean {
  return /^\+221\d{9}$/.test(e164) && MOBILE_PREFIXES.includes(e164.slice(4, 6));
}

/** +221770000001 → « 77 000 00 01 » (lecture facile, groupes de 2-3 chiffres). */
export function formatSenegalPhone(e164: string): string {
  const d = e164.replace(/^\+221/, '');
  if (!/^\d{9}$/.test(d)) return e164;
  return `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 7)} ${d.slice(7, 9)}`;
}

/** Masque un numéro pour l'affichage (« 77 ••• •• 01 »). */
export function maskSenegalPhone(e164: string): string {
  const f = formatSenegalPhone(e164);
  return f.length === 12 ? `${f.slice(0, 2)} ••• •• ${f.slice(10)}` : f;
}
