import { renderChrome, fmt, COL, svg, text, scale, hBars, clear, hover } from './kit.js';
import { defaults, evaluateScenario } from './model.js';

export const REPO = 'https://github.com/sanh2o/alberta-datacenter-grid-queue';
export async function loadData() {
  return await (await fetch('data/study.json')).json();
}
export function chrome(active) {
  renderChrome({
    brandMain: 'Alberta Grid Queue', brandSub: '· AI Data Centres', repo: REPO,
    tabs: [['index', 'index.html', 'Queue'], ['calc', 'calculator.html', 'Calculator'], ['methods', 'methods.html', 'Methods &amp; sources']],
    active,
    footerHtml: `Independent grid study under <a href="https://sanh2o.github.io/">sanh2o / TeraCanada</a>. AESO CPL (46 monthly snapshots) + Western grid stack. Model in <a href="${REPO}/blob/main/web/js/model.js">model.js</a>.`,
  });
}
export function badge(v) {
  return v === 'adequate' ? ['good', 'adequate margin'] : v === 'tight-reserve' ? ['warn', 'tight reserve'] : ['bad', 'EEA3 deficit'];
}
export function historySvg(host, monthly, { W = 540, H = 220 } = {}) {
  const L = 52, R = 16, T = 18, B = 28;
  const maxY = Math.max(2500, ...monthly.map((m) => m.data_load_dts_mw)) * 1.1;
  const xS = scale(0, monthly.length - 1, L, W - R), yS = scale(0, maxY, H - B, T);
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart' });
  const poly = monthly.map((m, i) => `${xS(i)},${yS(m.data_load_dts_mw)}`).join(' ');
  svg('polyline', { points: poly, fill: 'none', stroke: COL.ochre, 'stroke-width': 2.6 }, el);
  svg('line', { x1: L, y1: yS(1200), x2: W - R, y2: yS(1200), stroke: COL.terra, 'stroke-dasharray': '4 3' }, el);
  text(el, L + 4, yS(1200) - 5, 'AESO Phase 1 interim cap (1,200 MW)', { class: 'lbl', fill: COL.terra });
  monthly.forEach((m, i) => {
    if (i === 0 || i === monthly.length - 1 || i % 12 === 0) {
      text(el, xS(i), H - 8, m.ym, { 'text-anchor': 'middle', class: 'lbl' });
    }
    const c = svg('circle', { cx: xS(i), cy: yS(m.data_load_dts_mw), r: 3, fill: COL.ochre }, el);
    hover(c, `<b>${m.ym}</b><br>Active Data Load CPL: ${fmt.n(m.data_load_dts_mw, 1)} MW (${m.data_load_count} projects)<br>Total STS Gen: ${fmt.n(m.total_sts_mw, 0)} MW`);
  });
  text(el, L, T, 'AESO formal Data Load DTS queue (MW)', { class: 'lbl' });
  host.appendChild(el);
}
export function stackSvg(host, abGrid, res, { W = 540, H = 220 } = {}) {
  const bands = [
    ['Wind/Solar/Hydro/Bio', res.stackMw.zeroCarbonMw, COL.sage],
    ['Cogen Baseload', res.stackMw.cogenMw, COL.teal],
    ['CCGT Fleet', res.stackMw.ccgtMw, COL.indigo],
    ['SCGT Peakers + BESS', res.stackMw.scgtMw, COL.ochre],
    ['Interties', res.stackMw.intertieMw, COL.muted],
  ];
  const L = 160, R = 20, T = 26, B = 24;
  const peakBase = abGrid.peak_load_mw || 13760;
  const totalStack = bands.reduce((a, b) => a + b[1], 0);
  const mx = Math.max(totalStack, res.newPeakMw) * 1.08;
  const xS = scale(0, mx, L, W - R);
  const el = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart' });
  let cum = 0;
  bands.forEach(([lbl, mw, col], i) => {
    const y = T + i * 28;
    text(el, L - 8, y + 16, lbl, { 'text-anchor': 'end', class: 'lbl' });
    const b = svg('rect', { x: xS(cum), y: y + 4, width: Math.max(2, xS(cum + mw) - xS(cum)), height: 18, rx: 3, fill: col }, el);
    hover(b, `<b>${lbl}</b>: ${fmt.n(mw, 0)} MW (cumulative ${fmt.n(cum + mw, 0)} MW)`);
    cum += mw;
  });
  // Vertical demand lines
  svg('line', { x1: xS(peakBase), y1: T - 6, x2: xS(peakBase), y2: H - B, stroke: COL.ink2, 'stroke-width': 2, 'stroke-dasharray': '4 3' }, el);
  text(el, xS(peakBase), T - 10, `Base Peak ${fmt.n(peakBase)} MW`, { 'text-anchor': 'middle', class: 'lbl' });
  svg('line', { x1: xS(res.newPeakMw), y1: T - 6, x2: xS(res.newPeakMw), y2: H - B, stroke: COL.terra, 'stroke-width': 2.5 }, el);
  text(el, Math.min(W - R - 4, xS(res.newPeakMw)), H - 6, `With DC Peak ${fmt.n(res.newPeakMw, 0)} MW`, { 'text-anchor': 'end', class: 'lbl', fill: COL.terra });
  host.appendChild(el);
}
export { fmt, COL, svg, text, scale, hBars, clear, hover, defaults, evaluateScenario };
