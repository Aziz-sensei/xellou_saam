import { type FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, Copy, Eye, EyeOff, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Logo } from '../../components/Logo';
import { Button } from '../../components/Button';
import { CodeInput } from '../../components/CodeInput';
import { Notice } from '../../components/Notice';
import { api, ApiError, type SessionResponse } from '../../lib/api';
import { useAuth } from '../../auth/AuthProvider';
import { useDocumentTitle } from '../../lib/useDocumentTitle';

type LoginStep =
  | { kind: 'credentials' }
  | { kind: 'totp'; challengeId: string }
  | { kind: 'enroll'; challengeId: string; secret: string; qrDataUrl: string };

type StaffLoginResponse =
  | ({ mfa: 'none' } & SessionResponse)
  | { mfa: 'totp'; challengeId: string }
  | { mfa: 'enroll'; challengeId: string; secret: string; otpauthUrl: string; qrDataUrl: string };

const field =
  'h-12 w-full rounded-xl border-2 border-field bg-surface px-3.5 text-sm outline-none focus:border-ink';

/** Connexion de l'équipe Xellou Sam : e-mail + mot de passe, puis double authentification obligatoire. */
export function AdminLoginPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('app.admin'));
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? '/admin';

  const [step, setStep] = useState<LoginStep>({ kind: 'credentials' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // Mode test (développement) : n'importe quel e-mail + mot de passe, sans double authentification.
  const [anyLogin, setAnyLogin] = useState(false);

  useEffect(() => {
    api<{ anyStaffLogin: boolean }>('/auth/dev/status', { auth: false })
      .then((s) => setAnyLogin(s.anyStaffLogin))
      .catch(() => setAnyLogin(false));
  }, []);

  function message(e: unknown): string {
    if (!(e instanceof ApiError)) return t('auth.network');
    if (e.code === 'account_locked')
      return t('staff.locked', { min: Math.max(1, Math.ceil((e.retryAfterSeconds ?? 900) / 60)) });
    if (e.code === 'mfa_invalid') return t('staff.mfaInvalid');
    if (e.code === 'mfa_expired') return t('staff.mfaExpired');
    if (e.status === 401 || e.code === 'validation_failed') return t('staff.invalid');
    return t('auth.network');
  }

  async function submitCredentials(ev: FormEvent) {
    ev.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<StaffLoginResponse>('/auth/staff/login', {
        method: 'POST',
        body: { email, password },
        auth: false,
      });
      setPassword('');
      setCode('');
      if (res.mfa === 'none') {
        signIn(res);
        void navigate(from, { replace: true });
        return;
      }
      setStep(
        res.mfa === 'totp'
          ? { kind: 'totp', challengeId: res.challengeId }
          : {
              kind: 'enroll',
              challengeId: res.challengeId,
              secret: res.secret,
              qrDataUrl: res.qrDataUrl,
            },
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(value = code) {
    if (step.kind === 'credentials' || value.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = await api<SessionResponse>('/auth/staff/mfa', {
        method: 'POST',
        body: { challengeId: step.challengeId, code: value },
        auth: false,
      });
      signIn(session);
      void navigate(from, { replace: true });
    } catch (e) {
      setError(message(e));
      setCode('');
      if (e instanceof ApiError && e.code === 'mfa_expired') setStep({ kind: 'credentials' });
    } finally {
      setBusy(false);
    }
  }

  const back = (
    <button
      type="button"
      className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-ink"
      onClick={() => {
        setStep({ kind: 'credentials' });
        setError(null);
      }}
    >
      <ArrowLeft className="size-4" aria-hidden />
      {t('staff.back')}
    </button>
  );

  const codeForm = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submitCode();
      }}
      className="grid gap-4"
      noValidate
    >
      <CodeInput
        value={code}
        size="md"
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
      <Button type="submit" variant="primary" full disabled={busy || code.length !== 6}>
        <ShieldCheck aria-hidden />
        {t('staff.verify')}
      </Button>
    </form>
  );

  return (
    <div className="grid min-h-dvh place-items-center bg-canvas px-4 py-8 text-sm">
      <div
        className={`grid w-full gap-5 ${step.kind === 'enroll' ? 'max-w-[560px]' : 'max-w-[420px]'}`}
      >
        <div className="flex items-center gap-3">
          <Logo size={56} label="" />
          <div>
            <b className="block font-display text-lg leading-none font-bold">
              {t('app.name')}
            </b>
            <span className="text-sm text-muted">{t('staff.subtitle')}</span>
          </div>
        </div>

        <div className="card grid gap-5 p-6">
          {step.kind === 'credentials' && (
            <form onSubmit={submitCredentials} className="grid gap-4">
              <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
                <LockKeyhole className="size-6 text-forest" aria-hidden />
                {t('staff.title')}
              </h1>
              <label className="grid gap-1.5 font-bold">
                {t('staff.email')}
                <input
                  className={field}
                  type={anyLogin ? 'text' : 'email'}
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoFocus
                />
              </label>
              <label className="grid gap-1.5 font-bold">
                {t('staff.password')}
                <span className="relative">
                  <input
                    className={`${field} pr-12`}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button
                    type="button"
                    className="absolute inset-y-0 right-1 grid w-10 place-items-center text-muted hover:text-ink"
                    aria-label={showPassword ? t('staff.hide') : t('staff.show')}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? (
                      <EyeOff className="size-5" aria-hidden />
                    ) : (
                      <Eye className="size-5" aria-hidden />
                    )}
                  </button>
                </span>
              </label>
              {anyLogin && (
                <Notice tone="demo">
                  <span className="block">{t('staff.testTitle')}</span>
                  <span className="mt-1 block font-normal">{t('staff.testBody')}</span>
                </Notice>
              )}
              {error && <Notice tone="error">{error}</Notice>}
              <Button type="submit" variant="primary" full disabled={busy || !email || !password}>
                {t('staff.signIn')}
              </Button>
            </form>
          )}

          {step.kind === 'totp' && (
            <div className="grid gap-4">
              {back}
              <h1 className="font-display text-2xl font-bold">{t('staff.mfaTitle')}</h1>
              <p className="m-0 text-ink-2">{t('staff.mfaHint')}</p>
              {codeForm}
            </div>
          )}

          {step.kind === 'enroll' && (
            <div className="grid gap-4">
              {back}
              <div>
                <h1 className="font-display text-2xl font-bold">{t('staff.enrollTitle')}</h1>
                <p className="m-0 mt-1 text-ink-2">{t('staff.enrollIntro')}</p>
              </div>
              <ol className="m-0 grid list-none gap-4 p-0">
                <li className="flex gap-3">
                  <span className="grid size-7 flex-none place-items-center rounded-md bg-forest text-sm font-bold text-white">
                    1
                  </span>
                  <span className="pt-0.5">{t('staff.enrollStep1')}</span>
                </li>
                <li className="flex gap-3">
                  <span className="grid size-7 flex-none place-items-center rounded-md bg-forest text-sm font-bold text-white">
                    2
                  </span>
                  <div className="grid flex-1 gap-3 pt-0.5">
                    <span>{t('staff.enrollStep2')}</span>
                    <div className="flex flex-wrap items-center gap-4">
                      <img
                        src={step.qrDataUrl}
                        alt="QR code"
                        width={176}
                        height={176}
                        className="rounded-xl border border-line"
                      />
                      <div className="grid min-w-0 flex-1 gap-2 text-sm">
                        <span className="text-muted">{t('staff.enrollManual')}</span>
                        <code className="rounded-lg bg-line-2 px-2.5 py-2 font-mono text-xs break-all">
                          {step.secret.match(/.{1,4}/g)?.join(' ')}
                        </code>
                        <Button
                          size="sm"
                          onClick={() => {
                            void navigator.clipboard?.writeText(step.secret);
                            setCopied(true);
                          }}
                        >
                          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
                          {copied ? t('staff.copied') : t('staff.copy')}
                        </Button>
                      </div>
                    </div>
                  </div>
                </li>
                <li className="flex gap-3">
                  <span className="grid size-7 flex-none place-items-center rounded-md bg-forest text-sm font-bold text-white">
                    3
                  </span>
                  <div className="grid flex-1 gap-3 pt-0.5">
                    <span>{t('staff.enrollStep3')}</span>
                    {codeForm}
                  </div>
                </li>
              </ol>
            </div>
          )}
        </div>

        <Link
          to="/connexion"
          className="text-center text-sm font-bold text-muted underline underline-offset-4 hover:text-ink"
        >
          {t('staff.breederLink')}
        </Link>
      </div>
    </div>
  );
}
