import { Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { speak, useCanSpeak } from '../lib/speak';

/** Règle KISS n°3 : tout message important peut s'écouter. */
export function ListenButton({
  text,
  label,
  onDark = false,
  compact = false,
}: {
  text: string;
  label?: string;
  onDark?: boolean;
  /** Sur téléphone : icône seule (le titre de la page garde sa place). */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const canSpeak = useCanSpeak();
  if (!canSpeak) return null;
  return (
    <button
      type="button"
      onClick={() => speak(text)}
      aria-label={label ?? t('listen')}
      className={`inline-flex min-h-12 items-center gap-2 whitespace-nowrap rounded-lg border-2 px-3.5 text-base font-bold transition-colors duration-150 ${
        onDark ? 'border-white/80 text-white hover:bg-white/10' : 'border-info/40 bg-surface text-info hover:border-info'
      }`}
    >
      <Volume2 className="size-[22px]" aria-hidden />
      <span className={compact ? 'hidden md:inline' : undefined}>{label ?? t('listen')}</span>
    </button>
  );
}
