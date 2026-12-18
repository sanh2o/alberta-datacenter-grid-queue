// AESO Alberta data-centre grid queue & merit-order dispatch model

export const DEFAULTS = {
  total_interest_mw: 19565, // Alberta large-load data-centre interest pool (MW)
  realization_pct: 20,      // % of interest pool that connects (20% = 3,913 MW)
  dc_load_factor: 0.90,     // constant flat data-centre utilization
  byop_share_pct: 25,       // % self-supplied behind-the-meter (Bring Your Own Power)
  new_firm_gas_mw: 1000,    // incremental firm dispatchable capacity added
  aeco_gas_cad_gj: 2.50,    // AECO benchmark natural gas price (CAD/GJ)
  wind_regime: 0,           // 0 = Normal (34% CF), 1 = Polar Vortex (-30C lull, 8% CF)
  intertie_import_mw: 800,  // available net intertie import capacity during scarcity
};

export const PARAMS = {
  realization_pct: [20, 0, 60, 2, '%', 'Queue realization %', 'input', 'Share of 19,565 MW AI queue connecting (6.1%=1.2GW cap, 12.2%=2.38GW Dec-26 CPL)'],
  byop_share_pct: [25, 0, 100, 5, '%', 'Behind-meter BYOP %', 'input', 'Share of data-centre load served by dedicated behind-the-meter generation'],
  dc_load_factor: [0.90, 0.70, 0.98, 0.02, 'share', 'DC load factor', 'physics', 'Baseload utilization factor of hyperscale GPU clusters'],
  new_firm_gas_mw: [1000, 0, 6000, 250, 'MW', 'New firm gas/storage', 'input', 'New dispatchable CCGT/peaker/BESS added before queue energization'],
  aeco_gas_cad_gj: [2.50, 1.0, 8.0, 0.25, '$/GJ', 'AECO gas price', 'cost', 'Alberta wholesale natural gas benchmark'],
  wind_regime: [0, 0, 1, 1, 'mode', 'Polar vortex wind lull', 'physics', '0 = Normal year (34% wind CF), 1 = Cold snap (8% wind CF + 7% thermal forced outage)'],
  intertie_import_mw: [800, 0, 1200, 100, 'MW', 'Intertie imports', 'physics', 'BC/MT/SK emergency tie-line support available'],
};

const POOL_CAP = 999.99;
// 20 equal 5% duration slices (each = 438 hours/yr) of baseline Alberta load (MW) from trough to 13,760 MW peak
const BASE_LOAD_SLICES_MW = [
  8400, 8750, 9050, 9320, 9580, 9830, 10080, 10330, 10580, 10830,
  11080, 11340, 11600, 11880, 12160, 12460, 12770, 13100, 13430, 13760,
];

export function defaults() {
  return { ...DEFAULTS };
}

export function evaluateScenario(abGrid, params = {}) {
  const p = { ...DEFAULTS, ...params };
  const cap = abGrid.capacity_by_fuel_mw;
  const windRegime = Math.round(p.wind_regime) === 1 ? 1 : 0;

  const grossDcMw = (p.total_interest_mw || 19565) * (p.realization_pct / 100);
  const netGridDcMw = grossDcMw * (1 - p.byop_share_pct / 100) * p.dc_load_factor;

  const windCf = windRegime === 1 ? 0.08 : 0.34;
  const solarCf = windRegime === 1 ? 0.12 : 0.21;
  const hydroCf = windRegime === 1 ? 0.55 : 0.65;
  const forcedOutage = windRegime === 1 ? 0.07 : 0.03;

  const gasTotal = (cap.gas || 12680) + p.new_firm_gas_mw;
  const cogenMw = Math.round(gasTotal * 0.42 * (1 - forcedOutage));
  const ccgtMw = Math.round(gasTotal * 0.40 * (1 - forcedOutage));
  const scgtMw = Math.round(gasTotal * 0.18 * (1 - forcedOutage));
  const biomassMw = Math.round((cap.biomass || 440) * (1 - forcedOutage));
  const hydroMw = Math.round((cap.hydro || 895) * hydroCf);
  const bessMw = cap.bess || 210;
  const renewableMw = Math.round((cap.wind || 5100) * windCf + (cap.solar || 1750) * solarCf);

  const zeroCarbonMw = renewableMw + hydroMw;
  const baseSupplyMw = zeroCarbonMw + biomassMw + cogenMw;
  const ccgtCap = baseSupplyMw + ccgtMw;
  const scgtCap = ccgtCap + scgtMw;
  const totalInternalCap = scgtCap + bessMw;
  const totalWithIntertie = totalInternalCap + p.intertie_import_mw;

  const ccgtCost = p.aeco_gas_cad_gj * 7.2 + 14;
  const scgtCost = p.aeco_gas_cad_gj * 10.5 + 28;
  const importCost = 145;

  function sliceDispatch(extraDcMw) {
    let costSum = 0;
    let totalDemandMwh = 0;
    let eea3Hours = 0;
    let gasGenMwh = 0;
    for (let i = 0; i < BASE_LOAD_SLICES_MW.length; i++) {
      const demand = BASE_LOAD_SLICES_MW[i] + extraDcMw;
      const hrs = 438;
      let price = 15;
      if (demand > totalWithIntertie) {
        price = POOL_CAP;
        eea3Hours += hrs;
      } else if (demand > totalInternalCap) {
        // Intertie + peak scarcity bidding
        const tight = (demand - totalInternalCap) / Math.max(1, p.intertie_import_mw);
        price = Math.min(POOL_CAP, scgtCost + tight * 520);
      } else if (demand > scgtCap * 0.96) {
        const tight = Math.max(0, (demand - scgtCap * 0.96) / Math.max(1, totalInternalCap - scgtCap * 0.96));
        price = Math.min(POOL_CAP, scgtCost + tight * 320);
      } else if (demand > ccgtCap) {
        price = scgtCost;
      } else if (demand > baseSupplyMw) {
        price = ccgtCost;
      } else if (demand > zeroCarbonMw + biomassMw) {
        price = 32;
      }
      costSum += price * demand * hrs;
      totalDemandMwh += demand * hrs;
      const fossilNeed = Math.max(0, Math.min(totalInternalCap, demand) - zeroCarbonMw - biomassMw);
      gasGenMwh += fossilNeed * hrs;
    }
    return {
      avgPrice: costSum / totalDemandMwh,
      totalDemandMwh,
      eea3Hours,
      totalCostCad: costSum,
      gasCo2Mt: (gasGenMwh * 0.41) / 1e6,
    };
  }

  const baseRes = sliceDispatch(0);
  const res = sliceDispatch(netGridDcMw);
  const newPeakMw = (abGrid.peak_load_mw || 13760) + netGridDcMw;
  const firmCapacityMw = totalInternalCap - renewableMw + Math.round((cap.wind || 5100) * 0.12);
  const reserveMarginPct = ((totalInternalCap - newPeakMw) / newPeakMw) * 100;

  return {
    grossDcMw,
    netGridDcMw,
    newPeakMw,
    firmCapacityMw,
    totalInternalCapMw: totalInternalCap,
    reserveMarginPct,
    avgPoolPriceCadMwh: Math.min(POOL_CAP, res.avgPrice),
    baselinePoolPriceCadMwh: Math.min(POOL_CAP, baseRes.avgPrice),
    eea3ScarcityHours: res.eea3Hours,
    annualPoolCostDeltaBcad: (res.totalCostCad - baseRes.totalCostCad) / 1e9,
    addedCo2MtYr: Math.max(0, res.gasCo2Mt - baseRes.gasCo2Mt),
    stackMw: { zeroCarbonMw: zeroCarbonMw + biomassMw, cogenMw, ccgtMw, scgtMw: scgtMw + bessMw, intertieMw: p.intertie_import_mw },
    verdict: res.eea3Hours > 400 ? 'grid-deficit' : reserveMarginPct < 10 ? 'tight-reserve' : 'adequate',
  };
}
