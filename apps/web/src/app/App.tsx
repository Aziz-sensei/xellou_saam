import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { FarmerLayout } from '../layouts/FarmerLayout';
import { AdminLayout } from '../layouts/AdminLayout';
import { HomePage } from '../pages/farmer/HomePage';
import { LanguagePage } from '../pages/LanguagePage';
import { AdminComingSoon, FarmerComingSoon } from '../pages/ComingSoon';
import { hasChosenLanguage } from '../i18n';
import { LoginPage } from '../pages/LoginPage';
import { AdminLoginPage } from '../pages/admin/AdminLoginPage';
import { AccountPage } from '../pages/farmer/AccountPage';
import { AnimalsPage } from '../pages/farmer/AnimalsPage';
import { AnimalPage } from '../pages/farmer/AnimalPage';
import { AnimalFormPage } from '../pages/farmer/AnimalFormPage';
import { MapPage } from '../pages/farmer/MapPage';
import { BreedersPage } from '../pages/admin/BreedersPage';
import { BreederPage } from '../pages/admin/BreederPage';
import { AnimalsAdminPage } from '../pages/admin/AnimalsAdminPage';
import { AnimalAdminPage } from '../pages/admin/AnimalAdminPage';
import { AnimalAdminFormPage } from '../pages/admin/AnimalAdminFormPage';
import { CollarsPage } from '../pages/admin/CollarsPage';
import { CollarPage } from '../pages/admin/CollarPage';
import { FarmMapPage } from '../pages/admin/FarmMapPage';
import { AuthProvider } from '../auth/AuthProvider';
import { RedirectIfSignedIn, RequireBreeder, RequireStaff } from '../auth/guards';

/** Chaque écran pas encore construit indique le lot qui le livrera (docs/06-plan-implementation.md). */
const FARMER_SOON = [
  {
    path: 'veterinaire',
    titleKey: 'nav.vet',
    lot: 7,
    what: 'vétérinaires disponibles près de chez vous',
  },
  {
    path: 'payer',
    titleKey: 'nav.pay',
    lot: 8,
    what: 'crédit-jours et paiement Wave / Orange Money',
  },
];

const ADMIN_SOON = [
  { path: '', titleKey: 'admin.dashboard', lot: 6, what: 'indicateurs et urgences à traiter' },
  { path: 'alertes', titleKey: 'admin.alerts', lot: 6, what: 'centre d’alertes et suivi' },
  {
    path: 'veterinaires',
    titleKey: 'admin.vets',
    lot: 7,
    what: 'annuaire des vétérinaires partenaires',
  },
  {
    path: 'abonnements',
    titleKey: 'admin.subscriptions',
    lot: 8,
    what: 'abonnements, paiements et impayés',
  },
  { path: 'rapports', titleKey: 'admin.reports', lot: 9, what: 'statistiques et exports' },
  {
    path: 'parametres',
    titleKey: 'admin.settings',
    lot: 9,
    what: 'seuils, délais, langues et journal d’audit',
  },
];

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route
            index
            element={<Navigate to={hasChosenLanguage() ? '/eleveur' : '/langue'} replace />}
          />
          <Route path="langue" element={<LanguagePage />} />
          <Route
            path="connexion"
            element={
              <RedirectIfSignedIn>
                <LoginPage />
              </RedirectIfSignedIn>
            }
          />
          <Route
            path="admin/connexion"
            element={
              <RedirectIfSignedIn>
                <AdminLoginPage />
              </RedirectIfSignedIn>
            }
          />
          <Route
            path="eleveur"
            element={
              <RequireBreeder>
                <FarmerLayout />
              </RequireBreeder>
            }
          >
            <Route index element={<HomePage />} />
            <Route path="compte" element={<AccountPage />} />
            <Route path="betes" element={<AnimalsPage />} />
            <Route path="betes/nouvelle" element={<AnimalFormPage />} />
            <Route path="betes/:id" element={<AnimalPage />} />
            <Route path="betes/:id/modifier" element={<AnimalFormPage />} />
            <Route path="carte" element={<MapPage />} />
            {FARMER_SOON.map((p) => (
              <Route key={p.path} path={p.path} element={<FarmerComingSoon {...p} />} />
            ))}
          </Route>
          <Route
            path="admin"
            element={
              <RequireStaff>
                <AdminLayout />
              </RequireStaff>
            }
          >
            <Route path="eleveurs" element={<BreedersPage />} />
            <Route path="eleveurs/:id" element={<BreederPage />} />
            <Route path="animaux" element={<AnimalsAdminPage />} />
            <Route path="animaux/nouveau" element={<AnimalAdminFormPage />} />
            <Route path="animaux/:id" element={<AnimalAdminPage />} />
            <Route path="animaux/:id/modifier" element={<AnimalAdminFormPage />} />
            <Route path="colliers" element={<CollarsPage />} />
            <Route path="colliers/:id" element={<CollarPage />} />
            <Route path="fermes/:id/carte" element={<FarmMapPage />} />
            {ADMIN_SOON.map((p) =>
              p.path ? (
                <Route key={p.path} path={p.path} element={<AdminComingSoon {...p} />} />
              ) : (
                <Route key="index" index element={<AdminComingSoon {...p} />} />
              ),
            )}
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
