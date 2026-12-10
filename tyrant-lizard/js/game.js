'use strict';
/* Tyrant Lizard — the simulation: you, every other animal, hunting, eating, growing. */
(() => {
const T = THREE, { clamp, lerp, rnd, TAU, angDiff } = G, SP = G.SP, A = G.audio, W = G.world;

const STAGES = G.STAGES = ['compy', 'raptor', 'dilo', 'carno', 'allo', 'rex'];
/* who lives in the valley at each stage of your life: [species, weight] */
const SPAWN = [
  [['lizard', 6], ['mammal', 5], ['compy', 3], ['hypsi', 2], ['raptor', 1.2], ['para', .8], ['stego', .5], ['alamo', .4]],
  [['lizard', 4], ['mammal', 3], ['compy', 4], ['hypsi', 4], ['pachy', 1.2], ['raptor', 1.5], ['dilo', 1.2], ['para', 1], ['stego', .6], ['alamo', .4]],
  [['compy', 2], ['hypsi', 4], ['raptor', 3], ['pachy', 3], ['para', 2.5], ['dilo', 1.2], ['stego', 1], ['carno', 1.2], ['allo', .6], ['alamo', .5]],
  [['hypsi', 2], ['raptor', 2], ['pachy', 3], ['para', 4], ['stego', 2], ['dilo', 2], ['trike', 1.5], ['allo', 1.2], ['rex', .8], ['ankylo', .8], ['alamo', .5]],
  [['pachy', 2], ['para', 4], ['stego', 2.5], ['trike', 2.5], ['ankylo', 1.2], ['dilo', 2], ['carno', 1.5], ['raptor', 1.5], ['rex', 1], ['alamo', .6]],
  [['para', 4], ['trike', 3], ['stego', 2.5], ['ankylo', 1.5], ['allo', 1.5], ['carno', 1.5], ['dilo', 1.5], ['pachy', 1.5], ['alamo', 1.2], ['rex', .7]]
];
const HUNTER_CAP = [1, 1, 2, 2, 2, 1], POP = 22, GAIN = [1.15, 1, .85, .75, .65, .6];
G.SPAWN = SPAWN;
/* modules hook in through these two: stat() lets them adjust a number, emit() tells them something happened */
const CX = { npc: null, target: null, source: null }, cx = (k, v) => { CX.npc = CX.target = CX.source = null; CX[k] = v; return CX; };
const stat = (name, v, c) => G.stat ? G.stat(name, v, c) : v, emit = (e, a, b, c, d) => { if (G.emit) G.emit(e, a, b, c, d); };
G.TRAITS = {
  teeth: { name: 'Serrated Teeth', text: 'Every bite cuts 35% deeper.' },
  legs: { name: 'Sprinter’s Legs', text: 'Run faster, and sprint for much longer.' },
  hide: { name: 'Armoured Hide', text: 'Bony studs grow along your back. Take 30% less damage.' },
  plume: { name: 'Display Plumage', text: 'A feathered mane. Your roar returns twice as fast and scares bigger animals.' },
  jaw: { name: 'Bone-Crusher Jaw', text: 'Every meal feeds you 30% more.' },
  regen: { name: 'Fast Healing', text: 'Wounds begin to close almost at once.' },
  blood: { name: 'Bloodlust', text: 'Each kill gives five seconds of free, faster sprinting.' },
  stalk: { name: 'Ambush Stripes', text: 'Broken shadow patterning. Prey notices you much later.' }
};

const S = G.S = { mode: 'boot', stage: 0, g: 0, traits: {}, seen: {}, apex: false, legendDone: -1, pal: null,
  stats: { kills: 0, meals: 0, time: 0, deaths: 0, big: '', bigL: 0 }, spawnT: 0, legendT: 20, legend: null, hit: 0, evoReady: 0, apexReady: 0 };
const mkAnim = () => ({ v: 0, turn: 0, bite: -1, roar: 0, eat: 0, chew: 0, look: 0, fear: 0, limp: 0 });
const P = G.P = { x: 0, y: 0, z: 0, th: Math.PI, v: 0, L: .6, sc: .6, hp: 1, maxHp: 1, run: 4, stam: 1, stamT: 0, bite: -1, biteCD: 0, tgt: null, hit: false,
  roarT: 0, roarCD: 0, roarMax: 9, hurtT: 0, inv: 0, kx: 0, kz: 0, lust: 0, flash: 0, pitch: 0, sprinting: false, swim: 0, dead: 0, stepI: 0, anim: mkAnim(), d: null, sp: null };
const npcs = G.npcs = [];
const inp = G.inp = { x: 0, z: 0, sprint: false };
const reachOf = G.reachOf = (aL, bL) => .5 * aL + .28 * bL;
const rhoOf = n => n.L * n.sp.rk / P.L;
G.rhoOf = rhoOf;
G.massAt = (sp, g) => sp.mass[0] * Math.pow(sp.mass[1] / sp.mass[0], clamp(g, 0, 1));
G.fmtMass = kg => kg >= 1000 ? (kg / 1000).toFixed(kg >= 10000 ? 0 : 1) + ' t' : kg >= 10 ? Math.round(kg) + ' kg' : kg.toFixed(1) + ' kg';

/* ---------- eggs ---------- */
let eggGeo, nestGeo;
const eggMat = new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 30, specular: G.col('#333333') });
function eggGeos() {
  if (eggGeo) return;
  const prof = [[.001, 0], [.3, .08], [.42, .3], [.4, .55], [.28, .8], [.12, .95], [.001, 1]].map(p => new T.Vector2(p[0], p[1]));
  const shell = G.col('#efe6cf'), speck = G.col('#b9a888'), twig = G.col('#6a543a');
  const egg = () => new T.LatheGeometry(prof, 7);
  const ec = (x, y, z) => G.hash(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40)) > .8 ? speck : shell;
  const m = (x, y, z, rz, rx) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, 0, rz || 0)), new T.Vector3(1, 1, 1));
  eggGeo = G.merge([{ g: egg(), c: ec, j: .06 }]);
  const ring = new T.TorusGeometry(.95, .22, 5, 9); ring.rotateX(Math.PI / 2);
  nestGeo = G.merge([{ g: ring, m: m(0, .12, 0), c: twig, j: .3 }, { g: egg(), m: m(-.38, .05, .2, .25), c: ec, j: .06 }, { g: egg(), m: m(.4, .05, .12, -.3), c: ec, j: .06 }, { g: egg(), m: m(.02, .05, -.42, 0, -.3), c: ec, j: .06 }]);
}
G.makeEgg = () => { eggGeos(); return new T.Mesh(eggGeo, eggMat); };

/* ---------- player ---------- */
G.setSpecies = key => {
  if (P.d) { G.scene.remove(P.d.mesh); P.d.mesh.geometry.dispose(); P.d.mat.dispose(); }
  P.sp = SP[key]; P.d = G.makeDino(key, { traits: S.traits, pal: S.pal }); G.scene.add(P.d.mesh);
  sizeUpdate(true); P.sc = P.L; P.d.mesh.scale.setScalar(P.L);
};
function sizeUpdate(heal) {
  const sp = P.sp, ratio = P.maxHp > 0 ? P.hp / P.maxHp : 1;
  P.L = sp.len * (sp.j0 + (1 - sp.j0) * clamp(S.g, 0, 1));
  P.maxHp = 30 * P.L * P.L * stat('maxHp', 1); P.hp = heal ? P.maxHp : ratio * P.maxHp;
  P.run = 5.5 * Math.pow(P.L, .45) * sp.spd * (S.traits.legs ? 1.12 : 1);
}
G.sizeUpdate = sizeUpdate;
G.placePlayer = (x, z) => { P.x = x; P.z = z; P.y = G.groundY(x, z); P.v = 0; P.kx = P.kz = 0; };

function feed(gain, x, y, z, src) {
  if (S.traits.jaw) gain *= 1.3;
  gain = Math.max(0, stat('gain', gain, cx('source', src || null)));
  const m0 = G.massAt(P.sp, S.g);
  S.g = Math.min(1, S.g + gain); sizeUpdate();
  P.hp = Math.min(P.maxHp, P.hp + P.maxHp * .12);
  S.stats.meals++;
  const dm = G.massAt(P.sp, S.g) - m0;
  if (dm > 0) G.ui.float(x, y, z, '+' + G.fmtMass(dm), 'grow');
  A.grow(); emit('eat', gain, src || null);
  if (S.g >= 1) { if (S.stage < 5) { if (!S.evoReady) S.evoReady = .9; } else if (!S.apex && !S.apexReady) S.apexReady = 1.6; }
}

function hurtPlayer(n, dmg) {
  if (P.inv > 0 || S.mode !== 'play') return;
  dmg = Math.min(stat('damageTaken', dmg * .5 * (S.traits.hide ? .7 : 1), cx('source', n)), P.maxHp * .34); if (!(dmg > 0)) return;
  P.hp -= dmg; P.hurtT = S.traits.regen ? 2 : 4.5; P.inv = .8; P.flash = 1;
  const sx = n.x === undefined ? P.x + Math.sin(P.th) : n.x, sz = n.z === undefined ? P.z + Math.cos(P.th) : n.z; // a module may pass a bare { cause } as the source
  const d = Math.hypot(P.x - sx, P.z - sz) || 1; P.kx = (P.x - sx) / d * P.run * 1.7; P.kz = (P.z - sz) / d * P.run * 1.7;
  G.fx.burst('blood', P.x, P.y + P.L * .25, P.z, 8, Math.max(.25, P.L * .2));
  A.bite(n.L || 1, .8); A.hurt(); G.ui.hurt(dmg / P.maxHp); emit('hurt', n, dmg);
  if (P.hp <= 0) { P.hp = 0; P.dead = 1; P.deadT = 0; S.mode = 'dead'; S.stats.deaths++; A.roar(P.L, .5); G.ui.onDeath(n); emit('death', n); }
}
G.respawn = () => {
  S.g = Math.max(0, S.g * .7); P.dead = 0; P.d.mesh.rotation.z = 0; sizeUpdate(true); P.inv = 3.5; P.bite = -1; P.tgt = null; P.roarT = 0; P.stam = 1;
  for (const n of npcs) if (n.tgt === P) calm(n);
  const a = rnd(TAU); let x = P.x, z = P.z;
  for (let i = 0; i < 12; i++) { const r = W.fog * rnd(.5, .8), b = a + i * .9; x = P.x + Math.sin(b) * r; z = P.z + Math.cos(b) * r; if (G.height(x, z, 1) > G.WATER + 1) break; }
  for (let i = npcs.length - 1; i >= 0; i--) removeNpc(npcs[i]);
  G.placePlayer(x, z); emit('respawn');
};

function doRoar() {
  if (P.roarCD > 0 || P.bite >= 0 || S.mode !== 'play') return false;
  P.roarT = 1.15; P.roarCD = P.roarMax = stat('roarCooldown', S.traits.plume ? 4.5 : 9); A.roar(P.L, 1); G.ui.shake(.55);
  const R = stat('roarRadius', (6 * P.L + 5) * (S.traits.plume ? 1.4 : 1)), lim = S.traits.plume ? 1.6 : 1.05; let scared = 0;
  G.fx.burst('dust', P.x, P.y + .06 * P.L, P.z, 16, P.L * .5);
  for (const n of npcs) {
    if (n.dead || n.nest || n.ally || n.sp.temper === 'titan') continue;
    if (Math.hypot(n.x - P.x, n.z - P.z) > R + n.L * .4) continue;
    if (rhoOf(n) < lim) { n.st = 'stun'; n.t = rnd(1.3, 2); n.tgt = null; n.v = 0; scared++; }
    else if (n.tgt === P) { n.st = 'recover'; n.t = 1; n.bt = 1; }
  }
  emit('roar', R, scared);
  return true;
}
G.doRoar = doRoar;

function chomp(n) {
  n.meat--; const hy = n.y + (n.nest ? .3 * n.L : .12 * n.L);
  feed(n.gain / n.meat0, n.x, hy + .3 * P.L, n.z, n);
  G.fx.burst(n.nest ? 'shell' : 'chunk', n.x, hy, n.z, 7, Math.max(.2, P.L * .16));
  A.crunch(P.L); G.ui.shake(.08);
  if (n.meat <= 0) n.sink = .001;
}

function playerUpdate(dt) {
  const sp = P.sp, a = P.anim;
  P.biteCD -= dt; P.roarCD -= dt; P.inv -= dt; P.hurtT -= dt; P.lust -= dt; P.flash = Math.max(0, P.flash - dt * 4);
  if (P.roarT > 0) P.roarT -= dt;
  if (P.hurtT <= 0 && P.hp < P.maxHp) P.hp = Math.min(P.maxHp, P.hp + P.maxHp * stat('regen', S.traits.regen ? .11 : .045) * dt);
  // stamina
  const mag = Math.min(1, Math.hypot(inp.x, inp.z));
  const wantSprint = inp.sprint && mag > .2 && (P.stam > .02 || P.lust > 0);
  if (wantSprint && !P.sprinting && P.stam < .12 && P.lust <= 0) P.sprinting = false; else P.sprinting = wantSprint;
  if (P.sprinting) { if (P.lust <= 0) P.stam = Math.max(0, P.stam - dt * stat('staminaDrain', S.traits.legs ? .13 : .22)); P.stamT = .5; }
  else { P.stamT -= dt; if (P.stamT <= 0) P.stam = Math.min(1, P.stam + dt * stat('staminaRegen', .32)); }
  // steering
  const depth = G.WATER - G.groundY(P.x, P.z); P.swim = depth > .3 * P.L ? 1 : 0;
  let speed = stat('speed', P.run * (P.sprinting ? 1.45 : 1) * (P.lust > 0 ? 1.15 : 1) * (P.swim ? .6 : depth > 0 ? .85 : 1));
  if (P.roarT > .5) speed *= .25;
  let wv = 0, turn = 0;
  if (mag > .12) {
    const want = Math.atan2(inp.x, inp.z), d = angDiff(want, P.th), tr = 10 / Math.pow(P.L, .35) + 1.5;
    turn = clamp(d, -tr * dt, tr * dt); P.th += turn;
    wv = speed * Math.min(1, mag * 1.15) * (Math.abs(d) > 2 ? .25 : Math.abs(d) > 1 ? .65 : 1);
  }
  const eatingNow = P.bite >= 0 && P.tgt && (P.tgt.dead || P.tgt.nest);
  if (eatingNow && mag < .5) wv *= .2;
  P.v += (wv - P.v) * Math.min(1, dt * (wv > P.v ? 5 : 8));
  P.kx *= Math.max(0, 1 - dt * 7); P.kz *= Math.max(0, 1 - dt * 7);
  P.x += (Math.sin(P.th) * P.v + P.kx) * dt; P.z += (Math.cos(P.th) * P.v + P.kz) * dt;

  // look for something to bite, or something dead to eat
  let look = 0;
  if (P.bite < 0 && P.biteCD <= 0 && P.roarT <= 0) {
    let best = null, bs = 1e9, food = null, fd = 1e9;
    for (const n of npcs) {
      if (n.swallow || n.sink || n.sc < .7 || n.ally) continue;
      const d = Math.hypot(n.x - P.x, n.z - P.z), reach = reachOf(P.L, n.L);
      if (n.dead || n.nest) { if (n.meat > 0 && d < reach * 1.2 + .2 * P.L && d < fd) { food = n; fd = d; } continue; }
      if (!(n.biteable === undefined ? rhoOf(n) <= 1.7 : n.biteable) || d > reach + .6 * P.L) continue;
      const ang = Math.abs(angDiff(Math.atan2(n.x - P.x, n.z - P.z), P.th));
      if (ang > 1.35 && d > reach * .7) continue;
      const sc = d + ang * P.L * .4; if (sc < bs) { bs = sc; best = n; }
    }
    const t = best || food;
    if (t) { P.bite = 0; P.tgt = t; P.hit = false; P.biteCD = best ? .56 : .5; }
  }
  if (P.bite >= 0) {
    P.bite += dt / .4; const n = P.tgt;
    if (n && n.alive && !P.hit) {
      const dx = n.x - P.x, dz = n.z - P.z, d = Math.hypot(dx, dz) || .001, reach = reachOf(P.L, n.L), food = n.dead || n.nest;
      const dd = angDiff(Math.atan2(dx, dz), P.th); P.th += clamp(dd, -14 * dt, 14 * dt);
      if (!food && d > reach * .8) { const st = Math.min(d - reach * .75, P.run * 1.7 * dt); P.x += dx / d * st; P.z += dz / d * st; }
      if (P.bite >= .45) {
        P.hit = true;
        if (d < reach * 1.35) {
          if (food) { if (n.meat > 0) chomp(n); }
          else { A.bite(P.L, 1); G.ui.shake(.16); const dmg = stat('biteDamage', 5 * P.L * P.L * sp.feroc * 1.6 * (S.traits.teeth ? 1.35 : 1), cx('target', n)); emit('bite', n, dmg); damageNpc(n, dmg, P); }
        } else A.bite(P.L, .4);
      }
    }
    if (P.bite >= 1) { P.bite = -1; P.tgt = null; }
  }
  // bodies, trees
  for (const n of npcs) {
    if (n.dead || n.nest || n.sc < 1) continue;
    const dx = P.x - n.x, dz = P.z - n.z, d = Math.hypot(dx, dz) || .001, min = .2 * P.L + .2 * n.L;
    if (d < min) { const k = (min - d) / d, w = n.L > P.L * 1.3 ? 1 : .5; P.x += dx * k * w; P.z += dz * k * w; if (w < 1) { n.x -= dx * k * .5; n.z -= dz * k * .5; } }
    if (!look && d < 5 * P.L) { const an = angDiff(Math.atan2(-dx, -dz), P.th); if (Math.abs(an) < 1.2) look = an; }
  }
  const tks = G.trunks, pr = .13 * P.L;
  for (let i = 0; i < tks.length; i++) {
    const tr = tks[i], dx = P.x - tr.x, dz = P.z - tr.z, min = tr.r + pr;
    if (dx > min || dx < -min || dz > min || dz < -min) continue;
    const d = Math.hypot(dx, dz) || .001; if (d >= min || G.isFelled(tr)) continue;
    if (P.L > 5.5 && P.v > P.run * .5 && G.fellTree(tr, Math.sin(P.th), Math.cos(P.th))) {
      G.fx.burst('leaf', tr.x, tr.y + 11 * tr.s, tr.z, 22, 2.4 * tr.s); A.crack(); A.thud(8, .5); G.ui.shake(.3); P.v *= .8; emit('treefall', tr);
    } else { P.x = tr.x + dx / d * min; P.z = tr.z + dz / d * min; }
  }
  // ground
  const gy = G.groundY(P.x, P.z); P.y = Math.max(gy, G.WATER - .3 * P.L);
  const e = .3 * P.L, sl = (G.groundY(P.x + Math.sin(P.th) * e, P.z + Math.cos(P.th) * e) - G.groundY(P.x - Math.sin(P.th) * e, P.z - Math.cos(P.th) * e)) / (2 * e);
  P.pitch += ((P.swim ? 0 : -Math.atan(sl) * .8) - P.pitch) * Math.min(1, dt * 6);
  P.sc += (P.L - P.sc) * Math.min(1, dt * 3);
  // footfalls
  const stepI = Math.floor(P.d.st.ph / Math.PI);
  if (stepI !== P.stepI) { P.stepI = stepI;
    if (P.v > P.run * .2) { emit('step', P, P.x, P.z, P.L);
      if (depth > 0) { G.fx.burst('splash', P.x, G.WATER + .05, P.z, 5, Math.max(.3, P.L * .2)); A.splash(clamp(P.L / 6, .2, 1)); }
      else { A.step(Math.max(P.L, 1.6), P.sprinting ? .75 : .5); if (P.L > 2.5 || P.sprinting) G.fx.burst('dust', P.x, P.y + .03 * P.L, P.z, P.L > 6 ? 4 : 2, P.L * .16); if (P.L > 7) G.ui.shake(.05); }
    } }
  a.v = P.v / P.L; a.turn = turn / Math.max(dt, .001); a.bite = P.bite; a.roar = P.roarT > 0 ? Math.min(1, P.roarT * 3) * Math.min(1, (1.15 - P.roarT) * 8) : 0;
  a.eat = eatingNow ? 1 : 0; a.chew = 1; a.look = P.bite >= 0 ? 0 : look; a.limp = 0;
}
G.playerPose = dt => {
  const m = P.d.mesh; m.position.set(P.x, P.y, P.z); m.rotation.y = P.th; m.rotation.x = P.pitch; m.scale.setScalar(P.sc);
  const f = P.flash, gl = P.glow || 0, blink = P.inv > 0 && S.mode === 'play' && P.flash <= 0 ? .035 + .035 * Math.sin(S.stats.time * 20) : 0;
  P.d.mat.emissive.setRGB(f * .7 + gl + blink, f * .12 + gl * .72 + blink, f * .1 + gl * .3 + blink);
  P.d.update(dt, P.anim);
};

/* ---------- other animals ---------- */
function mkNpc(key, x, z, o) {
  o = o || {};
  const sp = SP[key], L = sp.len * (o.size || rnd(.72, 1)), d = G.makeDino(key, { legend: o.legend, pal: o.pal });
  const n = { key, sp, L, d, x, z, y: G.groundY(x, z), th: rnd(TAU), v: 0, st: 'idle', t: rnd(.5, 4), cd: rnd(2, 7), ag: 0, tx: x, tz: z, bt: 1, flash: 0, tgt: null, from: null,
    leader: o.leader || null, ox: 0, oz: 0, legend: !!o.legend, dead: 0, meat: 0, sc: o.pop ? .01 : 1, alive: true, near: 0, tire: 0, jink: 0, jt: 0, graze: false, pitch: 0, stepI: 0, anim: mkAnim() };
  n.hp = n.maxHp = 12 * L * L * sp.tough * (o.legend ? 1.8 : 1) * (o.hp || 1);
  n.dmgMul = o.dmg || 1; n.gainMul = o.gain || 1; n.brain = o.brain || null; n.ally = !!o.ally; n.extra = !!o.extra || !!o.ally; n.keep = !!o.keep; n.biteable = o.biteable; n.name = o.name || ''; n.data = o.data || null; n.yOff = 0; n.cmd = { v: 0, th: 0, turn: 3 };
  n.run = 5.5 * Math.pow(L, .45) * sp.spd * (o.legend ? 1.1 : 1);
  if (n.leader) { const a = rnd(TAU), r = L * rnd(1.2, 2.6); n.ox = Math.sin(a) * r; n.oz = Math.cos(a) * r; }
  d.mesh.scale.setScalar(L * n.sc); d.mesh.position.set(x, n.y, z); d.mesh.rotation.y = n.th;
  G.scene.add(d.mesh); npcs.push(n); emit('spawn', n); return n;
}
G.spawn = mkNpc;
function mkNest(x, z, L) {
  eggGeos();
  const mesh = new T.Mesh(nestGeo, eggMat); mesh.scale.setScalar(L); mesh.rotation.y = rnd(TAU);
  const n = { nest: true, key: 'nest', sp: { rk: 1, name: 'Nest', hh: .3, temper: 'none' }, L, x, z, y: G.groundY(x, z), meat: 3, meat0: 3, gain: .2, dead: 0, sc: 1, alive: true, d: { mesh } };
  mesh.position.set(x, n.y, z); G.scene.add(mesh); npcs.push(n); return n;
}
function removeNpc(n) {
  const i = npcs.indexOf(n); if (i >= 0) npcs.splice(i, 1);
  n.alive = false; G.scene.remove(n.d.mesh); emit('despawn', n);
  if (!n.nest) { n.d.mesh.geometry.dispose(); n.d.mat.dispose(); }
  if (S.legend === n) { S.legend = null; if (!n.dead) S.legendT = 15; }
}
G.removeNpc = removeNpc;
G.clearNpcs = () => { for (let i = npcs.length - 1; i >= 0; i--) removeNpc(npcs[i]); S.legend = null; };

function setFlee(n, from, t) { n.st = 'flee'; n.from = from; n.t = t; n.tgt = null; n.jt = 0; n.tire = 0; const fl = from === P ? P.L : from.L; n.safe = (4 * fl + 2 * n.L + 4) * 2.2; }
function setAggro(n, tgt, t) { n.st = 'aggro'; n.tgt = tgt; n.ag = t; n.near = 0; if (tgt === P && Math.hypot(n.x - P.x, n.z - P.z) < W.fog * .6) A.roar(n.L, .45, n.sp.diet); }
function calm(n) {
  const wasP = n.tgt === P; n.tgt = null; n.cd = rnd(9, 14); n.st = 'walk'; n.t = rnd(4, 7);
  const a = wasP ? Math.atan2(n.x - P.x, n.z - P.z) + rnd(-.6, .6) : rnd(TAU), r = n.L * rnd(5, 9); n.tx = n.x + Math.sin(a) * r; n.tz = n.z + Math.cos(a) * r;
}
G.ai = { flee: setFlee, aggro: setAggro, calm };
const huntersOn = G.huntersOn = () => { let c = 0; for (const n of npcs) if (n.tgt === P && !n.dead && n.sp.temper === 'hunt' && rhoOf(n) > 1.25) c++; return c; };
function findPrey(n) {
  let best = null, bd = 7 * n.L + 10;
  for (const m of npcs) {
    if (m === n || m.dead || m.nest || m.legend || m.sc < 1) continue;
    const r = m.L * m.sp.rk / n.L; if (r < .15 || r > 1.1 || (m.sp.diet !== 'h' && r > .6)) continue;
    const d = Math.hypot(m.x - n.x, m.z - n.z); if (d < bd) { bd = d; best = m; }
  }
  return best;
}

function damageNpc(n, dmg, by) {
  if (n.dead) return;
  n.hp -= dmg; n.flash = 1; emit('damage', n, dmg, by);
  G.fx.burst('blood', n.x, n.y + n.L * n.sp.hh, n.z, 6 + Math.min(10, n.L * 2 | 0), Math.max(.22, n.L * .2));
  if (n.hp <= 0) return kill(n, by);
  if (by !== P && !(by && by.alive)) return; // hurt by the world (a module's lightning, a rockfall): nobody to flee from or fight
  const fleer = n.sp.temper === 'flee' || (n.sp.temper === 'hunt' && (by === P ? rhoOf(n) : n.L / by.L) < .8);
  if (fleer) { if (n.st !== 'stun') setFlee(n, by, 7); n.tire = by === P ? 3.2 : 0; }
  else if (n.st === 'wind' || n.st === 'lunge' || n.st === 'recover') n.ag = Math.max(n.ag, 6);
  else setAggro(n, by, 9);
  if (by === P) for (const m of npcs) if (m !== n && !m.dead && m.key === n.key && (m.st === 'idle' || m.st === 'walk') && m.sp.temper !== 'defend' && Math.hypot(m.x - n.x, m.z - n.z) < 6 * n.L && rhoOf(m) < 1.25) setFlee(m, P, 6);
}
function kill(n, by) {
  const rho = rhoOf(n);
  n.dead = 1; n.st = 'dead'; n.dt = 0; n.side = Math.random() < .5 ? 1 : -1; n.v = 0; n.tgt = null; n.hp = 0;
  n.meat = n.meat0 = clamp(Math.round(rho * 3), 1, 5);
  n.gain = Math.min(.4, clamp(.24 * Math.pow(rho, 1.3), .03, .17) * GAIN[S.stage] * (n.legend ? 2.2 : 1) * (n.gainMul || 1));
  if (n.L > 3) A.thud(n.L, clamp(1.2 - Math.hypot(n.x - P.x, n.z - P.z) / (W.fog * .6), 0, 1));
  if (by === P) {
    S.stats.kills++; if (n.L > S.stats.bigL) { S.stats.bigL = n.L; S.stats.big = n.sp.name; }
    if (S.traits.blood) P.lust = 5;
    S.hit = rho > .5 ? .07 : .03; G.ui.shake(.12 + Math.min(.4, rho * .25)); G.ui.buzz(rho > .5 ? 30 : 12);
    if (n.legend) { G.ui.toast('Legendary kill', n.sp.name + ' · a feast'); G.fx.burst('glow', n.x, n.y + n.L * .3, n.z, 30, n.L * .4); }
    else if (!S.seen[n.key]) { S.seen[n.key] = 1; G.ui.toast(n.sp.name, '“' + n.sp.mean + '”'); }
    if (rho < .5) { n.swallow = .001; n.meat = 0; A.gulp(); feed(n.gain, n.x, n.y + n.L * .5 + P.L * .3, n.z, n); if (rho < .25) A.squeak(); }
  } else if (by && by.alive) { by.st = 'feed'; by.t = rnd(7, 11); by.tgt = n; }
  for (const m of npcs) if (m.tgt === n && m !== by) calm(m);
  emit('kill', n, by, rho);
}

function deadUpdate(n, dt) {
  n.dt += dt; const m = n.d.mesh, a = n.anim;
  if (n.swallow) { n.swallow += dt; const k = Math.min(1, n.swallow / .14); m.scale.setScalar(n.L * (1 - k * .9)); m.position.lerp(P.d.mesh.position, k * .6); if (k >= 1) removeNpc(n); return; }
  if (n.sink) { n.sink += dt; m.scale.setScalar(n.L * Math.max(.01, 1 - n.sink / .5)); if (n.sink > .5) removeNpc(n); return; }
  if (n.dt < 1.2) { const k = Math.min(1, n.dt / .5), e = 1 - (1 - k) * (1 - k); m.rotation.z = n.side * 1.42 * e; m.position.y = n.y + n.L * n.sp.bw * 1.1 * e; a.v = 0; a.bite = -1; a.roar = 0; a.eat = 0; a.fear = 0; a.limp = e; n.d.update(dt, a);
    if (n.dt - dt < .45 && n.dt >= .45) G.fx.burst('dust', n.x, n.y + .05 * n.L, n.z, 8, n.L * .3); }
  n.flash = Math.max(0, n.flash - dt * 4); n.d.mat.emissive.setRGB(n.flash * .7, n.flash * .12, n.flash * .1);
  if (n.dt > 55 || (n.meat <= 0 && !n.sink)) n.sink = .001;
}

function npcUpdate(n, dt, live) {
  if (n.nest) { if (n.sink) { n.sink += dt; n.d.mesh.scale.setScalar(n.L * Math.max(.01, 1 - n.sink / .4)); if (n.sink > .4) removeNpc(n); } return; }
  if (n.sc < 1) { n.sc = Math.min(1, n.sc + dt * 3); n.d.mesh.scale.setScalar(n.L * n.sc); }
  if (n.dead) return deadUpdate(n, dt);
  const sp = n.sp, a = n.anim, dx = P.x - n.x, dz = P.z - n.z, dist = Math.hypot(dx, dz) || .001, rho = rhoOf(n);
  n.t -= dt; n.cd -= dt; n.flash = Math.max(0, n.flash - dt * 4);
  let wv = 0, wth = n.th, tr = 3.2 / Math.pow(n.L, .3) + 1.2;
  a.bite = -1; a.eat = 0; a.roar = 0; a.fear = 0; a.chew = 0; a.look = 0;
  let own = false; // a module-supplied brain may drive this animal instead of the built-in behaviour
  if (n.brain) { const c = n.cmd; c.v = 0; c.th = n.th; c.turn = tr; try { own = n.brain(n, dt, c, live) === true; } catch (e) { console.error('[brain ' + n.key + ']', e); n.brain = null; } if (own) { wv = c.v; wth = c.th; tr = c.turn; } }
  if (!own) switch (n.st) {
    case 'idle': case 'walk': {
      if (live && !n.ally) {
        const prey = rho <= 1.7 && (sp.temper === 'flee' || (sp.temper === 'hunt' && rho < .8));
        if (prey && dist < stat('alertRadius', (3 * P.L + 1.5 * n.L + 2) * (P.sprinting ? 1.3 : 1) * (S.traits.stalk ? .6 : 1), cx('npc', n))) { setFlee(n, P, rnd(5, 8)); if (n.L < 1) A.squeak(); break; }
        if (sp.temper === 'hunt' && rho >= .8) {
          if (rho > 1.25) { if (n.cd <= 0 && P.inv <= 0 && dist < stat('detectRadius', Math.max(7 * n.L, 12), cx('npc', n)) && huntersOn() < stat('hunterCap', HUNTER_CAP[S.stage])) { setAggro(n, P, 9); break; } }
          else if (dist < 1.5 * n.L + P.L && n.cd <= 0) { setAggro(n, P, 8); break; }
        }
        if (sp.temper === 'defend' && rho <= 2.4 && dist < .85 * n.L + .6 * P.L) { n.near += dt; if (n.near > 1.1) { setAggro(n, P, 6); break; } } else n.near = Math.max(0, n.near - dt);
        if (dist < 5 * n.L + 3 * P.L && rho <= 2.4) a.look = clamp(angDiff(Math.atan2(dx, dz), n.th), -.7, .7);
      }
      if (sp.temper === 'hunt' && n.cd <= 0 && n.st === 'idle' && !n.legend) { n.cd = rnd(3, 6); const m = findPrey(n); if (m) { setAggro(n, m, 10); if (m.sp.temper !== 'defend' && m.sp.temper !== 'titan') setFlee(m, n, 8); break; } }
      if (n.st === 'idle') {
        a.eat = n.graze ? 1 : 0; a.chew = 1;
        if (n.t <= 0 || (n.leader && n.leader.alive && !n.leader.dead && Math.hypot(n.leader.x + n.ox - n.x, n.leader.z + n.oz - n.z) > n.L * 3)) {
          n.st = 'walk'; n.t = rnd(4, 9);
          for (let i = 0; i < 4; i++) { const an = rnd(TAU), r = n.L * rnd(3, 9) + 2; n.tx = n.x + Math.sin(an) * r; n.tz = n.z + Math.cos(an) * r; if (G.groundY(n.tx, n.tz) > G.WATER + .2) break; }
        }
      } else {
        let tx = n.tx, tz = n.tz; const led = n.leader && n.leader.alive && !n.leader.dead;
        if (led) { tx = n.leader.x + n.ox; tz = n.leader.z + n.oz; }
        const ddx = tx - n.x, ddz = tz - n.z, dd = Math.hypot(ddx, ddz);
        if (dd < n.L * .6 + .3 || n.t <= 0) { n.st = 'idle'; n.t = rnd(2, 6); n.graze = sp.diet === 'h' && Math.random() < .7; }
        else { wth = Math.atan2(ddx, ddz); wv = n.run * (sp.temper === 'titan' ? .55 : .28) * (led && dd > n.L * 3 ? 1.9 : 1); }
      }
    } break;
    case 'flee': {
      const f = n.from, gone = f !== P && (!f.alive || f.dead), d = gone ? 1e9 : Math.hypot(n.x - f.x, n.z - f.z);
      if (n.t <= 0 || d > n.safe || gone || (f === P && !live)) { n.st = 'idle'; n.t = rnd(1, 3); n.cd = Math.max(n.cd, 5); break; }
      n.jt -= dt; if (n.jt <= 0) { n.jt = rnd(.5, 1.3); n.jink = rnd(-.7, .7); }
      wth = Math.atan2(n.x - f.x, n.z - f.z) + n.jink; n.tire += dt;
      const tired = n.tire > 4.2; let v = n.run * sp.flee * (tired ? .78 : 1);
      if (f === P) v = Math.min(v, P.run * (tired ? .84 : 1.08));
      // do not run into deep water
      const ax = n.x + Math.sin(wth) * n.L * 2.5, az = n.z + Math.cos(wth) * n.L * 2.5; if (G.groundY(ax, az) < G.WATER - .3 * n.L) wth += n.jink > 0 ? 1.1 : -1.1;
      wv = v; tr *= 1.7;
    } break;
    case 'stun': { a.fear = 1; if (n.t <= 0) { if (rho < 1.25 || sp.temper !== 'hunt') setFlee(n, P, 5); else { n.st = 'idle'; n.t = 1; n.cd = 6; } } } break;
    case 'aggro': {
      const t = n.tgt, isP = t === P; n.ag -= dt;
      if (!t || (isP ? !live : (!t.alive || t.dead)) || n.ag <= 0) { calm(n); break; }
      const d = Math.hypot(t.x - n.x, t.z - n.z), reach = reachOf(n.L, t.L);
      wth = Math.atan2(t.x - n.x, t.z - n.z);
      if (d > (isP ? Math.max(11 * n.L, 30) : 14 * n.L)) { calm(n); break; }
      if (d < reach * 1.05 && Math.abs(angDiff(wth, n.th)) < .7) { n.st = 'wind'; n.t = sp.wind * (isP ? 1 : .6); break; }
      let v = n.run * sp.chase;
      if (isP) v = Math.min(v, P.run * (sp.temper === 'hunt' ? 1.1 : .8));
      if (sp.temper === 'titan') v = n.run * .5;
      wv = d < reach * .8 ? 0 : v; tr *= 1.6;
    } break;
    case 'wind': {
      const t = n.tgt; n.ag -= dt; if (!t || (t !== P && (!t.alive || t.dead)) || (t === P && !live)) { calm(n); break; }
      wth = Math.atan2(t.x - n.x, t.z - n.z); tr *= 1.3; a.roar = .6;
      if (n.t <= 0) { n.st = 'lunge'; n.t = .2; n.bt = 0; }
    } break;
    case 'lunge': {
      n.bt += dt / .42; a.bite = n.bt; wv = n.run * 1.5; n.v = wv; tr = 0;
      if (n.t <= 0) {
        const t = n.tgt;
        if (t && (t === P || (t.alive && !t.dead))) {
          const d = Math.hypot(t.x - n.x, t.z - n.z), an = Math.abs(angDiff(Math.atan2(t.x - n.x, t.z - n.z), n.th));
          if (d < reachOf(n.L, t.L) * 1.2 && an < 1) { const dmg = 5 * n.L * n.L * sp.feroc * n.dmgMul; if (t === P) hurtPlayer(n, dmg); else { damageNpc(t, dmg, n); } }
        }
        if (n.st === 'lunge') { n.st = 'recover'; n.t = .8; }
      }
    } break;
    case 'recover': { n.bt += dt / .42; a.bite = n.bt < 1 ? n.bt : -1; n.ag -= dt; if (n.t <= 0) { if (n.tgt) n.st = 'aggro'; else calm(n); } } break;
    case 'feed': {
      const c = n.tgt; a.eat = 1; a.chew = 1;
      if (!c || !c.alive || n.t <= 0) { if (c && c.alive) c.meat = Math.max(1, c.meat - 2); n.tgt = null; n.st = 'idle'; n.t = rnd(1, 3); n.cd = 14; break; }
      const d = Math.hypot(c.x - n.x, c.z - n.z); wth = Math.atan2(c.x - n.x, c.z - n.z);
      if (d > reachOf(n.L, c.L)) { wv = n.run * .35; a.eat = 0; }
      if (live && rho > 1.25 && dist < 2.2 * n.L && P.inv <= 0) { n.tgt = null; setAggro(n, P, 7); }
    } break;
  }
  if (wv > 0) wv = stat('npcSpeed', wv, cx('npc', n));
  const turn = clamp(angDiff(wth, n.th), -tr * dt, tr * dt); n.th += turn;
  n.v += (wv - n.v) * Math.min(1, dt * 4);
  n.x += Math.sin(n.th) * n.v * dt; n.z += Math.cos(n.th) * n.v * dt;
  const gy = G.groundY(n.x, n.z); n.y = Math.max(gy, G.WATER - .3 * n.L) + n.yOff;
  a.v = n.v / n.L; a.turn = turn / Math.max(dt, .001);
  const m = n.d.mesh; m.position.set(n.x, n.y, n.z); m.rotation.y = n.th;
  if (n.L > 1.5) { const e = .3 * n.L, s = Math.sin(n.th), c = Math.cos(n.th), sl = (G.groundY(n.x + s * e, n.z + c * e) - G.groundY(n.x - s * e, n.z - c * e)) / (2 * e); n.pitch += ((n.y > gy ? 0 : -Math.atan(sl) * .8) - n.pitch) * Math.min(1, dt * 5); m.rotation.x = n.pitch; }
  n.d.mat.emissive.setRGB(n.flash * .7 + (n.legend ? .12 : 0), n.flash * .12 + (n.legend ? .09 : 0), n.flash * .1);
  n.d.update(dt, a);
  if (n.L > 5 && n.v > 1) { const si = Math.floor(n.d.st.ph / Math.PI); if (si !== n.stepI) { n.stepI = si; emit('step', n, n.x, n.z, n.L); const vol = clamp(1 - dist / (W.fog * .45), 0, 1); if (vol > .05) { A.step(n.L, vol * .6); if (n.L > 15 && vol > .4) G.ui.shake(vol * .12); } } }
}

/* ---------- populating the valley ---------- */
function pickKey(test) {
  const tab = SPAWN[S.stage]; let tot = 0; for (const e of tab) if (test(SP[e[0]])) tot += e[1];
  if (tot <= 0) return null; let r = Math.random() * tot;
  for (const e of tab) if (test(SP[e[0]])) { r -= e[1]; if (r <= 0) return e[0]; }
  return null;
}
function spawnGroup(key, x, z, o) {
  const sp = SP[key], cnt = sp.herd[0] + Math.floor(Math.random() * (sp.herd[1] - sp.herd[0] + 1));
  const lead = mkNpc(key, x, z, o);
  for (let i = 1; i < cnt; i++) { const a = rnd(TAU), r = sp.len * rnd(1, 2.5); mkNpc(key, x + Math.sin(a) * r, z + Math.cos(a) * r, { leader: lead, pop: o && o.pop, size: rnd(.55, .95) }); }
  return lead;
}
function spawnAt(key, rMin, rMax, o) {
  for (let i = 0; i < 6; i++) {
    const ahead = Math.random() < .65 && P.v > 1, a = ahead ? P.th + rnd(-1.6, 1.6) : rnd(TAU), r = W.fog * rnd(rMin, rMax), x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
    if (G.height(x, z, 1) < G.WATER + .6) continue;
    return key === 'nest' ? mkNest(x, z, [.55, 1, 2][S.stage] || 2) : spawnGroup(key, x, z, o);
  }
  return null;
}
const isHunter = sp => sp.temper === 'hunt' && sp.len * .86 * sp.rk / P.L > 1.25;
const isFood = sp => sp.len * .86 * sp.rk / P.L <= 1.5 && !(sp.temper === 'hunt' && sp.len * .86 / P.L >= .8);
function spawnTick(dt, initial) {
  S.spawnT -= dt; if (S.spawnT > 0 && !initial) return; S.spawnT = .4;
  let live = 0, hunters = 0, food = 0, nests = 0; const far = W.fog * 1.45;
  for (let i = npcs.length - 1; i >= 0; i--) {
    const n = npcs[i], d = Math.hypot(n.x - P.x, n.z - P.z);
    if (d > (n.legend ? far * 1.8 : far) && n.tgt !== P && !n.keep) { removeNpc(n); continue; }
    if (n.nest) { nests++; continue; } if (n.dead || n.extra) continue;
    live++; if (isHunter(n.sp)) hunters++; if (rhoOf(n) <= 1.5 && d < W.fog && !(n.sp.temper === 'hunt' && rhoOf(n) >= .8)) food++;
  }
  const r0 = initial ? .22 : .95, r1 = initial ? .95 : 1.12;
  if (food < 7) { const k = pickKey(isFood); if (k) { const small = SP[k].len / P.L < .6; spawnAt(k, small && !initial ? .32 : r0, small && !initial ? .8 : r1, { pop: small && !initial }); return; } }
  if (live < stat('pop', POP)) {
    const k = pickKey(sp => hunters < stat('hunterCap', HUNTER_CAP[S.stage]) + 1 || !isHunter(sp));
    if (k) { const hunter = isHunter(SP[k]); spawnAt(k, initial && hunter ? .7 : r0, r1, {}); }
  }
  if (S.stage <= 2 && nests < 2 && Math.random() < (initial ? .5 : .15)) spawnAt('nest', initial ? .3 : .9, 1.05);
  // one legendary animal per stage
  if (!initial && !S.legend && S.legendDone < S.stage) {
    S.legendT -= .4;
    if (S.legendT <= 0) {
      const k = pickKey(sp => sp.diet === 'h' && sp.temper !== 'titan' && sp.len * sp.rk / P.L > .45 && sp.len * sp.rk / P.L < 1.5) || pickKey(sp => sp.diet === 'h' && sp.temper !== 'titan');
      if (k) { for (let i = 0; i < 6 && !S.legend; i++) { const a = rnd(TAU), r = W.fog * rnd(.85, 1), x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r; if (G.height(x, z, 1) > G.WATER + .6) S.legend = mkNpc(k, x, z, { legend: true, size: 1 }); }
        if (S.legend) G.ui.toast('A legendary ' + SP[k].name, 'Pale as bone. Worth a feast.'); }
      S.legendT = 20;
    }
  }
}
G.spawnGroup = spawnGroup; G.spawnAt = spawnAt; G.spawnNest = mkNest; G.damageNpc = damageNpc; G.hurtPlayer = hurtPlayer; G.feed = feed; G.killNpc = kill;
G.populate = () => { for (let i = 0; i < 40; i++) spawnTick(0, true); };

/* ---------- one step of the world ---------- */
G.simUpdate = dt => {
  S.stats.time += dt;
  if (S.hit > 0) { S.hit -= dt; dt *= .08; }
  playerUpdate(dt);
  for (let i = npcs.length - 1; i >= 0; i--) npcUpdate(npcs[i], dt, true);
  // keep herds from stacking
  for (let i = 0; i < npcs.length; i++) { const a = npcs[i]; if (a.dead || a.nest) continue;
    for (let j = i + 1; j < npcs.length; j++) { const b = npcs[j]; if (b.dead || b.nest) continue;
      const dx = b.x - a.x, dz = b.z - a.z, min = .2 * (a.L + b.L); if (dx > min || dx < -min || dz > min || dz < -min) continue;
      const d = Math.hypot(dx, dz) || .001; if (d < min) { const k = (min - d) / d * .5, wa = b.L / (a.L + b.L), wb = 1 - wa; a.x -= dx * k * wa; a.z -= dz * k * wa; b.x += dx * k * wb; b.z += dz * k * wb; } } }
  spawnTick(dt);
  if (S.legend && S.legend.dead) { S.legendDone = S.stage; S.legend = null; }
  if (S.evoReady > 0) { S.evoReady -= dt; if (S.evoReady <= 0 && P.bite < 0) { S.evoReady = 0; G.ui.onEvolve(); } else if (S.evoReady <= 0) S.evoReady = .05; }
  if (S.apexReady > 0) { S.apexReady -= dt; if (S.apexReady <= 0) { S.apexReady = 0; S.apex = true; G.ui.onApex(); } }
  // how hunted are you
  let dz = 0; for (const n of npcs) if (n.tgt === P && !n.dead) dz = Math.max(dz, rhoOf(n) > 1.25 ? 1 : .5);
  S.danger = dz; emit('sim', dt);
};
/* animals keep breathing during cutscenes */
G.idleUpdate = dt => { for (let i = npcs.length - 1; i >= 0; i--) { const n = npcs[i]; if (n.nest) continue; if (n.dead) deadUpdate(n, dt); else { n.anim.v *= .9; n.anim.bite = -1; n.d.update(dt, n.anim); } } };
G.evolveNow = () => { S.stage = Math.min(5, S.stage + 1); S.g = 0; S.legendT = 20; G.setSpecies(STAGES[S.stage]); emit('evolve', S.stage, P.sp); };
G.shadows = () => {
  G.shadowBegin();
  if (P.d && P.d.mesh.visible) G.shadowAdd(P.x + Math.sin(P.th) * .05 * P.sc, P.z + Math.cos(P.th) * .05 * P.sc, P.sc * .42, P.sc * .95, P.th);
  for (const n of npcs) { if (n.nest) { G.shadowAdd(n.x, n.z, n.L * 2.6, n.L * 2.6, 0); continue; } if (n.sink || n.swallow) continue; const s = n.L * n.sc; G.shadowAdd(n.x, n.z, s * (n.dead ? .6 : .42) * (n.sp.bw > .09 ? 1.4 : 1), s * .95, n.th); }
  emit('shadows');
  G.shadowEnd();
};
})();
