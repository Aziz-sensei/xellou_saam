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
    badge: 'bg-[#d98512]',
  },
  alert: { icon: Siren, pill: 'bg-alert-soft text-alert', ring: 'ring-alert', badge: 'bg-alert' },
  off: {
    icon: WifiOff,
    pill: 'bg-off-soft text-off',
    ring: 'ring-[#a9b0ac]',
    badge: 'bg-[#8c948f]',
  },
};

export function StatusPill({ status, label }: { status: AnimalStatus; label?: string }) {
  const { t } = useTranslation();
  const { icon: Icon, pill } = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full py-1.5 pr-3.5 pl-2.5 text-base font-bold ${pill}`}
    >
      <Icon className="size-5" aria-hidden />
      {label ?? t(`status.${status}`)}
    </span>
  );
}

/** Passeport marqué VOLÉ (RG-12) : toujours en rouge, avec un cadenas. */
export function StolenPill({ sex }: { sex: 'male' | 'female' }) {
  const { t } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-alert py-1.5 pr-3.5 pl-2.5 text-base font-bold text-white uppercase">
      <ShieldAlert className="size-5" aria-hidden />
      {t('life.stolen', { context: sex })}
    </span>
  );
}

/** État d'une bête, avec les cas « volée » et « sans collier ». */
export function AnimalStatePill({
  animal,
}: {
  animal: { status: AnimalStatus; lifeStatus: string; sex: 'male' | 'female'; collar: unknown };
}) {
  const { t } = useTranslation();
  if (animal.lifeStatus === 'stolen') return <StolenPill sex={animal.sex} />;
  return (
    <StatusPill
      status={animal.status}
      label={!animal.collar && animal.status === 'off' ? t('status.noCollar') : undefined}
    />
  );
}
