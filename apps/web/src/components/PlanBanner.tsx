import { useTranslation } from 'react-i18next';
import { CalendarX, Gauge, PhoneOff, Wallet } from 'lucide-react';
import { daysRemaining, type SubscriptionState } from '@xellou/shared';
import { ButtonLink } from './Button';
import { planHeadline } from '../lib/billing';
import { useSettings } from '../lib/settings';

/**
 * Bandeau de l'accueil quand le paiement approche (J‑5) ou est en retard : une phrase, une icône,
 * une couleur, et un seul bouton « Payer ». Rien ne s'affiche quand tout est payé.
 */
export function PlanBanner({ state, paidUntil }: { state: string | null; paidUntil: string | null }) {
  const { t } = useTranslation();
  // Le bandeau apparaît avec le premier rappel (J‑5 par défaut, réglable par l'équipe).
  const firstReminder = Math.max(0, ...useSettings().reminderDaysLeft);
  if (!state || !paidUntil) return null;
  const daysLeft = daysRemaining(new Date(paidUntil), new Date());
  if (state === 'active' && daysLeft > firstReminder) return null;
  const s = state as SubscriptionState;
  const Icon = s === 'suspended' ? PhoneOff : s === 'degraded' ? Gauge : CalendarX;
  const red = s === 'suspended';
  return (
    <section
      className={`mb-5 flex flex-wrap items-center gap-4 rounded-[20px] border-2 bg-surface p-4 shadow-[var(--shadow-card)] ${
        red ? 'border-alert-line' : 'border-gold'
      }`}
    >
      <span
        className={`grid size-14 flex-none place-items-center rounded-2xl ${red ? 'bg-alert-soft text-alert' : 'bg-gold-soft text-[#8A6216]'}`}
      >
        <Icon className="size-8" aria-hidden />
      </span>
      <div className="min-w-[12rem] flex-1">
        <h2 className="text-xl font-bold">{planHeadline(t, { state: s, daysLeft })}</h2>
        <p className="m-0 text-ink-2">
          {s === 'suspended' ? t('pay.bannerSuspended') : s === 'degraded' ? t('pay.bannerDegraded') : t('pay.bannerSoon')}
        </p>
      </div>
      <ButtonLink to="/eleveur/payer" variant={red ? 'danger' : 'primary'} className="w-full sm:w-auto">
        <Wallet aria-hidden />
        {t('nav.pay')}
      </ButtonLink>
    </section>
  );
}
