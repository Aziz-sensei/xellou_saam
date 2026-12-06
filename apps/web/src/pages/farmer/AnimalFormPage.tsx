import { useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FarmerPage } from '../../layouts/FarmerLayout';
import { AnimalForm, type AnimalBody } from '../../components/AnimalForm';
import { LoadError, Skeleton } from '../../components/LoadState';
import { useHerd } from '../../farmer/HerdContext';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import type { AnimalDetail } from '../../lib/herd';

/** Ajouter une bête, ou modifier son passeport. */
export function AnimalFormPage() {
  const { id } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const herd = useHerd();
  const existing = useApi<AnimalDetail>(id ? `/animals/${id}` : null);
  const ownFarms = herd.farms.filter((f) => f.isOwner);

  const title =
    id && existing.data ? t('form.editTitle', { name: existing.data.name }) : t('form.newTitle');

  if (id && !existing.data) {
    return (
      <FarmerPage title={title}>
        {existing.loading ? (
          <Skeleton rows={3} />
        ) : (
          <LoadError error={existing.error} onRetry={existing.reload} />
        )}
      </FarmerPage>
    );
  }

  async function submit(body: AnimalBody) {
    if (id) {
      await api(`/animals/${id}`, { method: 'PATCH', body });
      herd.reload();
      void navigate(`/eleveur/betes/${id}`, { replace: true });
    } else {
      const created = await api<AnimalDetail>('/animals', { method: 'POST', body });
      herd.reload();
      void navigate(`/eleveur/betes/${created.id}`, { replace: true, state: { created: true } });
    }
  }

  return (
    <FarmerPage title={title}>
      <div className="mx-auto max-w-[720px]">
        <AnimalForm
          initial={existing.data}
          herd={herd.animals}
          farms={!id && ownFarms.length > 1 ? ownFarms : undefined}
          onSubmit={submit}
          onCancel={() => void navigate(id ? `/eleveur/betes/${id}` : '/eleveur/betes')}
        />
      </div>
    </FarmerPage>
  );
}
