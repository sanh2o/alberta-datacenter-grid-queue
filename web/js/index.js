import { chrome, loadData, fmt, COL, hBars, historySvg, badge, defaults, evaluateScenario } from './common.js';
chrome('index');
const data = await loadData();

historySvg(document.getElementById('hist-chart'), data.monthly_history);

const scenarios = [
  ['0% Baseline', 0],
  ['6.1% Interim Cap (1.2 GW)', 6.13],
  ['12.2% Formal CPL (2.38 GW)', 12.18],
  ['20% Default (3.91 GW)', 20],
  ['35% High (6.85 GW)', 35],
  ['50% Stress (9.78 GW)', 50],
];
const scRows = scenarios.map(([label, pct]) => ({ label, pct, r: evaluateScenario(data.ab_grid, { ...defaults(), realization_pct: pct }) }));

hBars(document.getElementById('price-chart'), scRows.map(({ label, r }) => [
  label, r.avgPoolPriceCadMwh, r.verdict === 'adequate' ? COL.sage : r.verdict === 'tight-reserve' ? COL.ochre : COL.terra,
  `<b>${label}</b><br>Pool avg: $${fmt.n(r.avgPoolPriceCadMwh, 1)}/MWh<br>EEA3 scarcity: ${r.eea3ScarcityHours} h/yr`,
]), { W: 540, left: 175, unit: (v) => `$${fmt.n(v, 0)}/MWh` });

document.getElementById('scen-cards').innerHTML = scRows.map(({ label, pct, r }) => {
  const [cls, word] = badge(r.verdict);
  return `<article class="card cor">
    <div><span class="chip ${cls}">${word}</span><h3 style="margin-top:8px">${label}</h3><div class="where">Gross ${fmt.n(r.grossDcMw, 0)} MW · Grid draw ${fmt.n(r.netGridDcMw, 0)} MW</div></div>
    <div class="stats">
      <div class="stat"><b>$${fmt.n(r.avgPoolPriceCadMwh, 0)}</b><span>pool $/MWh</span></div>
      <div class="stat"><b>${fmt.n(r.reserveMarginPct, 1)}%</b><span>reserve margin</span></div>
      <div class="stat"><b>${fmt.n(r.eea3ScarcityHours)} h</b><span>scarcity / yr</span></div>
    </div>
    <div><a class="btn ghost" href="calculator.html?realization_pct=${pct}">Explore scenario →</a></div>
  </article>`;
}).join('');

document.getElementById('proj-rows').innerHTML = data.dec2026_data_load_projects.slice(0, 15).map((p) => `<tr>
  <td>${p.name}</td><td>${p.area}</td><td class="n">Stage ${p.stage}</td><td class="n">${fmt.n(p.dts_mw, 1)} MW</td>
</tr>`).join('');

document.getElementById('findings').innerHTML = [
  ['1. Interest pool exceeds Alberta’s record peak by 1.5×', '19,565 MW of proposed AI data-centre requests exceeds Alberta’s 12,800–13,760 MW system peak—and the formal CPL queue reached 2,382.8 MW across 26 active projects by Dec 2026.'],
  ['2. Behind-the-meter BYOP determines grid stability', 'Once grid-drawn DC load pushes peak demand past ~16,500 MW without matching firm gas/storage or dedicated BYOP, reserve margins invert and EEA3 scarcity pricing spikes pool averages sharply.'],
  ['3. Polar vortex wind lulls cut effective margin overnight', 'Dropping wind capacity factor from 34% to 8% removes ~1,300 MW right when Alberta winter demand peaks, exhausting the 1,200 MW interim cap’s headroom rapidly.'],
].map(([t, b]) => `<div class="card"><h3>${t}</h3><p class="small" style="color:var(--ink2)">${b}</p></div>`).join('');
