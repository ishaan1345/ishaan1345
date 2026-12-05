// LoadDesk instant load estimate.
// A fast, simplified block-load estimate built on Manual J principles
// (UA x dT conduction, ACH infiltration, duct and solar allowances).
// It is a screening number for the contractor, NOT a Manual J report.
// Official deliverables are produced in ACCA-approved software and reviewed by a person.

(function (root) {
  // Approximate ASHRAE 99% heating / 1% cooling dry-bulb design temps (F) and
  // summer grains difference (outdoor minus 50% RH indoor). Final reports use the
  // program's weather station reference (e.g. NYS Clean Heat) instead.
  const CLIMATE = {
    "NYC / LaGuardia":      { heat: 13, cool: 89, grains: 35 },
    "Long Island / Islip":  { heat: 11, cool: 86, grains: 33 },
    "Westchester / White Plains": { heat: 9, cool: 87, grains: 30 },
    "Hudson Valley / Poughkeepsie": { heat: 5, cool: 88, grains: 28 },
    "Albany":               { heat: -2, cool: 86, grains: 25 },
    "Binghamton":           { heat: 1, cool: 82, grains: 20 },
    "Syracuse":             { heat: 0, cool: 86, grains: 22 },
    "Rochester":            { heat: 3, cool: 86, grains: 22 },
    "Buffalo":              { heat: 4, cool: 84, grains: 22 },
    "Watertown / North Country": { heat: -14, cool: 83, grains: 20 },
    "Boston":               { heat: 9, cool: 88, grains: 30 },
    "Worcester":            { heat: 3, cool: 83, grains: 25 },
    "Springfield MA":       { heat: 3, cool: 88, grains: 28 },
  };

  // Envelope defaults by era: wall R, ceiling R, window U, window SHGC, ACH natural.
  const ERA = {
    "pre-1950":  { wallR: 5,  ceilR: 13, winU: 0.75, shgc: 0.60, ach: 0.90 },
    "1950-1979": { wallR: 9,  ceilR: 19, winU: 0.60, shgc: 0.55, ach: 0.70 },
    "1980-1999": { wallR: 13, ceilR: 30, winU: 0.45, shgc: 0.45, ach: 0.50 },
    "2000-2015": { wallR: 15, ceilR: 38, winU: 0.32, shgc: 0.35, ach: 0.35 },
    "2016+":     { wallR: 20, ceilR: 49, winU: 0.28, shgc: 0.30, ach: 0.25 },
  };

  const FOUNDATION_FACTOR = { // heating Btu/h per ft2 of footprint per F of dT
    "conditioned basement": 0.035,
    "unconditioned basement": 0.025,
    "crawlspace": 0.030,
    "slab": 0.020,
  };

  function estimate(input) {
    const c = CLIMATE[input.climate];
    const e = ERA[input.era];
    if (!c || !e) throw new Error("unknown climate or era");
    const area = +input.sqft, stories = Math.max(1, +input.stories || 1);
    if (!(area > 200 && area < 20000)) throw new Error("sqft out of range");
    const ceilH = +input.ceilingHeight || 8;
    const footprint = area / stories;
    const side = Math.sqrt(footprint * 1.3) ; // assume 1.3:1 rectangle
    const perimeter = 2 * (side + footprint / side);
    const grossWall = perimeter * ceilH * stories;
    const winFrac = input.windowFraction != null ? +input.windowFraction : 0.15;
    const winArea = grossWall * winFrac;
    const doorArea = 40;
    const netWall = grossWall - winArea - doorArea;
    const volume = area * ceilH;
    const ach = input.tightened ? e.ach * 0.7 : e.ach;
    const cfm = (ach * volume) / 60;

    const indoorHeat = 70, indoorCool = 75;
    const dTh = indoorHeat - c.heat, dTc = c.cool - indoorCool;

    const UA = {
      walls: netWall / (e.wallR + 2),
      ceiling: footprint / (e.ceilR + 2),
      windows: winArea * e.winU,
      doors: doorArea * 0.4,
    };
    const heat = {
      walls: UA.walls * dTh,
      ceiling: UA.ceiling * dTh,
      windows: UA.windows * dTh,
      doors: UA.doors * dTh,
      floor: footprint * (FOUNDATION_FACTOR[input.foundation] || 0.025) * dTh,
      infiltration: 1.08 * cfm * dTh,
    };
    let heatSub = Object.values(heat).reduce((a, b) => a + b, 0);
    const ductFactor = input.ducts === "unconditioned" ? 0.15 : 0;
    heat.ducts = heatSub * ductFactor;
    const heatTotal = heatSub + heat.ducts;

    const occupants = +input.bedrooms ? +input.bedrooms + 1 : 3;
    const cool = {
      walls: UA.walls * (dTc + 8),     // sol-air allowance
      ceiling: UA.ceiling * (dTc + 35),// attic temperature allowance
      windowsConduction: UA.windows * dTc,
      windowsSolar: winArea * e.shgc * 70, // average glass solar allowance, Btu/h/ft2 at SHGC 1
      doors: UA.doors * dTc,
      infiltration: 1.08 * cfm * 0.6 * dTc, // summer infiltration lower than winter
      people: occupants * 230,
      appliances: 1200,
    };
    let coolSens = Object.values(cool).reduce((a, b) => a + b, 0);
    cool.ducts = coolSens * (input.ducts === "unconditioned" ? 0.2 : 0);
    coolSens += cool.ducts;
    const coolLat = 0.68 * cfm * 0.6 * c.grains + occupants * 200;
    const coolTotal = coolSens + coolLat;

    const round = (x) => Math.round(x / 100) * 100;
    return {
      design: { outdoorHeat: c.heat, outdoorCool: c.cool, indoorHeat, indoorCool },
      heating: round(heatTotal),
      coolingSensible: round(coolSens),
      coolingLatent: round(coolLat),
      cooling: round(coolTotal),
      coolingTons: Math.round((coolTotal / 12000) * 10) / 10,
      heatingBtuPerSqft: Math.round(heatTotal / area),
      sqftPerTon: Math.round(area / (coolTotal / 12000)),
      breakdown: { heat: mapRound(heat), cool: mapRound(cool) },
      assumptions: { winArea: Math.round(winArea), netWall: Math.round(netWall), cfm: Math.round(cfm), ach },
    };
  }
  function mapRound(o) { const r = {}; for (const k in o) r[k] = Math.round(o[k]); return r; }

  const api = { estimate, CLIMATE, ERA, FOUNDATION_FACTOR };
  if (typeof module !== "undefined") module.exports = api; else root.LoadDesk = api;
})(this);
