'use strict';
/* Tyrant Lizard · migrations — every few minutes a great herd crosses the valley: a column of hadrosaurs, or
   sauropods with their calves, under a rolling haze of dust. Stragglers and calves are easy meat at the edges;
   charge, roar at or bite the column and it stampedes (telegraphed, fast, never lethal, escaped by stepping aside). */
G.mod('migrations', m => {
  const T = THREE, { clamp, rnd, TAU } = G, P = G.P, S = G.S, W = G.world;
  const run = m.run({ next: 40, n: 0, eaten: 0 });
  const prof = m.profile({ seen: 0, hadro: 0, sauro: 0, stampedes: 0, kills: 0, best: 0, hinted: 0 });

  const MAXH = 20, NPC_CAP = 52, HADRO_W = [1, 1, .7, .5, .4, .3];
  const KIND = {
    hadro: { key: 'para', L: 9, rk: .9, vm: 2.6, honkL: 9, calfPal: { base: '#7fb0a4', back: '#4f8a86' } },
    sauro: { key: 'alamo', L: 26, rk: .55, vm: 2.0, honkL: 20, calfPal: { base: '#a39a85', back: '#7a7463' } }
  };
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let reduce = !!(mq && mq.matches);

  /* ---------------- migration state (one at a time, nothing allocated per frame) ---------------- */
  const M = {
    phase: 'idle', id: 0, kind: 'hadro', dbg: false, first: false, t: 0, hDur: 7, retries: 0,
    dx: 0, dz: 1, px: 1, pz: 0, side: 1, th: 0, off: 16, qx: 0, qz: 0, R0: 40, along: 0, vm: 2.6, ct: 0,
    st: 'march', sT: 0, alarmDur: 1.8, runDur: 9, vS: 6, cool: 0, stamps: 0, tramples: 0, stampeded: false, honks: 0, trees: 0,
    N: 0, spawnT: 0, firstT: -1, alive: 0, near: 1e9, eaten: 0, bonus: 0, floated: false, hint1: false, cutDone: false, toastDone: false,
    nForce: 0, plume: 0, dodge: false, honkT: 0, nextHonk: 8, strT: -99, strSlot: -1, scanT: 0, treeT: 0
  };
  const slots = [];
  for (let i = 0; i < MAXH; i++) slots.push({ i, role: 'adult', back: 0, lat: 0, lag: 0, ph: 0, size: 1, npc: null, state: 0, far: 0, em: 0 });
  const feats = [];
  const threat = { n: null, d: 1e9 };
  const cutSpec = { x: 0, y: 0, z: 0, ang: 0, dist: 20, h: 4, lookH: 1, rate: 2 };
  const spawnOpts = { extra: true, keep: true, pop: true, size: 1, brain: null, data: null, pal: null };

  /* ---------------- the dust haze: one instanced mesh, ring buffer of puffs ---------------- */
  const NP = 160, pool = [];
  const geo = new T.IcosahedronGeometry(1, 1);
  const mat = new T.MeshPhongMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: .34, depthWrite: false, shininess: 0, specular: 0x000000 });
  const mesh = new T.InstancedMesh(geo, mat, NP);
  mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.count = 0; G.scene.add(mesh);
  const dustBase = G.col('#d3bc8e'), nightTint = G.col('#8c8fa8'), tmpC = new T.Color();
  for (let i = 0; i < NP; i++) {
    pool.push({ on: false, x: 0, y: 0, z: 0, age: 0, life: 1, r0: 1, r1: 2, rise: 1, vx: 0, vz: 0, rot: rnd(TAU) });
    tmpC.copy(dustBase).multiplyScalar(rnd(.85, 1.05)); mesh.setColorAt(i, tmpC);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  const mx = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), scl = new T.Vector3(), axis = new T.Vector3(.3, 1, .2).normalize();
  let ring = 0, live = 0;
  const poolCap = () => G.quality === 0 ? 90 : NP;
  function puff(x, y, z, r0, r1, rise, life, vx, vz) {
    const cap = poolCap(); if (ring >= cap) ring = 0;
    const p = pool[ring]; ring++;
    p.on = true; p.x = x; p.y = y; p.z = z; p.age = 0; p.life = life; p.r0 = r0; p.r1 = r1; p.rise = rise; p.vx = vx; p.vz = vz;
  }
  function clearPuffs() { for (let i = 0; i < NP; i++) pool[i].on = false; mesh.count = 0; live = 0; }
  function animalPuff(n, big) {
    const L = n.L, r0 = clamp(L * .22, .5, 2.6) * (big ? 1.25 : 1);
    const x = n.x + rnd(-.4, .4) * L, z = n.z + rnd(-.4, .4) * L;
    puff(x, G.groundY(x, z) + .2, z, r0, r0 * rnd(2.2, 3.2), rnd(1.2, 2.4), big ? 2 : 2.6, M.dx * .8 + rnd(-.3, .3), M.dz * .8 + rnd(-.3, .3));
  }

  /* ---------------- rumble: one looped noise source through a low-pass ---------------- */
  let rumble = null, rumbleV = 0;
  function buildAudio() {
    const A = G.audio; if (rumble || !A || !A.ctx || !A.out || !A.noiseBuf) return;
    const ctx = A.ctx, src = ctx.createBufferSource(), lp = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = A.noiseBuf; src.loop = true; lp.type = 'lowpass'; lp.frequency.value = 90; lp.Q.value = .7; g.gain.value = 0;
    src.connect(lp); lp.connect(g); g.connect(A.out); src.start();
    rumble = { ctx, g };
  }
  function setRumble(v) {
    if (!rumble || Math.abs(v - rumbleV) <= .02 && !(v === 0 && rumbleV !== 0)) return;
    rumbleV = v; rumble.g.gain.setTargetAtTime(v, rumble.ctx.currentTime, .25);
  }
  function honk(vol, force) {
    if (!force && M.honkT > 0) return; M.honkT = 1.2;
    try { G.audio.roar(KIND[M.kind].honkL, vol * (W.night > .5 ? 1.2 : 1), 'h'); } catch (e) { /* audio not ready */ }
  }

  /* ---------------- HUD chip ---------------- */
  m.css('.m-migrations.chip b{margin-right:1px}');
  const chip = m.hud('tl', 'chip'); chip.hidden = true;
  const chipB = document.createElement('b'), chipT = document.createTextNode('');
  chip.appendChild(chipB); chip.appendChild(chipT);
  let chipKey = -1;
  function paintChip() {
    const warn = M.phase === 'cross' && (M.st === 'alarm' || M.st === 'run');
    const show = M.phase === 'cross' && M.alive > 0;
    const key = !show ? 0 : warn ? 1 : 2 + M.alive;
    if (key === chipKey) return; chipKey = key;
    chip.hidden = !show; chip.classList.toggle('warn', warn);
    if (!show) return;
    if (warn) { chipB.textContent = 'Stampede'; chipT.textContent = ' sidestep'; }
    else { chipB.textContent = 'Herd'; chipT.textContent = ' ' + M.alive; }
  }

  /* ---------------- helpers ---------------- */
  const wet = (x, z) => G.height(x, z, 1) < G.WATER + .3;
  function trackOk(qx, qz, dx, dz, R0) {
    let bad = 0;
    if (wet(qx, qz)) bad++;
    if (wet(qx - dx * R0 * .5, qz - dz * R0 * .5)) bad++;
    if (wet(qx + dx * R0 * .5, qz + dz * R0 * .5)) bad++;
    return bad < 2;
  }
  function setDir(th, side) {
    M.th = th; M.dx = Math.sin(th); M.dz = Math.cos(th); M.side = side;
    const pth = th + side * Math.PI / 2; M.px = Math.sin(pth); M.pz = Math.cos(pth);
  }
  function placeTrack() { // centre line through the player's side, off metres away
    M.off = M.dbg ? 16 : clamp(14 + 3 * P.L, 16, 40); M.R0 = Math.min(W.fog * .88, 100);
    M.qx = P.x + M.px * M.off; M.qz = P.z + M.pz * M.off;
  }
  function chooseTrack(keep) { // keep the herald's direction if it still works, else try 8 other combinations
    if (keep) { placeTrack(); if (trackOk(M.qx, M.qz, M.dx, M.dz, M.R0)) return true; }
    const th0 = rnd(TAU);
    for (let i = 0; i < 9; i++) {
      setDir(th0 + (i >> 1) * TAU / 4.5, (i & 1) ? -1 : 1);
      placeTrack(); if (trackOk(M.qx, M.qz, M.dx, M.dz, M.R0)) return true;
    }
    return false;
  }
  const compass = () => Math.abs(M.dx) > Math.abs(M.dz) ? (M.dx > 0 ? 'east' : 'west') : (M.dz > 0 ? 'north' : 'south');
  const slotX = s => M.qx + M.dx * (M.along - s.back) + M.px * s.lat;
  const slotZ = s => M.qz + M.dz * (M.along - s.back) + M.pz * s.lat;
  function feat(id, data) { if (feats.length > 40) feats.shift(); feats.push({ id, t: +S.stats.time.toFixed(1) }); G.emit('feat', id, data); }
  const isMine = n => !!(n && n.data && n.data.mig === M.id && M.phase === 'cross');

  /* ---------------- herd brain: follow a slot that slides along the track ---------------- */
  function vNow() {
    switch (M.st) { case 'alarm': return 0; case 'run': return M.vS; case 'trot': return 4 + (M.vm - 4) * clamp(M.sT / 6, 0, 1); default: return M.vm; }
  }
  function brain(n, dt, c) {
    if (n.st === 'stun') return false;
    const d = n.data; if (!d || d.mig !== M.id || M.phase !== 'cross') return false;
    if (n.tgt) n.tgt = null; if (n.st !== 'idle') n.st = 'idle';
    const s = slots[d.slot], st = M.st, a = n.anim, running = st === 'run';
    const strag = s.role === 'straggler', spread = running ? 1.6 : 1;
    let back = s.back, lat = s.lat * spread;
    if (strag && !running) { back += s.lag; lat += 6 * Math.sin(M.ct * .3 + s.ph); }
    const tx = M.qx + M.dx * (M.along - back) + M.px * lat, tz = M.qz + M.dz * (M.along - back) + M.pz * lat;
    const ex = tx - n.x, ez = tz - n.z, ahead = ex * M.dx + ez * M.dz, side = ex * M.px + ez * M.pz;
    const vs = vNow();
    let v = ahead > 0 ? clamp(vs + .35 * Math.hypot(ex, ez), 0, 1.6 * vs) : vs * .8;
    if (strag) v = Math.min(v, running ? .9 * M.vS : Math.max(vs * 1.15, 1));
    const look = Math.max(6, n.L), fa = Math.max(ahead, 0) + look;
    let th = Math.atan2(M.dx * fa + M.px * side, M.dz * fa + M.pz * side);
    const rx = P.x - n.x, rz = P.z - n.z;
    if (d.spook > 0) { d.spook -= dt; th = Math.atan2(-rx, -rz); v = .8 * Math.max(M.vS, 6); }
    else if (d.veer > 0) { d.veer -= dt; const sx = Math.sin(n.th), sz = Math.cos(n.th); th += (sx * rz - sz * rx < 0 ? -.6 : .6); }
    else if (running && M.dodge) { // no more trampling allowed: step around the player
      const sx = Math.sin(n.th), sz = Math.cos(n.th), fwd = sx * rx + sz * rz, crs = sx * rz - sz * rx, r = .6 * n.L + P.L + 3;
      if (fwd > 0 && fwd < r * 2 && Math.abs(crs) < r) th += crs < 0 ? -.7 : .7;
    }
    c.th = th; c.v = v; if (running) c.turn *= 1.5;
    if (st === 'alarm') { a.roar = .9; a.look = 0; } else if (running) a.fear = 1;
    return true;
  }

  /* ---------------- composition ---------------- */
  function compose(nForce) {
    const K = KIND[M.kind], low = G.quality === 0;
    const calfSize = (lo, hi) => clamp(P.L * rnd(1, 1.5) / (K.L * K.rk), lo, hi);
    let N, calves, strag;
    if (M.kind === 'hadro') {
      N = nForce || (12 + Math.floor(Math.random() * 9)); N = Math.min(N, low ? 14 : MAXH, MAXH);
      calves = Math.round(N * .28); strag = N >= 17 ? 3 : 2;
    } else {
      N = nForce || (8 + Math.floor(Math.random() * 5)); N = Math.min(N, low ? 9 : 12, MAXH);
      strag = N >= 10 ? 2 : 1; calves = clamp(Math.round(N * .4), 3, 5);
    }
    N = Math.max(N, strag + 2); strag = Math.min(strag, N - 2); calves = Math.min(calves, N - strag - 1);
    M.N = N;
    for (let i = 0; i < MAXH; i++) { const s = slots[i]; s.npc = null; s.state = i < N ? 0 : 2; s.far = 0; s.em = rnd(1); s.ph = rnd(TAU); s.lag = 0; s.role = 'adult'; }
    // calves are scattered through the body of the column, stragglers trail at the back
    const body = N - strag;
    for (let c = 0; c < calves; c++) { for (let k = 0; k < 8; k++) { const j = 1 + Math.floor(Math.random() * (body - 1)); if (slots[j].role === 'adult') { slots[j].role = 'calf'; break; } } }
    for (let i = body; i < N; i++) slots[i].role = 'straggler';
    for (let i = 0; i < N; i++) {
      const s = slots[i];
      if (M.kind === 'hadro') {
        const row = Math.floor(Math.min(i, body - 1) / 3), lane = i % 3 - 1;
        s.back = row * 7 + rnd(-1, 1); s.lat = lane * 5.5 + rnd(-1, 1);
        s.size = s.role === 'adult' ? rnd(.62, .95) : calfSize(.09, .34);
        if (s.role === 'calf') s.lat = Math.random() < .6 ? (Math.random() < .5 ? -1 : 1) * rnd(7.5, 9) : rnd(-1.5, 1.5);
      } else {
        const lane = i % 2 ? 1 : -1;
        s.back = Math.min(i, body - 1) * 10 + rnd(-1, 1); s.lat = lane * 7 + rnd(-1, 1);
        s.size = s.role === 'adult' ? rnd(.5, .72) : calfSize(.06, .3);
        if (s.role === 'calf') s.lat = Math.random() < .6 ? lane * rnd(11, 13) : lane * rnd(2, 3);
      }
      if (s.role === 'straggler') { s.lag = rnd(22, 40) + (i - body) * 6; s.back = slots[Math.max(0, body - 1)].back; s.lat = rnd(-3, 3); }
    }
  }

  /* ---------------- flow ---------------- */
  function canStart() { return S.mode === 'play' && !P.dead && P.hp >= .35 * P.maxHp && G.huntersOn() === 0 && W.night <= .55; }
  function startHerald(dbg, kind) {
    M.id++; M.dbg = dbg; M.phase = 'herald'; M.t = 0; M.hDur = dbg ? 1 : 7; M.first = prof.seen === 0 && !(prof.hinted & 2); M.plume = 0;
    if (!dbg) M.nForce = 0;
    if (kind === 'hadro' || kind === 'sauro') M.kind = kind;
    else M.kind = S.stage <= 1 || Math.random() < HADRO_W[S.stage] ? 'hadro' : 'sauro';
    M.vm = KIND[M.kind].vm; M.honks = 0; M.retries = 0;
    setDir(rnd(TAU), Math.random() < .5 ? 1 : -1); chooseTrack(false);
    G.ui.caption(M.kind === 'hadro' ? 'Far off, the ground begins to hum.' : 'The earth trembles. Something vast is walking.', 4);
  }
  function beginCrossing(nForce) {
    if (!chooseTrack(true)) {
      if (++M.retries > 3) { M.phase = 'idle'; run.next = rnd(170, 260); return; }
      M.t = M.hDur - 20; return; // try again in 20 s
    }
    compose(nForce);
    M.phase = 'cross'; M.t = 0; M.ct = 0; M.along = -M.R0; M.st = 'march'; M.sT = 0; M.cool = 0; M.stamps = 0; M.tramples = 0; M.stampeded = false; M.dodge = false;
    M.spawnT = .1; M.firstT = -1; M.alive = 0; M.eaten = 0; M.bonus = 0; M.floated = false; M.hint1 = false; M.cutDone = false; M.toastDone = !M.first;
    M.honkT = 0; M.nextHonk = rnd(6, 12); M.strT = -99; M.strSlot = -1; M.scanT = 0; M.treeT = 0; M.trees = 0;
    run.n++; prof.seen++; prof[M.kind]++;
    feat('migration:start', { kind: M.kind, size: M.N });
  }
  function spawnSlot(s) {
    const K = KIND[M.kind], x = slotX(s) - (s.role === 'straggler' ? M.dx * s.lag : 0), z = slotZ(s) - (s.role === 'straggler' ? M.dz * s.lag : 0);
    spawnOpts.size = s.size; spawnOpts.brain = brain; spawnOpts.pal = s.role === 'calf' ? K.calfPal : null;
    spawnOpts.data = { mig: M.id, role: s.role, slot: s.i, lane: s.lat, lag: s.lag, spook: 0, veer: 0 };
    const n = G.spawn(K.key, x, z, spawnOpts);
    spawnOpts.data = null;
    if (!n) return;
    n.th = M.th; n.d.mesh.rotation.y = M.th; n.st = 'idle';
    s.npc = n; s.state = 1; s.far = 0;
    if (M.firstT < 0) M.firstT = 0;
  }
  function finish(aborted) {
    if (M.phase === 'idle') return;
    const started = M.phase === 'cross';
    for (let i = 0; i < MAXH; i++) { const s = slots[i], n = s.npc; s.npc = null; s.state = 2; if (n && n.alive && !n.dead) G.removeNpc(n); }
    M.phase = 'idle'; M.alive = 0; M.st = 'march';
    if (started) {
      prof.kills += M.eaten; prof.best = Math.max(prof.best, M.eaten);
      if (aborted) feat('migration:end', { kind: M.kind, eaten: M.eaten, stampeded: M.stampeded, aborted: true });
      else {
        feat('migration:end', { kind: M.kind, eaten: M.eaten, stampeded: M.stampeded });
        G.ui.caption('The herd moves on. The valley falls quiet.', 3.2);
        if (M.eaten >= 3) { G.feed(.05, P.x, P.y + P.L, P.z, null); G.ui.note('Herd culled', 'The valley feeds you.', 'gold'); }
        try { G.save(); } catch (e) { /* the game autosaves anyway */ }
      }
    }
    run.next = rnd(170, 260); paintChip();
  }
  function abort() { finish(true); clearPuffs(); setRumble(0); }

  /* ---------------- stampede ---------------- */
  function stampede(force) {
    if (M.phase !== 'cross' || M.st === 'alarm' || M.st === 'run') return false;
    if (!force && (M.cool > 0 || M.stamps >= 2)) return false;
    M.st = 'alarm'; M.sT = 0; M.alarmDur = P.L < 2 ? 2.4 : 1.8; M.runDur = rnd(8, 11); M.vS = clamp(1.1 * P.run, 6, 9);
    M.stamps++; M.tramples = 0; M.stampeded = true; M.honks = 0; M.dodge = false;
    const near = 6 + P.L; let burst = 0;
    for (let i = 0; i < MAXH; i++) {
      const n = slots[i].npc; if (!n || n.dead) continue;
      if (Math.hypot(n.x - P.x, n.z - P.z) < near + n.L * .4) n.data.veer = M.alarmDur + 1.5;
      if (burst < 4) { burst++; for (let k = 0; k < 3; k++) animalPuff(n, true); }
    }
    G.ui.buzz(40); G.ui.note('Stampede', 'Move sideways, not ahead.', 'blood');
    honk(.5, true); M.honks = 1; paintChip();
    return true;
  }
  function stampedeStep(dt) {
    M.sT += dt;
    if (M.st === 'alarm') {
      if (M.honks === 1 && M.sT > .6) { honk(.4, true); M.honks = 2; }
      if (M.honks === 2 && M.sT > 1.2) { honk(.35, true); M.honks = 3; }
      if (M.sT >= M.alarmDur) { M.st = 'run'; M.sT = 0; for (let i = 0; i < MAXH; i++) { const s = slots[i]; if (s.npc && s.role === 'straggler') { s.lag = 0; } } paintChip(); }
    } else if (M.st === 'run') {
      if (M.sT >= M.runDur) { M.st = 'trot'; M.sT = 0; prof.stampedes++; paintChip();
        for (let i = 0; i < MAXH; i++) { const s = slots[i]; if (s.role === 'straggler') s.lag = rnd(14, 26); } }
    } else if (M.st === 'trot') {
      if (M.sT >= 6) { M.st = 'march'; M.sT = 0; M.cool = 20; }
    }
  }
  const src = { cause: 'Trampled by the herd', x: 0, z: 0, L: 1 };
  function trample() {
    if (P.inv > 0 || P.dead) return;
    const allowed = P.hp > .4 * P.maxHp && M.tramples < 2; M.dodge = !allowed;
    if (!allowed) return;
    for (let i = 0; i < MAXH; i++) {
      const s = slots[i], n = s.npc; if (!n || n.dead || s.role === 'calf' || n.sc < 1) continue;
      if (n.L * n.sp.rk < 1.2 * P.L) continue;
      if (Math.hypot(n.x - P.x, n.z - P.z) >= .4 * n.L + .5 * P.L) continue;
      src.x = n.x; src.z = n.z; src.L = n.L;
      G.hurtPlayer(src, P.maxHp * .5);
      G.ui.buzz(40); G.fx.burst('dust', P.x, P.y + .1 * P.L, P.z, 10, Math.max(.4, P.L * .5));
      M.tramples++; return;
    }
  }

  /* ---------------- the simulation step ---------------- */
  function heraldStep(dt) {
    const k = M.hDur / 7, t = M.t;
    if (M.honks === 0 && t >= 1.5 * k) { honk(.12, true); M.honks = 1; }
    if (M.honks === 1 && t >= 3.5 * k) {
      honk(.18, true); M.honks = 2;
      if (!M.first) G.ui.note('The great herd', (M.kind === 'hadro' ? 'Hadrosaurs are crossing the valley, heading ' : 'Sauropods and their young are crossing the valley, heading ') + compass() + '.', '');
    }
    if (M.honks === 2 && t >= 5.5 * k) { honk(.24, true); M.honks = 3; }
    if (t >= M.hDur) beginCrossing(M.nForce);
  }
  function crossStep(dt) {
    M.ct += dt; M.honkT -= dt; M.cool -= dt;
    if (M.st !== 'march') stampedeStep(dt);
    M.along += vNow() * dt;
    if (M.firstT >= 0) M.firstT += dt;
    // file in from the haze: one animal per 0.1 s, only once its slot point is inside the streamed world
    const R = W.fog * .9, fx = G.focus.x, fz = G.focus.z;
    M.spawnT += dt;
    if (M.spawnT >= .1) {
      for (let i = 0; i < M.N; i++) {
        const s = slots[i]; if (s.state !== 0) continue;
        const lag = s.role === 'straggler' ? s.lag : 0, sa = M.along - s.back - lag;
        if (sa > M.R0 + 10) { s.state = 2; continue; }
        const x = slotX(s) - M.dx * lag, z = slotZ(s) - M.dz * lag;
        if (Math.hypot(x - fx, z - fz) < R && G.npcs.length < NPC_CAP) { spawnSlot(s); M.spawnT = 0; break; }
      }
    }
    // census, distance, triggers
    let alive = 0, pending = 0, near = 1e9, lead = null, sprintHit = false;
    const sprintR = 10 + 2.5 * P.L, colR = 20 + 3 * P.L, far = W.fog * 1.1;
    for (let i = 0; i < M.N; i++) {
      const s = slots[i]; if (s.state === 0) pending++;
      const n = s.npc; if (!n) continue;
      if (!n.alive || n.dead) { s.npc = null; continue; }
      const d = Math.hypot(n.x - P.x, n.z - P.z), df = Math.hypot(n.x - fx, n.z - fz);
      if (df > far) { s.far += dt; if (s.far >= 3) { s.npc = null; G.removeNpc(n); continue; } } else s.far = 0;
      alive++; if (d < near) near = d; if (!lead) lead = n;
      if (s.role !== 'straggler' && d < sprintR && P.sprinting && P.v > 1) {
        const ax = Math.sin(P.th), az = Math.cos(P.th); if ((n.x - P.x) * ax + (n.z - P.z) * az > 0) sprintHit = true;
      }
      if (!M.hint1 && d < colR + n.L * .4) M.hint1 = true;
    }
    M.alive = alive; M.near = near;
    if (sprintHit && (M.st === 'march' || M.st === 'trot')) stampede(false);
    if (M.st === 'run') trample(); else M.dodge = false;
    // first sight
    if (lead && !M.cutDone && Math.hypot(lead.x - P.x, lead.z - P.z) < W.fog * .8) {
      M.cutDone = true;
      if (M.first && !(prof.hinted & 2)) {
        if (!reduce && P.hp >= .5 * P.maxHp && S.mode === 'play') {
          cutSpec.x = lead.x; cutSpec.y = lead.y + lead.L * .6; cutSpec.z = lead.z; cutSpec.ang = M.th + 2.3;
          cutSpec.dist = 18 + lead.L * 2; cutSpec.h = 4 + lead.L * .4; cutSpec.lookH = lead.L * .5; cutSpec.rate = 2;
          G.camera.cut(cutSpec, 2.4);
        }
        G.ui.toast('The great herd', 'Hunt the stragglers. Do not charge the column.'); prof.hinted |= 2;
      }
    }
    if (M.firstT >= 6 && M.firstT - dt < 6 && prof.seen <= 2) G.ui.caption('Stragglers fall behind. Take them from the back.', 3.2);
    if (M.hint1 && !(prof.hinted & 1) && prof.seen <= 3) { prof.hinted |= 1; G.ui.caption('Charge the column and it will stampede.', 3.2); }
    // calls from the herd
    if (alive && near < W.fog * .8) { M.nextHonk -= dt; if (M.nextHonk <= 0) { M.nextHonk = rnd(6, 12); honk(rnd(.12, .2), false); } }
    // the valley clears out of the way of a running herd
    if (M.st === 'run') {
      M.scanT -= dt; if (M.scanT <= 0) { M.scanT = .4; scatter(); }
      if (M.kind === 'sauro' && G.quality !== 0) { M.treeT -= dt; if (M.treeT <= 0) { M.treeT = .3; fellTrees(); } }
    }
    paintChip();
    if ((alive === 0 && pending === 0) || M.t > 150) { if (M.t > 150) release(); finish(false); }
  }
  function release() { // out of time: let anyone still in view wander off on the game's own AI
    for (let i = 0; i < MAXH; i++) {
      const s = slots[i], n = s.npc; if (!n) continue; s.npc = null;
      if (!n.alive || n.dead) continue;
      if (Math.hypot(n.x - G.focus.x, n.z - G.focus.z) > W.fog * .6) G.removeNpc(n);
      else { n.brain = null; n.keep = false; n.data = null; }
    }
  }
  function scatter() {
    const list = G.npcs, cnt = Math.min(list.length, 60);
    for (let j = 0; j < cnt; j++) {
      const o = list[j]; if (!o || o.dead || o.nest || o.ally || (o.data && o.data.mig) || o.st === 'flee' || o.sp.temper === 'titan') continue;
      for (let i = 0; i < M.N; i++) {
        const n = slots[i].npc; if (!n || n.dead) continue;
        const dx = o.x - n.x, dz = o.z - n.z; if (dx > 10 || dx < -10 || dz > 10 || dz < -10) continue;
        if (dx * dx + dz * dz < 100) { G.ai.flee(o, n, 3); break; }
      }
    }
  }
  function fellTrees() {
    const tk = G.trunks; if (!tk || tk.length > 600 || M.trees >= 6) return;
    let leads = 0;
    for (let i = 0; i < M.N && leads < 3; i++) {
      const n = slots[i].npc; if (!n || n.dead) continue; leads++;
      for (let j = 0; j < tk.length; j++) {
        const t = tk[j], dx = t.x - n.x, dz = t.z - n.z; if (dx > 6 || dx < -6 || dz > 6 || dz < -6) continue;
        if (dx * dx + dz * dz > 36 || G.isFelled(t)) continue;
        try { if (G.fellTree(t, M.dx, M.dz)) { M.trees++; G.fx.burst('leaf', t.x, t.y + 9 * (t.s || 1), t.z, 18, 2 * (t.s || 1)); return; } } catch (e) { return; }
      }
    }
  }

  /* ---------------- events ---------------- */
  m.on('sim', dt => {
    if (M.phase === 'idle') {
      run.next -= dt;
      if (run.next <= 0) { if (canStart()) startHerald(false, null); else run.next = W.night > .55 ? 20 : 5; }
      return;
    }
    M.t += dt;
    if (M.phase === 'herald') heraldStep(dt); else crossStep(dt);
  });

  m.on('frame', (dt, mode, sdt) => {
    if (mode === 'title' || mode === 'intro') { if (live) clearPuffs(); setRumble(0); return; }
    const play = mode === 'play';
    // emission
    if (play && M.phase !== 'idle') {
      const em = reduce ? .5 : 1, fx = G.focus.x, fz = G.focus.z;
      if (M.phase === 'herald') {
        const k = M.hDur / 7;
        if (M.t > 2 * k) {
          // the pale smudge at the far end of the track, a few metres inside the haze
          const off = M.dbg ? 16 : clamp(14 + 3 * P.L, 16, 40), R0 = Math.min(W.fog * .88, 100);
          M.plume += sdt * 3 * em;
          while (M.plume >= 1) { M.plume--;
            const bx = P.x + M.px * off - M.dx * R0 * .95 + rnd(-6, 6), bz = P.z + M.pz * off - M.dz * R0 * .95 + rnd(-6, 6);
            puff(bx, G.height(bx, bz, 1) + 1, bz, 4, 8, 6, 3.4, M.dx * 1.2, M.dz * 1.2);
          }
        }
      } else {
        const rate = M.st === 'run' ? 4 : M.st === 'alarm' ? 0 : M.st === 'trot' ? 2.5 : 1.4, big = M.st === 'run', fr = W.fog;
        for (let i = 0; i < M.N; i++) {
          const s = slots[i], n = s.npc; if (!n || n.dead || n.sc < 1) continue;
          if (Math.abs(n.x - fx) > fr || Math.abs(n.z - fz) > fr) continue;
          s.em += sdt * rate * em;
          while (s.em >= 1) { s.em--; animalPuff(n, big); }
        }
      }
    }
    // animate
    let n = 0; const still = reduce;
    for (let i = 0; i < NP; i++) {
      const p = pool[i]; if (!p.on) continue;
      p.age += sdt; if (p.age >= p.life) { p.on = false; continue; }
      const t = p.age / p.life; p.x += p.vx * sdt; p.z += p.vz * sdt;
      let s = still ? (p.r0 + p.r1) * .5 : p.r0 + (p.r1 - p.r0) * (1 - (1 - t) * (1 - t));
      if (t > .65) s *= (1 - t) / .35;
      const y = p.y + (still ? 0 : p.rise * (1 - (1 - t) * (1 - t))) + s * .25;
      pos.set(p.x, y, p.z); q.setFromAxisAngle(axis, p.rot + t * .6); scl.set(s, s * .62, s);
      mesh.setMatrixAt(n++, mx.compose(pos, q, scl));
    }
    live = n; mesh.count = n; if (n) mesh.instanceMatrix.needsUpdate = true;
    // colour follows the light: warm by day, dim and a little blue at night
    const day = W.day === undefined ? 1 : W.day, nt = W.night || 0, k = .35 + .65 * day;
    mat.color.setRGB(k, k, k).lerp(nightTint, nt * .3);
    // rumble follows the nearest animal
    let target = 0;
    if (play) {
      if (M.phase === 'herald') target = .06 * clamp((M.t / (M.hDur / 7) - 1.5) / 4, 0, 1);
      else if (M.phase === 'cross') target = G.sstep(70, 8, M.near) * (M.st === 'run' ? .55 : .2);
    }
    setRumble(target);
  });

  m.on('draw', () => {
    if (M.phase !== 'cross' || (M.st !== 'alarm' && M.st !== 'run')) return;
    threat.n = null; threat.d = 1e9;
    for (let i = 0; i < M.N; i++) {
      const s = slots[i], n = s.npc; if (!n || n.dead || s.role === 'calf' || n.L * n.sp.rk < 1.2 * P.L) continue;
      let vx, vz;
      if (M.st === 'alarm') { vx = M.dx * M.vS; vz = M.dz * M.vS; } else { vx = Math.sin(n.th) * n.v; vz = Math.cos(n.th) * n.v; }
      const rx = P.x - n.x, rz = P.z - n.z, vv = vx * vx + vz * vz;
      const ts = vv > .01 ? clamp((rx * vx + rz * vz) / vv, 0, 3) : 0;
      const cx = rx - vx * ts, cz = rz - vz * ts;
      if (Math.hypot(cx, cz) > .8 * n.L + P.L) continue;
      const d = Math.hypot(rx, rz); if (d < threat.d) { threat.d = d; threat.n = n; }
    }
    const t = threat.n; if (!t) return;
    G.ui.arrow(t.x - P.x, t.z - P.z, G.opts && G.opts.cb ? '#ffe36b' : '#d8412f', 26, reduce ? 0 : M.ct);
  });

  m.on('damage', (n, dmg, by) => {
    if (by !== P || !isMine(n)) return;
    const s = slots[n.data.slot];
    if (s.role === 'straggler') {
      n.data.spook = 3;
      // the two nearest herd animals within 10 m start too
      let a = null, ad = 100, b = null, bd = 100;
      for (let i = 0; i < M.N; i++) {
        const o = slots[i].npc; if (!o || o === n || o.dead) continue;
        const d = (o.x - n.x) * (o.x - n.x) + (o.z - n.z) * (o.z - n.z);
        if (d < ad) { b = a; bd = ad; a = o; ad = d; } else if (d < bd) { b = o; bd = d; }
      }
      if (a) a.data.spook = 3; if (b) b.data.spook = 3;
      // a second straggler attacked within 10 s: the herd notices
      if (s.i !== M.strSlot && M.ct - M.strT < 10) stampede(false);
      M.strSlot = s.i; M.strT = M.ct;
    } else if (!stampede(false)) n.data.spook = 3;
  });
  m.on('bite', n => { if (isMine(n) && slots[n.data.slot].role !== 'straggler') stampede(false); });
  m.on('roar', () => {
    if (M.phase !== 'cross') return;
    const cx = M.qx + M.dx * M.along, cz = M.qz + M.dz * M.along;
    if (Math.hypot(cx - P.x, cz - P.z) < 40 || M.near < 40) stampede(false);
  });
  m.on('kill', (n, by) => {
    if (!n || !n.data || n.data.mig !== M.id || M.phase !== 'cross') return;
    const s = slots[n.data.slot]; if (s.npc === n) s.npc = null;
    if (by !== P) return;
    M.eaten++; run.eaten++;
    const role = s.role, bonus = Math.min(role === 'adult' ? .015 : .03, .22 - M.bonus);
    if (bonus > 0) { M.bonus += bonus; G.feed(bonus, n.x, n.y + n.L * .5, n.z, n); }
    if (role === 'straggler' && !M.floated) { M.floated = true; G.ui.float(n.x, n.y + n.L, n.z, 'Straggler', 'grow'); }
  });
  m.on('despawn', n => { if (n && n.data && n.data.mig === M.id) { const s = slots[n.data.slot]; if (s && s.npc === n) s.npc = null; } });

  m.on('enter', cont => {
    abort();
    run.next = cont ? rnd(30, 60) : prof.seen === 0 ? 40 : rnd(70, 110);
    chipKey = -1; paintChip();
  });
  m.on('death', () => abort());
  m.on('respawn', () => abort());
  m.on('mode', mode => {
    if (mode === 'title') abort();
    if (mode !== 'play') setRumble(0);
    chipKey = -1; paintChip();
  });
  m.on('resize', () => { reduce = !!(mq && mq.matches); });
  m.on('audio', () => buildAudio());
  buildAudio();

  m.modify('pop', v => M.phase !== 'idle' ? Math.max(12, v - 6) : v);
  m.modify('hunterCap', v => M.phase === 'cross' && (M.st === 'alarm' || M.st === 'run') ? Math.max(1, v - 1) : v);

  m.panel({ title: 'The great herds', order: 70, render(el) {
    const row = (label, val) => { const r = document.createElement('div'); r.className = 'prow'; r.textContent = label; const b = document.createElement('b'); b.textContent = String(val); r.appendChild(b); el.appendChild(r); };
    row('Migrations seen', prof.seen); row('Hadrosaur herds', prof.hadro); row('Sauropod herds', prof.sauro);
    row('Stampedes survived', prof.stampedes); row('Herd animals taken', prof.kills); row('Best single migration', prof.best);
    const p = document.createElement('p'); p.className = 'pnote'; p.style.marginTop = '12px';
    p.textContent = 'Stragglers and calves fall behind the column. Charge in, roar or bite a guard and the whole herd will bolt.';
    el.appendChild(p);
  } });

  window.__migrations = {
    start(kind, n) { abort(); M.nForce = n > 0 ? Math.min(MAXH, n | 0) : 0; startHerald(true, kind); return M.kind; },
    stampede() { return stampede(true); },
    end() { finish(false); return true; },
    state() {
      return { phase: M.phase, kind: M.kind, alive: M.alive, stampede: M.phase === 'cross' ? M.st : 'none', eaten: M.eaten, next: +run.next.toFixed(1),
        puffs: live, n: M.N, tramples: M.tramples, stamps: M.stamps, feats: feats.slice() };
    },
    puffsLive() { return live; },
    feats() { return feats.slice(); }
  };
});
