/**
 * Lecture des jetons de couleur (styles.css) pour les bibliothèques qui ne comprennent pas les
 * variables CSS, comme la carte MapLibre. Une seule source de vérité : le thème.
 */
export function token(name: string): string {
  if (typeof document === 'undefined') return '#000';
  return getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim() || '#000';
}
