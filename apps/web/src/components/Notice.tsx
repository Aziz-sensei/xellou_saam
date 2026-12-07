import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react';

/** Message court avec icône + couleur (règle KISS n°2). */
export function Notice({
  tone,
  children,
}: {
  tone: 'error' | 'info' | 'demo' | 'success';
  children: ReactNode;
}) {
  const styles = {
    error: 'bg-alert-soft text-alert',
    info: 'bg-info-soft text-info',
    demo: 'bg-gold-soft text-[#6B4A0E]',
    success: 'bg-ok-soft text-ok',
  }[tone];
  const Icon =
    tone === 'error' ? CircleAlert : tone === 'demo' ? TriangleAlert : tone === 'success' ? CircleCheck : Info;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-2xl p-4 text-left text-base font-bold ${styles}`}
    >
      <Icon className="mt-0.5 size-[22px] flex-none" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
