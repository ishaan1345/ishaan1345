'use strict';
/* Tyrant Lizard · alphas — named rivals with a grudge. Now and then an Alpha turns up: bigger, strangely
   coloured, crowned and named, a seven-bite fight that pays a bounty of growth. Whatever kills you is
   remembered, and returns in your next life as a scarred nemesis whose death gives back what it took. */
G.mod('alphas', m => {
  const { clamp, rnd, pick, TAU } = G, P = G.P, S = G.S, W = G.world;
  const BASE = ['lizard', 'compy', 'raptor', 'dilo', 'carno', 'allo', 'rex', 'hypsi', 'pachy', 'para', 'stego', 'trike', 'ankylo'];
  const FIRST = ['Karr', 'Ulm', 'Sesk', 'Vorr', 'Hakka', 'Tesh', 'Morrow', 'Ruun', 'Ixa', 'Drogh', 'Kesh', 'Aro', 'Thal', 'Vesk', 'Grenn', 'Oska', 'Brakk', 'Sull', 'Yarrow', 'Teeka'];
  const EPI = ['the Patient', 'the Pale', 'the Hungry', 'the Unbroken', 'the Quiet', 'the Old', 'the Red', 'Long-Tooth', 'the Wary', 'Many-Scars', 'the Restless', 'the Last', 'the Grey', 'One-Eye'];
  const ADJ = ['Old', 'Grey', 'Red', 'Black', 'Pale', 'Broken'];
  const MARK = ['Scarback', 'Splitjaw', 'Torntail', 'Ashhide', 'Ninetoes', 'Stonehead', 'Longshadow', 'Bentclaw', 'Rattlebone', 'Mudmouth'];
  const COATS = [
    { base: 0x55504a, back: 0x2a2622, belly: 0xb5aa96, stripe: 0xc9442e, eye: 0xffb030, acc: 0xc9442e },
    { base: 0xa4401f, back: 0x4c1a0e, belly: 0xe6bf8f, stripe: 0x22110a, eye: 0xffd23f, acc: 0xf2b03c },
    { base: 0x34432f, back: 0x161e14, belly: 0x9aa676, stripe: 0xc8d24e, eye: 0xff6a2a, acc: 0xc8d24e },
    { base: 0x46557a, back: 0x1f263d, belly: 0xc2bcaa, stripe: 0xe0a43a, eye: 0xffcf40, acc: 0xe0a43a },
    { base: 0xcc7a2e, back: 0x5c2c10, belly: 0xf2dcb4, stripe: 0x1a120c, eye: 0x9fe04a, acc: 0x1a120c },
    { base: 0x7a6a55, back: 0x8a2418, belly: 0xdccbaa, stripe: 0x2a1a14, eye: 0xffd23f, acc: 0x8a2418 }
  ];
  const SCARS = [0xe3d3b8, 0xb8402c, 0xd9a07a];

  const run = m.run({ aT: 45, aN: 0, grudge: null });
  const prof = m.profile({ aSeen: 0, aSlain: 0, nSlain: 0, open: null, hall: [], recent: [] });

  /* ---- saved data is validated on read: a broken entry is dropped, never trusted ---- */
  const okKey = k => BASE.indexOf(k) >= 0 && !!G.SP[k];
  const num = (v, d) => typeof v === 'number' && v === v ? v : d;
  function cleanGrudge(g) {
    if (!g || typeof g !== 'object' || !okKey(g.key)) return null;
    const coat = num(g.coat, -1);
    return { key: g.key, name: typeof g.name === 'string' && g.name ? g.name.slice(0, 40) : genName(), coat: coat >= 0 && coat < COATS.length ? coat | 0 : -1,
      scar: SCARS.indexOf(g.scar) >= 0 ? g.scar : SCARS[1], lost: clamp(num(g.lost, .1), 0, .45), deaths: Math.max(1, num(g.deaths, 1) | 0) };
  }
  function cleanProfile() {
    prof.aSeen = num(prof.aSeen, 0); prof.aSlain = num(prof.aSlain, 0); prof.nSlain = num(prof.nSlain, 0);
    prof.hall = Array.isArray(prof.hall) ? prof.hall.filter(h => h && typeof h.n === 'string' && typeof h.k === 'string').slice(0, 12) : [];
    prof.recent = Array.isArray(prof.recent) ? prof.recent.filter(s => typeof s === 'string').slice(-10) : [];
    prof.open = cleanGrudge(prof.open);
  }

  function genName() {
    let s = '';
    for (let i = 0; i < 7; i++) { s = Math.random() < .55 ? pick(FIRST) + ' ' + pick(EPI) : pick(ADJ) + ' ' + pick(MARK); if (prof.recent.indexOf(s) < 0) break; }
    prof.recent.push(s); if (prof.recent.length > 10) prof.recent.splice(0, prof.recent.length - 10);
    return s;
  }
  cleanProfile();

  /* ---- live state (never saved: animals come back through the timers) ---- */
  let A = null, N = null, nT = 0, aLeash = 0, nLeash = 0, lastCi = -1, deferStage = -1;
  let aName = '', aTag = '', nTag = '';
  const feats = [];
  const note = (t, s, tone) => G.ui.note(t, s, tone);
  const RM = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(RM && RM.matches);
  const rhoAt = (sp, L) => L * sp.rk / P.L;
  const myBite = () => 8 * P.L * P.L * P.sp.feroc * (S.traits.teeth ? 1.35 : 1);
  const live = n => !!(n && n.alive && !n.dead);
  const dry = (x, z) => G.height(x, z, 1) > G.WATER + .6;
  const hex = (s, d) => { const v = typeof s === 'number' ? s : typeof s === 'string' ? parseInt(s.replace('#', ''), 16) : NaN; return v === v ? v : d; };
  const darken = (c, k) => ((((c >> 16) & 255) * k) << 16) | ((((c >> 8) & 255) * k) << 8) | ((c & 255) * k);

  /* ---- alphas ---- */
  function choose() {
    const tab = G.SPAWN && G.SPAWN[S.stage]; if (!tab) return null;
    let tot = 0;
    for (const e of tab) { const sp = okKey(e[0]) && G.SP[e[0]]; if (!sp || sp.temper === 'titan') continue;
      const r = rhoAt(sp, sp.len * clamp(1.25 * P.L / (sp.len * sp.rk), 1, 1.35)); if (r >= .75 && r <= 1.7) tot += e[1]; }
    if (tot <= 0) return null;
    let w = Math.random() * tot;
    for (const e of tab) { const sp = okKey(e[0]) && G.SP[e[0]]; if (!sp || sp.temper === 'titan') continue;
      const r = rhoAt(sp, sp.len * clamp(1.25 * P.L / (sp.len * sp.rk), 1, 1.35)); if (r < .75 || r > 1.7) continue;
      w -= e[1]; if (w <= 0) return e[0]; }
    return null;
  }
  function makeAlpha(key, x, z) {
    const sp = G.SP[key], size = clamp(1.25 * P.L / (sp.len * sp.rk), 1, 1.35), L = sp.len * size;
    let ci = Math.floor(Math.random() * COATS.length); if (ci === lastCi) ci = (ci + 1 + Math.floor(Math.random() * (COATS.length - 1))) % COATS.length; lastCi = ci;
    const name = genName(), hp = Math.max(1.3, 7 * myBite() / (12 * L * L * sp.tough));
    const n = G.spawn(key, x, z, { size, pal: COATS[ci], hp, dmg: .75, gain: 1.5, name, extra: true, keep: true, biteable: true, data: { alphas: 'a', ci, alphasName: name } });
    A = n; aLeash = 0; aName = name; aTag = 'Alpha · ' + sp.name;
    note('Alpha', name + ' · ' + sp.name, 'gold'); G.audio.roar(n.L, .35);
    if (!prof.aSeen) { prof.aSeen = 1; G.ui.caption('Some animals outgrow their kind and hold a territory. Bring one down.', 4); }
    return n;
  }
  function spawnAlpha() {
    try {
      const key = choose(); if (!key) { run.aT = 20; return; }
      for (let i = 0; i < 8; i++) {
        const a = i < 4 ? P.th + rnd(-1.2, 1.2) : rnd(TAU), r = W.fog * rnd(.55, .7), x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
        if (dry(x, z)) { makeAlpha(key, x, z); return; }
      }
      run.aT = 20;
    } catch (e) { run.aT = 20; m.log('alpha spawn failed', e); }
  }
  function dropAlpha() { const n = A; A = null; if (n && n.alive) G.removeNpc(n); }

  /* ---- nemesis ---- */
  function stalk(n, dt, cmd, isLive) {
    if (!isLive || (n.st !== 'idle' && n.st !== 'walk')) return false;
    const dx = P.x - n.x, dz = P.z - n.z, d = Math.sqrt(dx * dx + dz * dz);
    if (!(d === d)) return false;
    if (d > 1.2 * n.L + P.L + 1) { cmd.v = n.run * .5; cmd.th = Math.atan2(dx, dz); cmd.turn = 2.5; return true; }
    if (P.inv <= 0 && n.cd <= 0) G.ai.aggro(n, P, 9);
    return false;
  }
  function nemPal(g, sp) {
    if (g.coat >= 0) { const c = COATS[g.coat]; return { base: c.base, back: c.back, belly: c.belly, stripe: g.scar, eye: c.eye, acc: g.scar }; }
    const c = sp.c || {};
    return { base: darken(hex(c.base, 0x6f5c46), .72), back: darken(hex(c.back, 0x3b3027), .55), stripe: g.scar, acc: g.scar, eye: 0xff3b1f };
  }
  function spawnNemesis(at) {
    try {
      const g = run.grudge; if (!g || live(N)) return;
      const sp = G.SP[g.key]; if (!sp) { run.grudge = null; prof.open = null; return; }
      const size = Math.min(1.3, 1.15 * P.L / (sp.len * sp.rk));
      if (size < .3) {
        if (deferStage !== S.stage) { deferStage = S.stage; note('Nemesis', g.name + ' still hunts this valley. Grow.', 'blood'); }
        nT = -1; return;
      }
      let x = 0, z = 0, ok = false;
      if (at !== undefined) { x = P.x + Math.sin(P.th) * at; z = P.z + Math.cos(P.th) * at; ok = true; }
      else for (let i = 0; i < 8 && !ok; i++) { const a = rnd(TAU), r = clamp(16 * P.L, 14, W.fog * .6); x = P.x + Math.sin(a) * r; z = P.z + Math.cos(a) * r; ok = dry(x, z); }
      if (!ok) { nT = 10; return; }
      const L = sp.len * size, hp = Math.max(1.2, 6 * myBite() / (12 * L * L * sp.tough));
      const n = G.spawn(g.key, x, z, { size, pal: nemPal(g, sp), hp, dmg: .8, gain: 1.5, name: g.name, extra: true, keep: true, biteable: true, data: { alphas: 'n', alphasName: g.name }, brain: stalk });
      N = n; nT = 0; nLeash = 0; nTag = 'Nemesis · ' + sp.name;
      G.ui.caption(g.name + ' has found you.', 3.5);
      note('Nemesis', g.deaths > 1 ? 'It has killed you ' + g.deaths + ' times.' : 'It killed you. Kill it back.', 'blood');
      G.audio.roar(n.L, .5);
    } catch (e) { nT = 20; m.log('nemesis spawn failed', e); }
  }
  function dropNemesis() { const n = N; N = null; if (n && n.alive) G.removeNpc(n); }

  function hallPush(name, key, t) { prof.hall.unshift({ n: name, k: key, t, s: S.stage }); if (prof.hall.length > 12) prof.hall.length = 12; }

  /* ---- HUD: the rival bar (top slot), built once, written on change ---- */
  m.css(`
.m-alphas.rival{background:var(--panel);border:1px solid var(--line);border-top:2px solid var(--ember);border-radius:2px;padding:5px 9px 7px;opacity:1;transition:opacity .3s}
.m-alphas.rival[data-kind=nemesis]{border-top-color:var(--blood)}
.m-alphas.rival .row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:0 8px}
.m-alphas.rival .nm{font:700 .95rem var(--display);letter-spacing:.04em;color:var(--bone);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.m-alphas.rival .tag{font:500 .68rem var(--ui);letter-spacing:.16em;text-transform:uppercase;color:var(--bone-dim);white-space:nowrap}
.m-alphas.rival .mbar{display:block;width:100%;height:4px;margin-top:5px}
.m-alphas.rival .mbar i{transition:transform .2s ease-out}
.m-alphas.rival[data-kind=nemesis] .mbar i{background:var(--blood)}
.m-alphas.grudge{margin-top:10px;padding-left:9px;border-left:3px solid var(--blood)}
.m-alphas.grudge b{display:block;font:700 1.05rem var(--display);letter-spacing:.04em;color:var(--bone)}
.m-alphas.grudge span{display:block;font-size:.95rem;line-height:1.3;color:var(--bone-dim)}
@media (prefers-reduced-motion: reduce){.m-alphas.rival,.m-alphas.rival .mbar i{transition:none}}`);
  const bar = m.hud('top', 'rival'); bar.hidden = true; bar.dataset.kind = 'alpha';
  const row = document.createElement('div'); row.className = 'row';
  const bNm = document.createElement('b'); bNm.className = 'nm';
  const bTag = document.createElement('span'); bTag.className = 'tag';
  const meter = document.createElement('div'); meter.className = 'mbar';
  const fill = document.createElement('i'); fill.style.transform = 'scaleX(1)';
  row.appendChild(bNm); row.appendChild(bTag); meter.appendChild(fill); bar.appendChild(row); bar.appendChild(meter);
  let barOn = false, barQ = -1, barKind = '', barName = '', barTag = '', slainT = 0;
  function barShow(on) { if (on !== barOn) { barOn = on; bar.hidden = !on; } }
  function barSet(kind, name, tag, q) {
    if (kind !== barKind) { barKind = kind; bar.dataset.kind = kind; }
    if (name !== barName) { barName = name; bNm.textContent = name; }
    if (tag !== barTag) { barTag = tag; bTag.textContent = tag; }
    if (q !== barQ) { barQ = q; fill.style.transform = 'scaleX(' + q + ')'; }
  }
  function barSlain(kind, name) { barSet(kind, name, 'Slain', 0); barShow(true); slainT = 1.2; }
  function barWants(n) {
    const dx = n.x - P.x, dz = n.z - P.z, d = Math.sqrt(dx * dx + dz * dz);
    return n.tgt === P || (n.hp < n.maxHp && d < W.fog * .6) || d < 6 * P.L + 2 * n.L;
  }
  function barUpdate() {
    if (slainT > 0) return;
    const n = live(N) && barWants(N) ? N : live(A) && barWants(A) ? A : null;
    if (!n) { barShow(false); return; }
    const q = Math.round(clamp(n.hp / n.maxHp, 0, 1) * 50) / 50;
    if (n === N) barSet('nemesis', run.grudge ? run.grudge.name : n.name, nTag, q); else barSet('alpha', aName, aTag, q);
    barShow(true);
  }

  /* ---- death card line (no hook exists: appended after #deadBody, guarded) ---- */
  let gLine = null, gName = null, gSub = null;
  function grudgeLine(g) {
    try {
      if (!gLine) {
        const body = document.getElementById('deadBody'); if (!body || !body.parentNode) return;
        gLine = document.createElement('p'); gLine.className = 'm-alphas grudge'; gLine.hidden = true;
        gName = document.createElement('b'); gSub = document.createElement('span'); gLine.appendChild(gName); gLine.appendChild(gSub);
        body.parentNode.insertBefore(gLine, body.nextSibling);
      }
      if (!g) { gLine.hidden = true; return; }
      const sp = G.SP[g.key], Lr = P.sp.len * (P.sp.j0 + (1 - P.sp.j0) * S.g * .7);   // your length after the respawn shrink
      const far = sp && 1.15 * Lr / (sp.len * sp.rk) < .3;
      gName.textContent = g.name + '.';
      gSub.textContent = far ? 'It still hunts this valley. Grow, then take your growth back.'
        : g.deaths >= 3 ? 'Again. It will be close when you rise.' : g.deaths === 2 ? 'Twice now. It will be close when you rise.'
        : 'It will be close when you rise. Kill it to take your growth back.';
      gLine.hidden = false;
    } catch (e) { m.log('death line', e); }
  }

  /* ---- events ---- */
  m.on('enter', cont => {
    A = null; N = null; nT = 0; aLeash = nLeash = 0; slainT = 0; deferStage = -1; barShow(false); grudgeLine(null);
    run.aT = num(run.aT, 45); run.aN = num(run.aN, 0); run.grudge = cleanGrudge(run.grudge);
    if (cont) { run.aT = Math.min(run.aT, 30); if (run.grudge) nT = 20; }
    else { run.aT = 45; if (prof.open && G.SP[prof.open.key]) { run.grudge = cleanGrudge(prof.open); nT = 40; } }
  });

  m.on('sim', dt => {
    if (S.mode !== 'play') return;
    const far = W.fog;
    if (A) {
      if (!live(A)) A = null;
      else {
        const dx = A.x - P.x, dz = A.z - P.z, d = Math.sqrt(dx * dx + dz * dz);
        if (A.retire) { const p = d > far * .6 ? null : G.project(A.x, A.y + A.L * .5, A.z); if (!p || !p.on) dropAlpha(); }
        else if (d > far * 1.5) { aLeash += dt; if (aLeash > 25) { run.aT = rnd(100, 140); dropAlpha(); } }
        else aLeash = 0;
      }
    }
    if (N) {
      if (!live(N)) N = null;
      else {
        const dx = N.x - P.x, dz = N.z - P.z, d = Math.sqrt(dx * dx + dz * dz);
        if (d > far * 1.3) { nLeash += dt; if (nLeash > 40) { nT = 45; dropNemesis(); } } else nLeash = 0;
      }
    }
    if (!A && !N && S.danger < 1) { run.aT -= dt; if (run.aT <= 0) { run.aT = 20; spawnAlpha(); } }
    if (nT > 0 && run.grudge && !N) { nT -= dt; if (nT <= 0) { nT = 0; spawnNemesis(); } }
  });

  m.on('kill', (n, by) => {
    try {
      if (!n || !n.data) return;
      if (n.data.alphas === 'a') {
        const name = n.data.alphasName || n.name, spn = n.sp.name; A = null; run.aT = rnd(100, 140);
        if (by === P) {
          G.feed(.22, n.x, n.y + n.L * .5, n.z, n);
          G.ui.toast(name + ' is dead', 'Alpha ' + spn + ' · a bounty of growth');
          G.ui.float(n.x, n.y + n.L * .8, n.z, 'Bounty', 'grow');
          G.fx.burst('glow', n.x, n.y + n.L * .3, n.z, 24, n.L * .4); G.slowmo(.35, .9); G.ui.buzz(60);
          run.aN++; prof.aSlain++; hallPush(name, n.key, 'a'); barSlain('alpha', name);
          G.emit('feat', 'alpha:slain', name); G.save();
        } else { note('Alpha lost', name + ' fell to another hunter.', ''); if (barKind === 'alpha') barShow(false); }
      } else if (n.data.alphas === 'n') {
        const g = run.grudge, name = g ? g.name : n.name; N = null;
        if (by === P) {
          const rev = clamp((g ? g.lost : 0) + .12, .2, .45);
          G.feed(rev, n.x, n.y + n.L * .5, n.z, n); P.hp = P.maxHp;
          G.ui.toast('Avenged', name + ' is dead'); G.ui.float(n.x, n.y + n.L * .8, n.z, 'Revenge', 'grow');
          G.audio.sting(); G.slowmo(.25, 1.4);
          G.camera.cut({ x: n.x, y: n.y, z: n.z, ang: P.th + 1.2, dist: 3 * n.L + 3 * P.L, h: 1.4 * n.L, lookH: .3 * n.L, rate: 3 }, 1.6);
          G.fx.burst('glow', n.x, n.y + n.L * .3, n.z, 30, n.L * .4);
          prof.nSlain++; hallPush(name, n.key, 'n'); barSlain('nemesis', name);
          run.grudge = null; prof.open = null; nT = 0;
          G.emit('feat', 'nemesis:slain', name); G.save();
        } else {
          note('Nemesis lost', name + ' died to another. The grudge dies with it.', '');
          run.grudge = null; prof.open = null; nT = 0; if (barKind === 'nemesis') barShow(false);
        }
      }
    } catch (e) { m.log('kill', e); }
  });

  m.on('despawn', n => {
    if (n === A) { A = null; run.aT = Math.max(run.aT, 60); }
    else if (n === N) { N = null; if (run.grudge && nT === 0) nT = 45; }
  });

  m.on('death', src => {
    try {
      if (!src || !src.sp || src.ally || BASE.indexOf(src.key) < 0) { grudgeLine(null); return; }
      const g = run.grudge;
      if (g && src.data && src.data.alphas === 'n') { g.deaths++; g.lost = Math.min(.45, g.lost + S.g * .3); }
      else run.grudge = { key: src.key, name: src.name || (src.data && src.data.alphasName) || genName(), coat: src.data && src.data.alphas === 'a' && src.data.ci >= 0 ? src.data.ci : -1, scar: pick(SCARS), lost: Math.min(.45, S.g * .3), deaths: 1 };
      prof.open = JSON.parse(JSON.stringify(run.grudge));
      grudgeLine(run.grudge);
      barShow(false); slainT = 0;
    } catch (e) { m.log('death', e); }
  });

  m.on('respawn', () => { run.aT = Math.max(run.aT, 40); if (run.grudge) { nT = 5; deferStage = -1; } });

  m.on('evolve', () => {
    run.aT = Math.min(run.aT, 30);
    if (live(A)) A.retire = true;
    if (run.grudge && !live(N)) nT = 20;
  });

  m.on('mode', (mode, prev) => {
    if (prev === 'dead' && mode !== 'dead' && gLine) gLine.hidden = true;
    if (mode === 'title' || mode === 'dead') { barShow(false); slainT = 0; }
  });

  m.on('feat', id => { if (feats.length < 20) feats.push(id); });

  /* ---- visuals: a tint that keeps rivals readable at night ---- */
  m.on('frame', dt => {
    if (slainT > 0) { slainT -= dt; if (slainT <= 0) { slainT = 0; barShow(false); } }
    if (!A && !N) return;
    const e = .25 + .75 * (W.night || 0);
    if (live(A) && A.d && A.d.mat) A.d.mat.emissive.setRGB(A.flash * .7 + e * .16, A.flash * .12 + e * .08, A.flash * .1 + e * .02);
    if (live(N) && N.d && N.d.mat) N.d.mat.emissive.setRGB(N.flash * .7 + e * .2, N.flash * .12 + e * .03, N.flash * .1 + e * .02);
  });

  /* ---- overlay: crown or claw mark, name, edge arrow ---- */
  const CA = Math.cos(-35 * Math.PI / 180), SA = Math.sin(-35 * Math.PI / 180);
  function crown(ctx, x, y) {
    ctx.beginPath(); ctx.moveTo(x - 8, y + 6); ctx.lineTo(x - 8, y - 4); ctx.lineTo(x - 4, y + 2); ctx.lineTo(x, y - 6);
    ctx.lineTo(x + 4, y + 2); ctx.lineTo(x + 8, y - 4); ctx.lineTo(x + 8, y + 6); ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(13,18,16,.8)'; ctx.stroke(); ctx.fillStyle = '#f2b03c'; ctx.fill();
  }
  function claws(ctx, x, y) {
    ctx.beginPath();
    for (let i = -1; i <= 1; i++) { const ox = -SA * 4 * i, oy = CA * 4 * i; ctx.moveTo(x + ox - CA * 6, y + oy - SA * 6); ctx.lineTo(x + ox + CA * 6, y + oy + SA * 6); }
    ctx.lineCap = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(13,18,16,.8)'; ctx.stroke(); ctx.lineWidth = 3; ctx.strokeStyle = '#d8432f'; ctx.stroke();
  }
  function mark(ctx, n, nem, name, t, rm) {
    const dx = n.x - P.x, dz = n.z - P.z, d = Math.sqrt(dx * dx + dz * dz), sp = n.sp, far = W.fog;
    const p = G.project(n.x, n.y + n.L * (sp.hh + sp.bh + Math.max(0, sp.neckRise) + .16), n.z);
    if (p && p.on) {
      const px = p.x, py = p.y, bob = rm ? 0 : Math.sin(t * 2.2) * 2;
      if (nem) claws(ctx, px, py - 34 + bob); else crown(ctx, px, py - 34 + bob);
      const a = clamp((far * .55 - d) / (far * .2), 0, 1);
      if (a > 0) {
        ctx.globalAlpha = a; ctx.font = '700 13px Cinzel, Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(13,18,16,.85)'; ctx.strokeText(name, px, py - 50);
        ctx.fillStyle = '#f3ead8'; ctx.fillText(name, px, py - 50); ctx.globalAlpha = 1;
      }
    } else if (d < far * 1.5 && n.tgt !== P) {
      if (nem) G.ui.arrow(dx, dz, '#d8432f', 12, rm ? 0 : t); else G.ui.arrow(dx, dz, '#f2b03c', 11, rm ? 0 : t * .5);
    }
  }
  m.on('draw', ctx => {
    if (!A && !N && !barOn) return;
    const t = S.stats.time, rm = reduced();
    if (live(A)) mark(ctx, A, false, aName, t, rm);
    if (live(N)) mark(ctx, N, true, run.grudge ? run.grudge.name : N.name, t, rm);
    barUpdate();
  });

  /* ---- pause page ---- */
  function prow(el, label, val) {
    const r = document.createElement('div'); r.className = 'prow'; r.textContent = label;
    const b = document.createElement('b'); b.textContent = val; r.appendChild(b); el.appendChild(r);
  }
  function para(el, cls, text) { const d = document.createElement('div'); d.className = cls; d.textContent = text; el.appendChild(d); }
  m.panel({ title: 'Rivals', order: 60, render(el) {
    const g = run.grudge;
    para(el, 'phead', 'Nemesis');
    if (g && G.SP[g.key]) {
      prow(el, g.name, G.SP[g.key].name);
      para(el, 'pnote', (g.deaths > 1 ? 'Killed you ' + g.deaths + ' times.' : 'Killed you once.') + ' Its death returns the growth it took.');
    } else para(el, 'pnote', 'Nothing has ended this life. Yet.');
    para(el, 'phead', 'This life'); prow(el, 'Alphas slain', String(run.aN));
    para(el, 'phead', 'All lives'); prow(el, 'Alphas slain', String(prof.aSlain)); prow(el, 'Nemeses avenged', String(prof.nSlain));
    para(el, 'phead', 'Fallen rivals');
    let shown = 0;
    for (const h of prof.hall) { const sp = G.SP[h.k]; if (!sp) continue; prow(el, h.n, sp.name + ' · ' + (h.t === 'n' ? 'nemesis' : 'alpha')); shown++; }
    if (!shown) para(el, 'pnote', 'None yet. Every stage of your life has its alphas.');
  } });

  /* ---- debug handle for tests ---- */
  window.__alphas = {
    spawn(key, dist) {
      if (S.mode !== 'play') return null;
      if (key && !okKey(key)) return null;
      const k = key || choose(); if (!k) return null;
      const r = dist === undefined ? 8 * P.L : dist;
      if (live(A)) dropAlpha();
      return makeAlpha(k, P.x + Math.sin(P.th) * r, P.z + Math.cos(P.th) * r).name;
    },
    nemesis(key) {
      if (S.mode !== 'play') return null;
      const k = key && okKey(key) ? key : 'raptor';
      if (live(N)) dropNemesis();
      run.grudge = { key: k, name: genName(), coat: -1, scar: 0xb8402c, lost: .1, deaths: 1 };
      spawnNemesis(10 * P.L);
      return N ? N.name : null;
    },
    kill(which) { const n = which === 'n' ? N : A; if (live(n)) G.killNpc(n, P); return !!n; },
    get() {
      return JSON.stringify({ alpha: live(A) ? aName : null, aKey: live(A) ? A.key : null, aSize: live(A) ? +(A.L / A.sp.len).toFixed(3) : null,
        aHp: live(A) ? +(A.hp / A.maxHp).toFixed(2) : null, aRho: live(A) ? +G.rhoOf(A).toFixed(2) : null,
        nem: live(N) ? N.name : null, nKey: live(N) ? N.key : null, nRho: live(N) ? +G.rhoOf(N).toFixed(2) : null,
        aT: +run.aT.toFixed(1), nT: +nT.toFixed(1), grudge: run.grudge, aN: run.aN,
        profile: { aSlain: prof.aSlain, nSlain: prof.nSlain, open: prof.open, hall: prof.hall.length }, feats: feats.slice(), bar: barOn ? barTag : 'off' });
    }
  };
});
