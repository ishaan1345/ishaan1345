'use strict';
/* Tyrant Lizard — screen flow, touch controls, camera, HUD, saving, and the frame loop. */
(() => {
if (!window.THREE) return;
const T = THREE, { clamp, rnd, TAU } = G, S = G.S, P = G.P, A = G.audio, W = G.world, SP = G.SP, STAGES = G.STAGES, inp = G.inp, npcs = G.npcs;
const $ = id => document.getElementById(id);
const KEY = 'tyrant-lizard-save';
let cam, ovc, ox, odpr = 1, last = 0, hudT = 0, saveT = 0, quality = 1, et = 0, sub = '', cardUp = false, saved = null;
let TD = null, egg = null, hatched = false, ht = 0, capN = 0, warned = false, vig = 0, ft = 16, slowT = 0;
let modeNow = 'boot', camCut = null, slowS = 1, slowLeft = 0, capT = 0;
const emit = (e, a, b, c, d) => { if (G.emit) G.emit(e, a, b, c, d); }, stat = (n, v) => G.stat ? G.stat(n, v) : v;
const opts = G.opts = { haptics: true, shake: 1, flash: 1 }; // comfort switches; a settings module may change them
const caps = [], notes = []; let noteT = 0;
const TP = { x: 0, y: 0, z: 0, th: 2.4 };
const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- small UI pieces ---------- */
const floats = [], toasts = []; let toastT = 0;
G.ui = {
  toast(t, s) { toasts.push([t, s || '']); if (toasts.length > 2) toasts.shift(); },
  note(title, text, tone) { if (notes.length < 6) notes.push([title, text || '', tone || '']); },
  caption(t, secs) { if (S.mode !== 'play') return; if (caps.length < 3) caps.push([t, secs || 3.2]); },
  flash(k) { flash(k); },
  arrow(dx, dz, col, size, pulse) { edgeArrow(dx, dz, col || 'rgba(243,234,216,.85)', size || 9, pulse || 0); },
  float(x, y, z, txt, kind) { if (floats.length < 24) floats.push({ x, y, z, txt, kind, t: 0 }); },
  shake(a) { if (!reduce) CAM.shake = Math.min(1, Math.max(CAM.shake, a * opts.shake)); },
  hurt(f) { vig = Math.min(1, .55 + f * 1.4); G.ui.shake(.45); G.ui.buzz(70); },
  buzz(ms) { try { if (opts.haptics && navigator.vibrate) navigator.vibrate(ms); } catch (e) {} },
  onDeath(n) { setMode('dead'); et = 0; cardUp = false; inp.sprint = false; $('deadName').textContent = P.sp.name;
    $('deadBody').textContent = (n && n.sp ? 'A' + (/^[AEIOU]/.test(n.sp.name) ? 'n ' : ' ') + n.sp.name + ' ended this life.' : n && n.cause ? n.cause + ' ended this life.' : 'This life is over.') + ' Your bloodline goes on: a little smaller, no less hungry.'; },
  onEvolve() { setMode('evolve'); et = 0; sub = 'charge'; cardUp = false; inp.sprint = false; A.sting(); P.anim.v = 0; P.anim.bite = -1; P.anim.eat = 0; P.v = 0; },
  onApex() { setMode('apex'); et = 0; sub = 'roar'; cardUp = false; A.sting(); P.v = 0; P.anim.v = 0; P.anim.bite = -1; P.anim.eat = 0; emit('apex'); }
};
function toastUpdate(dt) {
  const el = $('toast'); toastT -= dt;
  if (toastT <= 0 && el.classList.contains('on')) { el.classList.remove('on'); toastT = .4; }
  else if (toastT <= 0 && toasts.length && S.mode === 'play') { const t = toasts.shift(); el.firstElementChild.textContent = t[0]; el.lastElementChild.textContent = t[1]; el.classList.add('on'); toastT = 2.8; }
}
function caption(t) { const el = $('caption'); if (t) { el.textContent = t; el.classList.add('on'); } else el.classList.remove('on'); }
function noteUpdate(dt) {
  // captions queued by modules (story lines, hints) and the small notes (unlocks, milestones) each show one at a time
  if (capT > 0) { capT -= dt; if (capT <= 0) { caption(''); capT = -.5; } } else if (capT < 0) capT = Math.min(0, capT + dt); else if (caps.length && S.mode === 'play') { const c = caps.shift(); caption(c[0]); capT = c[1]; }
  const el = $('note'); noteT -= dt;
  if (noteT <= 0 && el.classList.contains('on')) { el.classList.remove('on'); noteT = .35; }
  else if (noteT <= 0 && notes.length && S.mode === 'play') { const n = notes.shift(); el.firstElementChild.textContent = n[0]; el.lastElementChild.textContent = n[1]; el.dataset.tone = n[2]; el.classList.add('on'); noteT = 2.4; }
}
function showScreen(id) { for (const el of document.querySelectorAll('.screen')) el.hidden = el.id !== id; }
function setMode(m) {
  S.mode = m; document.body.dataset.mode = m;
  if (m !== 'play') { stickEnd(); $('toast').classList.remove('on'); $('note').classList.remove('on'); if (m !== 'pause') { caps.length = 0; if (capT > 0) { caption(''); capT = 0; } camCut = null; slowLeft = 0; } }
  if (m !== modeNow) { const prev = modeNow; modeNow = m; emit('mode', m, prev); }
}
function fade(on, then) { $('fade').classList.toggle('on', on); if (then) setTimeout(then, 480); }
function flash(k) { const f = $('flash'); f.style.transition = 'none'; f.style.opacity = ((reduce ? .5 : 1) * (k === undefined ? 1 : clamp(k, 0, 1) * opts.flash)).toFixed(2); requestAnimationFrame(() => requestAnimationFrame(() => { f.style.transition = 'opacity 1.1s ease-out'; f.style.opacity = '0'; })); }

/* ---------- saving ---------- */
function snap() {
  const playing = S.mode !== 'title' && S.mode !== 'boot' && S.mode !== 'intro';
  if (playing) emit('save');
  const md = G.modData || { run: {}, profile: {} };
  return { v: 1, muted: A.muted, quality, mods: md.profile, game: playing ? { stage: S.stage, g: +S.g.toFixed(3), traits: Object.keys(S.traits), seen: Object.keys(S.seen), stats: S.stats, apex: S.apex, legendDone: S.legendDone, time: +W.time.toFixed(3), pal: S.pal, mods: md.run } : saved };
}
function save() { try { const s = snap(), j = JSON.stringify(s); saved = JSON.parse(j).game; localStorage.setItem(KEY, j); } catch (e) {} }
function load() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }

/* ---------- camera ---------- */
const CAM = { Ls: 12.3, lx: 0, lz: 0, ty: 0, rate: 4, shake: 0, ang: .6, snap: true };
const want = new T.Vector3(), wantQ = new T.Quaternion(), dummy = new T.PerspectiveCamera(), eul = new T.Euler(0, 0, 0, 'YXZ'), tv = new T.Vector3(), tv2 = new T.Vector3();
function orbit(cx, cy, cz, ang, dist, h, lookH, side) {
  want.set(cx + Math.sin(ang) * dist, cy + h, cz + Math.cos(ang) * dist);
  const gy = Math.max(G.groundY(want.x, want.z), G.WATER) + CAM.Ls * .07 + .12; if (want.y < gy) want.y = gy;
  side = side || 0; dummy.position.copy(want); dummy.lookAt(cx + Math.cos(ang) * side, cy + lookH, cz - Math.sin(ang) * side); wantQ.copy(dummy.quaternion);
}
function cameraUpdate(dt) {
  const port = G.portrait, L = CAM.Ls; let rate = 4, fx = P.x, fy = P.y, fz = P.z, fl = P.sc, cut = port ? .12 : .17;
  let cutOn = false;
  if (camCut && S.mode === 'play') { // a module has borrowed the camera for a moment (see G.camera.cut)
    camCut.t -= dt; let o = camCut.o; try { if (camCut.fn) o = camCut.fn(camCut.t, dt) || o; } catch (e) { o = null; }
    if (o && camCut.t > 0) { orbit(o.x, o.y, o.z, o.ang || 0, o.dist || 3 * L, o.h === undefined ? L : o.h, o.lookH || 0, 0); rate = o.rate || 5; CAM.ty = P.y; cutOn = true; } else { camCut = null; CAM.rate = 2.5; }
  }
  if (cutOn) { /* already aimed */ }
  else if (S.mode === 'play' || S.mode === 'pause') {
    const half = cam.fov * Math.PI / 360, pitch = port ? .36 : .26, elev = pitch + Math.atan((port ? .24 : .28) * Math.tan(half)), d = (port ? 3 : 2.8) * L * clamp(stat('camDist', 1), .6, 1.8);
    const la = .9 * L * clamp(P.v / (P.run || 1), 0, 1.3);
    CAM.lx += (Math.sin(P.th) * la - CAM.lx) * Math.min(1, dt * 2.2); CAM.lz += (Math.cos(P.th) * la * .7 - CAM.lz) * Math.min(1, dt * 2.2);
    CAM.ty += (P.y - CAM.ty) * Math.min(1, dt * 4);
    want.set(P.x + CAM.lx, CAM.ty + L * .28 + Math.sin(elev) * d, P.z + CAM.lz + Math.cos(elev) * d);
    const gy = G.groundY(want.x, want.z) + L * .3 + .2; if (want.y < gy) want.y = gy;
    eul.set(-pitch, 0, 0); wantQ.setFromEuler(eul); rate = 18;
  } else if (S.mode === 'title') {
    CAM.ang += dt * .07; fx = TP.x; fy = TP.y; fz = TP.z; fl = 12.3; cut = port ? .13 : .2;
    orbit(TP.x, TP.y, TP.z, CAM.ang, (port ? 1.95 : 1.6) * 12.3, 1.1, 12.3 * (port ? .2 : .3));
  } else if (S.mode === 'intro') { CAM.ang += dt * .22; orbit(P.x, P.y, P.z, CAM.ang, port ? 3.3 : 2.3, .75, .2); cut = .1; }
  else if (S.mode === 'dead') { CAM.ang += dt * .16; CAM.ty = P.y; orbit(P.x, P.y, P.z, CAM.ang, (port ? 3.6 : 2.5) * L, L * 1.1, cardUp && port ? -L * .5 : L * .1, cardUp && !port ? L * .9 : 0); }
  else { CAM.ang += dt * .42; CAM.ty = P.y; orbit(P.x, P.y, P.z, CAM.ang, (port ? 3 : 2.05) * L, L * .24, cardUp ? (port ? -L * .42 : L * .2) : L * .27, cardUp && !port ? L * .8 : 0); }
  CAM.rate += (rate - CAM.rate) * Math.min(1, dt * 1.4);
  const k = CAM.snap ? 1 : 1 - Math.exp(-dt * CAM.rate); CAM.snap = false;
  cam.position.lerp(want, k); cam.quaternion.slerp(wantQ, k);
  if (CAM.shake > .003) { const s = CAM.shake * L * .09; cam.position.x += rnd(-s, s); cam.position.y += rnd(-s, s) * .6; CAM.shake *= Math.exp(-dt * 7); }
  cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
  // the window that keeps leaves from hiding you
  const res = G.uni.uRes.value, u = G.uni.uCut.value;
  tv.set(fx, fy + fl * .3, fz); tv2.copy(cam.position).sub(tv).normalize().multiplyScalar(fl).add(tv); tv.project(cam); tv2.project(cam);
  u.set((tv.x * .5 + .5) * res.x, (tv.y * .5 + .5) * res.y, tv2.z * .5 + .5, cut);
  tv2.set(fx, fy + fl * .3, fz).applyMatrix4(cam.matrixWorldInverse); G.uni.uCutD.value.set(-tv2.z, fl, S.mode === 'title' ? 1.01 : .85);
}

/* ---------- touch and keys ---------- */
let sid = null, sx0 = 0, sy0 = 0, tx = 0, tz = 0; const keys = {};
function stickEnd() { sid = null; tx = tz = 0; $('stick').classList.remove('on'); $('btnSprint').classList.remove('held'); inp.sprint = !!keys.shift; }
function stickMove(e) {
  const R = 54; let dx = e.clientX - sx0, dy = e.clientY - sy0; const d = Math.hypot(dx, dy);
  if (d > R) { sx0 += dx * (1 - R / d); sy0 += dy * (1 - R / d); dx *= R / d; dy *= R / d; $('stick').style.transform = 'translate(' + sx0 + 'px,' + sy0 + 'px)'; }
  $('knob').style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; tx = dx / R; tz = dy / R;
}
function bindInput() {
  const touch = $('touch');
  touch.addEventListener('pointerdown', e => {
    if (S.mode === 'intro') { skipIntro(); return; }
    if (S.mode !== 'play' || sid !== null) return;
    sid = e.pointerId; sx0 = e.clientX; sy0 = e.clientY; try { touch.setPointerCapture(sid); } catch (er) {}
    $('stick').style.transform = 'translate(' + sx0 + 'px,' + sy0 + 'px)'; $('stick').classList.add('on'); stickMove(e);
  });
  touch.addEventListener('pointermove', e => { if (e.pointerId === sid) stickMove(e); });
  const up = e => { if (e.pointerId === sid) { sid = null; tx = tz = 0; $('stick').classList.remove('on'); } };
  touch.addEventListener('pointerup', up); touch.addEventListener('pointercancel', up);
  const sp = $('btnSprint');
  sp.addEventListener('pointerdown', e => { e.preventDefault(); inp.sprint = true; sp.classList.add('held'); try { sp.setPointerCapture(e.pointerId); } catch (er) {} });
  const spUp = () => { inp.sprint = !!keys.shift; sp.classList.remove('held'); };
  sp.addEventListener('pointerup', spUp); sp.addEventListener('pointercancel', spUp); sp.addEventListener('lostpointercapture', spUp);
  $('btnRoar').addEventListener('pointerdown', e => { e.preventDefault(); G.doRoar(); });
  $('btnPause').addEventListener('click', pause);
  document.addEventListener('contextmenu', e => e.preventDefault());
  const km = { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd' };
  window.addEventListener('keydown', e => { const k = km[e.key.toLowerCase()] || e.key.toLowerCase(); keys[k] = true;
    if (k === ' ') { e.preventDefault(); if (S.mode === 'intro') skipIntro(); else G.doRoar(); }
    if (k === 'shift') inp.sprint = true; if (k === 'escape' || k === 'p') { if (S.mode === 'play') pause(); else if (S.mode === 'pause') resume(); } });
  window.addEventListener('keyup', e => { const k = km[e.key.toLowerCase()] || e.key.toLowerCase(); keys[k] = false; if (k === 'shift') inp.sprint = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
  window.addEventListener('resize', resize); window.addEventListener('orientationchange', () => setTimeout(resize, 200));
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (S.mode === 'play') pause(); save(); A.suspend(true); } else if (S.mode !== 'pause') A.suspend(false); });
}
function readInput() {
  const kx = (keys.d ? 1 : 0) - (keys.a ? 1 : 0), kz = (keys.s ? 1 : 0) - (keys.w ? 1 : 0);
  if (kx || kz) { const d = Math.hypot(kx, kz); inp.x = kx / d; inp.z = kz / d; } else { inp.x = tx; inp.z = tz; }
}
function resize() {
  G.resize(); odpr = Math.min(window.devicePixelRatio || 1, 2);
  ovc.width = Math.round(G.vw * odpr); ovc.height = Math.round(G.vh * odpr); ox.setTransform(odpr, 0, 0, odpr, 0, 0);
  emit('resize', G.vw, G.vh);
}

/* ---------- title ---------- */
function landSpot(x0, z0, spread, ok) {
  for (let i = 0; i < 300; i++) { const x = x0 + rnd(-spread, spread), z = z0 + rnd(-spread, spread), h = G.height(x, z, 0);
    if (h > G.WATER + 3 && h < 12 && ok(G.forest(x, z)) && G.height(x, z - 12, 0) > G.WATER + 1.5) return [x, z]; }
  return [x0, z0];
}
function toTitle() {
  G.clearNpcs(); if (P.d) P.d.mesh.visible = false; if (egg) egg.visible = false;
  if (!TD) { TD = G.makeDino('rex'); TD.mesh.scale.setScalar(12.3); G.scene.add(TD.mesh); }
  TD.mesh.visible = true;
  const s = landSpot(900, -400, 700, f => f < -.3); TP.x = s[0]; TP.z = s[1]; TP.th = 2.4; W.time = .015;
  CAM.Ls = 12.3; CAM.snap = true; G.skyU().uMet.value.w = 0;
  G.worldUpdate(0, TP.x, TP.z, 12.3, true); TP.y = G.groundY(TP.x, TP.z);
  const g = saved; $('btnCont').hidden = !g; newArm = 0; $('title').classList.toggle('has-save', !!g);
  $('btnNew').textContent = g ? 'Hatch a new egg' : 'Hatch'; if (g) $('btnCont').textContent = 'Continue · ' + SP[STAGES[g.stage]].name;
  setMode('title'); showScreen('title'); fade(false);
}
let tRoar = 5, newArm = 0;
function titleUpdate(dt) {
  const v = .4 * 12.3, ax = TP.x + Math.sin(TP.th) * 45, az = TP.z + Math.cos(TP.th) * 45;
  const turn = G.height(ax, az, 1) < G.WATER + 1.5 ? .5 : .025; TP.th += dt * turn;
  TP.x += Math.sin(TP.th) * v * dt; TP.z += Math.cos(TP.th) * v * dt; TP.y = Math.max(G.groundY(TP.x, TP.z), G.WATER - 3.6);
  tRoar -= dt; const roar = tRoar < 1.5 ? 1 : 0; if (tRoar < 0) tRoar = rnd(9, 14);
  TD.mesh.position.set(TP.x, TP.y, TP.z); TD.mesh.rotation.y = TP.th; TD.update(dt, { v: .4, turn, roar });
  const tk = G.trunks; for (let i = 0; i < tk.length; i++) { const t = tk[i]; if (Math.abs(t.x - TP.x) < 2.2 && Math.abs(t.z - TP.z) < 2.2 && !G.isFelled(t) && G.fellTree(t, Math.sin(TP.th), Math.cos(TP.th))) G.fx.burst('leaf', t.x, t.y + 11 * t.s, t.z, 18, 2.2 * t.s); }
  G.shadowBegin(); G.shadowAdd(TP.x, TP.z, 5.2, 11.6, TP.th); G.shadowEnd();
}

/* ---------- starting, hatching ---------- */
function enterWorld(g) {
  if (TD) TD.mesh.visible = false;
  S.stage = g ? g.stage : 0; S.g = g ? g.g : 0; S.traits = {}; S.seen = {}; S.apex = g ? !!g.apex : false; S.legendDone = g ? g.legendDone : -1; S.legend = null; S.legendT = 20; S.evoReady = 0; S.apexReady = 0;
  if (g) { for (const k of g.traits || []) if (G.TRAITS[k]) S.traits[k] = 1; for (const k of g.seen || []) S.seen[k] = 1; Object.assign(S.stats, g.stats || {}); W.time = g.time || .05; }
  else { S.stats = { kills: 0, meals: 0, time: 0, deaths: 0, big: '', bigL: 0 }; W.time = .045; }
  S.pal = g && g.pal ? g.pal : null; if (G.modsEnter) G.modsEnter(g ? g.mods : null); // module data for this life is restored before anything reads it
  G.clearNpcs(); P.dead = 0; P.bite = -1; P.tgt = null; P.roarT = 0; P.roarCD = 0; P.stam = 1; P.inv = 3; P.glow = 0; P.th = Math.PI; P.pitch = 0; P.maxHp = 0; P.lust = 0;
  G.setSpecies(STAGES[S.stage]);
  const s = landSpot(0, 0, 500, f => Math.abs(f - .04) < .07); CAM.Ls = P.L; CAM.snap = true; CAM.lx = CAM.lz = 0; CAM.ang = .5;
  G.worldUpdate(0, s[0], s[1], P.L, true); G.placePlayer(s[0], s[1]); CAM.ty = P.y;
  G.populate(); G.skyU().uMet.value.w = S.apex ? 1 : 0; warned = !!g; toasts.length = 0; notes.length = 0; caps.length = 0;
  G.focus.x = P.x; G.focus.z = P.z; G.focus.y = P.y; G.focus.L = P.L; emit('enter', !!g);
}
function newGame() {
  A.init(); A.click(); fade(true, () => {
    showScreen(''); enterWorld(null); P.d.mesh.visible = false; P.sc = P.L * .3;
    if (!egg) { egg = G.makeEgg(); G.scene.add(egg); }
    egg.visible = true; egg.scale.setScalar(.42); egg.position.set(P.x, P.y - .02, P.z); egg.rotation.set(0, 0, 0);
    hatched = false; et = 0; ht = 0; capN = 0; setMode('intro'); fade(false);
  });
}
function contGame() { A.init(); A.click(); fade(true, () => { showScreen(''); enterWorld(saved); beginPlay(true); fade(false); }); }
function hatch() { if (hatched) return; hatched = true; ht = 0; egg.visible = false; P.d.mesh.visible = true; G.fx.burst('shell', P.x, P.y + .2, P.z, 20, .3); A.crack(); A.squeak(); }
function skipIntro() { if (et < .4) return; hatch(); beginPlay(); }
function introUpdate(dt) {
  et += dt;
  if (!hatched) {
    const k = Math.min(1, et / 2.2); egg.rotation.z = Math.sin(et * 15) * .22 * k * k; egg.rotation.x = Math.sin(et * 11) * .12 * k * k;
    if (capN === 0 && et > .4) { capN = 1; caption('A nest at the edge of the forest.'); }
    if (et > 2.4) hatch();
  } else {
    ht += dt; P.sc = P.L * Math.min(1, .3 + ht * 2.5); P.anim.look = Math.sin(ht * 3.2) * .65; P.anim.roar = ht > .9 && ht < 1.5 ? .8 : 0;
    if (capN === 1 && ht > .5) { capN = 2; caption('You are small. Everything else is not.'); }
    if (ht > 3.2) beginPlay();
  }
  G.playerPose(dt); G.idleUpdate(dt);
}
function beginPlay(cont) {
  caption(''); P.d.mesh.visible = true; P.sc = P.L; P.anim.look = 0; P.anim.roar = 0; P.inv = 2.5; CAM.rate = cont ? 18 : 1.5; if (cont) CAM.snap = true;
  setMode('play'); hudT = 0; save();
  if (cont) G.ui.toast(P.sp.name, 'The hunt goes on.'); else G.ui.toast('Eat to grow', 'Anything smaller than you is food.');
}

/* ---------- evolution ---------- */
function evolveUpdate(dt) {
  et += dt; const L = P.L;
  if (sub === 'charge') {
    const k = Math.min(1, et / 2.2); P.glow = k * k * .95; P.sc = P.L * (1 + .05 * Math.sin(et * 20) * k);
    for (let i = 0; i < 2; i++) { const a = rnd(TAU), r = L * rnd(1, 1.6); G.fx.burst('glow', P.x + Math.cos(a) * r, P.y + rnd(L * .7), P.z + Math.sin(a) * r, 1, L * .22, -Math.cos(a) * r * 1.3, -Math.sin(a) * r * 1.3); }
    if (et > 2.2) {
      sub = 'reveal'; flash(); G.evolveNow(); P.glow = 1; G.ui.buzz(120);
      G.fx.burst('glow', P.x, P.y + P.L * .3, P.z, 70, P.L * .55); G.fx.burst('ember', P.x, P.y + P.L * .3, P.z, 40, P.L * .7);
    }
  } else if (sub === 'reveal') {
    P.glow = Math.max(0, 1 - (et - 2.2) / 1.3);
    if (et > 2.6 && !cardUp && P.roarT <= 0 && et < 2.8) { P.roarT = 1.3; A.roar(P.L, 1); G.ui.shake(.6); }
    P.roarT = Math.max(0, P.roarT - dt); P.anim.roar = P.roarT > 0 ? Math.min(1, P.roarT * 3) : 0;
    if (et > 4.3) { sub = 'card'; evoCard(); }
  }
  P.anim.v = 0;
}
function evoCard() {
  const sp = P.sp; cardUp = true;
  $('evoName').textContent = sp.name; $('evoMean').textContent = '“' + sp.mean + '”';
  $('evoFacts').textContent = sp.when + ' · grows to ' + sp.len + ' m, ' + G.fmtMass(sp.mass[1]);
  const pool = Object.keys(G.TRAITS).filter(k => !S.traits[k]), box = $('evoPick'); box.textContent = '';
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0, t = pool[i]; pool[i] = pool[j]; pool[j] = t; }
  const h = document.createElement('div'); h.className = 'lbl'; h.textContent = 'Choose an adaptation'; box.appendChild(h);
  for (const k of pool.slice(0, 3)) {
    const b = document.createElement('button'); b.className = 'trait'; const n = document.createElement('b'); n.textContent = G.TRAITS[k].name; b.appendChild(n); b.appendChild(document.createTextNode(G.TRAITS[k].text));
    b.addEventListener('click', () => pickTrait(k)); box.appendChild(b);
  }
  showScreen('evo');
}
function pickTrait(k) {
  A.click(); S.traits[k] = 1; const hp = P.hp;
  if (k === 'hide' || k === 'plume') G.setSpecies(STAGES[S.stage]); else G.sizeUpdate(true);
  P.hp = Math.max(hp, P.maxHp); showScreen(''); cardUp = false; P.glow = 0; P.inv = 3; P.roarCD = 0; P.stam = 1; CAM.rate = 1.5; emit('trait', k);
  setMode('play'); save(); toasts.length = 0; G.ui.toast(G.TRAITS[k].name, 'You are ' + (/^[AEIOU]/.test(P.sp.name) ? 'an ' : 'a ') + P.sp.name + ' now.');
}

/* ---------- death, apex, pause ---------- */
function deadUpdate(dt) {
  et += dt; const k = Math.min(1, et / .6), e = 1 - (1 - k) * (1 - k);
  P.anim.limp = e; P.anim.v = 0; P.anim.bite = -1; P.anim.roar = 0; P.anim.eat = 0; P.d.mesh.rotation.z = 1.42 * e; P.y = G.groundY(P.x, P.z) + P.L * P.sp.bw * 1.1 * e;
  if (et > 1.7 && !cardUp) { cardUp = true; showScreen('dead'); }
}
function rise() { A.click(); fade(true, () => { showScreen(''); cardUp = false; G.respawn(); CAM.Ls = P.L; CAM.snap = true; G.worldUpdate(0, P.x, P.z, P.L, true); G.placePlayer(P.x, P.z); CAM.ty = P.y; G.populate(); setMode('play'); save(); fade(false); G.ui.toast('Rise again', 'Smaller, wiser, hungrier.'); }); }
function apexUpdate(dt) {
  et += dt; P.anim.v = 0;
  if (sub === 'roar' && et > .5) { sub = 'wait'; P.roarT = 2; A.roar(P.L, 1); G.ui.shake(.8); G.ui.buzz(200); G.fx.burst('dust', P.x, P.y + .5, P.z, 26, P.L * .6); }
  P.roarT = Math.max(0, P.roarT - dt); P.anim.roar = P.roarT > 0 ? Math.min(1, P.roarT * 3) : 0;
  if (et > 3 && !cardUp) {
    cardUp = true; const st = S.stats, m = Math.floor(st.time / 60), box = $('apexStats'); box.textContent = '';
    for (const r of [['Time alive', m + ' min ' + Math.floor(st.time % 60) + ' s'], ['Kills', st.kills], ['Meals', st.meals], ['Lives lost', st.deaths], ['Largest kill', st.big || 'None'], ['Adaptations', Object.keys(S.traits).length]]) {
      const d = document.createElement('div'), b = document.createElement('b'); b.textContent = r[1]; d.appendChild(b); d.appendChild(document.createTextNode(r[0])); box.appendChild(d); }
    showScreen('apex'); save();
  }
}
let restartArm = 0;
function pause() {
  if (S.mode !== 'play') return; setMode('pause'); save(); A.suspend(true); restartArm = 0;
  $('pauseName').textContent = P.sp.name; $('btnRestart').textContent = 'Start over';
  const ul = $('pauseTraits'); ul.textContent = ''; const ks = Object.keys(S.traits);
  for (const k of ks) { const li = document.createElement('li'), b = document.createElement('b'); b.textContent = G.TRAITS[k].name + ' '; li.appendChild(b); li.appendChild(document.createTextNode(G.TRAITS[k].text)); ul.appendChild(li); }
  if (!ks.length) { const li = document.createElement('li'); li.textContent = 'No adaptations yet. Evolve to earn one.'; ul.appendChild(li); }
  labels(); showScreen('pause'); emit('pause');
}
function resume() { if (S.mode !== 'pause') return; showScreen(''); A.suspend(false); last = performance.now(); setMode('play'); emit('resume'); }
function labels() { $('btnSound').textContent = 'Sound: ' + (A.muted ? 'off' : 'on'); $('btnDetail').textContent = 'Detail: ' + (quality ? 'high' : 'low'); }
function applyQuality() { G.pr = Math.min(window.devicePixelRatio || 1, quality ? 2 : 1); G.setFlora(quality ? 1 : .55); resize(); slowT = 0; ft = 16; G.quality = quality; emit('quality', quality); }
function bindMenus() {
  $('btnNew').addEventListener('click', () => { if (saved && !newArm) { newArm = 1; $('btnNew').textContent = 'Tap again to abandon your ' + SP[STAGES[saved.stage]].name; return; } newGame(); });
  $('btnCont').addEventListener('click', contGame);
  $('btnRise').addEventListener('click', rise);
  $('btnKeep').addEventListener('click', () => { A.click(); showScreen(''); cardUp = false; CAM.rate = 1.5; P.inv = 2; setMode('play'); G.ui.toast('Tyrant Lizard King', 'The valley is yours.'); });
  $('btnAgain').addEventListener('click', () => { saved = null; cardUp = false; newGame(); });
  $('btnResume').addEventListener('click', resume);
  $('btnSound').addEventListener('click', () => { A.suspend(false); A.setMuted(!A.muted); labels(); A.suspend(true); save(); });
  $('btnDetail').addEventListener('click', () => { quality = quality ? 0 : 1; applyQuality(); labels(); save(); renderOnce(); });
  $('btnRestart').addEventListener('click', () => {
    if (!restartArm) { restartArm = 1; $('btnRestart').textContent = 'Tap again to erase this life'; return; }
    saved = null; A.suspend(false); try { localStorage.setItem(KEY, JSON.stringify({ v: 1, muted: A.muted, quality, mods: (G.modData || {}).profile, game: null })); } catch (e) {}
    fade(true, () => { showScreen(''); toTitle(); });
  });
}

/* ---------- HUD and overlay ---------- */
function hud(dt) {
  vig = Math.max(0, vig - dt * 1.6);
  const low = P.hp < P.maxHp * .3 && S.mode === 'play' ? .35 + .15 * Math.sin(S.stats.time * 6) : 0;
  $('vig').style.opacity = Math.max(vig, low).toFixed(2);
  hudT -= dt; if (hudT > 0 || S.mode !== 'play') return; hudT = .1;
  const sp = P.sp, g = S.g;
  $('spName').textContent = sp.name;
  $('spSub').textContent = (S.apex ? 'Apex' : g < .34 ? (S.stage ? 'Juvenile' : 'Hatchling') : g < .8 ? 'Sub-adult' : 'Adult') + ' · ' + P.L.toFixed(P.L < 10 ? 1 : 0) + ' m · ' + G.fmtMass(G.massAt(sp, g));
  $('growFill').style.transform = 'scaleX(' + g.toFixed(3) + ')';
  $('hpFill').style.transform = 'scaleX(' + clamp(P.hp / P.maxHp, 0, 1).toFixed(3) + ')';
  $('hpBar').classList.toggle('low', P.hp < P.maxHp * .3);
  $('growLbl').textContent = S.stage < 5 ? 'Next: ' + SP[STAGES[S.stage + 1]].name : S.apex ? 'Apex predator' : 'Almost full grown';
  $('btnSprint').style.setProperty('--p', (P.lust > 0 ? 1 : P.stam).toFixed(2));
  const rp = 1 - clamp(P.roarCD / (P.roarMax || 9), 0, 1);
  $('btnRoar').style.setProperty('--p', rp.toFixed(2)); $('btnRoar').classList.toggle('wait', rp < 1);
}
const pv = new T.Vector3();
function proj(x, y, z) { pv.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); if (pv.z > -cam.near) return null; pv.applyMatrix4(cam.projectionMatrix); return pv; }
const pj = { x: 0, y: 0, on: false };
G.project = (x, y, z) => { const p = cam ? proj(x, y, z) : null; if (!p) return null; pj.x = (p.x * .5 + .5) * G.vw; pj.y = (-p.y * .5 + .5) * G.vh; pj.on = Math.abs(p.x) < 1 && Math.abs(p.y) < 1; return pj; };
G.camera = {
  cut(spec, secs) { if (S.mode !== 'play' || reduce) return false; camCut = { t: Math.min(secs || 1.5, 4), o: typeof spec === 'function' ? null : spec, fn: typeof spec === 'function' ? spec : null }; return true; },
  clear() { camCut = null; }, busy: () => !!camCut
};
G.slowmo = (scale, secs) => { if (S.mode !== 'play' || reduce) return; scale = clamp(scale, .15, 1); if (slowLeft <= 0 || scale < slowS) slowS = scale; slowLeft = Math.max(slowLeft, Math.min(secs || .6, 2.5)); };
G.focus = { x: 0, y: 0, z: 0, L: 1 };
function edgeArrow(dx, dz, col, size, pulse) {
  const a = Math.atan2(dz, dx), w = G.vw, h = G.vh, cx = w / 2, cy = h * .56, rx = w / 2 - 30, ry = Math.min(h * .3, h / 2 - 110);
  const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry, s = size * (1 + .15 * Math.sin(pulse * 8));
  ox.save(); ox.translate(x, y); ox.rotate(a); ox.fillStyle = col; ox.strokeStyle = 'rgba(13,18,16,.7)'; ox.lineWidth = 2;
  ox.beginPath(); ox.moveTo(s, 0); ox.lineTo(-s * .7, s * .72); ox.lineTo(-s * .3, 0); ox.lineTo(-s * .7, -s * .72); ox.closePath(); ox.stroke(); ox.fill(); ox.restore();
}
function overlay(dt) {
  ox.clearRect(0, 0, G.vw, G.vh);
  if (S.mode !== 'play') { floats.length = 0; return; }
  const w = G.vw, h = G.vh, t = S.stats.time; let foodOn = false, nf = null, nfd = 1e9;
  ox.textAlign = 'center'; ox.textBaseline = 'middle';
  for (const n of npcs) {
    if (n.swallow || n.sink) continue;
    const dx = n.x - P.x, dz = n.z - P.z, d = Math.hypot(dx, dz), hostile = n.tgt === P && !n.dead, edible = n.nest || n.dead ? n.meat > 0 : G.rhoOf(n) <= 1.7 && !(n.sp.temper === 'hunt' && G.rhoOf(n) >= .8);
    const hy = n.nest ? n.L * .9 : n.dead ? n.L * .3 : n.L * (n.sp.hh + n.sp.bh + Math.max(0, n.sp.neckRise) + .16);
    const p = proj(n.x, n.y + hy, n.z), on = p && Math.abs(p.x) < .96 && p.y > -.8 && p.y < .9;
    if (edible && d < W.fog * .9) { if (on) foodOn = true; if (d < nfd) { nfd = d; nf = n; } }
    if (!on) { if (hostile) edgeArrow(dx, dz, '#d8432f', 13, t); else if (n.legend && !n.dead) edgeArrow(dx, dz, '#f6d27a', 11, t * .5); continue; }
    const sx = (p.x * .5 + .5) * w, sy = (-p.y * .5 + .5) * h;
    if (hostile) {
      const wind = n.st === 'wind' || n.st === 'lunge', r = wind ? 13 + 3 * Math.sin(t * 30) : 9;
      ox.fillStyle = wind ? '#ff5a3c' : '#d8432f'; ox.beginPath(); ox.moveTo(sx, sy - 6); ox.lineTo(sx + r * .8, sy - 6 - r * 1.5); ox.lineTo(sx - r * .8, sy - 6 - r * 1.5); ox.closePath(); ox.fill();
      ox.fillStyle = '#fff6df'; ox.font = '700 ' + Math.round(r * 1.05) + 'px Barlow Condensed, sans-serif'; ox.fillText('!', sx, sy - 6 - r * .98);
    } else if (n.legend && !n.dead) { ox.fillStyle = '#f6d27a'; ox.save(); ox.translate(sx, sy - 12); ox.rotate(Math.PI / 4); ox.fillRect(-5, -5, 10, 10); ox.restore(); }
    if (!n.dead && !n.nest && n.hp < n.maxHp) {
      const bw = clamp(n.L / P.L * 34, 26, 70), by = sy + (hostile ? 2 : -4);
      ox.fillStyle = 'rgba(13,18,16,.65)'; ox.fillRect(sx - bw / 2 - 1, by - 1, bw + 2, 6); ox.fillStyle = '#f3ead8'; ox.fillRect(sx - bw / 2, by, bw * clamp(n.hp / n.maxHp, 0, 1), 4);
    }
  }
  if (!foodOn && nf) edgeArrow(nf.x - P.x, nf.z - P.z, 'rgba(243,234,216,.85)', 9, 0);
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i]; f.t += dt; if (f.t > 1.1) { floats.splice(i, 1); continue; }
    const p = proj(f.x, f.y, f.z); if (!p) continue;
    const sx = (p.x * .5 + .5) * w, sy = (-p.y * .5 + .5) * h - 14 - f.t * 54, a = clamp(1.6 - f.t * 1.5, 0, 1);
    ox.globalAlpha = a; ox.font = (f.kind === 'grow' ? '600 20px ' : '600 16px ') + 'Barlow Condensed, sans-serif'; ox.lineWidth = 3; ox.strokeStyle = 'rgba(13,18,16,.8)'; ox.fillStyle = f.kind === 'grow' ? '#f2b03c' : '#f3ead8';
    ox.strokeText(f.txt, sx, sy); ox.fillText(f.txt, sx, sy); ox.globalAlpha = 1;
  }
  if (G.emit) { ox.save(); G.emit('draw', ox, w, h); ox.restore(); ox.globalAlpha = 1; }
}

/* ---------- frame ---------- */
function perf(dt) {
  ft += (dt * 1000 - ft) * .05;
  if (ft > 27) { slowT += dt; if (slowT > 2.5 && G.pr > .8) { G.pr = Math.max(.75, G.pr - .25); resize(); slowT = 0; ft = 18; } } else slowT = Math.max(0, slowT - dt * .5);
}
function renderOnce() { cameraUpdate(0); G.worldCamera(); G.renderer.render(G.scene, cam); }
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, Math.max(.001, (now - last) / 1000)); last = now;
  if (S.mode === 'pause' || S.mode === 'boot') return;
  perf(dt);
  let cx = P.x, cz = P.z, tl = P.L, sdt = dt;
  if (slowLeft > 0) { slowLeft -= dt; if (S.mode === 'play') sdt = dt * slowS; else slowLeft = 0; }
  switch (S.mode) {
    case 'title': titleUpdate(dt); cx = TP.x; cz = TP.z; tl = 12.3; break;
    case 'intro': introUpdate(dt); G.shadows(); break;
    case 'play': for (let i = 0; i < (G.debug.steps || 1) && S.mode === 'play'; i++) { if (G.debug.bot) G.debug.bot(); else readInput(); G.simUpdate(sdt); }
      G.playerPose(sdt); G.shadows();
      if (S.danger >= 1 && !warned) { warned = true; G.ui.toast('Hunted', 'Sprint away, or roar to buy a moment.'); } break;
    case 'evolve': evolveUpdate(dt); G.idleUpdate(dt * .3); G.playerPose(dt); G.shadows(); break;
    case 'dead': deadUpdate(dt); G.idleUpdate(dt * .3); G.playerPose(dt * .5); G.shadows(); break;
    case 'apex': apexUpdate(dt); G.idleUpdate(dt * .3); G.playerPose(dt); G.shadows(); break;
  }
  CAM.Ls += (tl - CAM.Ls) * Math.min(1, dt * 1.6);
  if (S.apex && S.mode !== 'title') { const u = G.skyU().uMet.value; u.w = Math.min(1, u.w + dt * .08); }
  const F = G.focus; F.x = cx; F.z = cz; F.L = tl; F.y = S.mode === 'title' ? TP.y : P.y;
  G.worldUpdate(sdt, cx, cz, CAM.Ls);
  cameraUpdate(dt); G.worldCamera(); G.fx.update(sdt);
  emit('frame', dt, S.mode, sdt);
  G.renderer.render(G.scene, cam);
  overlay(dt); hud(dt); toastUpdate(dt); noteUpdate(dt);
  A.setDanger(S.mode === 'play' ? (S.danger || 0) : 0); A.setNight(W.night || 0); A.update(dt);
  if (S.mode === 'play') { saveT += dt; if (saveT > 6) { saveT = 0; save(); } }
  window.__frames = (window.__frames || 0) + 1;
}

function start(data) {
  const st = data && data.v ? data : load();
  if (st) { if (st.muted) A.muted = true; if (st.quality === 0) quality = 0; saved = st.game && STAGES[st.game.stage] ? st.game : null; }
  try { G.initWorld($('gl')); } catch (e) { $('fail').hidden = false; $('fade').classList.remove('on'); return; }
  cam = G.cam; cam.matrixAutoUpdate = true; ovc = $('ov'); ox = ovc.getContext('2d'); G.quality = quality;
  if (G.modsInit) G.modsInit(st && st.mods); // every feature module sets itself up here: the world, the player and G.ui all exist
  if (!quality) { G.pr = Math.min(window.devicePixelRatio || 1, 1); G.setFlora(.55); }
  bindInput(); bindMenus(); resize();
  toTitle(); last = performance.now(); requestAnimationFrame(frame);
  try { if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(snap); } catch (e) {}
}
G.save = save; G.debug = { CAM, save, start, pause, resume };
if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(start);
else start((window.claude && window.claude.hot && window.claude.hot.data) || null);
})();
