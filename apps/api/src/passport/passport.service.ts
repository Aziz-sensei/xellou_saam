import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  formatDate,
  formatPassportCode,
  normalizePassportCode,
  ownerInitials,
  type HealthRecordType,
  type LifeStatus,
  type Sex,
  type Species,
} from '@xellou/shared';
import QRCode from 'qrcode';
import type { Env } from '../config/env.js';
import type { AuthUser } from '../auth/types.js';
import { AccessService } from '../access/access.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService } from '../storage/storage.service.js';
import { A4, hex, PdfDoc, wrap, type Rgb } from './pdf.js';

const NOT_FOUND = () => new NotFoundException({ message: 'Bête introuvable.', code: 'animal_not_found' });
const PASSPORT_NOT_FOUND = () =>
  new NotFoundException({ message: 'Aucun passeport Xellou Sam ne porte ce code.', code: 'passport_not_found' });

// Mots du passeport (français : les traductions viendront de locuteurs natifs).
const SPECIES_FR: Record<Species, string> = { bovin: 'Vache', ovin: 'Mouton', caprin: 'Chèvre' };
const SEX_FR: Record<Sex, string> = { female: 'Femelle', male: 'Mâle' };
const HEALTH_FR: Record<HealthRecordType, string> = {
  vaccine: 'Vaccin',
  deworming: 'Vermifuge',
  treatment: 'Soin',
  weighing: 'Pesée',
  exam: 'Visite',
};
function lifeFr(s: LifeStatus, sex: Sex) {
  const f = sex === 'female';
  return { active: 'En règle', stolen: f ? 'VOLÉE' : 'VOLÉ', sold: f ? 'Vendue' : 'Vendu', dead: f ? 'Morte' : 'Mort' }[s];
}

// Couleurs « Sahel Premium » (apps/web/src/styles.css).
const C = {
  forest: hex('#0e3b2e'),
  emerald: hex('#1c7c54'),
  gold: hex('#c2913a'),
  goldSoft: hex('#f7efdf'),
  ink: hex('#13201a'),
  muted: hex('#6b7570'),
  line: hex('#e3e2db'),
  sage: hex('#e5eee7'),
  alert: hex('#b42318'),
  alertSoft: hex('#fde8e6'),
  off: hex('#6b7570'),
  offSoft: hex('#eeefec'),
  white: [1, 1, 1] as Rgb,
};

/**
 * Passeport de la bête (lot 11) : document PDF généré par le serveur, avec un code QR qui mène à la page
 * publique de vérification (authentique ? volée ?), et cette vérification publique, sans donnée personnelle.
 */
@Injectable()
export class PassportService {
  private readonly webUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly storage: StorageService,
    config: ConfigService<Env, true>,
  ) {
    this.webUrl = config.get('PUBLIC_WEB_URL', { infer: true }).replace(/\/$/, '');
  }

  verifyUrl(code: string) {
    return `${this.webUrl}/verifier/${code}`;
  }

  // ───────────── vérification publique ─────────────

  /** Ce que tout le monde peut savoir d'un passeport : rien qui identifie le propriétaire. */
  async verify(input: string) {
    const code = normalizePassportCode(input);
    if (!code) throw PASSPORT_NOT_FOUND();
    const a = await this.prisma.animal.findUnique({
      where: { passportCode: code },
      select: {
        name: true,
        species: true,
        breed: true,
        sex: true,
        birthDate: true,
        lifeStatus: true,
        createdAt: true,
        farm: { select: { region: true, owner: { select: { fullName: true } } } },
        transfers: {
          where: { status: 'completed' },
          orderBy: { completedAt: 'desc' },
          take: 1,
          select: { completedAt: true, at: true },
        },
        assignments: { where: { endedAt: null }, take: 1, select: { id: true } },
      },
    });
    if (!a) throw PASSPORT_NOT_FOUND();
    const last = a.transfers[0];
    return {
      code,
      authentic: true,
      name: a.name,
      species: a.species,
      breed: a.breed,
      sex: a.sex,
      birthYear: a.birthDate ? a.birthDate.getUTCFullYear() : null,
      lifeStatus: a.lifeStatus,
      region: a.farm.region,
      ownerInitials: ownerInitials(a.farm.owner.fullName),
      /** Depuis quand le propriétaire actuel l'a (dernier transfert, sinon inscription). */
      ownerSince: last ? (last.completedAt ?? last.at) : a.createdAt,
      collar: a.assignments.length > 0,
    };
  }

  // ───────────── PDF ─────────────

  async pdf(user: AuthUser, animalId: string, now = new Date()): Promise<{ filename: string; data: Buffer }> {
    const a = await this.prisma.animal.findUnique({
      where: { id: animalId },
      select: {
        id: true,
        passportCode: true,
        name: true,
        species: true,
        breed: true,
        sex: true,
        birthDate: true,
        rfid: true,
        weightKg: true,
        lifeStatus: true,
        photoUrl: true,
        farmId: true,
        farm: { select: { name: true, region: true, commune: true, owner: { select: { fullName: true } } } },
        sire: { select: { name: true } },
        dam: { select: { name: true } },
        assignments: { where: { endedAt: null }, take: 1, select: { device: { select: { serial: true } } } },
        healthRecords: {
          orderBy: [{ doneAt: { sort: 'desc', nulls: 'first' } }, { dueAt: 'asc' }],
          take: 40,
          select: { type: true, label: true, doneAt: true, dueAt: true },
        },
        transfers: {
          where: { status: 'completed' },
          orderBy: { completedAt: 'desc' },
          select: { at: true, completedAt: true, fromUser: { select: { fullName: true } }, toUser: { select: { fullName: true } } },
        },
      },
    });
    if (!a || !(await this.access.canAccessFarm(user, a.farmId))) throw NOT_FOUND();
    await this.prisma.auditLog.create({
      data: { actorId: user.id, action: 'animal.passport_exported', entity: 'animal', entityId: a.id },
    });

    const doc = new PdfDoc({ title: `Passeport de ${a.name}`, author: 'Xellou Sam' });
    const M = 40;
    const right = A4.width - M;
    const width = right - M;
    let y = A4.height;

    // Bandeau
    doc.rect(0, A4.height - 96, A4.width, 96, C.forest);
    doc.text(M, A4.height - 40, 'XELLOU SAM', { size: 11, bold: true, color: C.gold });
    doc.text(M, A4.height - 66, 'Passeport de la bête', { size: 22, bold: true, color: C.white });
    doc.text(M, A4.height - 84, `N° ${formatPassportCode(a.passportCode)}`, { size: 11, color: C.white });
    doc.text(right, A4.height - 40, `Émis le ${formatDate(now)}`, { size: 9, color: C.white, align: 'right' });
    y = A4.height - 96 - 24;

    // Photo + nom + statut
    const photoBox = { w: 130, h: 130 };
    let hasPhoto = false;
    if (a.photoUrl) {
      const file = await this.storage.read(a.photoUrl).catch(() => null);
      if (file && file.type === 'image/jpeg') {
        hasPhoto = doc.jpeg(file.data, right - photoBox.w, y - photoBox.h, photoBox.w, photoBox.h);
      }
    }
    if (!hasPhoto) {
      doc.rect(right - photoBox.w, y - photoBox.h, photoBox.w, photoBox.h, C.sage);
      doc.text(right - photoBox.w / 2, y - photoBox.h / 2 - 4, SPECIES_FR[a.species], { size: 14, bold: true, color: C.emerald, align: 'center' });
    }
    doc.text(M, y - 26, a.name, { size: 26, bold: true, color: C.ink });
    doc.text(M, y - 46, `${SPECIES_FR[a.species]} · ${a.breed} · ${SEX_FR[a.sex]}`, { size: 12, color: C.muted });
    const stolen = a.lifeStatus === 'stolen';
    const status = lifeFr(a.lifeStatus, a.sex);
    const tone = stolen ? { bg: C.alertSoft, fg: C.alert } : a.lifeStatus === 'active' ? { bg: C.sage, fg: C.emerald } : { bg: C.offSoft, fg: C.off };
    doc.rect(M, y - 84, stolen ? 210 : 140, 26, tone.bg);
    doc.text(M + 10, y - 75, stolen ? `${status} — signaler à la gendarmerie` : status, { size: 12, bold: true, color: tone.fg });
    y -= photoBox.h + 20;

    const ensure = (h: number) => {
      if (y - h < 70) {
        doc.addPage();
        y = A4.height - M;
      }
    };
    const section = (title: string) => {
      ensure(40);
      doc.text(M, y - 14, title.toUpperCase(), { size: 10, bold: true, color: C.gold });
      doc.line(M, y - 20, right, y - 20, C.line);
      y -= 34;
    };
    const row = (label: string, value: string) => {
      const lines = wrap(value, 11, width - 160);
      ensure(lines.length * 15 + 4);
      doc.text(M, y, label, { size: 10, color: C.muted });
      lines.forEach((l, i) => doc.text(M + 160, y - i * 15, l, { size: 11, color: C.ink }));
      y -= lines.length * 15 + 5;
    };

    section('Identité');
    row('Naissance', a.birthDate ? formatDate(a.birthDate) : 'Inconnue');
    row('Puce RFID', a.rfid ?? 'Pas de puce');
    if (a.weightKg !== null) row('Poids', `${Number(a.weightKg).toLocaleString('fr-FR')} kg`);
    row('Père', a.sire?.name ?? 'Inconnu');
    row('Mère', a.dam?.name ?? 'Inconnue');
    row('Collier', a.assignments[0] ? a.assignments[0].device.serial : 'Pas de collier');

    section('Propriétaire');
    row('Nom', a.farm.owner.fullName);
    row('Exploitation', a.farm.name);
    row('Lieu', [a.farm.commune, a.farm.region].filter(Boolean).join(', '));

    section('Carnet de santé');
    if (!a.healthRecords.length) row('', 'Aucun soin noté.');
    for (const h of a.healthRecords) {
      const when = h.doneAt ? `fait le ${formatDate(h.doneAt)}` : h.dueAt ? `à faire le ${formatDate(h.dueAt)}` : '';
      row(HEALTH_FR[h.type], `${h.label}${when ? ` — ${when}` : ''}`);
    }

    section('Changements de propriétaire');
    if (!a.transfers.length) row('', 'Aucun : premier propriétaire inscrit.');
    for (const t of a.transfers) {
      row(formatDate(t.completedAt ?? t.at), `de ${t.fromUser.fullName} à ${t.toUser.fullName}`);
    }

    // Vérification : code QR + adresse, en bas de la dernière page.
    const url = this.verifyUrl(a.passportCode);
    const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
    const size = qr.modules.size;
    const box = 96;
    const cell = box / size;
    ensure(box + 30); // assez de place au‑dessus du pied de page, sinon nouvelle page
    const qx = right - box;
    const qy = 90;
    const cells: { x: number; y: number }[] = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (qr.modules.get(r, c)) cells.push({ x: qx + c * cell, y: qy + box - (r + 1) * cell });
      }
    }
    doc.rect(qx - 6, qy - 6, box + 12, box + 12, C.white);
    doc.squares(cells, cell + 0.05, C.ink);
    const textX = M;
    doc.text(textX, qy + box - 14, 'Vérifier ce passeport', { size: 12, bold: true, color: C.forest });
    const hint = wrap(
      'Scannez le code avec un téléphone, ou ouvrez l’adresse ci‑dessous. La page dit si le passeport est authentique et si la bête est déclarée volée.',
      9.5,
      width - box - 30,
    );
    hint.forEach((l, i) => doc.text(textX, qy + box - 32 - i * 13, l, { size: 9.5, color: C.muted }));
    doc.text(textX, qy + box - 32 - hint.length * 13 - 6, url, { size: 9.5, bold: true, color: C.ink });

    doc.text(M, 36, `Document émis par Xellou Sam le ${formatDate(now)}. Seule la page de vérification fait foi.`, {
      size: 8,
      color: C.muted,
    });

    const safe = a.name.normalize('NFD').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'bete';
    return { filename: `passeport-${safe}-${a.passportCode}.pdf`, data: doc.toBuffer(now) };
  }
}
