import { useTranslation } from 'react-i18next';
import { Hammer } from 'lucide-react';
import { FarmerPage } from '../layouts/FarmerLayout';
import { ButtonLink } from '../components/Button';

function Body({ lot, what, back }: { lot: number; what: string; back: string }) {
  const { t } = useTranslation();
  return (
    <div className="card mx-auto mt-6 grid max-w-xl justify-items-center gap-4 p-8 text-center">
      <span className="grid size-16 place-items-center rounded-[18px] bg-gold-soft text-[#8A6216]">
        <Hammer className="size-8" aria-hidden />
      </span>
      <h2 className="font-display text-2xl font-semibold">{t('soon.title')}</h2>
      <p className="m-0 text-ink-2">{t('soon.body', { lot, what })}</p>
      <ButtonLink to={back}>{t('soon.back')}</ButtonLink>
    </div>
  );
}

export function FarmerComingSoon({
  titleKey,
  lot,
  what,
}: {
  titleKey: string;
  lot: number;
  what: string;
}) {
  const { t } = useTranslation();
  return (
    <FarmerPage title={t(titleKey)}>
      <Body lot={lot} what={what} back="/eleveur" />
    </FarmerPage>
  );
}

export function AdminComingSoon({
  titleKey,
  lot,
  what,
}: {
  titleKey: string;
  lot: number;
  what: string;
}) {
  const { t } = useTranslation();
  return (
    <>
      <h1 className="font-display text-2xl font-semibold">{t(titleKey)}</h1>
      <Body lot={lot} what={what} back="/admin" />
    </>
  );
}
