import type { AnimalStatus, Species } from '@xellou/shared';
import { ShieldAlert } from 'lucide-react';
import { useAuthedImage } from '../lib/useAuthedImage';
import { EarTag, tagNumber } from './EarTag';

export type { Species };

const BG: Record<Species, string> = {
  ovin: 'bg-sp-ovin',
  bovin: 'bg-sp-bovin',
  caprin: 'bg-sp-caprin',
};

/** Silhouettes pleines, une par espèce, en attendant la vraie photo prise à la pose du collier. */
function Silhouette({ species }: { species: Species }) {
  return (
    <svg viewBox="0 0 48 48" className="size-[62%] text-ink/70" fill="currentColor" aria-hidden>
      {species === 'bovin' ? (
        <>
          <path d="M4 8c2 7 7 10 13 10l-1 3C9 21 4 16 4 8zM44 8c-2 7-7 10-13 10l1 3c7 0 12-5 12-13z" />
          <ellipse cx="9" cy="22" rx="6" ry="3" />
          <ellipse cx="39" cy="22" rx="6" ry="3" />
          <rect x="13" y="14" width="22" height="26" rx="11" />
        </>
      ) : species === 'caprin' ? (
        <>
          <path d="M18 14C14 9 12 5 14 2c3 4 6 7 7 11zM30 14c4-5 6-9 4-12-3 4-6 7-7 11z" />
          <ellipse cx="10" cy="20" rx="6" ry="2.6" transform="rotate(-25 10 20)" />
          <ellipse cx="38" cy="20" rx="6" ry="2.6" transform="rotate(25 38 20)" />
          <path d="M16 16h16l-2 20c-1 4-3 6-6 6s-5-2-6-6z" />
          <path d="M21 40h6l-3 7z" />
        </>
      ) : (
        <>
          <circle cx="16" cy="15" r="7" />
          <circle cx="32" cy="15" r="7" />
          <circle cx="24" cy="11" r="8" />
          <ellipse cx="9" cy="24" rx="6" ry="3" transform="rotate(-20 9 24)" />
          <ellipse cx="39" cy="24" rx="6" ry="3" transform="rotate(20 39 24)" />
          <ellipse cx="24" cy="29" rx="10" ry="13" />
        </>
      )}
    </svg>
  );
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
      {src ? <img src={src} alt="" className="size-full rounded-lg object-cover" /> : <Silhouette species={species} />}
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
      <Silhouette species={species} />
    </span>
  );
}
