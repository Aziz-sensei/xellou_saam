import { useRef } from 'react';

/**
 * Saisie d'un code à 6 chiffres : 6 grandes cases visibles, un seul champ réel
 * (clavier numérique sur téléphone, collage et remplissage automatique du SMS pris en charge).
 */
export function CodeInput({
  value,
  onChange,
  label,
  invalid = false,
  autoFocus = false,
  size = 'lg',
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  invalid?: boolean;
  autoFocus?: boolean;
  size?: 'lg' | 'md';
}) {
  const ref = useRef<HTMLInputElement>(null);
  const box = size === 'lg' ? 'h-[68px] text-[32px]' : 'h-14 text-2xl';
  return (
    <div className="relative" onClick={() => ref.current?.focus()}>
      <input
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6}"
        maxLength={6}
        aria-label={label}
        aria-invalid={invalid}
        autoFocus={autoFocus}
        className="peer absolute inset-0 z-10 h-full w-full cursor-text opacity-0"
      />
      <div className="grid grid-cols-6 gap-2" aria-hidden>
        {Array.from({ length: 6 }, (_, i) => {
          const active = i === Math.min(value.length, 5);
          return (
            <span
              key={i}
              className={`grid place-items-center rounded-2xl border-2 bg-surface font-bold tabular-nums ${box} ${
                invalid
                  ? 'border-alert text-alert'
                  : active
                    ? 'border-line peer-focus:border-emerald peer-focus:ring-4 peer-focus:ring-emerald/15'
                    : value[i]
                      ? 'border-ink-2'
                      : 'border-line'
              }`}
            >
              {value[i] ?? ''}
            </span>
          );
        })}
      </div>
    </div>
  );
}
