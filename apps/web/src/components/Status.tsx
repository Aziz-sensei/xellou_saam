import type { AnimalStatus } from '@xellou/shared';
import {
  CircleAlert,
  CircleCheck,
  ShieldAlert,
  Siren,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Règle KISS n°2 : icône + mot + couleur, jamais la couleur seule. */
export const STATUS_META: Record<
  AnimalStatus,
  { icon: LucideIcon; pill: string; ring: string; badge: string }
> = {
  ok: { icon: CircleCheck, pill: 'bg-ok-soft text-ok', ring: 'ring-ok', badge: 'bg-ok' },
  watch: {
    icon: CircleAlert,
    pill: 'bg-watch-soft text-watch',
    ring: 'ring-watch-ring',
    badge: 'bg-watch-ring',
  },
  alert: { icon: Siren, pill: 'bg-alert-soft text-alert', ring: 'ring-alert', badge: 'bg-alert' },
  off: {
    icon: WifiOff,
    pill: 'bg-off-soft text-off',
    ring: 'ring-line',
    badge: 'bg-off',
  },
};

export type PillSize = 'md' | 'sm';

/** Gabarits communs : « md » dans les en-têtes, « sm » dans les listes et sous les vignettes. */
const PILL_SIZE: Record<PillSize, { box: string; icon: string }> = {
  md: { box: 'gap-1.5 py-1 pr-3 pl-2 text-base', icon: 'size-5' },
  sm: { box: 'gap-1 py-0.5 pr-2 pl-1.5 text-sm', icon: 'size-4' },
};

export function StatusPill({
  status,
  label,
  size = 'md',
}: {
  status: AnimalStatus;
  label?: string;
  size?: PillSize;
}) {
  const { t } = useTranslation();
  const { icon: Icon, pill } = STATUS_META[status];
  const z = PILL_SIZE[size];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md font-bold ring-1 ring-current/25 ring-inset ${z.box} ${pill}`}
    >
      <Icon className={`${z.icon} flex-none`} aria-hidden />
      {label ?? t(`status.${status}`)}
    </span>
  );
}

/** Passeport marqué VOLÉ (RG-12) : toujours en rouge, avec un cadenas. */
export function StolenPill({ sex, size = 'md' }: { sex: 'male' | 'female'; size?: PillSize }) {
  const { t } = useTranslation();
  const z = PILL_SIZE[size];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md bg-alert font-bold tracking-wide text-white uppercase ${z.box}`}
    >
      <ShieldAlert className={`${z.icon} flex-none`} aria-hidden />
      {t('life.stolen', { context: sex })}
    </span>
  );
}

/** État d'une bête, avec les cas « volée » et « sans collier ». */
export function AnimalStatePill({
  animal,
  size = 'md',
}: {
  animal: { status: AnimalStatus; lifeStatus: string; sex: 'male' | 'female'; collar: unknown };
  size?: PillSize;
}) {
  const { t } = useTranslation();
  if (animal.lifeStatus === 'stolen') return <StolenPill sex={animal.sex} size={size} />;
  return (
    <StatusPill
      size={size}
      status={animal.status}
      label={!animal.collar && animal.status === 'off' ? t('status.noCollar') : undefined}
    />
  );
}
