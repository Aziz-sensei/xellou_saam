import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  HeartPulse,
  LockOpen,
  MapPin,
  MapPinOff,
  Phone,
  Scissors,
  ShieldAlert,
  Siren,
  X,
  type LucideIcon,
} from 'lucide-react';
import { alertAction, type AlertType } from '@xellou/shared';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { alertText, errorMessage } from '../lib/herd';
import { timeAgo } from '../lib/fleet';
import { placeText, type FarmMapData, type Track } from '../lib/geo';
import { isOpen, type AlertDetail } from '../lib/alerts';
import { speak } from '../lib/speak';
import { ListenButton } from './ListenButton';
import { EarTag, tagNumber } from './EarTag';
import { LazyFarmMap } from './map/LazyFarmMap';
import { useDocumentTitle } from '../lib/useDocumentTitle';

const ICONS: Partial<Record<AlertType, LucideIcon>> = {
  strap_cut: Scissors,
  clasp_forced: LockOpen,
  critical_health: HeartPulse,
  vet_needed: HeartPulse,
  fever: HeartPulse,
  geofence_exit: MapPinOff,
};

/**
 * Écran « Alerte urgente » (maquette retenue) : plein écran rouge, une phrase, écouter,
 * et 2 ou 3 gros boutons. S'ouvre tout seul quand une alerte critique arrive en direct.
 */
export function UrgentAlert({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { data: a, error } = useApi<AlertDetail>(`/alerts/${id}`);
  const { data: map } = useApi<FarmMapData>(a ? `/farms/${a.farm.id}/map` : null);
  const { data: track } = useApi<Track>(a?.animal ? `/animals/${a.animal.id}/track?hours=6` : null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Échap ferme ; la page derrière ne défile pas.
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', key);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const name = a?.animal?.name ?? t('messages.anAnimal');
  const text = a ? alertText(t, name, { ...a, details: a.details }) : null;
  useDocumentTitle(text?.title);
  const ago = a ? timeAgo(t, a.raisedAt) : '';
  const when = ago.charAt(0).toUpperCase() + ago.slice(1);
  const where = a?.place && a.place.kind !== 'nozone' ? placeText(t, a.place) : null;
  const sentence = text ? [when, where ?? text.detail].filter(Boolean).join(' · ') : '';
  const spoken = text ? `${text.title}. ${when}. ${where ?? text.detail}` : '';
  const Icon = (a && ICONS[a.type]) ?? Siren;
  const tamper = a?.type === 'strap_cut' || a?.type === 'clasp_forced';
  const action = a ? alertAction(a.type) : 'check';

  // Lecture automatique du message à l'ouverture (si le navigateur le permet).
  useEffect(() => {
    if (spoken) speak(spoken);
  }, [spoken]);

  /** « J'ai vu » : l'équipe sait que l'éleveur est au courant. */
  async function seen() {
    if (a?.can.acknowledge) {
      await api(`/alerts/${id}/actions`, { method: 'POST', body: { action: 'acknowledge' } }).catch(() => undefined);
    }
    onClose();
  }

  async function removedMyself() {
    setBusy(true);
    setProblem(null);
    try {
      await api(`/alerts/${id}/actions`, { method: 'POST', body: { action: 'false_alarm' } });
      onClose();
    } catch (e) {
      setProblem(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  const go = (to: string) => {
    void seen();
    navigate(to);
  };

  const big =
    'inline-flex min-h-16 w-full items-center justify-center gap-3 rounded-lg border-2 px-5 text-xl font-bold';

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="urgent-title"
      className="fixed inset-0 z-50 overflow-y-auto bg-alert text-white"
    >
      <button
        type="button"
        onClick={() => void seen()}
        className="fixed top-3 right-3 z-10 grid size-12 place-items-center rounded-lg border-2 border-white/80 hover:bg-white/10"
        aria-label={t('urgent.seen')}
      >
        <X className="size-7" aria-hidden />
      </button>
      <div className="mx-auto grid max-w-[600px] justify-items-center gap-5 px-4 pt-14 pb-10 text-center md:pt-16">
        <span className="flex items-center gap-4">
          <Icon className="size-14 md:size-16" aria-hidden />
          {a?.device && <EarTag number={tagNumber(a.device.serial)} width={60} />}
        </span>
        {!a && !error && <p className="text-xl">{t('common.loading')}</p>}
        {error != null && !a && <p className="text-xl">{errorMessage(t, error)}</p>}
        {a && text && (
          <>
            <h2 id="urgent-title" className="font-display text-4xl font-bold md:text-[3.25rem]">
              {text.title}
            </h2>
            <p className="m-0 text-lg opacity-95">{sentence}</p>
            {!isOpen(a.status) && <p className="m-0 rounded-md border-2 border-white px-4 py-1.5 font-bold">{t('urgent.closed')}</p>}
            <ListenButton text={spoken} label={t('urgent.listen')} onDark />

            {map && a.animal && (
              <div className="w-full overflow-hidden rounded-lg bg-white">
                <LazyFarmMap
                  label={t('nav.map')}
                  className="h-[220px] md:h-[240px]"
                  center={map.farm.center}
                  zones={map.zones}
                  animals={map.animals.filter((x) => x.id === a.animal!.id)}
                  selectedId={a.animal.id}
                  track={track?.points}
                />
              </div>
            )}

            <div className="grid w-full gap-3.5">
              {a.animal && (action === 'locate' || tamper) && (
                <button type="button" className={`${big} border-white bg-white text-alert`} onClick={() => go(`/eleveur/carte?bete=${a.animal!.id}`)}>
                  <MapPin className="size-7" aria-hidden />
                  {t('urgent.whereIs', { name })}
                </button>
              )}
              {action === 'callVet' && (
                <button type="button" className={`${big} border-white bg-white text-forest`} onClick={() => go(`/eleveur/veterinaire${a.animal ? `?bete=${a.animal.id}` : ''}`)}>
                  <Phone className="size-7" aria-hidden />
                  {t('actions.callVet')}
                </button>
              )}
              {tamper && a.animal && isOpen(a.status) && (
                <button
                  type="button"
                  className={`${big} border-white bg-transparent text-white hover:bg-white/10`}
                  onClick={() => go(`/eleveur/betes/${a.animal!.id}?vol=1`)}
                >
                  <ShieldAlert className="size-7" aria-hidden />
                  {t('urgent.stolen', { name })}
                </button>
              )}
              {!tamper && a.animal && (
                <Link to={`/eleveur/betes/${a.animal.id}`} onClick={() => void seen()} className={`${big} border-white bg-transparent text-white hover:bg-white/10`}>
                  <FileText className="size-7" aria-hidden />
                  {t('actions.check')}
                </Link>
              )}
            </div>
            {a.can.falseAlarm && tamper && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void removedMyself()}
                className="min-h-12 text-lg font-bold underline underline-offset-4"
              >
                {t('urgent.removedMyself')}
              </button>
            )}
            {problem && <p className="m-0 rounded-xl bg-white px-4 py-2 font-bold text-alert">{problem}</p>}
          </>
        )}
      </div>
    </div>
  );
}
