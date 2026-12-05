// Render a LoadDesk load calculation report (HTML, then PDF via Playwright).
// Usage: node report.js job.json out.pdf
"use strict";
const fs = require("fs");
const path = require("path");
const { calculate } = require("./engine.js");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const n = (x, d = 0) => (x == null || isNaN(x) ? "" : Number(x).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }));

function html(job, r) {
  const t = r.totals, D = r.design, j = job.job || {};
  const tons = t.coolingTotal / 12000;
  const roomRows = r.rooms.map((x) => `<tr><td>${esc(x.name)}</td><td>${n(x.area)}</td><td>${n(x.heat)}</td><td>${n(x.coolSens)}</td><td>${n(x.cfmHeat)}</td><td>${n(x.cfmCool)}</td></tr>`).join("");
  const lineRows = r.lines.map((l) => `<tr><td>${esc(l.room)}</td><td>${esc(l.comp)}</td><td>${n(l.qty)} ${l.unit}</td><td>${n(l.HF, 2)}</td><td>${n(l.CF, 2)}</td><td>${n(l.heat)}</td><td>${n(l.cool)}</td></tr>`).join("");
  const ms = r.manualS;
  const msHtml = ms ? `
    <h2>Equipment check</h2>
    <p>${esc(ms.equipment.description || "")}</p>
    <table><tr><th>Check</th><th>Capacity at design</th><th>Load</th><th>Ratio</th><th>Limits</th><th>Result</th></tr>
    ${ms.checks.map((c) => `<tr><td>${esc(c.item)}</td><td>${n(c.value)}</td><td>${n(c.load)}</td><td>${Math.round(c.ratio * 100)}%</td><td>${c.limits}</td><td class="${c.pass ? "ok" : "bad"}">${c.pass ? "Within limits" : "Outside limits"}</td></tr>`).join("")}
    </table>
    <p class="small">Capacities are typed from the manufacturer's extended performance data at the design conditions above. Sizing limits: ${esc(ms.rules.source)}.</p>` : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Load calculation ${esc(j.id)}</title>
<style>
 @page { size: Letter; margin: 0.55in 0.5in; }
 body { font: 10.5px/1.4 -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; color: #14212b; }
 h1 { font-size: 20px; margin: 0; } h2 { font-size: 13px; margin: 18px 0 6px; border-bottom: 1.5px solid #0b6e4f; padding-bottom: 3px; }
 .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #0b6e4f; padding-bottom: 8px; }
 .brand { font-weight: 800; font-size: 16px; } .brand span { color: #0b6e4f; }
 .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 12px; }
 .kpi { border: 1px solid #d5dde2; border-radius: 6px; padding: 8px; } .kpi b { display: block; font-size: 17px; } .kpi span { color: #5b6b78; }
 table { width: 100%; border-collapse: collapse; } th, td { padding: 3px 5px; border-bottom: 1px solid #e3e8ec; text-align: right; }
 th { background: #f2f5f7; font-weight: 600; } td:first-child, th:first-child, .l td:nth-child(2), .l th:nth-child(2) { text-align: left; }
 .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
 .small { font-size: 9px; color: #5b6b78; } .ok { color: #0b6e4f; font-weight: 600; } .bad { color: #b3261e; font-weight: 600; }
 .notice { border: 1px solid #e0c48a; background: #fff8e8; padding: 8px; border-radius: 6px; margin-top: 10px; }
 .sign { margin-top: 20px; display: grid; grid-template-columns: 1fr 1fr; gap: 30px; } .sign div { border-top: 1px solid #14212b; padding-top: 3px; }
 tr { page-break-inside: avoid; }
</style></head><body>
<div class="top"><div><div class="brand">Load<span>Desk</span></div><h1>Residential heating and cooling load calculation</h1>
<div>${esc(j.address)}</div></div>
<div style="text-align:right">Job ${esc(j.id)}<br>Prepared for: ${esc(j.preparedFor || j.contractor)}<br>Purpose: ${esc(j.program)}<br>Date: ${esc(j.date || new Date().toLocaleDateString("en-US"))}</div></div>

<div class="kpis">
 <div class="kpi"><span>Heating load</span><b>${n(t.heating)} Btu/h</b><span>at ${D.outHeat}°F outdoor / ${D.inHeat}°F indoor</span></div>
 <div class="kpi"><span>Total cooling load</span><b>${n(t.coolingTotal)} Btu/h</b><span>${n(tons, 2)} tons at ${D.outCool}°F / ${D.inCool}°F</span></div>
 <div class="kpi"><span>Sensible / latent</span><b>${n(t.coolingSensible)} / ${n(t.coolingLatent)}</b><span>SHR ${n(t.shr, 2)}</span></div>
 <div class="kpi"><span>Conditioned area</span><b>${n(r.area)} ft²</b><span>${n(r.area / tons)} ft² per ton · ${n(t.heating / r.area, 1)} Btu/h·ft² heat</span></div>
</div>

<div class="notice"><b>Method.</b> Room-by-room loads computed with the ASHRAE residential load factor method (ASHRAE Handbook – Fundamentals, residential load calculations chapter): steady-state conduction for heating; opaque-surface and fenestration cooling factors, combined infiltration and ventilation airflow, internal gains and distribution losses for cooling. Prepared with LoadDesk's own calculation engine, which reproduces the ASHRAE worked example within 0.2%. <b>This engine is not on ACCA's approved software list and this report is not an ACCA Manual J report.</b> Where a program or jurisdiction requires ACCA Manual J or ACCA-approved software, confirm acceptance with the reviewer before relying on it.</div>

<div class="grid2">
<div><h2>Design conditions</h2><table>
 <tr><td>Weather source</td><td>${esc(D.station)}; ${esc(D.source)}</td></tr>
 <tr><td>Outdoor heating / cooling dry bulb</td><td>${D.outHeat}°F / ${D.outCool}°F</td></tr>
 <tr><td>Coincident wet bulb · daily range</td><td>${D.mcwb}°F · ${D.dr}°F</td></tr>
 <tr><td>Indoor heating / cooling</td><td>${D.inHeat}°F / ${D.inCool}°F at ${Math.round(D.inRH * 100)}% RH</td></tr>
 <tr><td>Moisture difference</td><td>${n(D.grainsDiff, 1)} gr/lb</td></tr>
 <tr><td>Altitude</td><td>${n(D.altitudeFt)} ft</td></tr></table></div>
<div><h2>Air and distribution</h2><table>
 <tr><td>Infiltration basis</td><td>${esc(r.airflow.infBasis)}</td></tr>
 <tr><td>Infiltration heating / cooling</td><td>${n(r.airflow.QiH)} / ${n(r.airflow.QiC)} cfm</td></tr>
 <tr><td>Combined with ventilation</td><td>${n(r.airflow.QvH)} / ${n(r.airflow.QvC)} cfm</td></tr>
 <tr><td>Duct location</td><td>${esc(job.ducts?.location || "none")}</td></tr>
 <tr><td>Distribution loss factor heat / cool</td><td>${n(r.duct.heat * 100)}% / ${n(r.duct.cool * 100)}%</td></tr>
 <tr><td>Occupants · system airflow</td><td>${r.occupants} · ${n(r.sysCfm)} cfm</td></tr></table></div>
</div>

<h2>Summary</h2>
<table><tr><th>Item</th><th>Heating Btu/h</th><th>Sensible cooling Btu/h</th></tr>
 <tr><td>Envelope</td><td>${n(t.envelopeHeat)}</td><td>${n(t.envelopeCool)}</td></tr>
 <tr><td>Infiltration and ventilation</td><td>${n(t.airHeat)}</td><td>${n(t.airCool)}</td></tr>
 <tr><td>Internal gains</td><td></td><td>${n(t.internal)}</td></tr>
 <tr><td>Distribution losses</td><td>${n(t.ductHeat)}</td><td>${n(t.ductCool)}</td></tr>
 <tr><th>Total</th><th>${n(t.heating)}</th><th>${n(t.coolingSensible)}</th></tr>
 <tr><td>Latent: air ${n(t.latentAir)} + internal ${n(t.latentInternal)}</td><td></td><td>${n(t.coolingLatent)} latent</td></tr>
</table>

<h2>Room-by-room loads</h2>
<table><tr><th>Room</th><th>Area ft²</th><th>Heating Btu/h</th><th>Sens. cooling Btu/h</th><th>Heat cfm</th><th>Cool cfm</th></tr>${roomRows}</table>
${msHtml}
<h2>Component detail</h2>
<table class="l"><tr><th>Room</th><th>Component</th><th>Quantity</th><th>HF</th><th>CF</th><th>Heating</th><th>Cooling</th></tr>${lineRows}</table>
<h2>Notes and assumptions</h2>
<ul>${(job.notes || []).map((x) => `<li>${esc(x)}</li>`).join("")}
<li>Values that could not be inspected use stated defaults; no safety factors are applied.</li>
<li>Room airflow is proportioned from room loads at the system airflow shown; final duct design is outside this report.</li></ul>
<div class="sign"><div>Prepared by (LoadDesk)</div><div>Reviewed by / date</div></div>
</body></html>`;
}

async function main() {
  const [jobPath, outPath] = process.argv.slice(2);
  const job = JSON.parse(fs.readFileSync(jobPath, "utf8"));
  const r = calculate(job);
  const page = html(job, r);
  const htmlPath = outPath.replace(/\.pdf$/, ".html");
  fs.writeFileSync(htmlPath, page);
  if (outPath.endsWith(".pdf")) {
    const { chromium } = require("playwright");
    const b = await chromium.launch();
    const p = await b.newPage();
    await p.setContent(page, { waitUntil: "load" });
    await p.pdf({ path: outPath, format: "Letter", printBackground: true });
    await b.close();
  }
  console.log(JSON.stringify({ heating: Math.round(r.totals.heating), cooling: Math.round(r.totals.coolingTotal), out: outPath }));
}
if (require.main === module) main().catch((e) => { console.error(e.message); process.exit(1); });
module.exports = { html };
