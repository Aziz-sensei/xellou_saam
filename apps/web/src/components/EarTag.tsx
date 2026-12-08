/**
 * Signature de la refonte « La boucle » : la boucle d'oreille jaune que tout éleveur connaît.
 * Elle porte le numéro du collier de la bête (XS‑0132 → « 0132 »). C'est le seul élément arrondi
 * et coloré de l'interface ; elle est toujours cernée d'encre pour rester visible sur fond clair.
 */
export function EarTag({ number, width = 40, className = '' }: { number?: string; width?: number; className?: string }) {
  return (
    <span
      className={`relative inline-grid flex-none place-items-center ${className}`}
      style={{ width, height: Math.round(width * 1.18) }}
      aria-hidden
    >
      <svg viewBox="0 0 50 59" className="absolute inset-0 size-full">
        <path
          d="M17 2h16a7 7 0 0 1 7 7v8l7 6v28a6 6 0 0 1-6 6H9a6 6 0 0 1-6-6V23l7-6V9a7 7 0 0 1 7-7z"
          fill="var(--color-tag)"
          stroke="var(--color-ink)"
          strokeWidth="2.5"
        />
        <circle cx="25" cy="10" r="3.6" fill="var(--color-canvas)" stroke="var(--color-ink)" strokeWidth="2" />
      </svg>
      {number && (
        <b
          className="relative font-display leading-none font-bold text-ink tabular-nums"
          style={{ marginTop: '28%', fontSize: Math.round(width * 0.36) }}
        >
          {number}
        </b>
      )}
    </span>
  );
}

/** « XS-0132 » → « 0132 » : la partie que l'éleveur lit sur la boucle. */
export function tagNumber(serial: string | null | undefined) {
  if (!serial) return undefined;
  const m = serial.match(/(\d+)\s*$/);
  return m ? m[1] : serial;
}
