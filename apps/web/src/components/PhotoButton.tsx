import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera } from 'lucide-react';
import { HERD_RULES } from '@xellou/shared';
import { Button } from './Button';
import { Notice } from './Notice';
import { api } from '../lib/api';
import { errorMessage } from '../lib/herd';

/**
 * Prendre ou choisir la photo d'une bête. Sur téléphone, ouvre directement l'appareil photo.
 * La taille et le format sont vérifiés avant l'envoi, puis à nouveau par l'API.
 */
export function PhotoButton({
  animalId,
  hasPhoto,
  onDone,
  size = 'md',
}: {
  animalId: string;
  hasPhoto: boolean;
  onDone: (photoUrl: string) => void;
  size?: 'sm' | 'md';
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (!(HERD_RULES.photoMimeTypes as readonly string[]).includes(file.type)) {
      setError(t('errors.photo_invalid'));
      return;
    }
    if (file.size > HERD_RULES.photoMaxBytes) {
      setError(t('errors.photo_too_large'));
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append('photo', file);
      const res = await api<{ photoUrl: string }>(`/animals/${animalId}/photo`, {
        method: 'POST',
        body: form,
      });
      onDone(res.photoUrl);
    } catch (e) {
      setError(errorMessage(t, e));
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = '';
    }
  }

  return (
    <div className="grid w-full gap-2">
      <input
        ref={ref}
        type="file"
        accept={HERD_RULES.photoMimeTypes.join(',')}
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void upload(f);
        }}
      />
      <Button size={size} onClick={() => ref.current?.click()} disabled={busy} full>
        <Camera aria-hidden />
        {busy ? t('animal.photoSaving') : hasPhoto ? t('animal.changePhoto') : t('animal.addPhoto')}
      </Button>
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
