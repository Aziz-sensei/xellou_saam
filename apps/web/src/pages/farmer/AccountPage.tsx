import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Handshake, Headset, Home, Languages, LogOut, Phone } from 'lucide-react';
import { formatSenegalPhone } from '@xellou/shared';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { Button, ButtonLink, buttonClass } from '../../components/Button';
import { useAuth } from '../../auth/AuthProvider';

/** Mon compte : nom, téléphone, ferme, langue, aide et déconnexion. */
export function AccountPage() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  const initials = user.fullName
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('');

  return (
    <FarmerPage title={t('account.title')}>
      <div className="mx-auto grid max-w-[560px] gap-4">
        <div className="card flex items-center gap-4 p-5">
          <span className="grid size-16 flex-none place-items-center rounded-[18px] bg-sage font-display text-2xl font-semibold text-forest">
            {initials}
          </span>
          <div>
            <h2 className="font-display text-[26px] leading-tight font-semibold">
              {user.fullName}
            </h2>
            <span className="text-ink-2">{t(`roles.${user.role}`)}</span>
          </div>
        </div>
        <div className="card grid gap-3 p-5">
          {user.phone && (
            <div className="flex items-center gap-4">
              <span className="grid size-12 flex-none place-items-center rounded-[14px] bg-info-soft text-info">
                <Phone className="size-6" aria-hidden />
              </span>
              <div>
                <span className="block text-muted">{t('account.phone')}</span>
                <b className="text-xl tabular-nums">{formatSenegalPhone(user.phone)}</b>
              </div>
            </div>
          )}
          {user.farms.map((f) => (
            <div key={f.id} className="flex items-center gap-4">
              <span className="grid size-12 flex-none place-items-center rounded-[14px] bg-ok-soft text-ok">
                <Home className="size-6" aria-hidden />
              </span>
              <div>
                <span className="block text-muted">{t('account.farm')}</span>
                <b className="text-xl">{f.name}</b> <span className="text-ink-2">· {f.region}</span>
              </div>
            </div>
          ))}
        </div>
        <ButtonLink to="/eleveur/achats" size="xl" full>
          <Handshake aria-hidden />
          {t('sale.purchasesTitle')}
        </ButtonLink>
        <ButtonLink to="/langue" size="xl" full>
          <Languages aria-hidden />
          {t('nav.language')}
        </ButtonLink>
        <a href="tel:+221000000000" className={buttonClass({ size: 'xl', full: true })}>
          <Headset aria-hidden />
          {t('nav.help')}
        </a>
        <Button
          variant="dangerOutline"
          size="xl"
          full
          onClick={() => {
            void signOut().then(() => navigate('/connexion', { replace: true }));
          }}
        >
          <LogOut aria-hidden />
          {t('account.logoutConfirm')}
        </Button>
      </div>
    </FarmerPage>
  );
}
