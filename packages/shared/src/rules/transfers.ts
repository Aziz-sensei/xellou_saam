/**
 * Passeport et changement de propriétaire (RG‑13, lot 11 — décisions du 07/12/2026, docs/06 « Ajouts du lot 11 »).
 * Le vendeur lance la vente vers le numéro de l'acheteur ; l'acheteur accepte et paie des frais fixes
 * (Wave / Orange Money) ; le passeport change de propriétaire au paiement. Le prix de la bête se règle
 * hors plateforme. Le collier part avec la bête.
 */
import { formatDate, formatFcfa } from '../format.js';

export const TRANSFER_RULES = {
  /** Frais de transfert par défaut (réglables dans Paramètres, réglage transferFeeFcfa). */
  defaultFeeFcfa: 500,
  /** [PROPOSÉ] Une vente non payée par l'acheteur expire au bout de 7 jours. */
  expiresAfterDays: 7,
} as const;

export const TRANSFER_STATUSES = ['pending', 'completed', 'cancelled', 'declined', 'expired'] as const;
export type TransferStatus = (typeof TRANSFER_STATUSES)[number];

/** Code du passeport lisible par téléphone : « 3F9A C21B 7D04 ». */
export function formatPassportCode(code: string): string {
  return code.replace(/[^0-9A-Za-z]/g, '').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

/** Normalise un code saisi ou lu (espaces, minuscules) ; null si le format est impossible. */
export function normalizePassportCode(input: string): string | null {
  const c = input.replace(/[\s-]/g, '').toUpperCase();
  return /^[0-9A-F]{12}$/.test(c) ? c : null;
}

/** Initiales seules sur la page publique : « Moussa Diop » → « M. D. » (pas de donnée personnelle). */
export function ownerInitials(fullName: string): string {
  return fullName
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `${w[0]!.toUpperCase()}.`)
    .join(' ');
}

// SMS (en français : les traductions Wolof, Pulaar, Sérère viendront de locuteurs natifs).
export function transferOfferSmsText(animalName: string, sellerName: string, feeFcfa: number, link: string): string {
  return `Xellou Sam : ${sellerName} vous vend la bête « ${animalName} ». Pour la recevoir, acceptez et payez ${formatFcfa(feeFcfa)} de frais : ${link}`;
}

export function transferDoneSmsText(animalName: string, role: 'seller' | 'buyer', at: Date): string {
  return role === 'buyer'
    ? `Xellou Sam : la bête « ${animalName} » est à vous depuis le ${formatDate(at)}. Son collier la suit.`
    : `Xellou Sam : la bête « ${animalName} » a changé de propriétaire le ${formatDate(at)}. Elle n’est plus dans votre troupeau.`;
}
