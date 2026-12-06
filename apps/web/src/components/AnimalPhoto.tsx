import type { AnimalStatus } from '@xellou/shared';
import { STATUS_META } from './Status';

export type Species = 'ovin' | 'bovin' | 'caprin';

const BG: Record<Species, string> = {
  ovin: 'linear-gradient(150deg,#F3DFC2,#E7C597)',
  bovin: 'linear-gradient(150deg,#DDE1EE,#BFC8E0)',
  caprin: 'linear-gradient(150deg,#E3EAD7,#C6D6B2)',
};

/** Silhouettes provisoires, remplacées par la photo réelle prise à la pose du collier. */
function Silhouette({ species }: { species: Species }) {
  if (species === 'bovin')
    return (
      <svg viewBox="0 0 100 100" className="size-[72%]" aria-hidden>
        <path
          d="M22 36 C14 30 12 22 18 18 C20 26 26 30 32 32Z M78 36 C86 30 88 22 82 18 C80 26 74 30 68 32Z"
          fill="#FFF8EA"
        />
        <ellipse cx="50" cy="52" rx="20" ry="24" fill="#3B3F5C" />
        <ellipse cx="50" cy="70" rx="13" ry="9" fill="#C9B9D9" />
        <circle cx="43" cy="48" r="2.2" fill="#fff" />
        <circle cx="57" cy="48" r="2.2" fill="#fff" />
        <ellipse cx="28" cy="44" rx="8" ry="4" fill="#3B3F5C" transform="rotate(-20 28 44)" />
        <ellipse cx="72" cy="44" rx="8" ry="4" fill="#3B3F5C" transform="rotate(20 72 44)" />
      </svg>
    );
  if (species === 'caprin')
    return (
      <svg viewBox="0 0 100 100" className="size-[72%]" aria-hidden>
        <path
          d="M38 30 C34 20 38 12 44 10 C42 18 44 24 46 30Z M62 30 C66 20 62 12 56 10 C58 18 56 24 54 30Z"
          fill="#6B5B3E"
        />
        <ellipse cx="50" cy="52" rx="16" ry="22" fill="#5E7046" />
        <path d="M44 72 L50 86 L56 72Z" fill="#5E7046" />
        <circle cx="44" cy="48" r="2" fill="#fff" />
        <circle cx="56" cy="48" r="2" fill="#fff" />
        <ellipse cx="32" cy="46" rx="8" ry="3.5" fill="#5E7046" transform="rotate(-15 32 46)" />
        <ellipse cx="68" cy="46" rx="8" ry="3.5" fill="#5E7046" transform="rotate(15 68 46)" />
      </svg>
    );
  return (
    <svg viewBox="0 0 100 100" className="size-[72%]" aria-hidden>
      <ellipse cx="50" cy="56" rx="30" ry="24" fill="#FFF8EA" />
      <circle cx="34" cy="44" r="12" fill="#FFF8EA" />
      <circle cx="50" cy="38" r="13" fill="#FFF8EA" />
      <circle cx="66" cy="44" r="12" fill="#FFF8EA" />
      <ellipse cx="50" cy="60" rx="12" ry="16" fill="#3B2A1C" />
      <ellipse cx="35" cy="56" rx="7" ry="3.5" fill="#3B2A1C" transform="rotate(-25 35 56)" />
      <ellipse cx="65" cy="56" rx="7" ry="3.5" fill="#3B2A1C" transform="rotate(25 65 56)" />
      <circle cx="45" cy="58" r="1.8" fill="#FFF8EA" />
      <circle cx="55" cy="58" r="1.8" fill="#FFF8EA" />
    </svg>
  );
}

/** Règle KISS n°4 : la photo d'abord, entourée de la couleur d'état + pastille icône. */
export function AnimalPhoto({
  species,
  status,
  size = 96,
  photoUrl,
  name,
}: {
  species: Species;
  status: AnimalStatus;
  size?: number;
  photoUrl?: string;
  name: string;
}) {
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span
      className={`relative grid flex-none place-items-center rounded-[18px] ring-4 ${meta.ring}`}
      style={{ width: size, height: size, background: photoUrl ? undefined : BG[species] }}
      role="img"
      aria-label={name}
    >
      {photoUrl ? (
        <img src={photoUrl} alt="" className="size-full rounded-[18px] object-cover" />
      ) : (
        <Silhouette species={species} />
      )}
      <span
        className={`absolute -right-1.5 -bottom-1.5 grid size-[34px] place-items-center rounded-full border-[3px] border-white text-white ${meta.badge}`}
      >
        <Icon className="size-[18px]" aria-hidden />
      </span>
    </span>
  );
}
