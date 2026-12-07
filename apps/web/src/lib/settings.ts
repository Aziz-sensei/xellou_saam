import { useEffect, useState } from 'react';
import { DEFAULT_SETTINGS, type Settings } from '@xellou/shared';
import { api } from './api';

export interface SettingsResponse {
  values: Settings;
  defaults: Settings;
  changed: Partial<Record<keyof Settings, { at: string; by: string | null }>>;
}

/** Paramètres en vigueur, gardés 5 minutes (ils changent rarement). */
const TTL_MS = 5 * 60_000;
let cache: { at: number; value: Settings } | null = null;
let pending: Promise<Settings> | null = null;

export function rememberSettings(value: Settings) {
  cache = { at: Date.now(), value };
}

function load(): Promise<Settings> {
  pending ??= api<SettingsResponse>('/settings')
    .then((r) => {
      rememberSettings(r.values);
      return r.values;
    })
    // Hors ligne ou erreur : valeurs du cahier des charges, jamais d'écran bloqué.
    .catch(() => cache?.value ?? DEFAULT_SETTINGS)
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** Seuils et délais réglés par l'équipe (A10) ; valeurs du cahier des charges en attendant. */
export function useSettings(): Settings {
  const [value, setValue] = useState<Settings>(cache?.value ?? DEFAULT_SETTINGS);
  useEffect(() => {
    if (cache && Date.now() - cache.at < TTL_MS) return;
    let alive = true;
    void load().then((v) => alive && setValue(v));
    return () => {
      alive = false;
    };
  }, []);
  return value;
}

/** « J‑5 », « J0 », « J+3 » à partir des jours restants avant l'échéance. */
export const reminderLabel = (daysLeft: number) =>
  daysLeft > 0 ? `J‑${daysLeft}` : daysLeft === 0 ? 'J0' : `J+${-daysLeft}`;
