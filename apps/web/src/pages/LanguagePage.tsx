import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Volume2 } from 'lucide-react';
import { LANGUAGES, type LanguageCode } from '@xellou/shared';
import { Logo } from '../components/Logo';
import { isTranslated, setLanguage } from '../i18n';
import { speak, useCanSpeak } from '../lib/speak';
import { useDocumentTitle } from '../lib/useDocumentTitle';

const SUBTITLE: Record<LanguageCode, string> = {
  wo: 'Wolof',
  ff: 'Pulaar',
  srr: 'Sérère',
  fr: 'Français',
};

/** Premier écran : choix de la langue, utilisable sans savoir lire (haut-parleur sur chaque choix). */
export function LanguagePage() {
  const { t, i18n } = useTranslation();
  useDocumentTitle(t('language.title'));
  const navigate = useNavigate();
  const canSpeak = useCanSpeak();
  // Langues traduites d'abord ; les autres sont affichées « Bientôt », sans pouvoir être choisies.
  const ready = LANGUAGES.filter((l) => isTranslated(l.code));
  const soon = LANGUAGES.filter((l) => !isTranslated(l.code));

  return (
    <div className="grid min-h-dvh place-items-center px-[18px] py-7 text-base">
      <div className="grid w-full max-w-[640px] gap-3.5 text-center">
        <span className="mx-auto">
          <Logo size={150} />
        </span>
        <h1 className="font-display text-3xl font-bold">{t('language.title')}</h1>
        {canSpeak && <p className="mb-1.5 text-ink-2">{t('language.hint')}</p>}
        {ready.map((l) => (
          <div
            key={l.code}
            className={`flex min-h-[84px] items-center gap-4 rounded-lg border-2 bg-surface px-[22px] ${
              i18n.language === l.code ? 'border-ink' : 'border-line hover:border-ink'
            }`}
          >
            <button
              type="button"
              className="flex-1 py-4 text-left font-display text-3xl font-bold"
              onClick={() => {
                setLanguage(l.code);
                void navigate('/eleveur');
              }}
            >
              {l.name}
              {SUBTITLE[l.code] !== l.name && (
                <small className="block font-sans text-sm font-normal text-muted">{SUBTITLE[l.code]}</small>
              )}
            </button>
            {canSpeak && (
              <button
                type="button"
                className="grid size-[52px] place-items-center rounded-lg bg-info-soft text-info"
                aria-label={t('language.listenTo', { name: SUBTITLE[l.code] })}
                onClick={() => speak(SUBTITLE[l.code])}
              >
                <Volume2 className="size-6" aria-hidden />
              </button>
            )}
          </div>
        ))}
        {soon.length > 0 && (
          <>
            <ul className="m-0 grid list-none gap-2 p-0" aria-label={t('language.soon')}>
              {soon.map((l) => (
                <li
                  key={l.code}
                  className="flex min-h-[60px] items-center justify-between gap-4 rounded-lg border-2 border-dashed border-line px-[22px] text-left text-muted"
                >
                  <span className="font-display text-2xl font-bold">{l.name}</span>
                  <span className="text-sm font-bold uppercase tracking-wide">{t('language.soon')}</span>
                </li>
              ))}
            </ul>
            <p className="m-0 text-sm text-muted">{t('language.soonHint')}</p>
          </>
        )}
      </div>
    </div>
  );
}
