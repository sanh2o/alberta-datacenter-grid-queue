import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { defaults, evaluateScenario } from '../web/js/model.js';

const root = new URL('..', import.meta.url);
const data = JSON.parse(readFileSync(new URL('web/data/study.json', root)));
const base = defaults();

const presets = [
  ['0_base', '0% (Baseline)', 0],
  ['6_cap', '6.1% (1,200 MW Interim Cap)', 6.13],
  ['12_cpl', '12.2% (2,383 MW Formal CPL)', 12.18],
  ['20_def', '20% (3,913 MW Default)', 20],
  ['35_high', '35% (6,848 MW)', 35],
  ['50_stress', '50% (9,783 MW)', 50],
];

const rows = presets.map(([id, label, pct]) => {
  const r = evaluateScenario(data.ab_grid, { ...base, realization_pct: pct });
  return {
    id,
    label,
    realization_pct: pct.toFixed(1),
    gross_dc_mw: Math.round(r.grossDcMw),
    net_grid_dc_mw: Math.round(r.netGridDcMw),
    new_peak_mw: Math.round(r.newPeakMw),
    reserve_margin_pct: r.reserveMarginPct.toFixed(1),
    avg_pool_cad_mwh: r.avgPoolPriceCadMwh.toFixed(1),
    eea3_hours: Math.round(r.eea3ScarcityHours),
    added_co2_mt: r.addedCo2MtYr.toFixed(2),
    verdict: r.verdict,
  };
});

mkdirSync(new URL('results/', root), { recursive: true });
const keys = Object.keys(rows[0]);
writeFileSync(new URL('results/results.csv', root), [keys.join(','), ...rows.map((r) => keys.map((k) => r[k]).join(','))].join('\n') + '\n');
let md = `# Reference Results — Alberta Data-Centre Grid Queue\n\n| Scenario | Realization % | Gross DC MW | Net Grid DC MW | Peak Load MW | Reserve % | Avg Pool $/MWh | Scarcity Hrs | Added CO₂ Mt/yr | Verdict |\n|---|---|---|---|---|---|---|---|---|---|\n`;
for (const r of rows) {
  md += `| ${r.label} | ${r.realization_pct}% | ${r.gross_dc_mw} | ${r.net_grid_dc_mw} | ${r.new_peak_mw} | ${r.reserve_margin_pct}% | $${r.avg_pool_cad_mwh} | ${r.eea3_hours} h | ${r.added_co2_mt} | ${r.verdict} |\n`;
}
writeFileSync(new URL('results/RESULTS.md', root), md);
console.log(`wrote ${rows.length} rows`);
