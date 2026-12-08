import type { ComponentProps, ReactNode } from 'react';
import { Link } from 'react-router';

type Variant = 'default' | 'primary' | 'ok' | 'danger' | 'dangerOutline' | 'wave' | 'om';
type Size = 'sm' | 'md' | 'xl';

const VARIANTS: Record<Variant, string> = {
  default: 'border-ink bg-surface text-ink hover:bg-line-2',
  primary: 'border-forest bg-forest text-white hover:border-forest-deep hover:bg-forest-deep',
  ok: 'border-forest bg-forest text-white hover:border-forest-deep hover:bg-forest-deep',
  danger: 'border-alert bg-alert text-white hover:border-alert-deep hover:bg-alert-deep',
  dangerOutline: 'border-alert bg-surface text-alert hover:bg-alert-soft',
  wave: 'border-wave bg-wave text-white',
  om: 'border-om bg-om text-white',
};

/** Tailles KISS : 52 px minimum, 64 px pour l'action principale (docs/05 règle 7). */
const SIZES: Record<Size, string> = {
  sm: 'min-h-11 rounded-lg px-3.5 text-sm [&_svg]:size-5',
  md: 'min-h-[52px] rounded-lg px-5 text-base [&_svg]:size-6',
  xl: 'min-h-16 rounded-lg px-6 text-lg [&_svg]:size-7',
};

interface StyleProps {
  variant?: Variant;
  size?: Size;
  full?: boolean;
  className?: string;
  children: ReactNode;
}

export function buttonClass({
  variant = 'default',
  size = 'md',
  full,
  className = '',
}: Omit<StyleProps, 'children'>) {
  return [
    'inline-flex items-center justify-center gap-2.5 border-2 font-bold text-center leading-tight transition-colors duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0',
    VARIANTS[variant],
    SIZES[size],
    full ? 'w-full' : '',
    className,
  ].join(' ');
}

export function Button({
  variant,
  size,
  full,
  className,
  children,
  ...rest
}: StyleProps & ComponentProps<'button'>) {
  return (
    <button type="button" className={buttonClass({ variant, size, full, className })} {...rest}>
      {children}
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  full,
  className,
  children,
  ...rest
}: StyleProps & ComponentProps<typeof Link>) {
  return (
    <Link className={buttonClass({ variant, size, full, className })} {...rest}>
      {children}
    </Link>
  );
}
