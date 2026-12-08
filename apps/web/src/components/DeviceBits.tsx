import { useTranslation } from 'react-i18next';
import {
  Battery,
  BatteryLow,
  Box,
  CircleCheck,
  Signal,
  SignalLow,
  SignalMedium,
  SignalZero,
  Trash2,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { signalLevel, type DeviceIssue } from '@xellou/shared';
import { useSettings } from '../lib/settings';
import { Pill } from './AdminUi';
import type { Device } from '../lib/fleet';

const STATE_META: Record<Device['state'], { icon: LucideIcon; tone: 'ok' | 'off' | 'watch' | 'info' }> = {
  active: { icon: CircleCheck, tone: 'ok' },
  stock: { icon: Box, tone: 'info' },
  maintenance: { icon: Wrench, tone: 'watch' },
  retired: { icon: Trash2, tone: 'off' },
};

/** État du collier dans le parc : icône + mot + couleur. */
export function DeviceStateMini({ device, quiet = false }: { device: Pick<Device, 'state'>; quiet?: boolean }) {
  const { t } = useTranslation();
  const { icon: Icon, tone } = STATE_META[device.state];
  // Dans une liste, l'état normal (en service) n'a pas besoin d'étiquette : seules les exceptions en ont une.
  if (quiet && device.state === 'active') return null;
  return (
    <Pill tone={tone}>
      <Icon className="size-3.5" aria-hidden />
      {t(`adm.collars.state.${device.state}`)}
    </Pill>
  );
}

const SEVERE: DeviceIssue[] = ['strap_cut', 'clasp_forced'];

export function IssuePills({ issues }: { issues: DeviceIssue[] }) {
  const { t } = useTranslation();
  return (
    <>
      {issues.map((i) => (
        <Pill key={i} tone={SEVERE.includes(i) ? 'alert' : i === 'sim_suspended' ? 'off' : 'watch'}>
          {t(`deviceIssue.${i}`)}
        </Pill>
      ))}
    </>
  );
}

export function BatteryText({ pct }: { pct: number | null }) {
  const { lowBatteryPct } = useSettings();
  if (pct === null) return <span className="text-muted">—</span>;
  const low = pct < lowBatteryPct;
  const Icon = low ? BatteryLow : Battery;
  return (
    <span className={`inline-flex items-center gap-1.5 font-bold tabular-nums ${low ? 'text-alert' : ''}`}>
      <Icon className="size-4" aria-hidden />
      {pct} %
    </span>
  );
}

const SIGNAL_ICON = { good: Signal, fair: SignalMedium, poor: SignalLow, none: SignalZero } as const;

export function SignalText({ rssi }: { rssi: number | null }) {
  const { t } = useTranslation();
  const level = signalLevel(rssi);
  const Icon = SIGNAL_ICON[level];
  return (
    <span
      className={`inline-flex items-center gap-1.5 tabular-nums ${level === 'poor' ? 'text-watch' : ''}`}
      title={rssi !== null ? `${rssi} dBm` : undefined}
    >
      <Icon className="size-4" aria-hidden />
      <b>{t(`adm.collars.signal.${level}`)}</b>
      {rssi !== null && <span className="text-sm text-muted">{rssi} dBm</span>}
    </span>
  );
}
