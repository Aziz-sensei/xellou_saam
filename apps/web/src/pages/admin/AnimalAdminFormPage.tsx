import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AdminHeader } from '../../components/AdminUi';
import { AnimalForm, type AnimalBody } from '../../components/AnimalForm';
import { LoadError, Skeleton } from '../../components/LoadState';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import type { AnimalDetail, AnimalSummary, Page } from '../../lib/herd';

/** Équipe : ajouter une bête dans une exploitation (?ferme=…), ou modifier un passeport. */
export function AnimalAdminFormPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const existing = useApi<AnimalDetail>(id ? `/animals/${id}` : null);
  const farmId = existing.data?.farmId ?? params.get('ferme');
  const herd = useApi<Page<AnimalSummary>>(farmId ? `/animals?farmId=${farmId}&limit=200` : null);

  if (id && !existing.data) {
    return existing.loading ? (
      <Skeleton rows={3} />
    ) : (
      <LoadError error={existing.error} onRetry={existing.reload} />
    );
  }
  if (!farmId)
    return <LoadError error={{ status: 404 }} onRetry={() => void navigate('/admin/eleveurs')} />;

  async function submit(body: AnimalBody) {
    if (id) {
      await api(`/animals/${id}`, { method: 'PATCH', body });
      void navigate(`/admin/animaux/${id}`, { replace: true });
    } else {
      const created = await api<AnimalDetail>('/animals', {
        method: 'POST',
        body: { ...body, farmId },
      });
      void navigate(`/admin/animaux/${created.id}`, { replace: true });
    }
  }

  return (
    <>
      <AdminHeader
        back={{ to: id ? `/admin/animaux/${id}` : '/admin/animaux', label: t('adm.animals.back') }}
        title={
          id && existing.data
            ? t('form.editTitle', { name: existing.data.name })
            : t('form.newTitle')
        }
      />
      <div className="card max-w-[760px] p-5">
        <AnimalForm
          initial={existing.data}
          herd={herd.data?.items ?? []}
          onSubmit={submit}
          onCancel={() => (id ? void navigate(`/admin/animaux/${id}`) : void navigate(-1))}
        />
      </div>
    </>
  );
}
