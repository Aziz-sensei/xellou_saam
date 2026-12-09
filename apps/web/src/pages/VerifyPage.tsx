import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { CircleHelp, Search, ShieldAlert, ShieldCheck, ShieldOff } from 'lucide-react';
import { formatDate, formatPassportCode, normalizePassportCode } from '@xellou/shared';
import { Logo } from '../components/Logo';
import { Button } from '../components/Button';
import { ListenButton } from '../components/ListenButton';
import { api } from '../lib/api';
import type { PassportCheck } from '../lib/transfers';
import { useDocumentTitle } from '../lib/useDocumentTitle';

type State = { kind: 'idle' } | { kind: 'loading' } | { kind: 'found'; p: PassportCheck } | { kind: 'unknown' } | { kind: 'error' };

/**
 * Vérification publique d'un passeport (code QR imprimé sur le PDF), sans compte.
 * KISS : une grande icône, un mot, une couleur — authentique, VOLÉ, ou inconnu. Aucune donnée personnelle.
 */
export function VerifyPage() {
  const { code = '' } = useParams();
  const { t } = useTranslation();
  useDocumentTitle(t('verify.title'));
  const navigate = useNavigate();
  const [typed, setTyped] = useState(code ? formatPassportCode(code) : '');
  const [state, setState] = useState<State>({ kind: 'idle' });

  useEffect(() => {
    if (!code) {
      // Chaque code de l'adresse lance (ou annule) une vérification réseau dans cet effet.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ kind: 'idle' });
      return;
    }
    if (!normalizePassportCode(code)) {
      setState({ kind: 'unknown' });
      return;
    }
    let alive = true;
    setState({ kind: 'loading' });
    api<PassportCheck>(`/passports/verify/${encodeURIComponent(code)}`, { auth: false })
      .then((p) => alive && setState({ kind: 'found', p }))
      .catch((e: { status?: number }) => alive && setState({ kind: e?.status === 404 ? 'unknown' : 'error' }));
    return () => {
      alive = false;
    };
  }, [code]);

  function submit(e: FormEvent) {
    e.preventDefault();
    const c = normalizePassportCode(typed);
    if (!c) {
      setState({ kind: 'unknown' });
      return;
    }
    void navigate(`/verifier/${c}`);
  }

  let verdict: { Icon: typeof ShieldCheck; title: string; cls: string; detail?: string } | null = null;
  if (state.kind === 'found') {
    const p = state.p;
    const f = p.sex === 'female' ? 'female' : undefined;
    if (p.lifeStatus === 'stolen') {
      verdict = { Icon: ShieldAlert, title: t('verify.stolen', { context: f }), cls: 'border-alert bg-alert-soft text-alert', detail: t('verify.stolenHint') };
    } else if (p.lifeStatus === 'active') {
      verdict = { Icon: ShieldCheck, title: t('verify.ok'), cls: 'border-ok bg-ok-soft text-ok' };
    } else {
      verdict = { Icon: ShieldOff, title: t(`life.${p.lifeStatus}`, { context: f }), cls: 'border-line bg-off-soft text-off', detail: t('verify.inactiveHint') };
    }
  } else if (state.kind === 'unknown') {
    verdict = { Icon: CircleHelp, title: t('verify.unknown'), cls: 'border-watch-ring bg-watch-soft text-watch', detail: t('verify.unknownHint') };
  }

  return (
    <div className="grid min-h-dvh justify-items-center px-[18px] py-7 text-base">
      <div className="grid w-full max-w-[560px] content-start gap-5">
        <div className="flex items-center gap-3">
          <Logo size={56} label="" />
          <div>
            <b className="block font-display text-2xl">{t('verify.title')}</b>
            <span className="text-ink-2">Xellou Sam</span>
          </div>
        </div>

        {state.kind === 'loading' && <div className="card h-48" aria-busy />}

        {verdict && (
          <section className={`grid justify-items-center gap-3 rounded-lg border-2 p-6 text-center ${verdict.cls}`} aria-live="polite">
            <verdict.Icon className="size-20" aria-hidden />
            <h1 className="font-display text-3xl leading-tight font-bold">{verdict.title}</h1>
            {verdict.detail && <p className="m-0 text-lg text-ink">{verdict.detail}</p>}
            <ListenButton text={[verdict.title, verdict.detail].filter(Boolean).join('. ')} compact />
          </section>
        )}

        {state.kind === 'found' && (
          <section className="card grid gap-3 p-5">
            <h2 className="font-display text-2xl font-bold">{state.p.name}</h2>
            <p className="m-0 text-lg text-ink-2">
              {[t(`species.${state.p.species}`), state.p.breed, t(`sex.${state.p.sex}`), state.p.birthYear ? t('verify.born', { year: state.p.birthYear, context: state.p.sex === 'female' ? 'female' : undefined }) : null]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <dl className="m-0 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              <div>
                <dt className="text-muted">{t('verify.owner')}</dt>
                <dd className="m-0 text-lg font-bold">{state.p.ownerInitials} · {state.p.region}</dd>
              </div>
              <div>
                <dt className="text-muted">{t('verify.since')}</dt>
                <dd className="m-0 text-lg font-bold">{formatDate(new Date(state.p.ownerSince))}</dd>
              </div>
              <div>
                <dt className="text-muted">{t('verify.code')}</dt>
                <dd className="m-0 text-lg font-bold tracking-wider tabular-nums">{formatPassportCode(state.p.code)}</dd>
              </div>
              <div>
                <dt className="text-muted">{t('animal.collar')}</dt>
                <dd className="m-0 text-lg font-bold">{state.p.collar ? t('verify.collarYes') : t('animal.noCollar')}</dd>
              </div>
            </dl>
            <p className="m-0 text-sm text-muted">{t('verify.privacy')}</p>
          </section>
        )}

        {state.kind === 'error' && <p className="card m-0 p-5 text-alert">{t('auth.network')}</p>}

        <form onSubmit={submit} className="card grid gap-3 p-5" noValidate>
          <label htmlFor="code" className="text-lg font-bold">
            {t('verify.typeCode')}
          </label>
          <input
            id="code"
            value={typed}
            onChange={(e) => setTyped(e.target.value.toUpperCase().slice(0, 16))}
            placeholder="3F9A C21B 7D04"
            autoComplete="off"
            className="min-h-[60px] w-full min-w-0 rounded-lg border-2 border-field bg-surface px-4 text-2xl font-bold tracking-wider tabular-nums outline-none focus:border-ink"
          />
          <Button type="submit" variant="ok" size="xl" full>
            <Search aria-hidden />
            {t('verify.check')}
          </Button>
        </form>
      </div>
    </div>
  );
}
