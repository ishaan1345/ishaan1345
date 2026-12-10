'use strict';
/* Tyrant Lizard · tutorial — a silent field guide. Nine one-line captions, each shown once per device at the
   moment its lesson is happening, with a small pulsing highlight on the control, hunter or carcass it names.
   Players who already do the thing, and veterans of earlier saves, are never told. "Replay tips" lives in Settings. */
G.mod('tutorial', m => {
  const { clamp } = G, P = G.P, S = G.S, W = G.world;
  const prof = m.profile({ v: 1, checked: 0, seen: {} });
  if (!prof.seen || typeof prof.seen !== 'object') prof.seen = {};
  const IDS = ['hunted', 'sprint', 'roar', 'ring', 'eat', 'move', 'water', 'grow', 'adapt'];
  const EMBER = '#f2b03c', BLOOD = '#d8432f', BONE = '#f3ead8', HALO = 'rgba(13,18,16,.55)', EATEN = 'rgba(243,234,216,.6)', DARK = 'rgba(13,18,16,.85)';
  const reduce = (() => { try { return !!matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
  const keys = (() => { try { return matchMedia('(pointer: fine)').matches && !('ontouchstart' in window); } catch (e) { return false; } })();

  /* ---- transient per-life state ---- */
  let capEl = null, playT = 0, movedT = 0, sprintT = 0, dangerT = 0, calmT = 0, fleeT = 0, swimT = 0, adaptArm = -1;
  let eatSrc = null, roaredScared = false, newLife = false, moveArm = false, replayMode = false, allSeen = false;
  let pending = null, active = null, retryT = 0, clk = 0, lastConfirm = -99, scanT = 0, scanFlee = false, scanDefend = false;
  let huntedAt = -1, sprintHold = 0, sprintKind = 0, hunter = null, doneRoar = false, donePause = false, hiT = 0, forced = null;
  let lastMeat = -1, popT = 0, popIdx = -1;
  const R = { sprint: { ok: false, cx: 0, cy: 0, r: 0 }, roar: { ok: false, cx: 0, cy: 0, r: 0 }, pause: { ok: false, cx: 0, cy: 0, r: 0 }, grow: { ok: false, x: 0, y: 0, w: 0, h: 0 } };

  function el(id) { return document.getElementById(id); }
  function circ(r, id) { const e = el(id); if (!e) { r.ok = false; return; } const b = e.getBoundingClientRect(); r.ok = b.width > 0; r.cx = b.left + b.width / 2; r.cy = b.top + b.height / 2; r.r = b.width / 2 + 5; }
  function rects() {
    circ(R.sprint, 'btnSprint'); circ(R.roar, 'btnRoar'); circ(R.pause, 'btnPause');
    const f = el('growFill'), p = f && f.parentElement, r = R.grow;
    if (!p) { r.ok = false; return; }
    const b = p.getBoundingClientRect(); r.ok = b.width > 0; r.x = b.left; r.y = b.top; r.w = b.width; r.h = b.height;
  }
  function checkAll() { let a = true; for (let i = 0; i < IDS.length; i++) if (!prof.seen[IDS[i]]) { a = false; break; } allSeen = a; }
  function resetLife() {
    playT = movedT = sprintT = dangerT = calmT = fleeT = swimT = 0; adaptArm = -1; eatSrc = null; roaredScared = false;
    pending = null; active = null; hunter = null; huntedAt = -1; sprintHold = 0; scanT = 0; scanFlee = scanDefend = false; forced = null;
    doneRoar = donePause = false; retryT = 0; lastMeat = -1; popIdx = -1;
  }
  function replay() {
    for (const k of Object.keys(prof.seen)) delete prof.seen[k];
    replayMode = true; moveArm = true; allSeen = false;
    playT = movedT = sprintT = fleeT = swimT = dangerT = 0; pending = null; active = null;
    G.save();
  }
  const getReplay = m.setting({ key: 'replay', label: 'Replay tips', values: ['off', 'on'], def: 'off', onChange: v => { if (v === 'on') replay(); else replayMode = false; } });
  replayMode = getReplay() === 'on'; checkAll();
  if (replayMode) moveArm = true;

  /* ---- finding things ---- */
  function nearestHunter() {
    const vis = W && W.fogVis ? W.fogVis : 1e9; let best = null, bd = 1e12;
    for (const n of G.npcs) {
      if (n.tgt !== P || n.dead) continue;
      const d = Math.hypot(n.x - P.x, n.z - P.z); if (d > vis || d >= bd || !(G.rhoOf(n) > 1.25)) continue;
      best = n; bd = d;
    }
    return best;
  }
  function scan() {
    scanFlee = scanDefend = false; const rr = 8 * P.L;
    for (const n of G.npcs) {
      if (n.dead) continue;
      if (n.st === 'flee' && n.from === P && Math.hypot(n.x - P.x, n.z - P.z) < rr) scanFlee = true;
      if (n.tgt === P && n.sp && n.sp.temper === 'defend') scanDefend = true;
    }
  }
  function nearestMeat() {
    let best = null, bd = 1e12;
    for (const n of G.npcs) { if (!(n.dead || n.nest) || !(n.meat > 0)) continue; const d = Math.hypot(n.x - P.x, n.z - P.z); if (d < bd) { bd = d; best = n; } }
    return best;
  }

  /* ---- the nine tips ---- */
  const danger = id => id === 'hunted' || id === 'sprint' || id === 'roar';
  const TIPS = {
    hunted: { secs: 3.8, text: () => 'Red mark: a hunter. When it swells, it is about to lunge.',
      trigger: () => { if (S.danger < 1) return false; hunter = nearestHunter(); return !!hunter; },
      done: () => S.danger < 1 },
    sprint: { secs: 4.2, text: () => sprintKind === 1 ? (keys ? 'Hold Shift to run down prey that flees.' : 'Hold Sprint to run down prey that flees.') : (keys ? 'Hold Shift and break away. Hunters quit when you open a gap.' : 'Hold Sprint and break away. Hunters quit when you open a gap.'),
      trigger: () => {
        if (fleeT >= 2) { sprintKind = 1; return true; }
        if (prof.seen.hunted && S.danger >= 1 && dangerT >= 1 && (huntedAt < 0 || dangerT - huntedAt >= 4.8)) { sprintKind = 2; return true; }
        return false;
      },
      learn: () => sprintT >= 3, done: () => sprintHold >= .5 },
    roar: { secs: 4.2, text: () => keys ? 'Press Space to roar. It stuns anything your size or smaller.' : 'Roar stuns anything your size or smaller. Bigger foes flinch.',
      trigger: () => P.roarCD <= 0 && ((prof.seen.hunted && prof.seen.sprint && dangerT >= 4) || scanDefend),
      learn: () => roaredScared, done: () => doneRoar },
    ring: { secs: 4.2, text: () => 'The ring around Sprint is your breath. Let it refill.',
      trigger: () => P.sprinting && P.stam < .45 && P.lust <= 0, done: () => P.stam >= .95 },
    eat: { secs: 4.5, text: () => 'Stay on the kill. Every bite is growth until it is gone.',
      trigger: () => !!eatSrc && eatSrc.alive && eatSrc.meat > 0, done: () => !active.src || active.src.meat <= 0 || !active.src.alive },
    move: { secs: 4.5, text: () => keys ? 'WASD or the arrows to walk. Walk into smaller animals to bite.' : 'Drag anywhere to walk. Walk into smaller animals to bite.',
      trigger: () => moveArm && playT >= 1.2 && movedT < .8,
      learn: () => moveArm && playT >= 1.2 && movedT >= .8, done: () => movedT >= active.base + 1 },
    water: { secs: 4.5, text: () => 'Deep water slows you. Fleeing prey turns back at the shore.',
      trigger: () => swimT >= .4, done: () => P.swim < .01 },
    grow: { secs: 4.5, text: () => { const sp = G.SP[G.STAGES[S.stage + 1]]; if (!sp || !sp.name) return ''; return 'Fill the ember bar to become ' + (/^[AEIOU]/.test(sp.name) ? 'an ' : 'a ') + sp.name + '.'; },
      trigger: () => S.stage < 5 && S.g >= .3 && S.stats.meals >= 1 },
    adapt: { secs: 4.5, text: () => 'Each evolution brings an adaptation. See yours in the pause menu.',
      trigger: () => adaptArm >= 2, done: () => donePause }
  };

  function issue(id) {
    const tip = TIPS[id], text = tip.text(); if (!text) return false;
    rects();
    G.ui.caption(text, tip.secs);
    pending = { id, text, t: 0, src: id === 'eat' ? (forced === id ? nearestMeat() : eatSrc) : null };
    if (id === 'hunted' && !prof.seen.hunted) G.slowmo(.5, 1);
    doneRoar = donePause = false; forced = null;
    return true;
  }
  function walk() {
    if (pending || retryT > 0 || S.mode !== 'play' || !capEl) return;
    if (capEl.classList.contains('on')) return;
    if (forced) {
      const f = forced, ok = f === 'eat' ? !!nearestMeat() : f === 'hunted' ? !!(hunter = nearestHunter() || firstTargeting()) : true;
      if (!ok || !TIPS[f]) { forced = null; return; }
      if (f === 'sprint' && !sprintKind) sprintKind = 2;
      issue(f); return;
    }
    const gapOk = clk - lastConfirm >= 8 && calmT >= 2 && playT >= 1;
    for (let i = 0; i < IDS.length; i++) {
      const id = IDS[i], tip = TIPS[id];
      if (prof.seen[id]) continue;
      if (!danger(id) && !gapOk) continue;
      if (!replayMode && tip.learn && tip.learn()) { prof.seen[id] = 2; checkAll(); continue; }
      if (tip.trigger()) { issue(id); return; }
    }
  }
  function firstTargeting() { for (const n of G.npcs) if (n.tgt === P && !n.dead) return n; return null; }

  function confirm(dt) {
    pending.t += dt;
    if (capEl.classList.contains('on') && capEl.textContent === pending.text) {
      const id = pending.id;
      prof.seen[id] = 1; lastConfirm = clk;
      active = { id, t: 0, base: movedT, src: pending.src || eatSrc, capSeen: true, after: 0, fade: -1 };
      if (id === 'hunted') huntedAt = dangerT;
      lastMeat = id === 'eat' && active.src ? active.src.meat : -1; popIdx = -1; popT = 0; hiT = 0;
      pending = null; checkAll(); G.save();
      if (replayMode && allSeen) finishReplay();
    } else if (pending.t > 6) { pending = null; retryT = 8; }
  }
  function finishReplay() {
    replayMode = false;
    try { G.modData.profile._settings['tutorial.replay'] = 'off'; } catch (e) {}
    G.save();
  }

  /* ---- events ---- */
  const on = (ev, fn) => m.on(ev, (a, b, c) => { try { fn(a, b, c); } catch (e) { /* a tip is never worth a crash */ } });
  on('enter', continued => {
    capEl = el('caption'); resetLife(); newLife = !continued; moveArm = newLife || replayMode;
    if (!prof.checked) {
      if (continued === true && (S.stage >= 2 || S.stats.time > 240 || S.stats.deaths > 0)) { for (const id of IDS) prof.seen[id] = 2; checkAll(); G.save(); }
      prof.checked = 1;
    }
    rects();
  });
  on('respawn', () => { resetLife(); moveArm = replayMode; });
  on('death', () => { active = null; });
  on('mode', (mode, prev) => {
    if (mode !== 'play' && mode !== 'pause') { active = null; pending = null; }
    if (mode === 'play') rects();
  });
  on('resize', () => rects());
  on('eat', (gain, src) => { if (src && (src.dead || src.nest) && src.meat0 >= 2 && src.meat >= 1) eatSrc = src; });
  on('roar', (r, scared) => { if (scared >= 1) roaredScared = true; doneRoar = true; });
  on('trait', () => { adaptArm = 0; });
  on('pause', () => { donePause = true; });

  on('sim', dt => {
    if (allSeen && !replayMode) return;
    if (S.mode !== 'play') return;
    clk += dt; playT += dt; if (retryT > 0) retryT -= dt;
    if (P.v > .35 * P.run) movedT += dt;
    if (P.sprinting) { sprintT += dt; sprintHold += dt; } else sprintHold = 0;
    if (S.danger >= 1) dangerT += dt; else { dangerT = 0; huntedAt = -1; }
    if (S.danger === 0) calmT += dt; else calmT = 0;
    if (P.swim > .99) swimT += dt;
    if (adaptArm >= 0) adaptArm += dt;
    scanT += dt;
    if (scanT >= .25) { scan(); fleeT = scanFlee && !P.sprinting ? fleeT + scanT : 0; scanT = 0; }
    walk();
  });

  on('frame', (dt, mode) => {
    if (mode !== 'play' || (allSeen && !replayMode && !active)) return;
    if (!capEl) capEl = el('caption');
    if (!capEl) return;
    if (pending) confirm(dt);
    if (!active) return;
    hiT += dt; active.t += dt; if (popT > 0) popT -= dt;
    if (active.fade >= 0) { active.fade -= dt; if (active.fade <= 0) active = null; return; }
    const shown = capEl.classList.contains('on') && capEl.textContent === TIPS[active.id].text();
    if (!shown) active.after += dt;
    const tip = TIPS[active.id];
    if ((tip.done && tip.done()) || active.after >= 2 || active.t >= 7) active.fade = .35;
  });

  /* ---- drawing ---- */
  const TAU = Math.PI * 2;
  function stroke(ctx, w, col, a) { ctx.lineWidth = w; ctx.strokeStyle = col; ctx.globalAlpha = a; ctx.stroke(); }
  function ellipse(ctx, cx, cy, rx, ry) { ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU); }
  // steady ring with a dark halo, plus two outgoing waves unless motion is reduced
  function pulse(ctx, cx, cy, rx, ry, col, A, period) {
    ellipse(ctx, cx, cy, rx + 1.75, ry + 1.75 * ry / rx); stroke(ctx, 1, HALO, A * .9);
    ellipse(ctx, cx, cy, rx, ry); stroke(ctx, reduce ? 3 : 2.5, col, A * .95);
    if (reduce) return;
    const p0 = (hiT % period) / period;
    for (let k = 0; k < 2; k++) { const p = (p0 + k * .5) % 1; ellipse(ctx, cx, cy, rx + 12 * p, ry + 12 * p * ry / rx); stroke(ctx, 2, col, A * .85 * (1 - p)); }
  }
  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function control(ctx, r, A) { if (r.ok) pulse(ctx, r.cx, r.cy, r.r, r.r, EMBER, A, 1.2); }

  function drawGrow(ctx, A) {
    const r = R.grow; if (!r.ok) return;
    const p0 = reduce ? 0 : (hiT % 1.2) / 1.2;
    rrect(ctx, r.x - 5.75, r.y - 5.75, r.w + 11.5, r.h + 11.5, 4); stroke(ctx, 1, HALO, A * .9);
    rrect(ctx, r.x - 4, r.y - 4, r.w + 8, r.h + 8, 3); stroke(ctx, reduce ? 3 : 2.5, EMBER, A * .95);
    if (reduce) return;
    for (let k = 0; k < 2; k++) { const p = (p0 + k * .5) % 1, e = 4 + 8 * p; rrect(ctx, r.x - e, r.y - e, r.w + 2 * e, r.h + 2 * e, 3 + 8 * p); stroke(ctx, 2, EMBER, A * .85 * (1 - p)); }
  }
  function drawHunter(ctx, A) {
    const h = hunter; if (!h || h.dead || h.tgt !== P || !h.sp) return;
    const q = G.project(h.x, h.y + h.L * (h.sp.hh + h.sp.bh + Math.max(0, h.sp.neckRise || 0) + .16), h.z);
    if (!q || !q.on) return;
    const sx = q.x, sy = q.y - 15, wind = h.st === 'wind' || h.st === 'lunge';
    pulse(ctx, sx, sy, wind ? 24 : 19, wind ? 24 : 19, BLOOD, A, wind ? .5 : 1.2);
  }
  function drawCarcass(ctx, A) {
    const n = active.src; if (!n || !n.alive || !(n.meat > 0)) return;
    const c = G.project(n.x, n.y + n.L * .3, n.z); if (!c) return;
    const cx = c.x, cy = c.y, t = G.project(n.x, n.y + n.L * .9, n.z); if (!t) return;
    const base = clamp(Math.abs(cy - t.y) * 1.1, 20, 110);
    pulse(ctx, cx, cy, base, base, EMBER, A, 1.2);
    if (n.meat < lastMeat) { popT = .25; popIdx = n.meat; } lastMeat = n.meat;
    const cnt = n.meat0 | 0, py = cy - base - 14;
    for (let i = 0; i < cnt; i++) {
      const px = cx + (i - (cnt - 1) / 2) * 13; let rad = 4;
      if (!reduce && i === popIdx && popT > 0) rad = 4 * (1 + .6 * popT / .25);
      ctx.beginPath(); ctx.arc(px, py, rad, 0, TAU);
      if (i < n.meat) { ctx.globalAlpha = A; ctx.fillStyle = EMBER; ctx.fill(); stroke(ctx, 1.5, DARK, A); } else stroke(ctx, 1.5, EATEN, A);
    }
  }
  function drawWater(ctx, A) {
    const fy = Math.max(P.y, G.WATER), f = G.project(P.x, fy, P.z); if (!f) return;
    const h = G.project(P.x, fy + P.L * .5, P.z); if (!h) return;
    const rx = clamp(Math.abs(f.y - h.y) * 1.4, 22, 110), cx = f.x, cy = f.y;
    ellipse(ctx, cx, cy, rx + 1.75, rx * .38 + .7); stroke(ctx, 1, HALO, A * .9);
    ellipse(ctx, cx, cy, rx, rx * .38); stroke(ctx, reduce ? 3 : 2.5, BONE, A * .95);
    if (reduce) return;
    const p = (hiT % 1.2) / 1.2; ellipse(ctx, cx, cy, rx + 12 * p, (rx + 12 * p) * .38); stroke(ctx, 2, BONE, A * .85 * (1 - p));
  }
  function drawGhost(ctx, A) {
    const cx = G.portrait ? G.vw * .3 : G.vw * .22, cy = G.portrait ? G.vh * .68 : G.vh * .62;
    ctx.beginPath(); ctx.arc(cx, cy, 54, 0, TAU); ctx.globalAlpha = A; ctx.fillStyle = 'rgba(13,18,16,.2)'; ctx.fill(); stroke(ctx, 1.5, 'rgba(243,234,216,.5)', A);
    let ky = -26, ka = .42;
    if (!reduce) {
      const t = hiT % 1.5, u = t / .9;
      if (t < .9) ky = -34 * (1 - (1 - u) * (1 - u)); else if (t < 1.2) ky = -34; else { const f = (t - 1.2) / .3; ky = -34 * (1 - f); ka = .42 * (1 - f); }
    }
    ctx.beginPath(); ctx.arc(cx, cy + ky, 20, 0, TAU); ctx.globalAlpha = A * ka; ctx.fillStyle = BONE; ctx.fill();
    if (reduce) { const y = cy + ky - 34; ctx.beginPath(); ctx.moveTo(cx - 8, y + 4); ctx.lineTo(cx, y - 4); ctx.lineTo(cx + 8, y + 4); stroke(ctx, 2, BONE, A * .7); }
  }

  on('draw', ctx => {
    if (!active) return;
    const A = Math.min(1, active.t / .25) * (active.fade >= 0 ? clamp(active.fade / .35, 0, 1) : 1);
    switch (active.id) {
      case 'sprint': case 'ring': control(ctx, R.sprint, A); break;
      case 'roar': control(ctx, R.roar, A); break;
      case 'adapt': control(ctx, R.pause, A); break;
      case 'grow': drawGrow(ctx, A); break;
      case 'hunted': drawHunter(ctx, A); break;
      case 'eat': drawCarcass(ctx, A); break;
      case 'water': drawWater(ctx, A); break;
      case 'move': drawGhost(ctx, A); break;
    }
    ctx.globalAlpha = 1;
  });

  /* ---- debug handle for tests ---- */
  window.__tutorial = {
    tips: IDS.slice(),
    state() {
      return { seen: Object.assign({}, prof.seen), pending: pending ? pending.id : null, active: active ? active.id : null, replay: replayMode,
        playT, movedT, sprintT, dangerT, caption: capEl && capEl.classList.contains('on') ? capEl.textContent : '' };
    },
    force(id) {
      if (!TIPS[id]) return false;
      if (id === 'eat' && !nearestMeat()) return false;
      if (id === 'hunted' && !firstTargeting()) return false;
      forced = id; return true;
    },
    reset() { replay(); }
  };
});
