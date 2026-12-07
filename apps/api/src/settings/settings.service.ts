import { BadRequestException, Injectable } from '@nestjs/common';
import {
  DEFAULT_SETTINGS,
  SETTING_KEYS,
  settingsErrors,
  sortReminderDays,
  type SettingKey,
  type Settings,
} from '@xellou/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/types.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Relecture au plus toutes les 30 s (plusieurs instances de l'API se mettent à jour d'elles‑mêmes). */
const TTL_MS = 30_000;

/**
 * Paramètres réglables (A10) : seuils de santé, batterie, délais d'impayés et rappels.
 * Lecture mise en cache, écriture bornée et auditée. Valeurs absentes = cahier des charges.
 */
@Injectable()
export class SettingsService {
  private cache: { at: number; value: Settings } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async get(): Promise<Settings> {
    if (this.cache && Date.now() - this.cache.at < TTL_MS) return this.cache.value;
    const rows = await this.prisma.setting.findMany({ select: { key: true, value: true } });
    const value = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
    for (const r of rows) if ((SETTING_KEYS as string[]).includes(r.key)) value[r.key] = r.value;
    // Une valeur stockée invalide (modifiée hors de l'application) ne casse jamais les règles.
    const settings = settingsErrors(value as Settings).length ? DEFAULT_SETTINGS : (value as Settings);
    this.cache = { at: Date.now(), value: settings };
    return settings;
  }

  /** Réglages + valeurs par défaut + date et auteur du dernier changement de chaque réglage. */
  async describe() {
    const [values, rows] = await Promise.all([
      this.get(),
      this.prisma.setting.findMany({
        select: { key: true, updatedAt: true, user: { select: { fullName: true } } },
      }),
    ]);
    return {
      values,
      defaults: DEFAULT_SETTINGS,
      changed: Object.fromEntries(rows.map((r) => [r.key, { at: r.updatedAt, by: r.user?.fullName ?? null }])),
    };
  }

  async update(actor: AuthUser, patch: Partial<Settings>) {
    const current = await this.get();
    const next = { ...current, ...patch } as Settings;
    if (patch.reminderDaysLeft) next.reminderDaysLeft = sortReminderDays(patch.reminderDaysLeft);
    const errors = settingsErrors(next);
    if (errors.length) {
      throw new BadRequestException({ message: 'Certaines valeurs ne sont pas valides.', code: 'validation_failed', errors });
    }
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of Object.keys(patch) as SettingKey[]) {
      if (JSON.stringify(current[k]) !== JSON.stringify(next[k])) changes[k] = { from: current[k], to: next[k] };
    }
    const keys = Object.keys(changes) as SettingKey[];
    if (keys.length) {
      await this.prisma.$transaction([
        ...keys.map((k) => {
          const isDefault = JSON.stringify(next[k]) === JSON.stringify(DEFAULT_SETTINGS[k]);
          // Revenir à la valeur du cahier des charges = supprimer la ligne (rien de figé en base).
          return isDefault
            ? this.prisma.setting.deleteMany({ where: { key: k } })
            : this.prisma.setting.upsert({
                where: { key: k },
                create: { key: k, value: next[k] as Prisma.InputJsonValue, updatedBy: actor.id },
                update: { value: next[k] as Prisma.InputJsonValue, updatedBy: actor.id },
              });
        }),
        this.prisma.auditLog.create({
          data: { actorId: actor.id, action: 'settings.updated', entity: 'settings', data: changes as Prisma.InputJsonValue },
        }),
      ]);
    }
    this.cache = null;
    return this.describe();
  }
}
