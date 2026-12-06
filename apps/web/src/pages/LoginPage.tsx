import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Headset, Languages, MessageSquareText, ShieldCheck } from 'lucide-react';
import { formatSenegalPhone, maskSenegalPhone, normalizeSenegalPhone } from '@xellou/shared';
import { Logo } from '../components/Logo';
import { Button, buttonClass } from '../components/Button';
import { ListenButton } from '../components/ListenButton';
import { CodeInput } from '../components/CodeInput';
import { Notice } from '../components/Notice';
import { api, ApiError, type SessionResponse } from '../lib/api';
import { useAuth } from '../auth/AuthProvider';

interface OtpRequestResponse {
  sent: boolean;
  expiresInSeconds: number;
  resendInSeconds: number;
  devMode: boolean;
  anyCode?: boolean;
}

/** Saisie « 770000001 » → « 77 000 00 01 » au fil de la frappe. */
function formatTyping(raw: string): string {
  const d = raw.replace(/\D/g, '').replace(/^221/, '').slice(0, 9);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(' ');
}

function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return [left, setLeft] as const;
}

/** Connexion éleveur : numéro de téléphone puis code reçu par SMS. Deux écrans, une action chacun. */
export function LoginPage() {
  const { t } = useTranslation();
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/eleveur';

  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [typed, setTyped] = useState('');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devMode, setDevMode] = useState(false);
  const [devCode, setDevCode] = useState<string | null | undefined>(undefined);
  const [resendLeft, setResendLeft] = useCountdown();
  // Mode test (développement) : n'importe quel numéro et n'importe quel code ouvrent l'espace.
  const [anyLogin, setAnyLogin] = useState(false);

  useEffect(() => {
    api<{ anyBreederLogin?: boolean }>('/auth/dev/status', { auth: false })
      .then((s) => setAnyLogin(!!s.anyBreederLogin))
      .catch(() => setAnyLogin(false));
  }, []);

  const errorText = useCallback(
    (e: unknown): string => {
      if (!(e instanceof ApiError)) return t('auth.network');
      switch (e.code) {
        case 'validation_failed':
        case 'invalid_phone':
          return t('auth.invalidPhone');
        case 'otp_invalid':
          return t('auth.codeWrong', { count: e.attemptsLeft ?? 0 });
        case 'otp_expired':
          return t('auth.codeExpired');
        case 'otp_locked':
          return t('auth.codeLocked');
        case 'otp_cooldown':
        case 'otp_too_many_requests':
          return t('auth.tooMany', {
            min: Math.max(1, Math.ceil((e.retryAfterSeconds ?? 60) / 60)),
          });
        default:
          return t('auth.network');
      }
    },
    [t],
  );

  const loadDevCode = useCallback(async (p: string) => {
    try {
      const res = await api<{ messages: { text: string }[] }>(
        `/auth/dev/sms/${encodeURIComponent(p)}`,
        { auth: false },
      );
      setDevCode(res.messages[0]?.text.match(/(\d{6})/)?.[1] ?? null);
    } catch {
      setDevCode(null);
    }
  }, []);

  async function sendCode(target: string) {
    setBusy(true);
    setError(null);
    try {
      const res = await api<OtpRequestResponse>('/auth/otp/request', {
        method: 'POST',
        body: { phone: target },
        auth: false,
      });
      setPhone(target);
      setCode('');
      setStep('code');
      setResendLeft(res.resendInSeconds);
      setDevMode(res.devMode);
      if (res.devMode && !res.anyCode) await loadDevCode(target);
    } catch (e) {
      if (
        e instanceof ApiError &&
        e.code === 'otp_cooldown' &&
        step === 'phone' &&
        target === phone
      ) {
        setStep('code'); // un code a déjà été envoyé il y a moins d'une minute
        setResendLeft(e.retryAfterSeconds ?? 60);
      } else {
        setError(errorText(e));
      }
    } finally {
      setBusy(false);
    }
  }

  function submitPhone(ev: FormEvent) {
    ev.preventDefault();
    const p = normalizeSenegalPhone(typed) ?? (anyLogin ? typed.replace(/\D/g, '') : null);
    if (p === null) {
      setError(t('auth.invalidPhone'));
      return;
    }
    void sendCode(p);
  }

  async function submitCode(value = code) {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await api<SessionResponse>('/auth/otp/verify', {
        method: 'POST',
        body: { phone, code: value },
        auth: false,
      });
      signIn(session);
      void navigate(from, { replace: true });
    } catch (e) {
      setError(errorText(e));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-[radial-gradient(ellipse_at_top,#E5EEE7,var(--color-canvas)_60%)] px-[18px] py-7 text-[17px]">
      <div className="grid w-full max-w-[520px] gap-5">
        <div className="flex items-center gap-3">
          <Logo size={52} />
          <div>
            <b className="block font-display text-2xl leading-none font-semibold">
              {t('app.name')}
            </b>
            <span className="text-muted">{t('auth.title')}</span>
          </div>
          <div className="ml-auto">
            <ListenButton text={step === 'phone' ? t('auth.sayPhone') : t('auth.sayCode')} />
          </div>
        </div>

        <div className="card grid gap-5 p-5 md:p-7">
          {step === 'phone' ? (
            <form onSubmit={submitPhone} className="grid gap-5" noValidate>
              <div className="grid gap-2">
                <label
                  htmlFor="phone"
                  className="font-display text-[26px] leading-tight font-semibold"
                >
                  {t('auth.phoneLabel')}
                </label>
                <p className="m-0 text-ink-2">{t('auth.phoneHint')}</p>
              </div>
              <div
                className={`flex h-[72px] items-stretch overflow-hidden rounded-2xl border-2 bg-surface focus-within:border-emerald focus-within:ring-4 focus-within:ring-emerald/15 ${
                  error ? 'border-alert' : 'border-line'
                }`}
              >
                <span className="grid place-items-center border-r-2 border-line bg-line-2 px-4 text-xl font-bold text-ink-2">
                  +221
                </span>
                <input
                  id="phone"
                  value={typed}
                  onChange={(e) => {
                    setTyped(formatTyping(e.target.value));
                    setError(null);
                  }}
                  inputMode="tel"
                  type="tel"
                  autoComplete="tel-national"
                  placeholder="77 000 00 01"
                  autoFocus
                  aria-invalid={!!error}
                  className="min-w-0 flex-1 bg-transparent px-4 text-[28px] font-bold tracking-wide tabular-nums outline-none placeholder:font-normal placeholder:text-[#B5BAB6]"
                />
              </div>
              {anyLogin && (
                <Notice tone="demo">
                  <span className="block">{t('auth.testTitle')}</span>
                  <span className="mt-1 block font-normal">{t('auth.testPhone')}</span>
                </Notice>
              )}
              {error && <Notice tone="error">{error}</Notice>}
              <Button type="submit" variant="ok" size="xl" full disabled={busy}>
                <MessageSquareText aria-hidden />
                {busy ? t('auth.sending') : t('auth.sendCode')}
              </Button>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submitCode();
              }}
              className="grid gap-5"
              noValidate
            >
              <div className="grid gap-2">
                <h1 className="font-display text-[26px] leading-tight font-semibold">
                  {t('auth.codeTitle')}
                </h1>
                <p className="m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-2">
                  {t('auth.codeSentTo', { phone: maskSenegalPhone(phone) })}
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-bold text-info underline underline-offset-4"
                    onClick={() => {
                      setStep('phone');
                      setError(null);
                      setTyped(formatSenegalPhone(phone));
                    }}
                  >
                    <ArrowLeft className="size-4" aria-hidden />
                    {t('auth.changePhone')}
                  </button>
                </p>
              </div>

              {anyLogin && (
                <Notice tone="demo">
                  <span className="block">{t('auth.testTitle')}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-3 font-normal">
                    {t('auth.testCode')}
                    <button
                      type="button"
                      className={buttonClass({
                        size: 'sm',
                        className: 'border-[#E5CF9E] bg-white',
                      })}
                      onClick={() => void submitCode('000000')}
                    >
                      {t('auth.testEnter')}
                    </button>
                  </span>
                </Notice>
              )}

              {devMode && !anyLogin && devCode !== undefined && (
                <Notice tone="demo">
                  <span className="block">{t('auth.demoTitle')}</span>
                  {devCode ? (
                    <span className="mt-1 flex flex-wrap items-center gap-3 font-normal">
                      {t('auth.demoBody')}
                      <b className="text-2xl tracking-[0.2em] tabular-nums">{devCode}</b>
                      <button
                        type="button"
                        className={buttonClass({
                          size: 'sm',
                          className: 'border-[#E5CF9E] bg-white',
                        })}
                        onClick={() => {
                          setCode(devCode);
                          void submitCode(devCode);
                        }}
                      >
                        {t('auth.demoUse')}
                      </button>
                    </span>
                  ) : (
                    <span className="mt-1 block font-normal">{t('auth.demoNone')}</span>
                  )}
                </Notice>
              )}

              <CodeInput
                value={code}
                onChange={(v) => {
                  setCode(v);
                  setError(null);
                  if (v.length === 6) void submitCode(v);
                }}
                label={t('auth.codeLabel')}
                invalid={!!error}
                autoFocus
              />
              {error && <Notice tone="error">{error}</Notice>}
              <Button
                type="submit"
                variant="ok"
                size="xl"
                full
                disabled={busy || code.length !== 6}
              >
                <ShieldCheck aria-hidden />
                {busy ? t('auth.checking') : t('auth.validate')}
              </Button>
              <Button
                size="md"
                full
                disabled={busy || resendLeft > 0}
                onClick={() => void sendCode(phone)}
              >
                {resendLeft > 0 ? t('auth.resendIn', { s: resendLeft }) : t('auth.resend')}
              </Button>
              <p className="m-0 text-center text-[15.5px] text-muted">
                {t('auth.nothingReceived')}
              </p>
            </form>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Link to="/langue" className={buttonClass({ size: 'sm' })}>
            <Languages aria-hidden />
            {t('nav.language')}
          </Link>
          <a href="tel:+221000000000" className={buttonClass({ size: 'sm' })}>
            <Headset aria-hidden />
            {t('nav.help')}
          </a>
        </div>
      </div>
    </div>
  );
}
