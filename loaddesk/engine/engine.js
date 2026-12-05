// LoadDesk load engine.
// Room-by-room residential heating and cooling loads using the ASHRAE residential
// heat balance / Residential Load Factor (RLF) method (ASHRAE Handbook - Fundamentals,
// "Residential Cooling and Heating Load Calculations"), with design conditions set the way
// rebate programs ask (99% heating DB, 1% cooling DB, indoor 70F max heat / 75F min cool).
// Validated against the ASHRAE worked example house (see test/validate.js).
//
// This is LoadDesk's own engine. It is NOT ACCA-approved software and its output is
// not an ACCA Manual J report.

"use strict";

// ---------- psychrometrics ----------
function pAtm(altFt = 0) { return 14.696 * Math.pow(1 - 6.8754e-6 * altFt, 5.2559); } // psia
function pSat(tF) { const tC = (tF - 32) / 1.8; return 0.61094 * Math.exp((17.625 * tC) / (tC + 243.04)) * 0.145038; }
function wFromRH(tF, rh, altFt = 0) { const pw = rh * pSat(tF); return 0.621945 * pw / (pAtm(altFt) - pw); }
function wFromWB(db, wb, altFt = 0) {
  const ws = wFromRH(wb, 1, altFt);
  return ((1093 - 0.556 * wb) * ws - 0.24 * (db - wb)) / (1093 + 0.444 * db - wb);
}

// ---------- reference climate (approximate ASHRAE 99% / 1% values) ----------
// Programs such as NYS Clean Heat require temps within 5F of their own lookup tool:
// always override with the program value for a submitted job.
const STATIONS = {
  "NY - New York LaGuardia":   { heat: 13, cool: 89, mcwb: 73, dr: 16, lat: 41 },
  "NY - Islip":                { heat: 12, cool: 86, mcwb: 72, dr: 17, lat: 41 },
  "NY - White Plains":         { heat: 9,  cool: 88, mcwb: 72, dr: 20, lat: 41 },
  "NY - Poughkeepsie":         { heat: 4,  cool: 89, mcwb: 72, dr: 22, lat: 42 },
  "NY - Albany":               { heat: -1, cool: 87, mcwb: 70, dr: 23, lat: 43 },
  "NY - Binghamton":           { heat: 1,  cool: 83, mcwb: 68, dr: 19, lat: 42 },
  "NY - Syracuse":             { heat: 0,  cool: 87, mcwb: 70, dr: 20, lat: 43 },
  "NY - Rochester":            { heat: 2,  cool: 87, mcwb: 70, dr: 20, lat: 43 },
  "NY - Buffalo":              { heat: 4,  cool: 84, mcwb: 70, dr: 18, lat: 43 },
  "NY - Watertown":            { heat: -13, cool: 84, mcwb: 70, dr: 22, lat: 44 },
  "MA - Boston":               { heat: 9,  cool: 88, mcwb: 71, dr: 16, lat: 42 },
  "MA - Worcester":            { heat: 3,  cool: 84, mcwb: 69, dr: 19, lat: 42 },
  "MA - Springfield/Chicopee": { heat: 1,  cool: 88, mcwb: 71, dr: 22, lat: 42 },
};

// ---------- RLF coefficients (ASHRAE Fundamentals, residential chapter) ----------
// Peak irradiance at 40N (Table 10): direct ED, diffuse Ed (Btu/h-ft2).
const IRR40 = {
  N: { ED: 33, Ed: 21 }, NE: { ED: 142, Ed: 39 }, NW: { ED: 142, Ed: 39 },
  E: { ED: 187, Ed: 50 }, W: { ED: 187, Ed: 50 }, SE: { ED: 144, Ed: 56 }, SW: { ED: 144, Ed: 56 },
  S: { ED: 90, Ed: 59 }, H: { ED: 243, Ed: 54 },
};
// Fenestration solar load factors, single-family detached (Table 13).
const FFS = { N: 0.44, NE: 0.21, E: 0.31, SE: 0.37, S: 0.47, SW: 0.58, W: 0.56, NW: 0.46, H: 0.58 };
// Opaque surface cooling factor coefficients (Table 7): [OFt, OFb(alpha), OFr]
const OPAQUE = {
  ceilingAttic:  [0.62, (a) => 25.7 * a - 8.1, -0.19],
  roofAssembly:  [1.0,  (a) => 68.9 * a - 12.6, -0.36],
  wallSun:       [1.0,  () => 14.8, -0.36],
  wallShaded:    [1.0,  () => 0, -0.36],
  floorAmbient:  [1.0,  () => 0, -0.06],
  floorCrawl:    [0.33, () => 0, -0.28],
};
function cf(kind, U, dT, DR, alpha = 0.85) { const [t, b, r] = OPAQUE[kind]; return U * (t * dT + b(alpha) + r * DR); }

// Slab perimeter heat loss factor Fp (Btu/h-ft-F) by edge insulation R.
const SLAB_FP = [[0, 0.73], [5, 0.50], [10, 0.45], [15, 0.42]];
// Below-grade (basement) wall average U, full-height, by insulation R (heating only).
const BG_WALL_U = [[0, 0.068], [5, 0.048], [10, 0.038], [15, 0.031], [20, 0.026]];
function interp(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) if (x <= table[i][0]) {
    const [x0, y0] = table[i - 1], [x1, y1] = table[i];
    return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return table[table.length - 1][1];
}

// Distribution loss factors (fraction of sensible subtotal). Defaults bracket ASHRAE's example
// (attic, R-8, well sealed: 0.13 heating / 0.27 cooling). Override per job when known.
function ductFactors(d) {
  if (!d || d.location === "conditioned" || d.location === "none") return { heat: 0, cool: 0 };
  if (d.fdlHeat != null && d.fdlCool != null) return { heat: d.fdlHeat, cool: d.fdlCool };
  const base = { attic: [0.13, 0.27], crawl: [0.10, 0.10], basement: [0.06, 0.04], garage: [0.10, 0.12] }[d.location];
  if (!base) throw new Error("unknown duct location " + d.location);
  const R = d.R ?? 8;
  const ins = R >= 8 ? 1 : R >= 6 ? 1.15 : R >= 4 ? 1.35 : 1.8;
  const leak = d.sealed === false ? 1.5 : 1;
  const k = ins * leak;
  return { heat: base[0] * k, cool: base[1] * k };
}

// ---------- main ----------
function calculate(job) {
  const st = job.design?.station ? STATIONS[job.design.station] : null;
  if (job.design?.station && !st) throw new Error("unknown station " + job.design.station);
  const alt = job.design?.altitudeFt ?? 0;
  const D = {
    station: job.design?.station ?? "custom",
    outHeat: job.design?.outdoorHeat ?? st?.heat,
    outCool: job.design?.outdoorCool ?? st?.cool,
    mcwb: job.design?.coincidentWetBulb ?? st?.mcwb,
    dr: job.design?.dailyRange ?? st?.dr ?? 18,
    inHeat: job.design?.indoorHeat ?? 70,
    inCool: job.design?.indoorCool ?? 75,
    inRH: job.design?.indoorRH ?? 0.5,
    altitudeFt: alt,
    source: job.design?.source ?? (st ? "LoadDesk reference table (approximate ASHRAE 99%/1%)" : "entered"),
  };
  for (const k of ["outHeat", "outCool", "mcwb"]) if (D[k] == null) throw new Error("missing design " + k);
  if (D.inHeat > 72) throw new Error("indoor heating design above 72F");
  if (D.inCool < 75) throw new Error("indoor cooling design below 75F");
  const dTh = D.inHeat - D.outHeat, dTc = D.outCool - D.inCool;
  const Cs = job.airFactors?.Cs ?? 1.1 * pAtm(alt) / 14.696;
  const Cl = job.airFactors?.Cl ?? 4840 * pAtm(alt) / 14.696;
  const dW = job.design?.humidityRatioDiff ?? Math.max(0, wFromWB(D.outCool, D.mcwb, alt) - wFromRH(D.inCool, D.inRH, alt));
  D.dW = dW; D.grainsDiff = dW * 7000;

  const rooms = job.rooms || [];
  if (!rooms.length) throw new Error("no rooms");
  const area = rooms.reduce((a, r) => a + r.area, 0);
  const volume = rooms.reduce((a, r) => a + r.area * (r.ceilingHeight ?? 8), 0);
  const occupants = job.occupants ?? (job.bedrooms != null ? job.bedrooms + 1 : 3);

  // ----- infiltration + ventilation (ASHRAE combined airflow) -----
  const inf = job.infiltration || {};
  let QiH, QiC, infBasis;
  if (inf.leakageAreaIn2 != null || inf.Aul != null) {
    const AL = inf.leakageAreaIn2 ?? inf.Aul * inf.exposedArea;
    QiH = AL * inf.idfHeat; QiC = AL * inf.idfCool;
    infBasis = `Leakage area ${AL.toFixed(0)} in2, IDF ${inf.idfHeat} / ${inf.idfCool} cfm/in2`;
  } else if (inf.cfm50) {
    const nH = inf.nHeat ?? ((job.stories ?? 2) >= 2 ? 15 : 18), nC = inf.nCool ?? nH * 2;
    QiH = inf.cfm50 / nH; QiC = inf.cfm50 / nC;
    infBasis = `Blower door ${inf.cfm50} CFM50 (winter n=${nH}, summer n=${nC})`;
  } else {
    const aH = inf.achHeat ?? 0.5, aC = inf.achCool ?? aH * 0.5;
    QiH = aH * volume / 60; QiC = aC * volume / 60;
    infBasis = `Estimated ${aH} ACH winter / ${aC.toFixed(2)} ACH summer (no blower door)`;
  }
  const v = job.ventilation || {};
  const Qbal = (v.balancedCfm ?? 0) * (1 - (v.sensibleRecovery ?? 0));
  const QbalLat = (v.balancedCfm ?? 0) * (1 - (v.latentRecovery ?? 0));
  const Qun = v.unbalancedCfm ?? 0;
  const QvH = Qbal + Math.max(Qun, QiH + 0.5 * Qun);
  const QvC = Qbal + Math.max(Qun, QiC + 0.5 * Qun);
  const QvCLat = QbalLat + Math.max(Qun, QiC + 0.5 * Qun);

  // ----- internal gains (ASHRAE eq. 30/31) -----
  const qigS = job.internalGains?.sensible ?? 464 + 0.7 * area + 75 * occupants;
  const qigL = job.internalGains?.latent ?? 68 + 0.07 * area + 41 * occupants;

  // ----- envelope, room by room -----
  const exposed = rooms.map(r => (r.walls || []).filter(w => w.type !== "belowGrade" && !w.adjacent).reduce((a, w) => a + w.gross, 0));
  const totalExposed = exposed.reduce((a, b) => a + b, 0) || 1;
  const out = [];
  const lines = [];
  for (const [i, r] of rooms.entries()) {
    const h = {}, c = {};
    const add = (o, k, val) => { o[k] = (o[k] || 0) + val; };
    const line = (comp, qty, unit, HF, CF, heat, cool) => lines.push({ room: r.name, comp, qty, unit, HF, CF, heat, cool });
    for (const w of r.walls || []) {
      const win = (r.windows || []).filter(x => x.wall === w.id);
      const drs = (r.doors || []).filter(x => x.wall === w.id);
      const net = w.gross - win.reduce((a, x) => a + x.area, 0) - drs.reduce((a, x) => a + x.area, 0);
      if (net < -0.01) throw new Error(`${r.name}: openings exceed wall ${w.id}`);
      if (w.type === "belowGrade") {
        const U = interp(BG_WALL_U, w.R ?? 0), HF = U * dTh;
        add(h, "Below-grade walls", HF * net); line(`Below-grade wall ${w.id}`, net, "ft2", HF, 0, HF * net, 0);
      } else {
        const U = w.U ?? 1 / ((w.R ?? 0) + 1.5);
        const kind = w.adjacent === "attic" ? "ceilingAttic" : (w.shaded || w.adjacent) ? "wallShaded" : "wallSun";
        const HF = U * dTh, CF = cf(kind, U, dTc, D.dr);
        add(h, "Walls", HF * net); add(c, "Walls", CF * net);
        line(`Wall ${w.id}${w.adjacent ? " (to " + w.adjacent + ")" : ""}`, net, "ft2", HF, CF, HF * net, CF * net);
      }
    }
    for (const x of r.windows || []) {
      const or = x.orientation, irr = IRR40[or];
      if (!irr) throw new Error(`${r.name}: bad window orientation ${or}`);
      const PXI = x.PXI ?? (x.Tx ?? 1) * (irr.Ed + (1 - (x.Fshd ?? 0)) * irr.ED);
      const IAC = x.IAC ?? 1;
      const HF = x.U * dTh, CF = x.U * (dTc - 0.46 * D.dr) + PXI * x.SHGC * IAC * FFS[or];
      add(h, "Windows", HF * x.area); add(c, "Windows", CF * x.area);
      line(`Window ${or}${x.label ? " " + x.label : ""}`, x.area, "ft2", HF, CF, HF * x.area, CF * x.area);
    }
    for (const x of r.doors || []) {
      const U = x.U ?? 0.4, wall = (r.walls || []).find(w => w.id === x.wall);
      const kind = wall && (wall.shaded || wall.adjacent) ? "wallShaded" : "wallSun";
      const HF = U * dTh, CF = cf(kind, U, dTc, D.dr);
      add(h, "Doors", HF * x.area); add(c, "Doors", CF * x.area);
      line("Door", x.area, "ft2", HF, CF, HF * x.area, CF * x.area);
    }
    if (r.ceiling) {
      const U = r.ceiling.U ?? 1 / ((r.ceiling.R ?? 0) + 2.0);
      const kind = r.ceiling.type === "cathedral" ? "roofAssembly" : "ceilingAttic";
      const HF = U * dTh, CF = cf(kind, U, dTc, D.dr, r.ceiling.roofAbsorptance ?? 0.85);
      add(h, "Ceiling / roof", HF * r.ceiling.area); add(c, "Ceiling / roof", CF * r.ceiling.area);
      line(kind === "roofAssembly" ? "Cathedral roof" : "Ceiling below attic", r.ceiling.area, "ft2", HF, CF, HF * r.ceiling.area, CF * r.ceiling.area);
    }
    for (const f of [].concat(r.floor || [])) {
      if (f.type === "slab") {
        const HF = interp(SLAB_FP, f.edgeR ?? 0) * dTh;
        add(h, "Floor / slab", HF * (f.perimeter || 0)); line("Slab perimeter", f.perimeter || 0, "ft", HF, 0, HF * (f.perimeter || 0), 0);
        const CFa = 0.59 - 2.5 / ((f.coverR ?? 1.2) + 0.68);
        add(c, "Floor / slab", CFa * f.area); line("Slab area", f.area, "ft2", 0, CFa, 0, CFa * f.area);
      } else if (f.type === "basementFloor") {
        const HF = 0.025 * dTh; add(h, "Floor / slab", HF * f.area); line("Basement floor", f.area, "ft2", HF, 0, HF * f.area, 0);
      } else if (f.type === "overUncondBasement") {
        const U = 1 / ((f.R ?? 0) + 3.0), HF = U * dTh * 0.5;
        add(h, "Floor / slab", HF * f.area); line("Floor over unheated basement", f.area, "ft2", HF, 0, HF * f.area, 0);
      } else if (f.type === "overCrawl" || f.type === "overGarage" || f.type === "overOutdoor") {
        const U = 1 / ((f.R ?? 0) + 3.0), frac = f.type === "overOutdoor" ? 1 : 0.8;
        const HF = U * dTh * frac, CF = cf(f.type === "overOutdoor" ? "floorAmbient" : "floorCrawl", U, dTc, D.dr);
        add(h, "Floor / slab", HF * f.area); add(c, "Floor / slab", CF * f.area);
        line(`Floor ${f.type.replace("over", "over ")}`, f.area, "ft2", HF, CF, HF * f.area, CF * f.area);
      } else throw new Error(`${r.name}: unknown floor type ${f.type}`);
    }
    const share = exposed[i] / totalExposed;
    h["Air leakage + ventilation"] = Cs * QvH * share * dTh;
    c["Air leakage + ventilation"] = Cs * QvC * share * dTc;
    c["Internal gains"] = qigS * (r.area / area);
    out.push({ name: r.name, area: r.area, heatParts: h, coolParts: c });
  }
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const duct = ductFactors(job.ducts);
  const envH = out.reduce((a, r) => a + sum(r.heatParts) - r.heatParts["Air leakage + ventilation"], 0);
  const envC = out.reduce((a, r) => a + sum(r.coolParts) - r.coolParts["Air leakage + ventilation"] - r.coolParts["Internal gains"], 0);
  for (const r of out) {
    const hs = sum(r.heatParts), cs = sum(r.coolParts);
    r.heatParts["Ducts"] = hs * duct.heat; r.coolParts["Ducts"] = cs * duct.cool;
    r.heat = sum(r.heatParts); r.coolSens = sum(r.coolParts);
  }
  const totals = {
    envelopeHeat: envH, envelopeCool: envC,
    airHeat: Cs * QvH * dTh, airCool: Cs * QvC * dTc, internal: qigS,
    ductHeat: out.reduce((a, r) => a + r.heatParts["Ducts"], 0), ductCool: out.reduce((a, r) => a + r.coolParts["Ducts"], 0),
    heating: out.reduce((a, r) => a + r.heat, 0),
    coolingSensible: out.reduce((a, r) => a + r.coolSens, 0),
    latentAir: Cl * QvCLat * dW, latentInternal: qigL,
  };
  totals.coolingLatent = totals.latentAir + totals.latentInternal;
  totals.coolingTotal = totals.coolingSensible + totals.coolingLatent;
  totals.shr = totals.coolingSensible / totals.coolingTotal;

  const sysCfm = job.equipment?.blowerCfm ?? Math.max(totals.coolingTotal / 12000 * 400, 0);
  const hTot = totals.heating, cTot = totals.coolingSensible;
  for (const r of out) { r.cfmCool = sysCfm * r.coolSens / cTot; r.cfmHeat = sysCfm * r.heat / hTot; }

  return {
    design: D, area, volume, occupants, airflow: { QiH, QiC, QvH, QvC, infBasis, ventilation: v }, duct,
    rooms: out, lines, totals, sysCfm,
    manualS: job.equipment ? equipmentCheck(job.equipment, totals, job.sizingRules) : null,
  };
}

// Equipment check against calculated loads, using capacities at design conditions
// typed from the manufacturer's extended performance data.
function equipmentCheck(eq, t, rules = {}) {
  const heatDominant = t.heating > t.coolingTotal;
  const r = {
    coolMin: rules.coolMin ?? 0.90, coolMax: rules.coolMax ?? (heatDominant ? Infinity : 1.15), // heating-dominant: sized to the dominant (heating) load
    heatMin: rules.heatMin ?? 0.90, heatMax: rules.heatMax ?? 1.20, source: rules.source ?? "LoadDesk defaults; set per program",
  };
  const checks = [];
  const pct = (x) => Math.round(x * 100) + "%";
  if (eq.coolTotalAtDesign) {
    const ratio = eq.coolTotalAtDesign / t.coolingTotal;
    checks.push({ item: "Total cooling capacity at design", value: eq.coolTotalAtDesign, load: t.coolingTotal, ratio, pass: ratio >= r.coolMin && ratio <= r.coolMax, limits: isFinite(r.coolMax) ? `${pct(r.coolMin)}-${pct(r.coolMax)}` : `>= ${pct(r.coolMin)} (heating-dominant, sized to heating)` });
  }
  if (eq.coolSensAtDesign) {
    const ratio = eq.coolSensAtDesign / t.coolingSensible;
    checks.push({ item: "Sensible cooling capacity at design", value: eq.coolSensAtDesign, load: t.coolingSensible, ratio, pass: ratio >= 0.9, limits: ">= 90%" });
  }
  if (eq.heatAtDesign) {
    const ratio = eq.heatAtDesign / t.heating;
    checks.push({ item: "Heat pump heating capacity at heating design temp", value: eq.heatAtDesign, load: t.heating, ratio, pass: ratio >= r.heatMin && ratio <= r.heatMax, limits: `${pct(r.heatMin)}-${pct(r.heatMax)}` });
  }
  return { equipment: eq, rules: r, checks, pass: checks.every(c => c.pass) };
}

module.exports = { calculate, equipmentCheck, STATIONS, wFromWB, wFromRH, ductFactors, IRR40, FFS };
