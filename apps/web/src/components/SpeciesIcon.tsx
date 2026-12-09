import type { Species } from '@xellou/shared';

/**
 * Icônes d'espèce, de face, dans le style des icônes Lucide (grille 24, trait arrondi) :
 * mouton (ovin), taureau (bovin), chèvre (caprin).
 * Le taureau reprend « bull-head » de @lucide/lab (licence ISC, © Lucide Contributors) ;
 * le mouton et la chèvre sont dessinés pour Xellou Sam dans le même style.
 */
const PATHS: Record<Species, string[]> = {
  ovin: [
    'M7.5 10.5a2.5 2.5 0 0 1 .2-5 2.5 2.5 0 0 1 4.3-2.3 2.5 2.5 0 0 1 4.3 2.3 2.5 2.5 0 0 1 .2 5',
    'M8 9.5c0 7 1.6 11.5 4 11.5s4-4.5 4-11.5',
    'M8 11 3.6 10a1.5 1.5 0 0 0-.3 3H8.2',
    'M16 11l4.4-1a1.5 1.5 0 0 1 .3 3h-4.9',
    'M10.5 13.5h.01',
    'M13.5 13.5h.01',
    'M11 18h2',
  ],
  bovin: [
    'M7 10a5 5 0 0 1-4-8 4 4 0 0 0 4 4h10a4 4 0 0 0 4-4 5 5 0 0 1-4 8',
    'M6.4 15c-.3-.6-.4-1.3-.4-2 0-4 3-3 3-7',
    'M10 12.5v1.6',
    'M17.6 15c.3-.6.4-1.3.4-2 0-4-3-3-3-7',
    'M14 12.5v1.6',
    'M15 22a4 4 0 1 0-3-6.7A4 4 0 1 0 9 22Z',
    'M9 18h.01',
    'M15 18h.01',
  ],
  caprin: [
    'M9.3 7.5C8.6 4.6 7 2.8 4.5 2',
    'M14.7 7.5c.7-2.9 2.3-4.7 4.8-5.5',
    'M9 8h6c.6 0 1 .5 1 1.1l-.8 6.6C14.9 18.2 13.6 19.5 12 19.5s-2.9-1.3-3.2-3.8L8 9.1C8 8.5 8.4 8 9 8Z',
    'M8.2 10 3.8 12a.8.8 0 0 0 .3 1.5h4.4',
    'M15.8 10l4.4 2a.8.8 0 0 1-.3 1.5h-4.4',
    'M10.5 12h.01',
    'M13.5 12h.01',
    'M11 19.3 12 22.5l1-3.2',
  ],
};

export function SpeciesIcon({
  species,
  className = 'size-6',
  strokeWidth = 2,
}: {
  species: Species;
  className?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {PATHS[species].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
