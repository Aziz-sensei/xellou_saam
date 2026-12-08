import { useTranslation } from 'react-i18next';
import { House } from 'lucide-react';
import { Logo } from '../components/Logo';
import { ButtonLink } from '../components/Button';
import { useDocumentTitle } from '../lib/useDocumentTitle';

/** Adresse inconnue : on le dit simplement et on ramène à l'accueil (au lieu d'une redirection muette). */
export function NotFoundPage() {
  const { t } = useTranslation();
  useDocumentTitle(t('notFound.title'));
  return (
    <main className="grid min-h-dvh place-items-center px-[18px] py-7">
      <div className="grid w-full max-w-[520px] justify-items-start gap-4">
        <Logo size={120} />
        <h1 className="font-display text-4xl font-bold">{t('notFound.title')}</h1>
        <p className="m-0 text-lg text-ink-2">{t('notFound.body')}</p>
        <ButtonLink to="/" variant="primary" size="xl">
          <House aria-hidden />
          {t('notFound.home')}
        </ButtonLink>
      </div>
    </main>
  );
}
