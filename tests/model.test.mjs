import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaults, evaluateScenario } from '../web/js/model.js';

const data = JSON.parse(readFileSync(new URL('../web/data/study.json', import.meta.url)));

test('1. Parsed all 46 AESO monthly Excel snapshots (Jan 2023 – Dec 2026)', () => {
  assert.equal(data.monthly_history.length, 46);
  assert.equal(data.monthly_history[0].ym, '2023-01');
  assert.equal(data.monthly_history.at(-1).ym, '2026-12');
});

test('2. Dec 2026 active Data Load projects match 26 projects and ~2,382.8 MW DTS', () => {
  const dec = data.monthly_history.at(-1);
  assert.equal(data.dec2026_data_load_projects.length, 26);
  assert.equal(dec.data_load_count, 26);
  assert.ok(Math.abs(dec.data_load_dts_mw - 2382.8) < 1.0);
});

test('3. Alberta 19,565 MW interest pool exceeds 12,800 MW historical peak demand', () => {
  assert.equal(data.ab_grid.alberta_dc_interest_mw, 19565);
  assert.ok(data.ab_grid.alberta_dc_interest_mw > data.ab_grid.historic_peak_record_mw);
});

test('4. 0% realization equals baseline pool price and 0 net DC MW', () => {
  const r = evaluateScenario(data.ab_grid, { realization_pct: 0 });
  assert.equal(r.grossDcMw, 0);
  assert.equal(r.netGridDcMw, 0);
  assert.equal(r.annualPoolCostDeltaBcad, 0);
  assert.equal(r.addedCo2MtYr, 0);
});

test('5. 100% BYOP leaves net grid DC draw at 0 MW even at 50% realization', () => {
  const r = evaluateScenario(data.ab_grid, { realization_pct: 50, byop_share_pct: 100 });
  assert.ok(r.grossDcMw > 9000);
  assert.equal(r.netGridDcMw, 0);
});

test('6. Higher queue realization % monotonically increases peak load and reduces reserve margin', () => {
  const a = evaluateScenario(data.ab_grid, { realization_pct: 10 });
  const b = evaluateScenario(data.ab_grid, { realization_pct: 30 });
  const c = evaluateScenario(data.ab_grid, { realization_pct: 50 });
  assert.ok(a.newPeakMw < b.newPeakMw && b.newPeakMw < c.newPeakMw);
  assert.ok(a.reserveMarginPct > b.reserveMarginPct && b.reserveMarginPct > c.reserveMarginPct);
});

test('7. Polar vortex wind lull (wind_regime=1) raises scarcity hours and pool price', () => {
  const norm = evaluateScenario(data.ab_grid, { realization_pct: 25, wind_regime: 0 });
  const cold = evaluateScenario(data.ab_grid, { realization_pct: 25, wind_regime: 1 });
  assert.ok(cold.eea3ScarcityHours >= norm.eea3ScarcityHours);
  assert.ok(cold.avgPoolPriceCadMwh > norm.avgPoolPriceCadMwh);
});

test('8. Average pool price never exceeds AESO $999.99/MWh cap', () => {
  const extreme = evaluateScenario(data.ab_grid, { realization_pct: 60, byop_share_pct: 0, new_firm_gas_mw: 0, wind_regime: 1 });
  assert.ok(extreme.avgPoolPriceCadMwh <= 999.99);
});

test('9. Adding firm gas capacity improves reserve margin and cuts scarcity hours', () => {
  const lo = evaluateScenario(data.ab_grid, { realization_pct: 35, new_firm_gas_mw: 0 });
  const hi = evaluateScenario(data.ab_grid, { realization_pct: 35, new_firm_gas_mw: 4000 });
  assert.ok(hi.reserveMarginPct > lo.reserveMarginPct);
  assert.ok(hi.eea3ScarcityHours <= lo.eea3ScarcityHours);
});

test('10. Higher AECO gas price increases wholesale pool clearing price', () => {
  const cheap = evaluateScenario(data.ab_grid, { aeco_gas_cad_gj: 1.5 });
  const pricey = evaluateScenario(data.ab_grid, { aeco_gas_cad_gj: 6.0 });
  assert.ok(pricey.avgPoolPriceCadMwh > cheap.avgPoolPriceCadMwh);
});

test('11. Grid-drawn DC load raises CO2 emissions when fossil generators dispatch on margin', () => {
  const r = evaluateScenario(data.ab_grid, defaults());
  assert.ok(r.addedCo2MtYr > 3.0, `expected >3 Mt/yr, got ${r.addedCo2MtYr}`);
});

test('12. Intertie support reduces scarcity hours during high load regimes', () => {
  const noTie = evaluateScenario(data.ab_grid, { realization_pct: 35, byop_share_pct: 0, new_firm_gas_mw: 0, intertie_import_mw: 0 });
  const withTie = evaluateScenario(data.ab_grid, { realization_pct: 35, byop_share_pct: 0, new_firm_gas_mw: 0, intertie_import_mw: 1200 });
  assert.ok(withTie.eea3ScarcityHours <= noTie.eea3ScarcityHours);
});
