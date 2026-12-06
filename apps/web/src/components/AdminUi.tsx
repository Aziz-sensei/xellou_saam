import { type ReactNode, useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, X } from 'lucide-react';
import type { AnimalStatus } from '@xellou/shared';
import { STATUS_META } from './Status';

/** Liste déroulante de filtre (largeur du contenu). */
export const adminSelect =
  'h-11 w-auto rounded-xl border-2 border-line bg-white px-3 text-[15.5px] outline-none focus:border-emerald focus:ring-4 focus:ring-emerald/15';

/** Champs de l'espace équipe : plus denses que ceux des éleveurs (usage bureau). */
export const adminInput =
  'h-11 w-full rounded-xl border-2 border-line bg-white px-3 text-[15.5px] outline-none focus:border-emerald focus:ring-4 focus:ring-emerald/15 aria-[invalid=true]:border-alert';

export function AdminHeader({
  title,
  back,
  children,
}: {
  title: ReactNode;
  back?: { to: string; label: string };
  children?: ReactNode;
}) {
  return (
    <div className="mb-5 grid gap-2">
      {back && (
        <Link
          to={back.to}
          className="inline-flex w-fit items-center gap-1.5 text-sm font-bold text-muted hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-semibold">{title}</h1>
        <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
      </div>
    </div>
  );
}

export function AdminField({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-[15px] font-bold">
      {label}
      {children}
      {error && <span className="text-sm text-alert">{error}</span>}
    </label>
  );
}

export function Pill({
  tone,
  children,
}: {
  tone: 'ok' | 'off' | 'alert' | 'watch' | 'info';
  children: ReactNode;
}) {
  const cls = {
    ok: 'bg-ok-soft text-ok',
    off: 'bg-off-soft text-off',
    alert: 'bg-alert-soft text-alert',
    watch: 'bg-watch-soft text-watch',
    info: 'bg-info-soft text-info',
  }[tone];
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13.5px] font-bold ${cls}`}
    >
      {children}
    </span>
  );
}

/** Fenêtre de dialogue (fermeture par Échap ou le bouton ×, focus gardé dedans par le navigateur). */
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) {
      d.showModal();
      d.querySelector<HTMLElement>('input, select, textarea')?.focus();
    }
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(560px,calc(100vw-24px))] rounded-[18px] border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-ink/40"
      aria-labelledby="modal-title"
    >
      <div className="flex items-center gap-3 border-b border-line px-5 py-4">
        <h2 id="modal-title" className="font-display text-xl font-semibold">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="ml-auto grid size-9 place-items-center rounded-lg text-muted hover:bg-line-2 hover:text-ink"
          aria-label={t('common.close')}
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <div className="max-h-[calc(100dvh-140px)] overflow-y-auto p-5">{children}</div>
    </dialog>
  );
}

/** Pagination simple « Précédent / Suivant ». */
export function Pager({
  offset,
  limit,
  total,
  onChange,
}: {
  offset: number;
  limit: number;
  total: number;
  onChange: (offset: number) => void;
}) {
  const { t } = useTranslation();
  if (total <= limit) return null;
  return (
    <div className="mt-4 flex items-center justify-end gap-2 text-sm">
      <span className="mr-2 text-muted tabular-nums">
        {offset + 1}–{Math.min(offset + limit, total)} / {total}
      </span>
      <button
        type="button"
        className="h-10 rounded-xl border-2 border-line bg-surface px-3 font-bold disabled:opacity-40"
        disabled={offset === 0}
        onClick={() => onChange(Math.max(0, offset - limit))}
      >
        {t('common.previous')}
      </button>
      <button
        type="button"
        className="h-10 rounded-xl border-2 border-line bg-surface px-3 font-bold disabled:opacity-40"
        disabled={offset + limit >= total}
        onClick={() => onChange(offset + limit)}
      >
        {t('common.next')}
      </button>
    </div>
  );
}

/** État d'une bête en version compacte (listes de l'équipe) : icône + mot + couleur. */
export function StateMini({
  status,
  noCollar = false,
}: {
  status: AnimalStatus;
  noCollar?: boolean;
}) {
  const { t } = useTranslation();
  const { icon: Icon, pill } = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[13.5px] font-bold ${pill}`}
    >
      <Icon className="size-3.5" aria-hidden />
      {noCollar && status === 'off' ? t('status.noCollar') : t(`status.${status}`)}
    </span>
  );
}
