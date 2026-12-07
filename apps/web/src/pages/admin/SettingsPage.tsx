import { type FormEvent, type ReactNode, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Check,
  Download,
  Globe,
  History,
  KeyRound,
  Map as MapIcon,
  MessageSquareText,
  Plug,
  Plus,
  Radio,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from 'lucide-react';
import {
  can,
  formatDate,
  formatTime,
  LANGUAGES,
  PERMISSIONS,
  SETTINGS,
  SETTING_KEYS,
  sortReminderDays,
  STAFF_ROLES,
  type SettingGroup,
  type SettingKey,
  type Settings,
} from '@xellou/shared';
import { AdminHeader, adminInput, adminSelect, Pill } from '../../components/AdminUi';
import { Button } from '../../components/Button';
import { LoadError, Skeleton } from '../../components/LoadState';
import { Notice } from '../../components/Notice';
import { useAuth } from '../../auth/AuthProvider';
import { api } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { errorMessage } from '../../lib/herd';
import { timeAgo } from '../../lib/fleet';
import { downloadFile } from '../../lib/reports';
import { reminderLabel, rememberSettings, type SettingsResponse } from '../../lib/settings';
import { TRANSLATED } from '../../i18n';
import fr from '../../i18n/locales/fr.json';
import wo from '../../i18n/locales/wo.json';
import ff from '../../i18n/locales/ff.json';
import srr from '../../i18n/locales/srr.json';

type Tab = 'seuils' | 'equipe' | 'langues' | 'integrations' | 'journal';
const TABS: { key: Tab; icon: LucideIcon; allowed: (role: string) => boolean }[] = [
  { key: 'seuils', icon: SlidersHorizontal, allowed: () => true },
  { key: 'equipe', icon: Users, allowed: (r) => r === 'super_admin' || r === 'support' },
  { key: 'langues', icon: Globe, allowed: () => true },
  { key: 'integrations', icon: Plug, allowed: () => true },
  { key: 'journal', icon: History, allowed: (r) => can(r, 'audit.read') },
];

const dateTime = (iso: string) => `${formatDate(new Date(iso))} ${formatTime(new Date(iso))}`;

/** Équipe : paramètres de la plateforme (écran A10). */
export function SettingsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const role = user?.role ?? '';
  const [params, setParams] = useSearchParams();
  const tabs = TABS.filter((x) => x.allowed(role));
  const tab = tabs.find((x) => x.key === params.get('onglet'))?.key ?? 'seuils';
  return (
    <>
      <AdminHeader title={t('admin.settings')} />
      <div role="tablist" aria-label={t('admin.settings')} className="mb-5 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
        {tabs.map(({ key, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={key === tab}
            onClick={() => setParams({ onglet: key })}
            className={`-mb-px inline-flex min-h-11 items-center gap-2 border-b-[3px] px-4 font-bold whitespace-nowrap ${key === tab ? 'border-emerald text-ink' : 'border-transparent text-muted hover:text-ink'}`}
          >
            <Icon className="size-5" aria-hidden />
            {t(`adm.settings.tab.${key}`)}
          </button>
        ))}
      </div>
      {tab === 'seuils' && <ThresholdsTab editable={can(role, 'settings.write')} />}
      {tab === 'equipe' && <TeamTab manager={can(role, 'team.manage')} selfId={user?.id ?? ''} />}
      {tab === 'langues' && <LanguagesTab />}
      {tab === 'integrations' && <IntegrationsTab />}
      {tab === 'journal' && <AuditTab />}
    </>
  );
}

// ───────────── Seuils et délais ─────────────

const GROUPS: SettingGroup[] = ['health', 'collar', 'billing'];

function ThresholdsTab({ editable }: { editable: boolean }) {
  const { t } = useTranslation();
  const s = useApi<SettingsResponse>('/settings');
  const [draft, setDraft] = useState<Settings | null>(null);
  const [errors, setErrors] = useState<Partial<Record<SettingKey, string>>>({});
  const [flash, setFlash] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  if (!s.data) return s.loading ? <Skeleton rows={6} /> : <LoadError error={s.error} onRetry={s.reload} />;
  const { values, defaults, changed } = s.data;
  const v = draft ?? values;
  const dirty = SETTING_KEYS.filter((k) => JSON.stringify(v[k]) !== JSON.stringify(values[k]));
  const set = <K extends SettingKey>(k: K, value: Settings[K]) => {
    setDraft({ ...v, [k]: value });
    setErrors((e) => ({ ...e, [k]: undefined }));
    setFlash(null);
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!dirty.length) return;
    setSaving(true);
    setFlash(null);
    try {
      const patch = Object.fromEntries(dirty.map((k) => [k, v[k]]));
      const r = await api<SettingsResponse>('/settings', { method: 'PATCH', body: patch });
      s.setData(r);
      rememberSettings(r.values);
      setDraft(null);
      setErrors({});
      setFlash({ tone: 'success', text: t('adm.settings.saved', { count: dirty.length }) });
    } catch (err) {
      const fieldErrors = (err as { errors?: { field: string; message: string }[] }).errors ?? [];
      setErrors(Object.fromEntries(fieldErrors.map((x) => [x.field, x.message])));
      setFlash({ tone: 'error', text: errorMessage(t, err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} noValidate>
      {!editable && (
        <div className="mb-4">
          <Notice tone="info">{t('adm.settings.readOnly')}</Notice>
        </div>
      )}
      <p className="mt-0 mb-4 max-w-3xl text-ink-2">{t('adm.settings.intro')}</p>
      <div className="grid gap-4 xl:grid-cols-3">
        {GROUPS.map((g) => (
          <section key={g} className="card p-4">
            <h2 className="mb-1 font-display text-lg font-semibold">{t(`adm.settings.group.${g}`)}</h2>
            <p className="mt-0 mb-4 text-sm text-muted">{t(`adm.settings.groupHint.${g}`)}</p>
            <div className="grid gap-5">
              {SETTING_KEYS.filter((k) => SETTINGS[k].group === g).map((k) => (
                <SettingRow
                  key={k}
                  k={k}
                  value={v[k]}
                  def={defaults[k]}
                  changed={changed[k]}
                  error={errors[k]}
                  disabled={!editable}
                  onChange={(x) => set(k, x)}
                />
              ))}
            </div>
          </section>
        ))}
      </div>
      {flash && (
        <div className="mt-4">
          <Notice tone={flash.tone}>{flash.text}</Notice>
        </div>
      )}
      {editable && (
        <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-3 border-t border-line bg-canvas/95 py-3 backdrop-blur">
          <span className="text-sm text-ink-2">
            {dirty.length ? t('adm.settings.pending', { count: dirty.length }) : t('adm.settings.noChange')}
          </span>
          <Button size="sm" className="ml-auto" disabled={!dirty.length || saving} onClick={() => { setDraft(null); setErrors({}); }}>
            {t('common.cancel')}
          </Button>
          <Button size="sm" variant="primary" type="submit" disabled={!dirty.length || saving}>
            <Check aria-hidden />
            {t('adm.settings.save')}
          </Button>
        </div>
      )}
      <p className="mt-3 text-sm text-muted">{t('adm.settings.auditNote')}</p>
    </form>
  );
}

function SettingRow<K extends SettingKey>({
  k,
  value,
  def,
  changed,
  error,
  disabled,
  onChange,
}: {
  k: K;
  value: Settings[K];
  def: Settings[K];
  changed?: { at: string; by: string | null };
  error?: string;
  disabled: boolean;
  onChange: (v: Settings[K]) => void;
}) {
  const { t } = useTranslation();
  const meta = SETTINGS[k];
  const key: SettingKey = k;
  const isDefault = JSON.stringify(value) === JSON.stringify(def);
  const id = `setting-${k}`;
  const defText = meta.kind === 'days' ? (def as number[]).map(reminderLabel).join(', ') : `${(def as number).toLocaleString('fr-FR')} ${meta.unit}`;
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="font-bold">
        {t(`adm.settings.key.${key}`)}
      </label>
      <span className="text-sm text-ink-2">{t(`adm.settings.help.${key}`)}</span>
      {meta.kind === 'number' ? (
        <div className="flex items-center gap-2">
          <input
            id={id}
            type="number"
            inputMode="decimal"
            className={`${adminInput.replace('w-full ', '')} w-28 tabular-nums`}
            min={meta.min}
            max={meta.max}
            step={meta.step}
            value={Number.isFinite(value as number) ? String(value) : ''}
            disabled={disabled}
            aria-invalid={!!error}
            onChange={(e) => onChange((e.target.value === '' ? Number.NaN : Number(e.target.value)) as Settings[K])}
          />
          <span className="text-ink-2">{meta.unit}</span>
          <span className="text-[13px] text-muted">
            {t('adm.settings.bounds', { min: meta.min, max: meta.max })}
          </span>
        </div>
      ) : (
        <DaysEditor id={id} days={value as number[]} disabled={disabled} min={meta.min} max={meta.max} maxItems={meta.maxItems} onChange={(d) => onChange(d as Settings[K])} />
      )}
      {error && <span className="text-sm font-bold text-alert">{error}</span>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
        <span>
          {t('adm.settings.spec', { value: defText, ref: meta.ref })}
        </span>
        {!isDefault && !disabled && (
          <button type="button" className="inline-flex items-center gap-1 font-bold text-emerald hover:underline" onClick={() => onChange((Array.isArray(def) ? [...def] : def) as Settings[K])}>
            <RotateCcw className="size-3.5" aria-hidden />
            {t('adm.settings.reset')}
          </button>
        )}
        {changed && (
          <span>{t('adm.settings.changedBy', { date: dateTime(changed.at), name: changed.by ?? '—' })}</span>
        )}
      </div>
    </div>
  );
}

/** Rappels de paiement : liste de jours (J‑5, J0, J+3…), ajout et retrait. */
function DaysEditor({ id, days, disabled, min, max, maxItems, onChange }: { id: string; days: number[]; disabled: boolean; min: number; max: number; maxItems: number; onChange: (d: number[]) => void }) {
  const { t } = useTranslation();
  const [add, setAdd] = useState('');
  const n = Number(add);
  const valid = add !== '' && Number.isInteger(n) && n >= min && n <= max && !days.includes(n);
  return (
    <div className="grid gap-2">
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0" aria-label={t('adm.settings.key.reminderDaysLeft')}>
        {days.map((d) => (
          <li key={d} className="inline-flex items-center gap-1 rounded-full bg-info-soft py-1 pr-1 pl-3 font-bold text-info tabular-nums">
            {reminderLabel(d)}
            {!disabled && (
              <button type="button" className="grid size-6 place-items-center rounded-full hover:bg-info/15" aria-label={t('adm.settings.removeDay', { day: reminderLabel(d) })} onClick={() => onChange(days.filter((x) => x !== d))}>
                <X className="size-3.5" aria-hidden />
              </button>
            )}
          </li>
        ))}
      </ul>
      {!disabled && days.length < maxItems && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            id={id}
            type="number"
            className={`${adminInput.replace('w-full ', '')} w-24 tabular-nums`}
            min={min}
            max={max}
            step={1}
            value={add}
            onChange={(e) => setAdd(e.target.value)}
            aria-describedby={`${id}-hint`}
          />
          <Button size="sm" disabled={!valid} onClick={() => { onChange(sortReminderDays([...days, n])); setAdd(''); }}>
            <Plus aria-hidden />
            {t('adm.settings.addDay')}
          </Button>
          <span id={`${id}-hint`} className="text-[13px] text-muted">
            {t('adm.settings.daysHint')}
          </span>
        </div>
      )}
    </div>
  );
}

// ───────────── Équipe et rôles ─────────────

interface StaffUser {
  id: string;
  fullName: string;
  role: (typeof STAFF_ROLES)[number];
  email: string | null;
  phone: string | null;
  status: 'active' | 'suspended';
  mfaEnabled: boolean;
  lastActiveAt: string | null;
}

function TeamTab({ manager, selfId }: { manager: boolean; selfId: string }) {
  const { t } = useTranslation();
  const users = useApi<StaffUser[]>('/users?scope=staff');
  const [flash, setFlash] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function update(u: StaffUser, body: Partial<Pick<StaffUser, 'role' | 'status'>>, question: string) {
    if (!window.confirm(question)) return;
    setBusy(u.id);
    setFlash(null);
    try {
      await api(`/users/${u.id}`, { method: 'PATCH', body });
      users.reload();
      setFlash({ tone: 'success', text: t('adm.team.done', { name: u.fullName }) });
    } catch (e) {
      setFlash({ tone: 'error', text: errorMessage(t, e) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <p className="mt-0 mb-4 max-w-3xl text-ink-2">{t(manager ? 'adm.team.intro' : 'adm.team.introReadOnly')}</p>
      {flash && (
        <div className="mb-3">
          <Notice tone={flash.tone}>{flash.text}</Notice>
        </div>
      )}
      {!users.data ? (
        users.loading ? <Skeleton rows={4} /> : <LoadError error={users.error} onRetry={users.reload} />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left text-[15px]">
            <thead className="border-b border-line text-[13px] text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-bold">{t('adm.team.col.person')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.team.col.role')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.team.col.security')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.team.col.lastActive')}</th>
                <th className="px-4 py-3 font-bold">
                  <span className="sr-only">{t('adm.subs.col.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.data.map((u) => {
                const self = u.id === selfId;
                const editable = manager && !self && busy !== u.id;
                return (
                  <tr key={u.id} className="border-b border-line-2 last:border-0">
                    <td className="px-4 py-3">
                      <b>{u.fullName}</b>
                      {self && <span className="ml-2 text-sm text-muted">{t('adm.team.you')}</span>}
                      <div className="text-muted">{u.email ?? u.phone ?? '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      {editable ? (
                        <select
                          className={adminSelect}
                          value={u.role}
                          aria-label={t('adm.team.roleOf', { name: u.fullName })}
                          onChange={(e) => {
                            const role = e.target.value as StaffUser['role'];
                            void update(u, { role }, t('adm.team.confirmRole', { name: u.fullName, role: t(`roles.${role}`) }));
                          }}
                        >
                          {STAFF_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {t(`roles.${r}`)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        t(`roles.${u.role}`)
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {u.status === 'active' ? <Pill tone="ok">{t('adm.team.active')}</Pill> : <Pill tone="alert">{t('adm.team.suspended')}</Pill>}
                        {u.mfaEnabled ? (
                          <Pill tone="ok">
                            <ShieldCheck className="size-3.5" aria-hidden />
                            {t('adm.team.mfaOn')}
                          </Pill>
                        ) : (
                          <Pill tone="watch">
                            <KeyRound className="size-3.5" aria-hidden />
                            {t('adm.team.mfaOff')}
                          </Pill>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-2">{u.lastActiveAt ? timeAgo(t, u.lastActiveAt) : t('adm.team.never')}</td>
                    <td className="px-4 py-3 text-right">
                      {editable &&
                        (u.status === 'active' ? (
                          <Button size="sm" variant="dangerOutline" onClick={() => void update(u, { status: 'suspended' }, t('adm.team.confirmSuspend', { name: u.fullName }))}>
                            {t('adm.team.suspend')}
                          </Button>
                        ) : (
                          <Button size="sm" onClick={() => void update(u, { status: 'active' }, t('adm.team.confirmReactivate', { name: u.fullName }))}>
                            {t('adm.team.reactivate')}
                          </Button>
                        ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-2 text-sm text-muted">{t('adm.team.addLater')}</p>

      <h2 className="section-title">{t('adm.team.matrix')}</h2>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left text-[15px]">
          <thead className="border-b border-line text-[13px] text-muted uppercase">
            <tr>
              <th className="px-4 py-3 font-bold">{t('adm.team.col.permission')}</th>
              {STAFF_ROLES.map((r) => (
                <th key={r} className="px-3 py-3 text-center font-bold">
                  {t(`roles.${r}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PERMISSIONS.map((p) => (
              <tr key={p.key} className="border-b border-line-2 last:border-0">
                <td className="px-4 py-2.5">{t(`adm.team.perm.${p.key}`)}</td>
                {STAFF_ROLES.map((r) => (
                  <td key={r} className="px-3 py-2.5 text-center">
                    {p.roles.includes(r) ? (
                      <Check className="inline size-5 text-ok" aria-label={t('common.yes')} />
                    ) : (
                      <span className="text-muted" aria-label={t('common.no')}>
                        —
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-muted">{t('adm.team.matrixNote')}</p>
    </>
  );
}

// ───────────── Langues ─────────────

function countKeys(o: unknown): number {
  if (typeof o === 'string') return o.trim() ? 1 : 0;
  if (o && typeof o === 'object') return Object.values(o).reduce<number>((s, x) => s + countKeys(x), 0);
  return 0;
}

function LanguagesTab() {
  const { t } = useTranslation();
  const total = countKeys(fr);
  const files: Record<string, unknown> = { fr, wo, ff, srr };
  return (
    <>
      <p className="mt-0 mb-4 max-w-3xl text-ink-2">{t('adm.langs.intro')}</p>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {LANGUAGES.map((l) => {
          const done = countKeys(files[l.code]);
          const ready = TRANSLATED.includes(l.code);
          const pct = Math.round((done / total) * 100);
          return (
            <div key={l.code} className="card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-lg">{l.name}</b>
                <span className="ml-auto">
                  {ready ? <Pill tone="ok">{t('adm.langs.ready')}</Pill> : <Pill tone="watch">{t('adm.langs.waiting')}</Pill>}
                </span>
              </div>
              <div className="mt-3 h-2.5 rounded-full bg-line-2" aria-hidden>
                <div className="h-full rounded-full bg-emerald" style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-1.5 text-sm text-ink-2 tabular-nums">{t('adm.langs.progress', { done, total, pct })}</div>
              {!ready && <p className="mt-2 mb-0 text-[13px] text-muted">{t('adm.langs.fallback')}</p>}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-muted">{t('adm.langs.sms')}</p>
    </>
  );
}

// ───────────── Intégrations ─────────────

interface Integrations {
  environment: string;
  sms: { provider: string; live: boolean };
  payment: { provider: string; live: boolean; methods: string[] };
  maps: { provider: string; live: boolean };
  collars: { ingest: string; live: boolean };
}

function IntegrationsTab() {
  const { t } = useTranslation();
  const r = useApi<Integrations>('/settings/integrations');
  if (!r.data) return r.loading ? <Skeleton rows={4} /> : <LoadError error={r.error} onRetry={r.reload} />;
  const items: { key: keyof Omit<Integrations, 'environment'>; icon: LucideIcon }[] = [
    { key: 'sms', icon: MessageSquareText },
    { key: 'payment', icon: Wallet },
    { key: 'maps', icon: MapIcon },
    { key: 'collars', icon: Radio },
  ];
  return (
    <>
      <p className="mt-0 mb-4 max-w-3xl text-ink-2">{t('adm.integ.intro')}</p>
      <div className="grid gap-3 md:grid-cols-2">
        {items.map(({ key, icon: Icon }) => {
          const live = r.data![key].live;
          return (
            <div key={key} className="card flex gap-3 p-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sage text-forest">
                <Icon className="size-6" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-lg">{t(`adm.integ.${key}.title`)}</b>
                  <span className="ml-auto">
                    {live ? <Pill tone="ok">{t('adm.integ.live')}</Pill> : <Pill tone="watch">{t('adm.integ.simulated')}</Pill>}
                  </span>
                </div>
                <p className="mt-1 mb-0 text-ink-2">{t(`adm.integ.${key}.now`)}</p>
                <p className="mt-1 mb-0 text-sm text-muted">{t(`adm.integ.${key}.next`)}</p>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-muted">{t('adm.integ.secrets')}</p>
    </>
  );
}

// ───────────── Journal d'audit ─────────────

interface AuditItem {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  data: unknown;
  at: string;
  actor: { id: string; fullName: string; role: string } | null;
}
interface AuditFacets {
  entities: string[];
  actions: string[];
  actors: { id: string; fullName: string; role: string }[];
}

const PAGE = 25;

function AuditTab() {
  const { t } = useTranslation();
  const facets = useApi<AuditFacets>('/audit/facets');
  const [f, setF] = useState({ entity: '', action: '', actorId: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const qs = new URLSearchParams();
  if (f.entity) qs.set('entity', f.entity);
  if (f.action) qs.set('action', f.action);
  if (f.actorId) qs.set('actorId', f.actorId);
  if (f.from) qs.set('from', new Date(`${f.from}T00:00:00Z`).toISOString());
  // « jusqu'au » inclus : on prend le lendemain à minuit.
  if (f.to) qs.set('to', new Date(Date.parse(`${f.to}T00:00:00Z`) + 86_400_000).toISOString());
  const list = useApi<{ items: AuditItem[]; total: number }>(`/audit?${qs}&page=${page}&limit=${PAGE}`);
  const setFilter = (k: keyof typeof f, v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    setPage(1);
  };
  const label = (key: string, fallback: string) => t(key, { defaultValue: fallback });

  async function exportCsv() {
    setError(null);
    try {
      await downloadFile(`/audit/export.csv?${qs}`, `xellou-audit-${new Date().toISOString().slice(0, 10)}.csv`);
    } catch (e) {
      setError(errorMessage(t, e));
    }
  }

  return (
    <>
      <p className="mt-0 mb-4 max-w-3xl text-ink-2">{t('adm.audit.intro')}</p>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Filter label={t('adm.audit.entity')}>
          <select className={adminSelect} value={f.entity} onChange={(e) => setFilter('entity', e.target.value)}>
            <option value="">{t('adm.audit.all')}</option>
            {facets.data?.entities.map((x) => (
              <option key={x} value={x}>
                {label(`adm.audit.entities.${x}`, x)}
              </option>
            ))}
          </select>
        </Filter>
        <Filter label={t('adm.audit.action')}>
          <select className={adminSelect} value={f.action} onChange={(e) => setFilter('action', e.target.value)}>
            <option value="">{t('adm.audit.all')}</option>
            {facets.data?.actions.map((x) => (
              <option key={x} value={x}>
                {label(`adm.audit.actions.${x.replace(/\./g, '_')}`, x)}
              </option>
            ))}
          </select>
        </Filter>
        <Filter label={t('adm.audit.actor')}>
          <select className={adminSelect} value={f.actorId} onChange={(e) => setFilter('actorId', e.target.value)}>
            <option value="">{t('adm.audit.all')}</option>
            {facets.data?.actors.map((x) => (
              <option key={x.id} value={x.id}>
                {x.fullName}
              </option>
            ))}
          </select>
        </Filter>
        <Filter label={t('adm.audit.from')}>
          <input type="date" className={`${adminInput.replace('w-full ', '')} w-auto`} value={f.from} onChange={(e) => setFilter('from', e.target.value)} />
        </Filter>
        <Filter label={t('adm.audit.to')}>
          <input type="date" className={`${adminInput.replace('w-full ', '')} w-auto`} value={f.to} onChange={(e) => setFilter('to', e.target.value)} />
        </Filter>
        <Button size="sm" className="ml-auto" onClick={() => void exportCsv()}>
          <Download aria-hidden />
          {t('adm.reports.csv')}
        </Button>
      </div>
      {error && (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {!list.data ? (
        list.loading ? <Skeleton rows={6} /> : <LoadError error={list.error} onRetry={list.reload} />
      ) : list.data.items.length === 0 ? (
        <p className="card m-0 p-6 text-center text-ink-2">{t('adm.audit.empty')}</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[860px] border-collapse text-left text-[15px]">
            <thead className="border-b border-line text-[13px] text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-bold">{t('adm.reports.col.date')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.audit.actor')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.audit.action')}</th>
                <th className="px-4 py-3 font-bold">{t('adm.audit.details')}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((a) => (
                <tr key={a.id} className="border-b border-line-2 align-top last:border-0">
                  <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">{dateTime(a.at)}</td>
                  <td className="px-4 py-2.5">
                    {a.actor ? (
                      <>
                        <b>{a.actor.fullName}</b>
                        <div className="text-muted">{t(`roles.${a.actor.role}`)}</div>
                      </>
                    ) : (
                      <span className="text-muted">{t('adm.audit.system')}</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5">
                    <b>{label(`adm.audit.actions.${a.action.replace(/\./g, '_')}`, a.action)}</b>
                    <div className="text-muted">
                      {label(`adm.audit.entities.${a.entity}`, a.entity)}
                      {a.entityId && <span className="font-mono text-[13px]"> · {a.entityId.slice(0, 8)}</span>}
                    </div>
                  </td>
                  <td className="max-w-[28rem] px-4 py-2.5">
                    <AuditData data={a.data} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.data && list.data.total > PAGE && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          <span className="mr-2 text-muted tabular-nums">
            {(page - 1) * PAGE + 1}–{Math.min(page * PAGE, list.data.total)} / {list.data.total}
          </span>
          <Button size="sm" disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t('common.previous')}
          </Button>
          <Button size="sm" disabled={page * PAGE >= list.data.total} onClick={() => setPage(page + 1)}>
            {t('common.next')}
          </Button>
        </div>
      )}
    </>
  );
}

function Filter({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1 text-sm font-bold text-ink-2">
      {label}
      {children}
    </label>
  );
}

/** Détails : « avant → après » pour les changements, sinon les champs simples. */
function AuditData({ data }: { data: unknown }) {
  const { t } = useTranslation();
  if (!data || typeof data !== 'object') return <span className="text-muted">—</span>;
  const show = (v: unknown) => (Array.isArray(v) ? v.join(', ') : typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v));
  const entries = Object.entries(data as Record<string, unknown>).slice(0, 6);
  return (
    <ul className="m-0 grid list-none gap-0.5 p-0 text-[13.5px]">
      {entries.map(([k, v]) => {
        const change = v && typeof v === 'object' && 'from' in v && 'to' in v ? (v as { from: unknown; to: unknown }) : null;
        return (
          <li key={k} className="break-words">
            <span className="text-muted">{t(`adm.settings.key.${k}`, { defaultValue: k })} : </span>
            {change ? (
              <>
                {show(change.from)} → <b>{show(change.to)}</b>
              </>
            ) : (
              show(v)
            )}
          </li>
        );
      })}
    </ul>
  );
}
