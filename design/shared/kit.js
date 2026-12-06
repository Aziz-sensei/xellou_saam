/* XELLOU SAM — Kit graphique partagé des maquettes (phase 0, prototype non fonctionnel).
   Génère des graphiques et cartes SVG stylés par les variables CSS de chaque concept.
   Ne contient aucune logique métier. */
window.Kit = (function () {
  const NB = ' ';
  const fmt = (n, d = 0) => n == null ? '—' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/ /g, NB);
  const fcfa = n => fmt(n) + NB + 'FCFA';
  const i = (name, cls = '') => `<i data-lucide="${name}" class="${cls}" aria-hidden="true"></i>`;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const initials = n => { const w = n.split(/[\s-]+/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase(); };

  function scale(vals, min, max, h, pad = 0) {
    const lo = min ?? Math.min(...vals), hi = max ?? Math.max(...vals);
    const r = hi - lo || 1;
    return v => pad + (h - 2 * pad) * (1 - (v - lo) / r);
  }
  function pathFrom(pts, smooth = true) {
    if (!smooth) return pts.map((p, k) => (k ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let k = 1; k < pts.length; k++) {
      const [x0, y0] = pts[k - 1], [x1, y1] = pts[k], cx = (x0 + x1) / 2;
      d += ` C${cx.toFixed(1)} ${y0.toFixed(1)} ${cx.toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    }
    return d;
  }

  function spark(vals, o = {}) {
    const w = o.w || 120, h = o.h || 36, c = o.color || 'var(--c1)';
    const y = scale(vals, o.min, o.max, h, 3), dx = w / (vals.length - 1);
    const pts = vals.map((v, k) => [k * dx, y(v)]);
    const d = pathFrom(pts, o.smooth !== false);
    const id = 'sg' + Math.random().toString(36).slice(2, 8);
    const fill = o.fill === false ? '' : `<defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".28"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient></defs><path d="${d} L${w} ${h} L0 ${h} Z" fill="url(#${id})"/>`;
    const dot = o.dot ? `<circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="2.6" fill="${c}"/>` : '';
    return `<svg class="k-spark" viewBox="0 0 ${w} ${h}" width="100%" height="${h}" preserveAspectRatio="none" role="img" aria-label="${esc(o.label || 'Tendance')}">${fill}<path d="${d}" fill="none" stroke="${c}" stroke-width="${o.sw || 1.8}" stroke-linecap="round" vector-effect="non-scaling-stroke"/>${dot}</svg>`;
  }

  /* Graphique linéaire / aires multi-séries avec seuil optionnel */
  function line(o) {
    const w = o.w || 640, h = o.h || 220, L = o.left ?? 40, R = 12, T = 14, B = 26;
    const all = o.series.flatMap(s => s.values).concat(o.thr ? [o.thr.v] : []);
    const min = o.min ?? Math.min(...all), max = o.max ?? Math.max(...all);
    const iw = w - L - R, ih = h - T - B;
    const n = o.series[0].values.length, dx = iw / (n - 1);
    const Y = v => T + ih * (1 - (v - min) / (max - min || 1));
    const ticks = o.ticks || 4, f = o.fmtY || (v => fmt(v));
    let g = '';
    for (let t = 0; t <= ticks; t++) {
      const v = min + (max - min) * t / ticks, yy = Y(v);
      g += `<line x1="${L}" x2="${w - R}" y1="${yy}" y2="${yy}" class="k-grid"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end" class="k-tick">${f(v)}</text>`;
    }
    const every = o.xEvery || Math.ceil(n / 8);
    (o.labels || []).forEach((lb, k) => { if (k % every === 0 || k === n - 1) g += `<text x="${L + k * dx}" y="${h - 6}" text-anchor="middle" class="k-tick">${lb}</text>`; });
    let s = '';
    o.series.forEach((se, si) => {
      const pts = se.values.map((v, k) => [L + k * dx, Y(v)]);
      const d = pathFrom(pts, se.smooth !== false);
      const id = 'lg' + si + Math.random().toString(36).slice(2, 7);
      if (se.fill) s += `<defs><linearGradient id="${id}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${se.color}" stop-opacity="${se.fillOpacity ?? .22}"/><stop offset="1" stop-color="${se.color}" stop-opacity="0"/></linearGradient></defs><path d="${d} L${L + iw} ${T + ih} L${L} ${T + ih} Z" fill="url(#${id})"/>`;
      s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="${se.sw || 2.2}" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''} stroke-linecap="round" stroke-linejoin="round"/>`;
      if (se.dots) pts.forEach(p => s += `<circle cx="${p[0]}" cy="${p[1]}" r="3" fill="var(--surface, #fff)" stroke="${se.color}" stroke-width="2"/>`);
      if (se.end) { const p = pts.at(-1); s += `<circle cx="${p[0]}" cy="${p[1]}" r="4.5" fill="${se.color}"/><circle cx="${p[0]}" cy="${p[1]}" r="9" fill="${se.color}" opacity=".18"/>`; }
    });
    if (o.thr) {
      const yy = Y(o.thr.v);
      s += `<line x1="${L}" x2="${w - R}" y1="${yy}" y2="${yy}" stroke="${o.thr.color || 'var(--danger)'}" stroke-dasharray="5 4" stroke-width="1.4"/><text x="${w - R}" y="${yy - 6}" text-anchor="end" class="k-thr" fill="${o.thr.color || 'var(--danger)'}">${o.thr.label}</text>`;
    }
    return `<svg class="k-chart" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(o.label || 'Graphique')}">${g}${s}</svg>`;
  }

  /* Barres simples ou empilées */
  function bars(o) {
    const w = o.w || 640, h = o.h || 200, L = o.left ?? 34, R = 8, T = 10, B = 24;
    const stacks = o.stacks || [{ values: o.values, color: o.color || 'var(--c1)' }];
    const n = stacks[0].values.length;
    const totals = Array.from({ length: n }, (_, k) => stacks.reduce((a, s) => a + s.values[k], 0));
    const max = o.max || Math.max(...totals) * 1.1;
    const iw = w - L - R, ih = h - T - B, bw = iw / n, gap = bw * (o.gap ?? .34);
    let g = '';
    const ticks = o.ticks ?? 3;
    for (let t = 0; t <= ticks; t++) { const v = max * t / ticks, y = T + ih * (1 - t / ticks); g += `<line x1="${L}" x2="${w - R}" y1="${y}" y2="${y}" class="k-grid"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" class="k-tick">${(o.fmtY || fmt)(v)}</text>`; }
    let s = '';
    for (let k = 0; k < n; k++) {
      let acc = 0;
      stacks.forEach((st, si) => {
        const v = st.values[k], bh = ih * v / max, y = T + ih - acc - bh;
        const rx = si === stacks.length - 1 ? (o.radius ?? 3) : 0;
        s += `<rect x="${L + k * bw + gap / 2}" y="${y}" width="${bw - gap}" height="${Math.max(bh, 0)}" rx="${rx}" fill="${st.color}" ${o.hi != null && o.hi !== k ? 'opacity=".45"' : ''}/>`;
        acc += bh;
      });
      if (o.labels) s += `<text x="${L + k * bw + bw / 2}" y="${h - 6}" text-anchor="middle" class="k-tick">${o.labels[k]}</text>`;
    }
    return `<svg class="k-chart" viewBox="0 0 ${w} ${h}" width="100%" role="img" aria-label="${esc(o.label || 'Histogramme')}">${g}${s}</svg>`;
  }

  /* Anneau segmenté */
  function donut(segs, o = {}) {
    const size = o.size || 160, sw = o.stroke || 18, r = (size - sw) / 2, C = 2 * Math.PI * r, gap = o.gap ?? 3;
    const tot = segs.reduce((a, s) => a + s.v, 0);
    let off = 0, s = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${o.track || 'var(--track)'}" stroke-width="${sw}"/>`;
    segs.forEach(sg => {
      const len = C * sg.v / tot;
      s += `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${sg.color}" stroke-width="${sw}" stroke-dasharray="${Math.max(len - gap, .1)} ${C}" stroke-dashoffset="${-off}" stroke-linecap="${o.cap || 'butt'}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`;
      off += len;
    });
    const center = o.center ? `<text x="50%" y="${size / 2 - 2}" text-anchor="middle" class="k-donut-v">${o.center}</text><text x="50%" y="${size / 2 + 16}" text-anchor="middle" class="k-donut-l">${o.sub || ''}</text>` : '';
    return `<svg class="k-donut" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${esc(o.label || 'Répartition')}">${s}${center}</svg>`;
  }

  function ring(pct, o = {}) {
    const size = o.size || 64, sw = o.stroke || 6, r = (size - sw) / 2, C = 2 * Math.PI * r;
    return `<svg class="k-ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${pct} %"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${o.track || 'var(--track)'}" stroke-width="${sw}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${o.color || 'var(--c1)'}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${C * pct / 100} ${C}" transform="rotate(-90 ${size / 2} ${size / 2})"/>${o.label !== false ? `<text x="50%" y="54%" text-anchor="middle" dominant-baseline="middle" class="k-ring-t">${o.text ?? pct + '%'}</text>` : ''}</svg>`;
  }

  /* Carte d'exploitation stylisée (Ferme Keur Moussa) — 1000 × 600 */
  const trees = [[90, 90], [140, 470], [180, 150], [760, 90], [840, 260], [930, 410], [120, 330], [700, 520], [560, 540], [60, 210], [880, 80], [980, 140], [30, 420], [640, 60], [380, 560]];
  function farmMap(o = {}) {
    const A = o.animals || [];
    let s = `<rect class="m-bg" width="1000" height="600"/>`;
    s += `<path class="m-field" d="M40 40 L210 30 L230 150 L60 170 Z"/><path class="m-field" d="M760 380 L980 360 L990 590 L780 590 Z" opacity=".6"/><path class="m-field" d="M30 470 L250 450 L270 590 L20 590 Z"/><path class="m-field alt" d="M620 20 L800 10 L810 120 L640 130 Z"/>`;
    s += `<path class="m-water" d="M820 -10 C840 80 880 140 930 200 S1000 270 1010 300"/>`;
    s += `<path class="m-road" d="M-10 525 C200 560 420 590 620 575 S900 500 1010 470"/><path class="m-track" d="M100 -10 C160 90 260 200 395 300"/><path class="m-track" d="M395 300 C470 360 560 450 600 590"/>`;
    trees.forEach(t => s += `<circle class="m-tree" cx="${t[0]}" cy="${t[1]}" r="9"/>`);
    if (o.zones !== false) {
      s += `<path class="m-zone-warn" d="M215 115 L570 75 L755 195 L735 445 L475 540 L230 450 L160 280 Z"/>`;
      s += `<path class="m-zone-ok" d="M250 140 L560 110 L720 210 L700 420 L470 500 L260 420 L200 280 Z"/>`;
      s += `<path class="m-zone-no" d="M790 330 L960 300 L980 520 L820 560 Z"/>`;
      if (o.zoneLabels !== false) s += `<text class="m-zlabel" x="270" y="168">Parcours principal · zone autorisée</text><text class="m-zlabel no" x="815" y="352">Zone interdite</text>`;
    }
    s += `<g class="m-build"><rect x="365" y="280" width="46" height="34" rx="4"/><rect x="420" y="290" width="22" height="22" rx="3"/></g><text class="m-label sm" x="360" y="272">Enclos</text>`;
    if (o.trail) s += `<path class="m-trail" d="M520 250 C590 230 640 190 700 180 S820 170 905 180"/>`;
    A.forEach(a => {
      const st = a.status;
      s += `<g class="m-animal ${st}" transform="translate(${a.x} ${a.y})">${st === 'alert' ? '<circle class="m-pulse" r="12"/>' : ''}<circle class="m-dot" r="${o.r || 8}"/>${o.labels ? `<text class="m-alabel" x="13" y="4">${a.name}</text>` : ''}</g>`;
    });
    if (o.vet) s += `<g class="m-vet" transform="translate(120 560)"><circle r="11"/><path d="M-4 0 H4 M0 -4 V4" stroke-width="2.4"/></g>`;
    return `<svg class="m-map" viewBox="0 0 1000 600" preserveAspectRatio="${o.par || 'xMidYMid slice'}" role="img" aria-label="Carte de l'exploitation">${s}</svg>`;
  }

  /* Sénégal schématique — 400 × 300 */
  const SN = 'M68.2 45.5 L80.6 16.3 L117.8 15 L161.2 6.5 L204.6 8.5 L235.6 39 L269.7 71.5 L297.6 94.3 L322.4 123.5 L337.9 152.8 L350.3 191.8 L384.4 250.3 L381.3 281.5 L328.6 284 L272.8 268.5 L241.8 264.6 L148.8 264.6 L86.8 279.5 L52.7 281.5 L52.7 239.9 L111.6 234 L173.6 227.5 L235.6 217.8 L223.2 203.5 L148.8 204.8 L65.1 204.8 L52.7 191.8 L40.3 159.3 L24.8 138.5 L4.3 130.7 L27.9 120.3 L46.5 94.3 L62 65 Z';
  const RP = { 'Dakar': [12, 132], 'Thiès': [42, 124], 'Louga': [88, 74], 'Saint-Louis': [72, 46], 'Diourbel': [86, 136], 'Kaolack': [96, 172], 'Fatick': [70, 160], 'Matam': [252, 86], 'Tambacounda': [246, 160], 'Kolda': [164, 248], 'Ziguinchor': [84, 262], 'Kédougou': [334, 262] };
  function senegal(o = {}) {
    const regs = o.regions || [];
    const max = Math.max(...regs.map(r => r.v), 1);
    let s = `<path class="sn-land" d="${SN}"/>`;
    s += `<path class="sn-river" d="M68 44 C120 12 200 4 236 38 S300 98 322 124"/>`;
    if (o.grid) for (let x = 0; x <= 400; x += 20) s += `<line class="sn-grid" x1="${x}" y1="0" x2="${x}" y2="300"/>`, s += x <= 300 ? `<line class="sn-grid" x1="0" y1="${x}" x2="400" y2="${x}"/>` : '';
    if (o.dots) { // nuage de colliers (pseudo-aléatoire déterministe)
      let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
      regs.forEach(r => { const p = RP[r.name]; if (!p) return; const n = Math.round(r.v / 14); for (let k = 0; k < n; k++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * (8 + r.v / max * 16); s += `<circle class="sn-dot" cx="${(p[0] + Math.cos(a) * d).toFixed(1)}" cy="${(p[1] + Math.sin(a) * d * .8).toFixed(1)}" r="1.1"/>`; } });
    }
    regs.forEach(r => {
      const p = RP[r.name]; if (!p) return;
      const rad = 4 + 13 * Math.sqrt(r.v / max);
      if (o.bubbles !== false) s += `<circle class="sn-bubble" cx="${p[0]}" cy="${p[1]}" r="${rad}"/>`;
      if (o.alerts && r.alerts >= 5) s += `<circle class="sn-alert" cx="${p[0] + rad * .6}" cy="${p[1] - rad * .6}" r="3.2"/><circle class="sn-alert-pulse" cx="${p[0] + rad * .6}" cy="${p[1] - rad * .6}" r="3.2"/>`;
      if (o.labels !== false) s += `<text class="sn-label" x="${p[0]}" y="${p[1] + rad + 9}" text-anchor="middle">${r.name}</text>`;
    });
    return `<svg class="sn-map" viewBox="-6 -4 400 296" role="img" aria-label="Répartition des colliers au Sénégal">${s}</svg>`;
  }

  /* Carte régionale vétérinaires — 1000 × 600 */
  function vetMap(o = {}) {
    const V = o.vets || [];
    let s = `<rect class="m-bg" width="1000" height="600"/>`;
    s += `<path class="m-water" d="M-10 330 C80 360 60 470 120 600" style="stroke-width:60"/>`;
    s += `<path class="m-road" d="M0 380 C200 360 420 320 620 300 S900 250 1010 240"/><path class="m-road" d="M560 -10 C540 120 510 220 470 320 S380 520 340 610"/><path class="m-track" d="M300 300 C380 330 450 330 520 330"/>`;
    [['Thiès', 330, 290], ['Pout', 210, 410], ['Tivaouane', 560, 112], ['Mbour', 122, 528], ['Ferme Keur Moussa', 520, 330]].forEach(t => s += `<text class="m-label" x="${t[1] + 14}" y="${t[2] + 4}">${t[0]}</text>`);
    V.forEach((v, k) => {
      if (k < 2) s += `<circle class="m-cover" cx="${v.x}" cy="${v.y}" r="${150 - k * 20}"/>`;
    });
    s += `<g class="m-farm" transform="translate(520 330)"><circle class="m-pulse" r="16"/><circle r="9"/></g>`;
    V.forEach((v, k) => s += `<g class="m-vet ${v.open === 'Fermé' ? 'closed' : ''}" transform="translate(${v.x} ${v.y})"><circle r="11"/><path d="M-4 0 H4 M0 -4 V4" stroke-width="2.4"/><text class="m-vnum" x="0" y="-17" text-anchor="middle">${k + 1}</text></g>`);
    if (o.route) s += `<path class="m-trail" d="M520 330 C460 330 380 320 300 300"/>`;
    return `<svg class="m-map" viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Carte des vétérinaires à proximité">${s}</svg>`;
  }

  /* Barre de présentation (chrome de maquette, hors design) + routage par ancre */
  function boot(cfg) {
    const routes = cfg.routes, keys = Object.keys(routes);
    const css = `.xs-chrome{position:fixed;inset:0 0 auto 0;height:40px;z-index:1000;display:flex;align-items:center;gap:12px;padding:0 12px;background:#0b0d10;color:#c9cdd3;font:500 12px/1 system-ui,-apple-system,Segoe UI,sans-serif;border-bottom:1px solid #22262c}
    .xs-chrome a{color:inherit;text-decoration:none}.xs-chrome .xs-back{display:flex;align-items:center;gap:6px;color:#8b929b;white-space:nowrap}.xs-chrome .xs-back:hover{color:#fff}
    .xs-chrome .xs-name{color:#fff;font-weight:650;white-space:nowrap}.xs-chrome nav{display:flex;gap:2px;overflow-x:auto;scrollbar-width:none;flex:1;min-width:0}.xs-chrome nav::-webkit-scrollbar{display:none}
    .xs-chrome nav a{padding:7px 10px;border-radius:6px;white-space:nowrap;color:#9aa1aa}.xs-chrome nav a:hover{background:#1a1e24;color:#fff}.xs-chrome nav a[aria-current=page]{background:#fff;color:#0b0d10}
    .xs-chrome .xs-sep{width:1px;height:18px;background:#2a2f36}.xs-chrome .xs-tag{color:#6b727b;white-space:nowrap}
    body{padding-top:40px}.sn-map{display:block;width:100%;height:100%;max-height:100%}@media (max-width:720px){.xs-chrome .xs-tag,.xs-chrome .xs-name{display:none}}
    @media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}`;
    const embed = new URLSearchParams(location.search).has('embed');
    document.documentElement.style.setProperty('--chrome', embed ? '0px' : '40px');
    const st = document.createElement('style'); st.textContent = embed ? css.replace('body{padding-top:40px}', 'body{padding-top:0}') + '.xs-chrome{display:none!important}' : css; document.head.appendChild(st);
    const bar = document.createElement('div'); bar.className = 'xs-chrome';
    bar.innerHTML = `<a class="xs-back" href="${cfg.home || 'index.html'}">← Portail</a><span class="xs-sep"></span><span class="xs-name">${cfg.name}</span><nav aria-label="Écrans de la maquette">${keys.map(k => `<a href="#${k}" data-r="${k}">${routes[k].label}</a>`).join('')}</nav><span class="xs-tag">Maquette · données fictives</span>`;
    document.body.prepend(bar);
    const app = document.getElementById('app');
    function render() {
      const k = (location.hash || '').slice(1);
      const key = routes[k] ? k : keys[cfg.defaultIndex || 0];
      bar.querySelectorAll('nav a').forEach(a => a.dataset.r === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
      app.innerHTML = routes[key].render();
      app.dataset.view = key;
      if (window.lucide) lucide.createIcons({ attrs: cfg.iconAttrs || { 'stroke-width': 1.75 } });
      cfg.after && cfg.after(key, app);
      window.scrollTo(0, 0);
      if (embed) document.querySelectorAll('a[href^="#"]').forEach(a => a.target = '_self');
    }
    window.addEventListener('hashchange', render);
    render();
  }

  return { fmt, fcfa, i, esc, initials, spark, line, bars, donut, ring, farmMap, senegal, vetMap, boot };
})();
