import type { AnimalStatus, Species } from '@xellou/shared';
import { ShieldAlert } from 'lucide-react';
import { useAuthedImage } from '../lib/useAuthedImage';
import { EarTag, tagNumber } from './EarTag';
import { SpeciesIcon } from './SpeciesIcon';

export type { Species };

const BG: Record<Species, string> = {
  ovin: 'bg-sp-ovin',
  bovin: 'bg-sp-bovin',
  caprin: 'bg-sp-caprin',
};

/** Icône d'espèce, en attendant la vraie photo prise à la pose du collier. Trait plus fin quand l'icône est grande. */
function Silhouette({ species, size }: { species: Species; size: number }) {
  return <SpeciesIcon species={species} className="size-[58%] text-ink-2" strokeWidth={size >= 72 ? 1.5 : 1.75} />;
}

/**
 * Règle KISS n°4 : la photo d'abord. La boucle d'oreille, en bas à droite, porte le numéro du collier.
 * L'état (va bien, urgent…) est dit une seule fois, à côté, par l'étiquette d'état : la photo reste calme.
 * Seule exception : une bête volée est cernée de rouge, avec un bouclier, partout où elle apparaît.
 * `status` est gardé pour la compatibilité des appels.
 */
export function AnimalPhoto({
  species,
  size = 96,
  photoUrl,
  name,
  stolen = false,
  collar,
}: {
  species: Species;
  status?: AnimalStatus;
  size?: number;
  photoUrl?: string | null;
  name: string;
  stolen?: boolean;
  /** Numéro de série du collier (ex. XS-0132) : affiché sur la boucle. */
  collar?: string | null;
}) {
  const src = useAuthedImage(photoUrl);
  const tag = tagNumber(collar);
  const tagW = Math.max(24, Math.min(56, Math.round(size * 0.42)));
  const showTag = tag && size >= 44;
  return (
    <span
      className={`relative grid flex-none place-items-center rounded-lg ${src ? '' : BG[species]} ${
        stolen ? 'outline-[3px] outline-alert outline-solid' : ''
      }`}
      style={{ width: size, height: size }}
      role="img"
      aria-label={name}
    >
      {src ? <img src={src} alt="" className="size-full rounded-lg object-cover" /> : <Silhouette species={species} size={size} />}
      {stolen && (
        <span className="absolute -top-2 -left-2 grid size-8 place-items-center rounded-sm bg-alert text-white">
          <ShieldAlert className="size-5" aria-hidden />
        </span>
      )}
      {showTag && (
        <span className="absolute" style={{ right: -Math.round(tagW * 0.3), bottom: -Math.round(tagW * 0.32) }}>
          <EarTag number={tag} width={tagW} />
        </span>
      )}
    </span>
  );
}

/** Tuile d'espèce (sans état) : utilisée pour choisir l'animal dans un formulaire. */
export function SpeciesTile({ species, size = 72 }: { species: Species; size?: number }) {
  return (
    <span
      className={`grid flex-none place-items-center rounded-lg ${BG[species]}`}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <Silhouette species={species} size={size} />
    </span>
  );
}
