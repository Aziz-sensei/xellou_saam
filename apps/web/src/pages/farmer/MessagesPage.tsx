import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { BellOff, CalendarClock, ChevronRight, CircleCheck, Siren, TriangleAlert } from 'lucide-react';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { ListenButton } from '../../components/ListenButton';
import { LoadError, Skeleton } from '../../components/LoadState';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { useLiveReload } from '../../lib/realtime';
import { timeAgo } from '../../lib/fleet';
import { isOpen, liveAlertText, reminderText, type NotificationItem } from '../../lib/alerts';
import { useHerd } from '../../farmer/HerdContext';
import { formatFcfa } from '@xellou/shared';
import { longDate, planHeadline } from '../../lib/billing';

interface Inbox {
  unread: number;
  items: NotificationItem[];
}

/**
 * Mes messages (écran B9) : alertes et rappels de soins, les plus récents en haut.
 * Chaque message : une icône, une phrase, « il y a 4 min », écouter, et où aller.
 */
export function MessagesPage() {
  const { t } = useTranslation();
  const { reloadUnread } = useHerd();
  const { data, error, loading, reload } = useApi<Inbox>('/notifications?limit=50');
  useLiveReload(['notification', 'alert', 'reconnect'], reload);
  // Ouverts = lus. On garde l'affichage « nouveau » jusqu'au prochain passage.
  const [fresh, setFresh] = useState<Set<string> | null>(null);
  if (data && fresh === null) setFresh(new Set(data.items.filter((n) => !n.readAt).map((n) => n.id)));
  useEffect(() => {
    if (!data) return;
    if (data.unread > 0) {
      void api('/notifications/read', { method: 'POST', body: {} }).then(reloadUnread, () => undefined);
    }
  }, [data, reloadUnread]);

  if (loading && !data) {
    return (
      <FarmerPage title={t('messages.title')}>
        <Skeleton rows={4} />
      </FarmerPage>
    );
  }
  if (!data) {
    return (
      <FarmerPage title={t('messages.title')}>
        <LoadError error={error} onRetry={reload} />
      </FarmerPage>
    );
  }

  const rows = data.items.map((n) => {
    if (n.payload.kind === 'reminder') {
      const r = reminderText(t, n.payload);
      return { n, ...r, tone: 'info' as const, to: n.payload.animals[0] ? `/eleveur/betes/${n.payload.animals[0].id}` : null, done: false };
    }
    if (n.payload.kind === 'billing') {
      const b = n.payload;
      const amount = b.amountFcfa ? formatFcfa(b.amountFcfa) : '';
      const title =
        b.event === 'received'
          ? t('messages.billing.received', { amount })
          : b.event === 'reminder'
            ? planHeadline(t, { state: (b.daysLeft ?? 0) < 0 ? 'overdue' : 'active', daysLeft: b.daysLeft ?? 0 })
            : t(`messages.billing.${b.event}`);
      const detail =
        b.event === 'received'
          ? t('messages.billing.receivedDetail', { count: b.days ?? 30, date: b.paidUntil ? longDate(b.paidUntil) : '' })
          : b.event === 'reminder'
            ? t('messages.billing.reminderDetail', { amount })
            : t(`messages.billing.${b.event}Detail`);
      const tone = b.event === 'received' ? 'done' : b.event === 'suspended' ? 'alert' : b.event === 'degraded' ? 'watch' : 'info';
      return { n, title, detail, tone: tone as 'done' | 'alert' | 'watch' | 'info', to: '/eleveur/payer', done: false };
    }
    if (n.payload.kind === 'transfer') {
      const s = n.payload;
      const title =
        s.event === 'offer'
          ? t('sale.offerTitle', { seller: s.sellerName ?? '', name: s.animalName })
          : s.event === 'completed'
            ? s.role === 'buyer'
              ? t('sale.doneBuyer', { name: s.animalName })
              : t('sale.doneSeller', { name: s.animalName })
            : t(`messages.transfer.${s.event}`, { name: s.animalName });
      const detail =
        s.event === 'offer'
          ? t('sale.offerDetail', { amount: formatFcfa(s.feeFcfa ?? 0) })
          : s.event === 'completed' && s.role === 'buyer'
            ? t('sale.doneBuyerHint')
            : t('messages.transfer.closedDetail');
      const tone = s.event === 'offer' ? 'info' : s.event === 'completed' ? 'done' : 'watch';
      const to = s.event === 'completed' && s.role === 'buyer' && s.animalId ? `/eleveur/betes/${s.animalId}` : `/eleveur/achats/${s.transferId}`;
      return { n, title, detail, tone: tone as 'done' | 'watch' | 'info', to, done: false };
    }
    const p = n.payload;
    const text = liveAlertText(t, { id: p.alertId, type: p.type, severity: p.severity, details: p.details, animalName: p.animalName });
    const done = !!n.alertStatus && !isOpen(n.alertStatus);
    const grave = p.severity === 'critical' || p.severity === 'high';
    return {
      n,
      ...text,
      tone: done ? ('done' as const) : grave ? ('alert' as const) : ('watch' as const),
      to: grave && !done ? `/eleveur/alertes/${p.alertId}` : p.animalId ? `/eleveur/betes/${p.animalId}` : null,
      done,
    };
  });

  return (
    <FarmerPage title={t('messages.title')}>
      {rows.length === 0 && (
        <div className="card grid justify-items-center gap-3 p-8 text-center">
          <BellOff className="size-12 text-muted" aria-hidden />
          <h2 className="font-display text-2xl font-bold">{t('messages.empty')}</h2>
        </div>
      )}
      <ul className="grid gap-3">
        {rows.map(({ n, title, detail, tone, to, done }) => {
          const Icon = tone === 'info' ? CalendarClock : done || tone === 'done' ? CircleCheck : tone === 'alert' ? Siren : TriangleAlert;
          const iconCls = {
            info: 'bg-info-soft text-info',
            alert: 'bg-alert-soft text-alert',
            watch: 'bg-watch-soft text-watch',
            done: 'bg-ok-soft text-ok',
          }[tone];
          const body = (
            <>
              <span className={`grid size-14 flex-none place-items-center rounded-lg ${iconCls}`}>
                <Icon className="size-8" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className={`text-lg leading-snug font-bold ${done ? 'text-ink-2' : ''}`}>
                  {fresh?.has(n.id) && (
                    <span className="mr-2 inline-block size-3 rounded-full bg-alert align-middle" aria-label={t('messages.new')} />
                  )}
                  {title}
                </h2>
                <p className="m-0 text-ink-2">
                  {done ? t('messages.done') : detail} · {timeAgo(t, n.createdAt)}
                </p>
              </div>
            </>
          );
          return (
            <li
              key={n.id}
              className={`card flex flex-wrap items-center gap-3 p-4 ${tone === 'alert' ? 'border-2 border-alert-line' : ''}`}
            >
              {to ? (
                <Link to={to} className="flex min-w-0 flex-1 items-center gap-4">
                  {body}
                  <ChevronRight className="size-7 flex-none text-muted" aria-hidden />
                </Link>
              ) : (
                <div className="flex min-w-0 flex-1 items-center gap-4">{body}</div>
              )}
              <ListenButton text={`${title}. ${done ? t('messages.done') : detail}`} compact />
            </li>
          );
        })}
      </ul>
    </FarmerPage>
  );
}
