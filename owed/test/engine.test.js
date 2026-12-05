const assert = require("assert");
const fs = require("fs");
const O = require("../app/engine.js");
const claims = O.parseCSV(fs.readFileSync(__dirname + "/../app/sample-claims.csv", "utf8"));
const opts = { today: "2026-12-05", shop: { name: "Sample Appliance Repair", owner: "Pat Owner" } };
const by = Object.fromEntries(claims.map((c) => [c.claim_id, O.analyze(c, opts)]));
const expect = { "W-10231": "fix", "W-10244": "auth", "G-55102": "late", "G-55117": "proof", "L-3391": "stalled", "AHS-88120": "short", "AHS-88177": "late-pay", "CH-2210": "late-pay", "HS-4410": "unbilled", "W-10198": "dead", "FA-6602": "review", "S-9001": "ok" };
for (const [id, t] of Object.entries(expect)) { assert.strictEqual(by[id].type, t, `${id}: got ${by[id].type}`); }
assert.strictEqual(by["AHS-88120"].owed, 320);
assert.ok(by["AHS-88120"].letter.includes("Parts: billed $310.00, paid $110.00, short $200.00"));
assert.strictEqual(by["L-3391"].daysLeft, 3); // LG 30-day hold from Nov 8
assert.strictEqual(by["L-3391"].priority, 0);
assert.strictEqual(by["W-10198"].owed, 0);
const s = O.summarize(claims, opts);
console.log("open owed", O.money(s.owedOpen), "claims", s.countOpen, "due this week", s.dueThisWeek, s.byPayer);
for (const [id, r] of Object.entries(by)) console.log(id.padEnd(10), r.type.padEnd(9), O.money(r.owed).padStart(9), "|", r.action);
assert.strictEqual(O.parseCSV(O.toCSV(claims)).length, claims.length);
console.log("engine tests passed");
