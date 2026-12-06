import { Volume2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { speak } from '../lib/speak';

/** Règle KISS n°3 : tout message important peut s'écouter. */
export function ListenButton({
  text,
  label,
  onDark = false,
}: {
  text: string;
  label?: string;
  onDark?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      onClick={() => speak(text)}
      className={`inline-flex min-h-12 items-center gap-2 whitespace-nowrap rounded-full px-4 text-base font-bold ${
        onDark ? 'bg-white/15 text-white' : 'bg-info-soft text-info'
      }`}
    >
      <Volume2 className="size-[22px]" aria-hidden />
      {label ?? t('listen')}
    </button>
  );
}
