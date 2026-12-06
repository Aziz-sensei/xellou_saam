import type { AnimalStatus } from '@xellou/shared';
import { CircleAlert, CircleCheck, Siren, WifiOff, type LucideIcon } from 'lucide-react';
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
