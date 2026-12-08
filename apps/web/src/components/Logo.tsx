import logoSmall from '../assets/logo-200.webp';
import logoLarge from '../assets/logo.webp';

/**
 * Logo du projet : bœuf, bélier et chèvre à collier sur la carte du Sénégal.
 * `label` vide quand le nom est écrit juste à côté (pas de double lecture).
 * `size` est la hauteur en pixels ; la petite image sert aux en-têtes, la grande aux pages d'accueil.
 */
export function Logo({ size = 44, label = 'Xellou Sam' }: { size?: number; label?: string }) {
  return (
    <img
      src={size > 90 ? logoLarge : logoSmall}
      alt={label}
      width={Math.round(size * 1.17)}
      height={size}
      className="flex-none object-contain"
      style={{ height: size, width: 'auto' }}
    />
  );
}
