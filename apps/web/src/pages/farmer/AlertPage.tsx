import { useNavigate, useParams } from 'react-router';
import { UrgentAlert } from '../../components/UrgentAlert';

/** Une alerte ouverte depuis « Mes messages » : même écran que l'alerte reçue en direct. */
export function AlertPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  return <UrgentAlert id={id} onClose={() => navigate('/eleveur/messages', { replace: true })} />;
}
