import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck, CircleX, Hourglass, Lightbulb, Volume2 } from 'lucide-react';
import { Button } from './Button';
import { Notice } from './Notice';
import { api } from '../lib/api';
import { useApi } from '../lib/useApi';
import { errorMessage } from '../lib/herd';
import { type Command, commandInFlight } from '../lib/fleet';

const POLL_MS = 8000;

function StatusLine({ cmd }: { cmd: Command }) {
  const { t } = useTranslation();
  const done = cmd.status === 'acknowledged';
  const failed = cmd.status === 'expired' || cmd.status === 'failed';
  const Icon = done ? CircleCheck : failed ? CircleX : Hourglass;
  return (
    <p
      className={`m-0 flex items-center gap-2 text-lg font-bold ${
        done ? 'text-ok' : failed ? 'text-alert' : 'text-ink-2'
      }`}
      role="status"
    >
      <Icon className="size-6 flex-none" aria-hidden />
      {t(`collar.cmd.${cmd.type}`)} : {t(`collar.status.${cmd.status}`)}
    </p>
  );
}

/**
 * « Retrouver ma bête » : faire clignoter ou sonner son collier.
 * La commande part au prochain message du collier : l'état est suivi jusqu'à l'acquittement.
 */
export function CollarActions({ animalId, name, compact = false }: { animalId: string; name: string; compact?: boolean }) {
  const { t } = useTranslation();
  const path = `/animals/${animalId}/collar/commands`;
  const { data, setData, reload } = useApi<Command[]>(path);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const last = data?.find((c) => c.type === 'led_on' || c.type === 'voice');
  const inFlight = commandInFlight(last);

  useEffect(() => {
    if (!inFlight) return;
    const id = setInterval(reload, POLL_MS);
    return () => clearInterval(id);
  }, [inFlight, reload]);

  async function send(type: 'led_on' | 'voice') {
    setBusy(true);
    setFailure(null);
    try {
      setData(await api<Command[]>(path, { method: 'POST', body: { type } }));
    } catch (e) {
      setFailure(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Button size={compact ? 'sm' : 'xl'} disabled={busy} onClick={() => void send('led_on')}>
          <Lightbulb aria-hidden />
          {t('collar.blink')}
        </Button>
        <Button size={compact ? 'sm' : 'xl'} disabled={busy} onClick={() => void send('voice')}>
          <Volume2 aria-hidden />
          {t('collar.ring')}
        </Button>
      </div>
      {last && <StatusLine cmd={last} />}
      {inFlight && <p className="m-0 text-ink-2">{t('collar.hint')}</p>}
      {failure && <Notice tone="error">{failure}</Notice>}
      <span className="sr-only">{t('collar.find', { name })}</span>
    </div>
  );
}
