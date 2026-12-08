import type { Sex, Species } from '@xellou/shared';
import type { Provider } from './billing';

export type TransferStatus = 'pending' | 'completed' | 'cancelled' | 'declined' | 'expired';

/** Une vente de bête (RG‑13), vue par le vendeur, l'acheteur ou l'équipe. */
export interface Transfer {
  id: string;
  role: 'buyer' | 'seller' | 'staff';
  status: TransferStatus;
  feeFcfa: number;
  at: string;
  expiresAt: string | null;
  completedAt: string | null;
  closedAt: string | null;
  toFarmId: string | null;
  animal: { id: string; name: string; species: Species; breed: string; sex: Sex; birthDate: string | null };
  seller: { fullName: string; region: string | null };
  buyer: { fullName: string; phone: string | null };
}

export interface TransferView extends Transfer {
  buyerFarms: { id: string; name: string }[];
  pendingPayment: boolean;
  sandbox: boolean;
}

export interface MyTransfers {
  incoming: Transfer[];
  history: Transfer[];
}

/** Vente en cours, vue dans le passeport par le vendeur. */
export interface PendingTransfer {
  id: string;
  feeFcfa: number;
  at: string;
  expiresAt: string | null;
  buyerName: string;
  buyerPhone: string | null;
}

/** Vérification publique d'un passeport (aucune donnée personnelle). */
export interface PassportCheck {
  code: string;
  authentic: true;
  name: string;
  species: Species;
  breed: string;
  sex: Sex;
  birthYear: number | null;
  lifeStatus: 'active' | 'stolen' | 'sold' | 'dead';
  region: string;
  ownerInitials: string;
  ownerSince: string;
  collar: boolean;
}

export type { Provider };

/** Nom du fichier PDF proposé au téléchargement. */
export const passportFile = (name: string) =>
  `passeport-${name.normalize('NFD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'bete'}.pdf`;
