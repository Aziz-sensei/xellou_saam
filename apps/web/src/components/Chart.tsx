import { type ReactNode, useEffect, useRef, useState } from 'react';

/**
 * Courbes légères en SVG (pas de bibliothèque : quelques centaines de points suffisent ici).
 * Une seule série par graphique, un seul axe ; le seuil est nommé en toutes lettres.
 * Survol / toucher : trait vertical + bulle avec la valeur.
 */

const PAD = { top: 14, right: 12, bottom: 26, left: 40 };
const INK = 'var(--color-ink-2)';
const MUTED = 'var(--color-muted)';
const GRID = 'var(--color-line-2)';

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e!.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(6));
  // La dernière graduation couvre toujours la valeur la plus haute (seuil ou ligne de référence compris).
  const last = out.at(-1);
  if (last === undefined || last < max - 1e-9) out.push(+((last ?? min) + step).toFixed(6));
  return out;
}

function Tooltip({ x, width, children }: { x: number; width: number; children: ReactNode }) {
  const left = Math.min(Math.max(x, 70), width - 70);
  return (
    <div
      className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-center text-xs leading-tight whitespace-nowrap text-ink shadow-[var(--shadow-float)]"
      style={{ left }}
    >
      {children}
    </div>
  );
}

export interface LinePoint {
  t: number;
  v: number | null;
}

export function LineChart({
  points,
  from,
  to,
  height = 180,
  color = 'var(--color-emerald)',
  domain,
  threshold,
  format,
  timeLabel,
  label,
  maxGapMs,
}: {
  points: LinePoint[];
  from: number;
  to: number;
  height?: number;
  color?: string;
  /** Bornes minimales de l'axe (élargies si les données dépassent). */
  domain: [number, number];
  threshold?: { value: number; label: string };
  format: (v: number) => string;
  timeLabel: (t: number) => string;
  /** Résumé lu par les lecteurs d'écran. */
  label: string;
  /** Au-delà de cet écart entre deux points, la courbe est interrompue (pas de données inventées). */
  maxGapMs: number;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const vals = points.flatMap((p) => (p.v === null ? [] : [p.v]));
  const lo = Math.min(domain[0], ...vals, threshold?.value ?? Infinity);
  const hi = Math.max(domain[1], ...vals, threshold?.value ?? -Infinity);
  const ticks = niceTicks(lo, hi);
  const yMin = Math.min(lo, ticks[0] ?? lo);
  const yMax = Math.max(hi, ticks.at(-1) ?? hi);
  const iw = Math.max(0, width - PAD.left - PAD.right);
  const ih = height - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + ((t - from) / (to - from || 1)) * iw;
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin || 1)) * ih;

  // Segments continus (coupés aux trous de données).
  const segments: LinePoint[][] = [];
  let cur: LinePoint[] = [];
  let prev: LinePoint | null = null;
  for (const p of points) {
    if (p.v === null || (prev && p.t - prev.t > maxGapMs)) {
      if (cur.length) segments.push(cur);
      cur = [];
    }
    if (p.v !== null) cur.push(p);
    prev = p.v === null ? prev : p;
  }
  if (cur.length) segments.push(cur);

  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => from + f * (to - from));
  const shown = points.filter((p) => p.v !== null);
  const h = hover !== null ? shown[hover] : undefined;

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    if (!shown.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const t = from + ((e.clientX - rect.left - PAD.left) / (iw || 1)) * (to - from);
    let best = 0;
    for (let i = 1; i < shown.length; i++) {
      if (Math.abs(shown[i]!.t - t) < Math.abs(shown[best]!.t - t)) best = i;
    }
    setHover(best);
  }

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          className="block touch-pan-y"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={GRID} />
              <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" fontSize={11.5} fill={MUTED}>
                {format(v)}
              </text>
            </g>
          ))}
          {xTicks.map((t, i) => (
            <text
              key={t}
              x={x(t)}
              y={height - 7}
              textAnchor={i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}
              fontSize={11.5}
              fill={MUTED}
            >
              {timeLabel(t)}
            </text>
          ))}
          {segments.map((s, i) =>
            s.length === 1 ? (
              <circle key={i} cx={x(s[0]!.t)} cy={y(s[0]!.v!)} r={3} fill={color} />
            ) : (
              <polyline
                key={i}
                points={s.map((p) => `${x(p.t)},${y(p.v!)}`).join(' ')}
                fill="none"
                stroke={color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ),
          )}
          {threshold && (
            <g>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(threshold.value)}
                y2={y(threshold.value)}
                stroke="var(--color-alert)"
                strokeDasharray="5 4"
                strokeWidth={1.5}
              />
              <text
                x={width - PAD.right}
                y={y(threshold.value) - 5}
                textAnchor="end"
                fontSize={12}
                fontWeight={700}
                stroke="var(--color-surface)"
                strokeWidth={4}
                paintOrder="stroke"
                fill="var(--color-alert)"
              >
                {threshold.label}
              </text>
            </g>
          )}
          {h && (
            <g>
              <line x1={x(h.t)} x2={x(h.t)} y1={PAD.top} y2={PAD.top + ih} stroke={INK} strokeOpacity={0.35} />
              <circle cx={x(h.t)} cy={y(h.v!)} r={5} fill={color} stroke="var(--color-surface)" strokeWidth={2} />
            </g>
          )}
        </svg>
      )}
      {h && (
        <Tooltip x={x(h.t)} width={width}>
          <b className="block text-sm">{format(h.v!)}</b>
          <span className="text-muted">{timeLabel(h.t)}</span>
        </Tooltip>
      )}
    </div>
  );
}

export interface Bar {
  key: string;
  label: string;
  v: number | null;
  /** Valeur estimée (journée incomplète) : barre plus claire. */
  partial?: boolean;
  tip: string;
}

export function BarChart({
  bars,
  height = 180,
  color = 'var(--color-emerald)',
  reference,
  format,
  label,
}: {
  bars: Bar[];
  height?: number;
  color?: string;
  reference?: { value: number; label: string };
  format: (v: number) => string;
  label: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const vals = bars.flatMap((b) => (b.v === null ? [] : [b.v]));
  const ticks = niceTicks(0, Math.max(1, ...vals, reference?.value ?? 0));
  const yMax = ticks.at(-1) ?? 1;
  const iw = Math.max(0, width - PAD.left - PAD.right);
  const ih = height - PAD.top - PAD.bottom;
  const slot = bars.length ? iw / bars.length : 0;
  const bw = Math.max(4, Math.min(44, slot - 8));
  const y = (v: number) => PAD.top + (1 - v / yMax) * ih;
  const cx = (i: number) => PAD.left + slot * i + slot / 2;
  const h = hover !== null ? bars[hover] : undefined;

  return (
    <div ref={ref} className="relative w-full" style={{ height }}>
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={label} className="block">
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} stroke={GRID} />
              <text x={PAD.left - 6} y={y(v) + 4} textAnchor="end" fontSize={11.5} fill={MUTED}>
                {format(v)}
              </text>
            </g>
          ))}
          {bars.map((b, i) => {
            const top = b.v === null ? null : y(b.v);
            const r = 4;
            return (
              <g
                key={b.key}
                onPointerEnter={() => setHover(i)}
                onPointerDown={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
              >
                {/* zone de survol plus grande que la barre */}
                <rect x={cx(i) - slot / 2} y={PAD.top} width={slot} height={ih} fill="transparent" />
                {top !== null && b.v! > 0 && (
                  <path
                    d={`M${cx(i) - bw / 2},${PAD.top + ih} V${top + r} q0,-${r} ${r},-${r} H${cx(i) + bw / 2 - r} q${r},0 ${r},${r} V${PAD.top + ih} Z`}
                    fill={color}
                    fillOpacity={b.partial ? 0.45 : 1}
                  />
                )}
                <text x={cx(i)} y={height - 7} textAnchor="middle" fontSize={11.5} fill={MUTED}>
                  {b.label}
                </text>
              </g>
            );
          })}
          {reference && (
            <g pointerEvents="none">
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(reference.value)}
                y2={y(reference.value)}
                stroke={INK}
                strokeDasharray="5 4"
                strokeWidth={1.5}
              />
              <text
                x={width - PAD.right}
                y={y(reference.value) - 5}
                textAnchor="end"
                fontSize={12}
                fontWeight={700}
                stroke="var(--color-surface)"
                strokeWidth={4}
                paintOrder="stroke"
                fill={INK}
              >
                {reference.label}
              </text>
            </g>
          )}
        </svg>
      )}
      {h && (
        <Tooltip x={cx(hover!)} width={width}>
          <b className="block text-sm">{h.v === null ? '—' : format(h.v)}</b>
          <span className="text-muted">{h.tip}</span>
        </Tooltip>
      )}
    </div>
  );
}
