import { chrome, loadData, fmt, clear, stackSvg, historySvg, badge, defaults, evaluateScenario } from './common.js';
import { PARAMS } from './model.js';
chrome('calc');
const data = await loadData();
const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const state = { preset: '20', p: defaults() };
for (const k of Object.keys(PARAMS)) if (q.has(k) && isFinite(+q.get(k))) state.p[k] = +q.get(k);

const PRESETS = {
  '6.13': ['Interim Cap (1,200 MW)', 6.13, 0],
  '12.18': ['Formal Dec-26 CPL (2,383 MW)', 12.18, 25],
  '20': ['20% Queue Realization (3,913 MW)', 20, 25],
  '35': ['35% High Buildout (6,848 MW)', 35, 25],
  '50': ['50% Stress Test (9,783 MW)', 50, 25],
};
$('preset').innerHTML = Object.entries(PRESETS).map(([v, [lbl]]) => `<option value="${v}">${lbl}</option>`).join('');

const host = $('params');
for (const [k, [, lo, hi, step, unit, label, kind, note]] of Object.entries(PARAMS)) {
  const d = document.createElement('div'); d.className = 'ctl';
  d.innerHTML = `<label for="p-${k}">${label} <span class="v" id="pv-${k}"></span></label><input type="range" id="p-${k}" min="${lo}" max="${hi}" step="${step}"><div class="src"><span class="kind ${kind}">${kind}</span> ${note}</div>`;
  host.appendChild(d);
  $('p-' + k).oninput = () => { state.p[k] = +$('p-' + k).value; render(); };
}
$('preset').onchange = () => {
  const [, pct, byop] = PRESETS[$('preset').value];
  state.preset = $('preset').value;
  state.p.realization_pct = pct;
  state.p.byop_share_pct = byop;
  render();
};
$('reset').onclick = () => { state.preset = '20'; state.p = defaults(); render(); };

function render() {
  for (const [k, [, , , , unit]] of Object.entries(PARAMS)) {
    $('p-' + k).value = state.p[k];
    $('pv-' + k).textContent = unit === 'share' ? fmt.pct(state.p[k], 0) : unit === 'mode' ? (Math.round(state.p[k]) === 1 ? 'Polar Vortex' : 'Normal') : `${fmt.n(state.p[k], state.p[k] % 1 ? 2 : 0)} ${unit}`;
  }
  const base = defaults(), u = new URLSearchParams();
  for (const [k, v] of Object.entries(state.p)) if (v !== base[k]) u.set(k, v);
  history.replaceState(null, '', u.toString() ? '?' + u.toString() : location.pathname);

  const r = evaluateScenario(data.ab_grid, state.p), [cls, word] = badge(r.verdict);
  const kpis = [
    [`${fmt.n(r.netGridDcMw, 0)} MW`, `net grid DC draw (of ${fmt.n(r.grossDcMw, 0)} MW)`, ''],
    [`${fmt.n(r.newPeakMw, 0)} MW`, `combined Alberta peak`, cls],
    [`$${fmt.n(r.avgPoolPriceCadMwh, 1)}/MWh`, `avg pool price (base $${fmt.n(r.baselinePoolPriceCadMwh, 1)})`, cls],
    [`${fmt.n(r.reserveMarginPct, 1)}%`, 'internal reserve margin', cls],
    [`${fmt.n(r.eea3ScarcityHours)} h/yr`, 'EEA3 scarcity cap hours', r.eea3ScarcityHours > 0 ? 'bad' : 'good'],
    [`+${fmt.n(r.addedCo2MtYr, 2)} Mt/yr`, 'incremental gas CO₂', ''],
  ];
  $('kpis').innerHTML = kpis.map(([b, sp, c]) => `<div class="kpi ${c}"><b>${b}</b><span>${sp}</span></div>`).join('') +
    `<div class="kpi"><b><span class="chip ${cls}">${word}</span></b><span>+$${fmt.n(r.annualPoolCostDeltaBcad, 2)}B/yr wholesale bill delta</span></div>`;

  stackSvg(clear($('stack-chart')), data.ab_grid, r);
  historySvg(clear($('hist-chart')), data.monthly_history);
}
render();
