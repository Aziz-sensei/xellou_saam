import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Info, Volume2 } from 'lucide-react';
import { LANGUAGES, type LanguageCode } from '@xellou/shared';
import { Logo } from '../components/Logo';
import { setLanguage, TRANSLATED } from '../i18n';
import { speak } from '../lib/speak';

const SUBTITLE: Record<LanguageCode, string> = {
  wo: 'Wolof',
  ff: 'Pulaar',
  srr: 'Sérère',
  fr: 'Français',
};

/** Premier écran : choix de la langue, utilisable sans savoir lire (haut-parleur sur chaque choix). */
export function LanguagePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const pending = !TRANSLATED.includes(i18n.language as LanguageCode);

  return (
    <div className="grid min-h-dvh place-items-center bg-[radial-gradient(ellipse_at_top,#E5EEE7,var(--color-canvas)_60%)] px-[18px] py-7 text-[17px]">
      <div className="grid w-full max-w-[640px] gap-3.5 text-center">
        <span className="mx-auto">
          <Logo size={64} />
        </span>
        <h1 className="font-display text-[32px] font-semibold">{t('language.title')}</h1>
        <p className="mb-1.5 text-ink-2">{t('language.hint')}</p>
        {LANGUAGES.map((l) => (
          <div
            key={l.code}
            className={`flex min-h-[84px] items-center gap-4 rounded-[22px] border-2 bg-surface px-[22px] shadow-[var(--shadow-card)] ${
              i18n.language === l.code ? 'border-emerald' : 'border-line hover:border-emerald'
            }`}
          >
            <button
              type="button"
              className="flex-1 py-4 text-left text-2xl font-bold"
              onClick={() => {
                setLanguage(l.code);
                void navigate('/eleveur');
              }}
            >
              {l.name}
              <small className="block text-[15px] font-normal text-muted">{SUBTITLE[l.code]}</small>
            </button>
            <button
              type="button"
              className="grid size-[52px] place-items-center rounded-full bg-info-soft text-info"
              aria-label={t('language.listenTo', { name: SUBTITLE[l.code] })}
              onClick={() => speak(SUBTITLE[l.code])}
            >
              <Volume2 className="size-6" aria-hidden />
            </button>
          </div>
        ))}
        {pending && (
          <div className="flex items-start gap-3 rounded-2xl bg-gold-soft p-4 text-left text-[15.5px] text-[#6B4A0E]">
            <Info className="size-[22px] flex-none" aria-hidden />
            {t('language.pending')}
          </div>
        )}
      </div>
    </div>
  );
}
