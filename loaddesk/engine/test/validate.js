// Reproduce the ASHRAE Handbook - Fundamentals residential worked example (Atlanta house).
// Window PXI values are entered per window as published-example back-calculations because the
// engine's built-in irradiance table is for 40N (Atlanta is 33.6N).
const assert = require("assert");
const { calculate } = require("../engine.js");
const pxi = (CF, U, SHGC, IAC, FFs, dtc = 17, DR = 17) => (CF - U * (dtc - 0.46 * DR)) / (SHGC * IAC * FFs);
const FFS = { W: 0.56, S: 0.47, E: 0.31 };
const W = [ // [label, orientation, area, fixed?, published CF]
  ["W-Fixed-3", "W", 4.5, 1, 20.3], ["W-Operable-3", "W", 4.5, 0, 13.0], ["W-Fixed-6", "W", 12, 1, 31.3],
  ["W-Operable-6", "W", 12, 0, 19.1], ["W-Fixed-8", "W", 48, 1, 34.1], ["S-Fixed-4", "S", 8, 1, 20.8],
  ["S-Operable-4", "S", 8, 0, 13.3], ["E-Fixed-3", "E", 4.5, 1, 12.7], ["E-Operable-3", "E", 4.5, 0, 8.8],
  ["E-Fixed-4", "E", 24, 1, 15.7], ["E-Operable-4", "E", 24, 0, 10.5],
].map(([label, o, area, fixed, CF]) => {
  const U = fixed ? 0.35 : 0.39, SHGC = fixed ? 0.36 : 0.31;
  return { wall: "ext", label, orientation: o, area, U, SHGC, IAC: 0.84, PXI: pxi(CF, U, SHGC, 0.84, FFS[o]) };
});
const job = {
  design: { outdoorHeat: 26, indoorHeat: 68, outdoorCool: 92, indoorCool: 75, coincidentWetBulb: 74, dailyRange: 17, humidityRatioDiff: 0.0050 },
  airFactors: { Cs: 1.1, Cl: 4840 },
  occupants: 4, stories: 1,
  infiltration: { leakageAreaIn2: 77, idfHeat: 1.0, idfCool: 0.48 },
  ventilation: { balancedCfm: 93 },
  ducts: { location: "attic", fdlHeat: 0.13, fdlCool: 0.27 },
  rooms: [{
    name: "Whole house", area: 2088, ceilingHeight: 8,
    walls: [{ id: "ext", gross: 1376, U: 0.090 }, { id: "garage", gross: 384, U: 0.090, adjacent: "garage" }],
    windows: W,
    doors: [{ wall: "ext", area: 42, U: 0.40 }],
    ceiling: { type: "attic", area: 2088, U: 0.031, roofAbsorptance: 0.85 },
    floor: { type: "slab", area: 2088, perimeter: 220, edgeR: 5, coverR: 1.2 },
  }],
};
const r = calculate(job);
const L = (name) => r.lines.find(l => l.comp.startsWith(name));
const near = (got, want, tol, what) => {
  const ok = Math.abs(got - want) <= tol;
  console.log(`${ok ? "PASS" : "FAIL"}  ${what.padEnd(34)} got ${got.toFixed(0).padStart(6)}  ASHRAE ${String(want).padStart(6)}`);
  assert(ok, what);
};
near(L("Ceiling").heat, 2714, 15, "Ceiling heating");
near(L("Ceiling").cool, 1363, 15, "Ceiling cooling");
near(L("Wall ext").heat, 4460, 15, "Wall heating");
near(L("Wall ext").cool, 2727, 15, "Wall cooling");
near(L("Wall garage").heat, 1452, 10, "Garage wall heating");
near(L("Wall garage").cool, 376, 10, "Garage wall cooling");
near(L("Door").heat, 706, 5, "Door heating");
near(L("Door").cool, 431, 5, "Door cooling");
near(L("Slab perimeter").heat, 4620, 5, "Slab perimeter heating");
near(L("Slab area").cool, -1545, 15, "Slab area cooling");
near(r.lines.filter(l => l.comp.startsWith("Window")).reduce((a, l) => a + l.heat, 0), 2355, 15, "Windows heating");
near(r.lines.filter(l => l.comp.startsWith("Window")).reduce((a, l) => a + l.cool, 0), 3388, 15, "Windows cooling");
near(r.totals.envelopeHeat, 16306, 40, "Envelope heating");
near(r.totals.envelopeCool, 6742, 40, "Envelope cooling");
near(r.totals.airHeat, 7854, 20, "Infiltration/ventilation heating");
near(r.totals.airCool, 2412, 20, "Infiltration/ventilation cooling");
near(r.totals.internal, 2226, 2, "Internal gain");
near(r.totals.ductHeat, 3141, 20, "Distribution loss heating");
near(r.totals.ductCool, 3073, 20, "Distribution loss cooling");
near(r.totals.heating, 27301, 60, "TOTAL heating");
near(r.totals.coolingSensible, 14453, 60, "TOTAL sensible cooling");
near(r.totals.latentAir, 3122, 25, "Latent infiltration/ventilation");
near(r.totals.latentInternal, 378, 2, "Latent internal");
console.log("All checks passed against the ASHRAE worked example.");
