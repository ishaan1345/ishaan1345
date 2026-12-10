'use strict';
/* Tyrant Lizard · legacy — Bloodline: every life that ends (or reaches apex) pays points into the lineage,
   spent on a "Bloodline" pause page on six permanent perks of three ranks each. Each new egg hatches
   bigger and tougher, and every hatch and rise sends ember rings across the ground, one per ancestor. */
G.mod('legacy', m => {
  const T = THREE, P = G.P, S = G.S, clamp = G.clamp;
  const KEYS = ['shell', 'egg', 'yolk', 'memory', 'lungs', 'blood'];
  const NAME = { shell: 'Thick shell', egg: 'Big egg', yolk: 'Rich yolk', memory: 'Long memory', lungs: 'Deep lungs', blood: 'Hot blood' };
  const COST = [2, 5, 8], ROMAN = ['', 'I', 'II', 'III'];

  /* ---- saved data, sanitised in place (the profile merge is shallow) ---- */
  const prof = m.profile({ gen: 0, pts: 0, total: 0, owed: 0, apexes: 0, ranks: { shell: 0, yolk: 0, egg: 0, memory: 0, lungs: 0, blood: 0 }, best: { L: 0, name: '', gen: 0 } });
  const run = m.run({ peak: 0, kills: 0, time: 0, frac: 0, apexPaid: 0, dg: 0 });
  const int = x => Math.max(0, Math.floor(+x || 0));
  for (const k of ['gen', 'pts', 'total', 'owed', 'apexes']) prof[k] = int(prof[k]);
  if (!prof.ranks || typeof prof.ranks !== 'object') prof.ranks = {};
  for (const k of KEYS) prof.ranks[k] = clamp(int(prof.ranks[k]), 0, 3);
  if (!prof.best || typeof prof.best !== 'object') prof.best = {};
  prof.best.L = Math.max(0, +prof.best.L || 0); prof.best.name = typeof prof.best.name === 'string' ? prof.best.name : ''; prof.best.gen = int(prof.best.gen);

  const rank = k => clamp((prof.ranks && prof.ranks[k]) | 0, 0, 3);
  const totalRanks = () => { let n = 0; for (const k of KEYS) n += rank(k); return n; };
  const canBuy = k => rank(k) < 3 && prof.pts >= COST[rank(k)];
  const anyAffordable = () => { for (const k of KEYS) if (canBuy(k)) return true; return false; };

  /* ---- perks ---- */
  m.modify('maxHp', v => v * (1 + .12 * rank('shell')));
  m.modify('gain', v => v * (1 + .08 * rank('yolk')));
  m.modify('roarCooldown', v => { const r = rank('lungs'); return r ? Math.max(2, v * (1 - .15 * r)) : v; });
  m.modify('regen', v => v * (1 + .2 * rank('blood')));

  /* ---- points ---- */
  const prog = () => S.stage + clamp(+S.g || 0, 0, 1);
  const st = () => S.stats || {};
  function pending() {
    const s = st();
    return 4 * Math.max(0, prog() - run.peak) + Math.max(0, (+s.kills || 0) - run.kills) / 4 + Math.max(0, (+s.time || 0) - run.time) / 60 + (+run.frac || 0);
  }
  function bank(bonus, minOne) {
    const p = pending() + bonus; let n = Math.floor(p); if (minOne) n = Math.max(1, n);
    run.frac = Math.max(0, p - Math.floor(p));
    run.peak = Math.max(run.peak, prog()); run.kills = +st().kills || 0; run.time = +st().time || 0;
    prof.pts += n; prof.total += n; prof.owed = 0;
    G.emit('feat', 'legacy:gained', n); G.save();
    return n;
  }
  function checkBest() {
    const b = prof.best;
    if (P.sp && P.L > b.L + .005) { b.L = Math.round(P.L * 100) / 100; b.name = P.sp.name; b.gen = prof.gen; }
  }

  /* ---- death and apex card lines (workaround: no API hook for card lines) ---- */
  function cardLine(afterId) {
    const ref = document.getElementById(afterId); if (!ref || !ref.parentNode) return null;
    const p = document.createElement('p'); p.className = 'm-legacy gain'; p.hidden = true;
    const t = document.createTextNode(''), sp = document.createElement('span'); p.appendChild(t); p.appendChild(sp);
    ref.parentNode.insertBefore(p, ref.nextSibling); return { p, t, sp };
  }
  const deadLine = cardLine('deadBody'), apexLine = cardLine('apexStats');
  function writeLine(l, n) { if (!l) return; l.t.textContent = 'Bloodline +' + n; l.sp.textContent = ' · ' + prof.pts + ' to spend'; l.p.hidden = false; }

  /* ---- ancestor rings: one pooled InstancedMesh, visible only while a ripple runs ---- */
  const N = 16, LIFE = 1.6, GAP = .14;
  const geo = new T.RingGeometry(.9, 1, 40, 1); geo.rotateX(-Math.PI / 2);
  // fog stays off: with additive blending the fog colour would be added on top and distant rings could never fade out
  const mat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false });
  const mesh = new T.InstancedMesh(geo, mat, N); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 2;
  const EMBER = G.col(0xf2b03c), cc = new T.Color(0, 0, 0), mx = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), scl = new T.Vector3();
  for (let i = 0; i < N; i++) { mesh.setMatrixAt(i, mx); mesh.setColorAt(i, cc); }
  mesh.count = 0; G.scene.add(mesh);
  const rings = []; for (let i = 0; i < N; i++) rings.push({ on: false, t: 0, x: 0, y: 0, z: 0, L: 1 });
  let active = 0, hatchArmed = false, riseArmed = false, paidOwed = 0;

  let reduced = false;
  try {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)'); reduced = mq.matches;
    const onMq = () => { reduced = mq.matches; if (reduced) clearRings(); };
    if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
  } catch (e) { reduced = false; }

  function clearRings() { for (const r of rings) r.on = false; active = 0; mesh.count = 0; mesh.visible = false; }
  function fireRings(x, z, L) {
    if (reduced || !(L > 0)) return;
    const n = clamp(prof.gen, 1, 8), y = G.groundY(x, z) + .02 + .03 * L; let k = 0;
    for (const r of rings) {
      if (k >= n) break; if (r.on) continue;
      r.on = true; r.t = -k * GAP; r.x = x; r.y = y; r.z = z; r.L = L; k++; active++;
    }
    if (active) mesh.visible = true;
  }

  m.on('frame', (dt, mode, sdt) => {
    if (!active && !hatchArmed && !riseArmed) return;
    if (hatchArmed && mode !== 'title' && P.d && P.d.mesh && P.d.mesh.visible) { // the hatch, or a tap that skipped the intro
      hatchArmed = false;
      if (prof.gen >= 2) {
        if (reduced) G.fx.burst('ember', P.x, P.y + P.L * .3, P.z, 8, Math.max(.2, P.L * .4));
        else { fireRings(P.x, P.z, P.L); G.fx.burst('ember', P.x, P.y + P.L * .3, P.z, Math.min(24, 6 + 2 * totalRanks()), Math.max(.2, P.L * .4)); }
      }
    }
    if (riseArmed && mode === 'play') { riseArmed = false; fireRings(P.x, P.z, P.L); }
    if (!active) return;
    let n = 0;
    for (let i = 0; i < N; i++) {
      const r = rings[i]; if (!r.on) continue;
      r.t += sdt;
      if (r.t >= LIFE) { r.on = false; active--; continue; }
      if (r.t < 0) continue;
      const k = r.t / LIFE, e = 1 - (1 - k) * (1 - k) * (1 - k), b = .85 * Math.pow(1 - k, 1.5);
      pos.set(r.x, r.y, r.z); scl.setScalar(r.L * (.4 + 2.6 * e));
      mesh.setMatrixAt(n, mx.compose(pos, q, scl));
      cc.copy(EMBER).multiplyScalar(b); mesh.setColorAt(n, cc); n++;
    }
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (!active) { mesh.visible = false; mesh.count = 0; }
  });

  /* ---- lives ---- */
  m.on('enter', cont => {
    clearRings(); hatchArmed = false; riseArmed = false; paidOwed = 0;
    if (deadLine) deadLine.p.hidden = true; if (apexLine) apexLine.p.hidden = true;
    if (!cont) {
      if (prof.owed > 0) { paidOwed = prof.owed; prof.pts += paidOwed; prof.total += paidOwed; prof.owed = 0; G.emit('feat', 'legacy:gained', paidOwed); }
      prof.gen++;
      const r = rank('egg');
      if (r > 0) { S.g = Math.max(S.g, .1 * r); G.sizeUpdate(true); run.peak = S.g; }
    } else {
      prof.gen = Math.max(1, prof.gen);
      const s = st();
      if (run.peak === 0 && run.time === 0 && (+s.time || 0) > 30) { run.peak = prog(); run.kills = +s.kills || 0; run.time = +s.time || 0; }
    }
    checkBest();
  });

  function summary() {
    const own = KEYS.filter(k => rank(k) > 0).sort((a, b) => rank(b) - rank(a));
    let s = own.length ? own.slice(0, 2).map(k => NAME[k] + ' ' + ROMAN[rank(k)]).join(' · ') : 'Spend your Bloodline in Pause';
    if (own.length > 2) s += ' · +' + (own.length - 2) + ' more';
    if (paidOwed > 0) s += ' · last life +' + paidOwed;
    return s;
  }
  m.on('mode', (mode, prev) => {
    if (mode === 'intro') hatchArmed = true;
    else if (mode === 'play' && prev === 'intro' && prof.gen >= 2) G.ui.note('Generation ' + prof.gen, summary(), 'gold');
  });

  m.on('death', () => {
    run.dg = clamp(+S.g || 0, 0, 1);
    writeLine(deadLine, bank(0, true));
  });
  m.on('respawn', () => {
    const r = rank('memory');
    if (r > 0 && run.dg > 0) { S.g = Math.max(S.g, Math.min(.999, run.dg * (.7 + .08 * r))); G.sizeUpdate(true); }
    run.dg = 0; prof.gen++; riseArmed = true;
    if (anyAffordable()) G.ui.note('A perk is ready', 'Pause · Bloodline · ' + prof.pts + ' to spend', 'gold');
  });
  m.on('apex', () => {
    checkBest();
    if (run.apexPaid) return;
    run.apexPaid = 1; prof.apexes++;
    writeLine(apexLine, bank(10, true));
  });
  m.on('eat', checkBest);
  m.on('evolve', checkBest);
  m.on('save', () => { if (S.mode === 'play' || S.mode === 'pause') prof.owed = Math.floor(pending()); });

  /* ---- the pause menu ---- */
  function menuButton() {
    const box = document.getElementById('pausePanels'); if (!box) return null;
    for (const b of box.children) if (b.textContent === 'Bloodline') return b;
    return null;
  }
  function badge() { const b = menuButton(); if (!b) return; const on = anyAffordable(); b.classList.toggle('m-legacy', true); b.classList.toggle('ready', on); }
  m.on('pause', badge);

  const el = (tag, cls, text, parent) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; if (parent) parent.appendChild(e); return e; };
  const comp = () => (G.SP && G.SP.compy) || { len: 1, j0: .6 };
  const eggLen = r => { const c = comp(); return c.len * (c.j0 + (1 - c.j0) * .1 * r); };
  function effect(k, n) {
    switch (k) {
      case 'shell': return '+' + 12 * n + '% health';
      case 'egg': return 'Next egg hatches ' + eggLen(n).toFixed(2) + ' m';
      case 'yolk': return '+' + 8 * n + '% growth per meal';
      case 'memory': return 'Keep ' + (70 + 8 * n) + '% of growth on death';
      case 'lungs': return 'Roar recovers ' + 15 * n + '% faster';
      default: return '+' + 20 * n + '% healing';
    }
  }
  function row(parent, label, value, cls) { const r = el('div', 'prow' + (cls ? ' ' + cls : ''), label, parent); el('b', '', value, r); return r; }

  function render(root, bought) {
    const hero = el('div', 'm-legacy hero', undefined, root);
    el('h3', '', 'Generation ' + Math.max(1, prof.gen), hero);
    const b = prof.best;
    let best = b.L > 0 ? 'Lineage best · ' + (b.name || 'Unknown') + ', ' + (Math.round(b.L * 10) / 10) + ' m' : 'Lineage best · none yet';
    if (prof.apexes > 0) best += ' · ' + prof.apexes + ' apex king' + (prof.apexes > 1 ? 's' : '');
    el('p', '', best, hero);
    row(root, 'Bloodline to spend', String(prof.pts), 'm-legacy pts');
    row(root, 'Earned by your line', String(prof.total));
    const L = eggLen(rank('egg')), L0 = eggLen(0);
    row(root, 'Next egg', L.toFixed(2) + ' m · ' + Math.round(100 * (L / L0) * (L / L0) * (1 + .12 * rank('shell'))) + '% health');
    el('div', 'phead', 'Perks', root);
    const grid = el('div', 'pgrid m-legacy grid', undefined, root);
    for (const k of KEYS) {
      const r = rank(k), full = r >= 3, can = canBuy(k);
      const t = el('button', 'tile m-legacy perk' + (can ? ' can' : '') + (full ? ' full' : '') + (k === bought ? ' bought' : ''), undefined, grid);
      t.type = 'button';
      el('b', '', NAME[k], t);
      const pips = el('div', 'pips', undefined, t);
      for (let i = 0; i < 3; i++) el('i', i < r ? 'on' : '', undefined, pips);
      el('div', 'fx', effect(k, full ? 3 : r + 1), t);
      el('div', 'cost' + (full ? ' done' : can ? ' ok' : ''), full ? 'Full' : 'Rank ' + ROMAN[r + 1] + ' · ' + COST[r], t);
      t.addEventListener('click', () => {
        if (!buy(k)) return;
        const card = root.parentNode, s1 = root.scrollTop, s2 = card ? card.scrollTop : 0;
        root.textContent = ''; render(root, k);
        root.scrollTop = s1; if (card) card.scrollTop = s2;
      });
    }
    el('p', 'pnote', 'Every life pays into the bloodline when it ends or reaches apex: growth reached, kills, time survived. Perks last on this device.', root);
  }
  function buy(k) {
    if (KEYS.indexOf(k) < 0) return false;
    if (!canBuy(k)) { try { G.audio.click(); } catch (e) {} G.ui.buzz(15); return false; }
    prof.pts -= COST[rank(k)]; prof.ranks[k] = rank(k) + 1;
    if (k === 'shell' && P.sp) G.sizeUpdate(false);
    try { G.audio.grow(); } catch (e) {}
    G.save(); badge();
    return true;
  }
  m.panel({ title: 'Bloodline', order: 15, render(root) { render(root, null); } });

  m.css(`
.m-legacy.gain { margin-top: 10px; font: 600 .95rem var(--ui); letter-spacing: .16em; text-transform: uppercase; color: var(--ember); }
.m-legacy.gain span { color: var(--bone-dim); font-weight: 500; letter-spacing: .1em; }
.m-legacy.ready.btn { border-color: var(--ember); color: var(--ember); }
.m-legacy.hero h3 { font: 700 1.5rem var(--display); color: var(--bone); letter-spacing: .03em; margin: 4px 0 2px; }
.m-legacy.hero p { font: 400 .92rem var(--ui); color: var(--bone-dim); }
.m-legacy.pts b { color: var(--ember); }
.m-legacy.grid { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
.m-legacy.perk { display: flex; flex-direction: column; gap: 4px; }
.m-legacy.perk.can { border-color: var(--ember); }
.m-legacy.perk .pips { display: flex; gap: 3px; margin: 2px 0 1px; }
.m-legacy.perk .pips i { width: 14px; height: 4px; border-radius: 1px; background: rgba(243, 234, 216, .18); }
.m-legacy.perk .pips i.on { background: #f2b03c; }
.m-legacy.perk .fx { color: var(--bone-dim); font-size: .88rem; line-height: 1.25; }
.m-legacy.perk .cost { font: 600 .78rem var(--ui); letter-spacing: .12em; text-transform: uppercase; color: var(--bone-dim); margin-top: auto; }
.m-legacy.perk .cost.ok { color: var(--ember); }
.m-legacy.perk .cost.done { color: var(--bone); }
.m-legacy.perk.bought { animation: m-legacy-bought .5s ease-out; }
@keyframes m-legacy-bought { from { background: rgba(242, 176, 60, .35); } to { background: rgba(243, 234, 216, .06); } }
@media (prefers-reduced-motion: reduce) { .m-legacy.perk.bought { animation: none; } }
`);

  window.__legacy = {
    state: () => ({ gen: prof.gen, pts: prof.pts, total: prof.total, owed: prof.owed, ranks: Object.assign({}, prof.ranks), best: Object.assign({}, prof.best), pending: +pending().toFixed(2), rings: active, reduced }),
    kill() { if (S.mode !== 'play') return false; P.inv = 0; P.hp = Math.min(P.hp, 1e-4); G.hurtPlayer({ cause: 'A test', x: P.x + 1, z: P.z }, 1); return true; },
    give(n) { prof.pts += int(n); return prof.pts; },
    buy: k => buy(k),
    rings() { fireRings(P.x, P.z, P.L); return active; }
  };
});
