#!/usr/bin/env node
/* Tyrant Lizard smoke test. Plays the game in headless Chromium and reports errors, per-module cost and state.
   node smoke.js [options]
     --mods a,b | all | none   which feature modules to load (default all). Other module files are not even fetched.
     --stage N --g X           continue a seeded save at stage N (0..5) and growth X (0..1). Default: hatch a new egg.
     --traits a,b              adaptations already owned in the seeded save
     --time T                  time of day 0..1 (0 dawn, .25 noon, .5 dusk, .75 midnight). Default .2
     --secs N                  real seconds of play (default 12, max 90)
     --speed N                 simulation steps per frame (default 1; 3 = fast-forward)
     --bot hunt|wander|idle|victim|none   who plays (default hunt). victim walks into predators.
     --size WxH                viewport (default 390x844; landscape phone = 844x390)
     --title                   stay on the title screen instead of playing
     --at "S:js"               run js in the page S seconds into play and print its result (repeatable)
     --shot file.png           screenshot at the end        --shots N   also N evenly spaced: file-1.png ..
     --pause                   open the pause menu before the final screenshot
     --panel "Title"           ... and open that pause-menu page
     --profile '{"mod":{..}}'  seed per-device module data (JSON)   --run '{"mod":{..}}'  seed per-life module data
     --reduced                 emulate prefers-reduced-motion
   Exit code 1 when the page or any module threw. Output is one JSON object. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.resolve(__dirname, '..'), HERE = __dirname, LOCKS = path.join(require('os').tmpdir(), 'tyrant-lizard-smoke-locks'), SLOTS = 3;
const argv = process.argv.slice(2), opt = { at: [] };
for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (!a.startsWith('--')) continue; const k = a.slice(2);
  if (['title', 'pause', 'reduced'].includes(k)) opt[k] = true; else if (k === 'at') opt.at.push(argv[++i]); else opt[k] = argv[++i]; }
const [VW, VH] = (opt.size || '390x844').split('x').map(Number), SECS = Math.min(600, +(opt.secs || 12)), SPEED = +(opt.speed || 1), BOT = opt.bot || 'hunt';
const modList = opt.mods === undefined || opt.mods === 'all' ? null : opt.mods === 'none' ? [] : opt.mods.split(',').filter(Boolean);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let slot = null;
function release() { if (slot) { try { fs.rmdirSync(slot); } catch (e) {} slot = null; } }
process.on('exit', release); process.on('SIGINT', () => process.exit(130)); process.on('SIGTERM', () => process.exit(143));
async function acquire() {
  fs.mkdirSync(LOCKS, { recursive: true }); const t0 = Date.now();
  for (;;) {
    for (let i = 0; i < SLOTS; i++) { const d = path.join(LOCKS, 'slot-' + i);
      try { fs.mkdirSync(d); slot = d; return; } catch (e) { try { if (Date.now() - fs.statSync(d).mtimeMs > 200000) fs.rmdirSync(d); } catch (x) {} } }
    if (Date.now() - t0 > 900000) throw new Error('no free test slot after 15 minutes');
    await sleep(700 + Math.random() * 600);
  }
}
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
(async () => {
  await acquire();
  const kill = setTimeout(() => { console.log(JSON.stringify({ ok: false, fatal: 'smoke test timed out' })); process.exit(1); }, (SECS + 75) * 1000);
  const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') u = '/index.html';
    const f = path.join(ROOT, u); if (!f.startsWith(ROOT)) { r.writeHead(403); r.end(); return; }
    fs.readFile(f, (e, b) => { if (e) { r.writeHead(404); r.end('nf'); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); r.end(b); }); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: 1, hasTouch: true, reducedMotion: opt.reduced ? 'reduce' : 'no-preference' });
  const p = await ctx.newPage(), errs = [], out = { ok: true, at: [], events: [] };
  // a local copy of three.js r128 (tools/three.min.js, not committed) avoids the CDN; without it the CDN is used
  const tp = path.join(HERE, 'three.min.js');
  if (fs.existsSync(tp)) { const three = fs.readFileSync(tp); await p.route('**/three.min.js', r => r.fulfill({ body: three, contentType: 'text/javascript' })); }
  await p.route('**/fonts.googleapis.com/**', r => r.fulfill({ body: '', contentType: 'text/css' }));
  await p.route('**/fonts.gstatic.com/**', r => r.abort());
  if (modList) await p.route('**/js/mods/*.js', r => { const n = path.basename(new URL(r.request().url()).pathname, '.js'); if (modList.includes(n)) r.continue(); else r.fulfill({ body: '', contentType: 'text/javascript' }); });
  p.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/GPU stall|ReadPixels|Failed to load resource/.test(t)) errs.push('console.error: ' + t.slice(0, 600)); });
  p.on('pageerror', e => errs.push('PAGE ERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
  const seeded = opt.stage !== undefined;
  const save = { v: 1, muted: false, quality: 1, mods: opt.profile ? JSON.parse(opt.profile) : {}, game: seeded ? { stage: +opt.stage, g: +(opt.g || .3), traits: (opt.traits || '').split(',').filter(Boolean), seen: [], stats: { kills: 0, meals: 0, time: 0, deaths: 0, big: '', bigL: 0 }, apex: false, legendDone: -1, time: +(opt.time || .2), pal: null, mods: opt.run ? JSON.parse(opt.run) : {} } : null };
  await p.addInitScript(s => { try { if (!sessionStorage.getItem('__seeded')) { localStorage.setItem('tyrant-lizard-save', s); sessionStorage.setItem('__seeded', '1'); } } catch (e) {} }, JSON.stringify(save));
  await p.goto('http://127.0.0.1:' + port + '/index.html' + (modList ? '?mods=' + (modList.join(',') || 'none') : ''));
  await p.waitForFunction(() => window.G && G.S && G.S.mode === 'title', null, { timeout: 30000 }).catch(() => {});
  await sleep(600);
  const shotBase = opt.shot ? opt.shot.replace(/\.png$/, '') : null, shots = [];
  const shoot = async tag => { if (!shotBase) return; const f = tag ? shotBase + '-' + tag + '.png' : shotBase + '.png'; fs.mkdirSync(path.dirname(f), { recursive: true }); await p.screenshot({ path: f }); shots.push(f); };
  if (!opt.title) {
    if (seeded) await p.click('#btnCont'); else { await p.click('#btnNew'); await sleep(1100); await p.mouse.click(VW / 2, VH / 2); await sleep(250); await p.mouse.click(VW / 2, VH / 2); }
    await p.waitForFunction(() => G.S.mode === 'play', null, { timeout: 15000 }).catch(() => {});
    if (!seeded && opt.time !== undefined) await p.evaluate(t => { G.world.time = t; }, +opt.time);
  }
  await p.evaluate(({ BOT, SPEED }) => {
    G.modsResetStats && G.modsResetStats(); G.debug.steps = SPEED; window.__f0 = window.__frames || 0; window.__hits = 0;
    let wander = Math.random() * 6, wt = 0, lastHp = -1;
    if (BOT !== 'none') G.debug.bot = () => {
      const P = G.P, S = G.S; let best = null, bd = 1e9, threat = null, td = 1e9, pred = null, pd = 1e9;
      for (const n of G.npcs) { if (n.sink || n.swallow || n.ally) continue; const d = Math.hypot(n.x - P.x, n.z - P.z);
        if (!n.dead && !n.nest && n.sp.temper === 'hunt' && G.rhoOf(n) > 1.25 && d < pd) { pd = d; pred = n; }
        if (n.tgt === P && !n.dead) { if (d < td) { td = d; threat = n; } if (G.rhoOf(n) > 1.7) continue; }
        const rho = n.nest || n.dead ? 0 : G.rhoOf(n);
        const edible = (n.dead || n.nest) ? n.meat > 0 : (n.biteable === undefined ? rho <= 1.6 : n.biteable) && !(n.sp.temper === 'hunt' && rho >= .9) && !(n.sp.temper === 'defend' && rho > 1.15) && !(n.sp.temper === 'titan' && S.g < .5);
        const sc = d * (n.dead || n.nest ? .6 : 1); if (edible && sc < bd) { bd = sc; best = n; } }
      let dx = 0, dz = 0, sprint = false;
      if (BOT === 'idle') { }
      else if (BOT === 'victim' && pred) { dx = pred.x - P.x; dz = pred.z - P.z; }
      else if (BOT === 'hunt' && threat && G.rhoOf(threat) > 1.25 && td < 7 * threat.L) { dx = P.x - threat.x; dz = P.z - threat.z; sprint = true; if (td < 2 * P.L + threat.L) G.doRoar(); }
      else if (BOT === 'hunt' && best) { dx = best.x - P.x; dz = best.z - P.z; sprint = bd > 2.5 * P.L && !best.dead && !best.nest; }
      else { wt -= .016; if (wt <= 0) { wt = 3; wander += (Math.random() - .5) * 2; if (BOT === 'wander' && Math.random() < .25) G.doRoar(); } dx = Math.sin(wander); dz = Math.cos(wander); sprint = BOT === 'wander' && (wt > 2); }
      const d = Math.hypot(dx, dz) || 1; G.inp.x = dx / d; G.inp.z = dz / d; G.inp.sprint = sprint; if (BOT === 'idle') G.inp.x = G.inp.z = 0;
      if (lastHp >= 0 && P.hp < lastHp - 1e-6 && P.hp > 0) window.__hits++; lastHp = P.hp;
    };
  }, { BOT, SPEED });
  const ats = opt.at.map(s => { const i = s.indexOf(':'); return { t: +s.slice(0, i), js: s.slice(i + 1), done: false }; });
  const nShots = +(opt.shots || 0), t0 = Date.now(); let shotI = 0;
  while (Date.now() - t0 < SECS * 1000) {
    await sleep(250); const el = (Date.now() - t0) / 1000;
    for (const a of ats) if (!a.done && el >= a.t) { a.done = true; let r; try { r = await p.evaluate(a.js); } catch (e) { r = 'EVAL ERROR: ' + e.message.split('\n')[0]; } out.at.push({ t: a.t, result: r === undefined ? null : r }); }
    if (nShots && el >= (shotI + 1) * SECS / (nShots + 1)) { shotI++; if (shotI <= nShots) await shoot(String(shotI)); }
    if (opt.title) continue;
    const s = await p.evaluate(() => ({ mode: G.S.mode, evo: !document.getElementById('evo').hidden, dead: !document.getElementById('dead').hidden, apex: !document.getElementById('apex').hidden, stage: G.S.stage, t: Math.round(G.S.stats.time) })).catch(() => null);
    if (!s) continue;
    if (s.mode === 'evolve' && s.evo) { out.events.push('evolved to stage ' + s.stage + ' at ' + s.t + 's'); await p.click('#evoPick .trait').catch(() => {}); await sleep(300); }
    else if (s.mode === 'dead' && s.dead) { out.events.push('died at ' + s.t + 's'); await p.click('#btnRise').catch(() => {}); await sleep(900); }
    else if (s.mode === 'apex' && s.apex) { out.events.push('apex at ' + s.t + 's'); await p.click('#btnKeep').catch(() => {}); await sleep(300); }
  }
  for (const a of ats) if (!a.done) { let r; try { r = await p.evaluate(a.js); } catch (e) { r = 'EVAL ERROR: ' + e.message.split('\n')[0]; } out.at.push({ t: a.t, result: r === undefined ? null : r }); }
  const el = (Date.now() - t0) / 1000;
  Object.assign(out, await p.evaluate(el => ({
    fps: +(((window.__frames || 0) - (window.__f0 || 0)) / el).toFixed(1),
    state: { mode: G.S.mode, stage: G.S.stage, g: +G.S.g.toFixed(2), L: +G.P.L.toFixed(2), hpPct: Math.round(G.P.hp / G.P.maxHp * 100), npcs: G.npcs.length, kills: G.S.stats.kills, meals: G.S.stats.meals, deaths: G.S.stats.deaths, simTime: Math.round(G.S.stats.time), hitsTaken: window.__hits, traits: Object.keys(G.S.traits), night: +(G.world.night || 0).toFixed(2), drawCalls: G.renderer.info.render.calls, tris: G.renderer.info.render.triangles },
    mods: (G.modStats ? G.modStats() : []).filter(m => m.name !== 'core'), modErrors: G.modErrors || [], loaded: G.mods || [],
    audio: G.audio.state ? G.audio.state() : 'n/a'
  }), el));
  if (opt.pause || opt.panel) { await p.evaluate(() => G.debug.pause()); await sleep(300);
    if (opt.panel) { const ok = await p.evaluate(t => { for (const b of document.querySelectorAll('#pausePanels button')) if (b.textContent.trim().toLowerCase() === t.toLowerCase()) { b.click(); return true; } return [...document.querySelectorAll('#pausePanels button')].map(b => b.textContent); }, opt.panel); if (ok !== true) out.panelNotFound = ok; await sleep(300); } }
  await shoot('');
  out.shots = shots; out.errors = errs.slice(0, 20); out.ok = !errs.length && !out.modErrors.length;
  out.slow = out.mods.filter(m => m.ms > .3).map(m => m.name + ' ' + m.ms + ' ms/frame');
  console.log(JSON.stringify(out, null, 1));
  clearTimeout(kill); await b.close(); srv.close(); release(); process.exit(out.ok ? 0 : 1);
})().catch(e => { console.log(JSON.stringify({ ok: false, fatal: String(e && e.stack || e) })); release(); process.exit(1); });
