import { EarTag } from './EarTag';

/** Le logo est la boucle d'oreille vide : la même forme que celle qui porte le numéro de chaque bête. */
export function Logo({ size = 44 }: { size?: number }) {
  return <EarTag width={Math.round(size * 0.78)} />;
}
