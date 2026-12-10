'use strict';
/* Tyrant Lizard · sky-events — once in a while the sky does something rare: a far volcano erupts, meteors stream from one
   point, an aurora ripples behind the ridges, or the moon blacks out the noon sun. Lone shooting stars cross every night.
   Visual and audio only: nothing here touches health, growth or the animals. */
G.mod('sky-events', m => {
  const T = THREE, { clamp, sstep, rnd, TAU } = G, W = G.world, S = G.S, P = G.P, LI = G.light, cam = G.cam;
  const run = m.run({ cd: 140, n: 0, last: '' });
  const prof = m.profile({ seen: { eruption: 0, meteors: 0, aurora: 0, eclipse: 0 }, stars: 0 });
  const NAMES = ['eruption', 'meteors', 'aurora', 'eclipse'];
  const DISPLAY = { eruption: 'Volcanic eruption', meteors: 'Meteor shower', aurora: 'Aurora', eclipse: 'Total eclipse' };
  const DUR = { eruption: 48, meteors: 45, aurora: 50, eclipse: 44 };
  const CAPS = { eruption: ['To the north, the mountain wakes.', 'Ash and embers drift down. It is far away.'], meteors: ['Meteors. Comet dust, burning high above the world.'],
    aurora: ['An aurora. The sun’s wind, glowing in the high air.'], eclipse: ['The moon is sliding across the sun.', 'Totality. The forest falls silent.'] };
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  /* ---- scratch objects and colours, built once ---- */
  const mx = new T.Matrix4(), v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), rad = new T.Vector3(), tmp = new T.Vector3(), tmp2 = new T.Vector3();
  const c1 = new T.Color(), C = h => new T.Color().copy(G.col(h));
  const cCore = C(0xff7a2a), cHalo = C(0xff5a1e), cBomb = C(0xffb050), cEmber = C(0xff9a4a), cAshA = C(0xc8502a), cAshB = C(0x4a4440);
  const cTrail = C(0x9fc4ff), cHead = C(0xfff4d6), cFbHead = C(0xc8ffd8), cFbTrail = C(0x7dffb0);
  const cBead = C(0xfff0dc), cStream = C(0xcfdcff), cWhite = C(0xffffff);
  const tErHor = C(0xff6a2a), tErFog = C(0xb0573a), tErHemi = C(0xff9a5a), tAuHemi = C(0x3fae86), tAuHor = C(0x1f5a4c);
  const tEcHemi = C(0x3a4470), tEcFog = C(0x4a3a48), tEcZen = C(0x0a0f2a), tEcHor = C(0xe08a50), tEcCloud = C(0x2a2a40);
  const cutSpec = { x: 0, y: 0, z: 0, ang: 0, dist: 1, h: 1, lookH: 1, rate: 3 };

  /* ---- shared soft sprite texture and the three meshes ---- */
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  { const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.6, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
  const tex = new T.CanvasTexture(cv);
  const GN = 160, AN = 40;
  const glow = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true, fog: false, blending: T.AdditiveBlending }), GN);
  const ashM = new T.InstancedMesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: .9 }), AN);
  const auMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: true, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false,
    uniforms: { uTime: G.uni.uTime, uA: { value: 0 }, uSp: { value: 1 }, uLow: { value: C(0x46ffa0) }, uHigh: { value: C(0xa070ff) } },
    vertexShader: `uniform float uTime,uSp;varying vec2 vUv;
      void main(){vUv=uv;float s=uSp;
        float az=(uv.x-.5)*2.1+.12*sin(7.*uv.x+.25*s*uTime);
        float e=mix(.07,.40,uv.y)+.025*sin(5.*uv.x+.3*s*uTime);
        float r=1.+.04*sin(13.*uv.x+.4*s*uTime);
        vec3 dir=vec3(sin(az)*cos(e),sin(e),-cos(az)*cos(e))*r;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(dir,1.);}`,
    fragmentShader: `uniform float uTime,uSp,uA;uniform vec3 uLow,uHigh;varying vec2 vUv;
      void main(){float x=vUv.x,y=vUv.y;
        float v=smoothstep(0.,.06,y)*(1.-smoothstep(0.,.9,y));
        float rays=.55+.45*sin(160.*x+1.3*uSp*uTime)*sin(37.*x-.7*uSp*uTime);
        float edge=smoothstep(0.,.15,x)*(1.-smoothstep(.85,1.,x));
        vec3 col=mix(uLow,uHigh,smoothstep(.35,.95,y));
        gl_FragColor=vec4(col*v*rays*edge*uA*1.4,1.);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }` });
  const aurora = new T.Mesh(new T.PlaneGeometry(1, 1, 72, 6), auMat);
  glow.renderOrder = 2; ashM.renderOrder = 1; aurora.renderOrder = 0;
  for (const o of [glow, ashM, aurora]) { o.frustumCulled = false; o.visible = false; G.scene.add(o); }
  glow.count = ashM.count = 0; glow.setColorAt(0, cWhite); ashM.setColorAt(0, cWhite);   // allocate instanceColor now, not mid-event

  /* ---- pools ---- */
  const meteors = [], bombs = [], embers = [];
  for (let i = 0; i < 24; i++) meteors.push({ on: false, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, sp: 0, age: 0, life: 1, fire: false });
  for (let i = 0; i < 16; i++) bombs.push({ on: false, x: 0, y: 0, vx: 0, vy: 0, age: 0 });
  for (let i = 0; i < 48; i++) embers.push({ on: false, x: 0, y: 0, z: 0, age: 0, life: 1, ph: 0 });

  /* ---- state ---- */
  let ev = null, rollT = 0, starRT = rnd(18, 40), red = false, ready = false, camW = 0;
  let gl = 0, ash = 0, kk = 0, aA = 0, fireB = 0, nightRaw = 0, emberAcc = 0, liveN = 0, gN = 0, aN = 0, ducked = false, prevBugs = 1, prevWind = 1;
  let bus = null, loops = [];
  const log = [];
  const rm = () => !!(mq && mq.matches);

  /* ---------------------------------------------------------------- audio */
  const A = () => { const a = G.audio; return bus && a && a.ctx && a.ctx.state === 'running' ? a.ctx : null; };
  function tone(ctx, type, f, t0, peak, atk, hold, rel) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + atk); g.gain.setValueAtTime(peak, t0 + atk + hold); g.gain.linearRampToValueAtTime(0, t0 + atk + hold + rel);
    o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + atk + hold + rel + .05);
  }
  function herald() {
    try { const c = A(); if (!c) return; const t = c.currentTime + .02; tone(c, 'triangle', 587.3, t, .05, .02, .08, .9); tone(c, 'triangle', 880, t + .14, .05, .02, .08, .9); } catch (e) {}
  }
  function rumble(vol) {
    try {
      const c = A(); if (!c || !G.audio.noiseBuf) return; const t = c.currentTime + .02, pk = .5 * vol;
      const g = c.createGain(), n = c.createBufferSource(), lp = c.createBiquadFilter(), o = c.createOscillator(), og = c.createGain();
      n.buffer = G.audio.noiseBuf; n.loop = true; lp.type = 'lowpass'; lp.frequency.value = 90; lp.Q.value = .7; o.frequency.value = 38; og.gain.value = .3;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pk, t + 1.5); g.gain.setValueAtTime(pk, t + 3.5); g.gain.linearRampToValueAtTime(0, t + 8.5);
      n.connect(lp); lp.connect(g); o.connect(og); og.connect(g); g.connect(bus); n.start(t); o.start(t); n.stop(t + 9); o.stop(t + 9);
    } catch (e) {}
  }
  function pad() {
    try {
      const c = A(); if (!c) return; const t = c.currentTime + .02, mg = c.createGain(), lp = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain(), nodes = [lfo];
      lp.type = 'lowpass'; lp.frequency.value = 900; lfo.frequency.value = .15; lg.gain.value = 300; lfo.connect(lg); lg.connect(lp.frequency);
      mg.gain.setValueAtTime(0, t); mg.gain.linearRampToValueAtTime(.035, t + 6); mg.gain.setValueAtTime(.035, t + 40); mg.gain.linearRampToValueAtTime(0, t + 50);
      [['sine', 196, 0], ['sine', 293.7, 0], ['triangle', 392, 4]].forEach(s => { const o = c.createOscillator(), g = c.createGain(); o.type = s[0]; o.frequency.value = s[1]; o.detune.value = s[2]; g.gain.value = .33; o.connect(g); g.connect(lp); nodes.push(o); });
      lp.connect(mg); mg.connect(bus); for (const o of nodes) { o.start(t); o.stop(t + 50.2); }
      loops.push({ g: mg, nodes });
    } catch (e) {}
  }
  function swell() {
    try {
      const c = A(); if (!c) return; const t = c.currentTime + .02, g = c.createGain(), nodes = [];
      g.gain.setValueAtTime(0, t + 8); g.gain.linearRampToValueAtTime(.06, t + 12); g.gain.setValueAtTime(.06, t + 34); g.gain.linearRampToValueAtTime(0, t + 40);
      for (const f of [55, 82.4]) { const o = c.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t); o.stop(t + 44); nodes.push(o); }
      g.connect(bus); loops.push({ g, nodes });
    } catch (e) {}
  }
  function hush() {   // let go of any sustained sounds quickly (event ended early)
    try { const c = G.audio.ctx; if (c) for (const l of loops) { const t = c.currentTime; l.g.gain.cancelScheduledValues(t); l.g.gain.setTargetAtTime(0, t, .12); for (const o of l.nodes) o.stop(t + .8); } } catch (e) {}
    loops = [];
  }
  function duck(on) {
    const mix = G.audio && G.audio.mix; if (!mix) return;
    if (on && !ducked) { ducked = true; prevBugs = mix.bugs; prevWind = mix.wind; mix.bugs = .1; mix.wind = .5; }
    else if (!on && ducked) { ducked = false; if (mix.bugs === .1) mix.bugs = prevBugs; if (mix.wind === .5) mix.wind = prevWind; }
  }
  m.on('audio', (ctx, out) => { try { bus = ctx.createGain(); bus.gain.value = 1; bus.connect(out); } catch (e) { bus = null; } });

  /* ---------------------------------------------------------------- helpers */
  const R = () => W.fog * 2.3;
  function bk(lx, ly, lz, out, r) { return out.set(cam.position.x + r * lx, cam.position.y + r * (ly - .012), cam.position.z + r * lz); }   // backdrop-local to world
  function bill(x, y, z, size, col, k) {
    if (gN >= GN) return; v2.set(size, size, 1); mx.compose(v1.set(x, y, z), cam.quaternion, v2); glow.setMatrixAt(gN, mx); glow.setColorAt(gN++, c1.copy(col).multiplyScalar(k));
  }
  function streak(hx, hy, hz, tx, ty, tz, width, col, k) {
    if (gN >= GN) return;
    v1.set(hx - tx, hy - ty, hz - tz); const len = v1.length() || 1e-4; v1.multiplyScalar(1 / len);
    v2.set((hx + tx) / 2, (hy + ty) / 2, (hz + tz) / 2); v3.copy(cam.position).sub(v2).normalize();
    tmp.crossVectors(v3, v1).multiplyScalar(width); v1.multiplyScalar(len);
    mx.makeBasis(v1, tmp, v3); mx.setPosition(v2); glow.setMatrixAt(gN, mx); glow.setColorAt(gN++, c1.copy(col).multiplyScalar(k));
  }
  function aim(out, nx, ny) { cam.updateMatrixWorld(); out.set(nx, ny, .5).unproject(cam).sub(cam.position).normalize(); }
  function spawnMeteor(fire, r) {
    let it = null; for (const q of meteors) if (!q.on) { it = q; break; } if (!it) return false;
    cam.updateMatrixWorld(); const mw = cam.matrixWorld.elements;
    for (let tries = 0; tries < 5; tries++) {
      const off = fire ? rnd(.08, .16) : rnd(.04, .2), a = rnd(-2.4, -.7), ca = Math.cos(a), sa = Math.sin(a);
      tmp.set(mw[0] * ca + mw[4] * sa, mw[1] * ca + mw[5] * sa, mw[2] * ca + mw[6] * sa); tmp.addScaledVector(r, -tmp.dot(r)).normalize();   // away from the radiant, down the screen
      v1.copy(r).multiplyScalar(Math.cos(off)).addScaledVector(tmp, Math.sin(off));
      if (v1.y < .08) continue;
      v2.copy(r).multiplyScalar(-Math.sin(off)).addScaledVector(tmp, Math.cos(off));
      it.on = true; it.fire = !!fire; it.px = v1.x; it.py = v1.y; it.pz = v1.z; it.vx = v2.x; it.vy = v2.y; it.vz = v2.z;
      it.sp = fire ? .18 : rnd(.25, .45); it.life = fire ? 2.4 : rnd(.45, .9); it.age = 0; return true;
    }
    return false;
  }
  function loneStar() { aim(rad, rnd(-.8, .8), rnd(.6, 1.1)); return spawnMeteor(false, rad); }

  /* ---------------------------------------------------------------- events */
  function begin(name) {
    if (ev) finish();
    ev = { name, t: 0, dur: DUR[name], fade: 0, fl: 0, r1: -9, r2: -9, acc: 0 }; red = rm();
    run.n++; run.last = name; prof.seen[name] = (prof.seen[name] || 0) + 1; ev.first = prof.seen[name] === 1;
    log.push(name); if (log.length > 8) log.shift();
    G.emit('feat', 'sky:event', name);
    G.ui.caption(CAPS[name][0], 4.5);
    if (name === 'meteors') { aim(rad, rnd(-.4, .4), 1.25); for (let i = 0; i < 3; i++) spawnMeteor(false, rad); }
    if (name === 'aurora') pad();
    if (name === 'eclipse') swell();
    if (name !== 'eruption') herald();
    auMat.uniforms.uSp.value = red ? .3 : 1;
  }
  function finish() {   // clear the running event and put everything back
    ev = null; gl = ash = kk = aA = fireB = 0; hush(); duck(false); aurora.visible = false; auMat.uniforms.uA.value = 0;
  }
  function endEvent() { finish(); run.cd = rnd(150, 210); }
  function clearAll() {
    finish(); for (const q of meteors) q.on = false; for (const q of bombs) q.on = false; for (const q of embers) q.on = false;
    glow.count = ashM.count = 0; glow.visible = ashM.visible = false; ashM.material.opacity = .9; liveN = 0; emberAcc = 0;
  }
  const shape = (t, rise) => t < 0 ? 0 : t < rise ? t / rise : Math.exp(-(t - rise) / 4.3);
  function darkness(t) {
    if (t < 8) return .45 * sstep(0, 8, t); if (t < 10) return .45 + .55 * sstep(8, 10, t); if (t < 34) return 1;
    if (t < 36) return 1 - .55 * sstep(34, 36, t); return .45 * (1 - sstep(36, 44, t));
  }
  function cutFn() {
    const L = P.L, sd = LI.sunDir, s = cutSpec;
    s.x = P.x; s.y = P.y; s.z = P.z; s.ang = Math.atan2(-sd.x, -sd.z); s.dist = 2.4 * L; s.h = .35 * L;
    const el = clamp(Math.asin(clamp(sd.y, -1, 1)) - (G.portrait ? .38 : .27), .15, .95); s.lookH = s.h + s.dist * Math.tan(el); return s;
  }
  function tickEvent(dt) {
    ev.t += dt; const t = ev.t, name = ev.name;
    if (ev.fade > 0) { ev.fade -= dt; if (ev.fade <= 0) { endEvent(); return; } }
    if (t >= ev.dur) { endEvent(); return; }
    const fm = ev.fade > 0 ? ev.fade / 2 : 1;
    if (ev.first && !(ev.fl & 1) && t > 1.5) { ev.fl |= 1; G.ui.note('First sighting', DISPLAY[name], 'gold'); }
    if (CAPS[name][1] && !(ev.fl & 2) && t > 10) { ev.fl |= 2; G.ui.caption(CAPS[name][1], 4.5); }
    gl = ash = kk = aA = fireB = 0;
    if (name === 'eruption') {
      const rise = red ? 2 : .6;
      gl = Math.min(1.3, shape(t, rise) + .5 * shape(t - 9, rise) + .5 * shape(t - 17, rise)) * fm;
      ash = sstep(8, 14, t) * (1 - sstep(30, 40, t)) * fm;
      if (!(ev.fl & 4)) { ev.fl |= 4; for (let i = 0; i < 10; i++) bomb(); }
      if (!(ev.fl & 8) && t >= 9) { ev.fl |= 8; for (let i = 0; i < 6; i++) bomb(); }
      if (!(ev.fl & 16) && t >= 3.2) { ev.fl |= 16; rumble(1); G.ui.shake(.15); G.ui.buzz(60); }
      if (!(ev.fl & 32) && t >= 9.2) { ev.fl |= 32; rumble(.6); G.ui.shake(.08); }
      if (t >= 8 && t < 30 && fm > 0) { emberAcc += dt * (red ? 1.2 : 2.5); while (emberAcc >= 1) { emberAcc -= 1; ember(); } }
      ashM.material.opacity = .9 * (t < 36 ? 1 : 1 - (t - 36) / 12) * fm;
    } else if (name === 'meteors') {
      const rate = (.5 + 2 * sstep(2, 14, t) * (1 - sstep(30, 42, t))) * (red ? .5 : 1) * (t < 42 ? 1 : 0);
      ev.acc += dt * rate; while (ev.acc >= 1) { ev.acc -= 1; spawnMeteor(false, rad); }
      if (!(ev.fl & 64) && t >= 20) { ev.fl |= 64; spawnMeteor(true, rad); }
      if (!(ev.fl & 128) && t >= 24.5) { ev.fl |= 128; try { G.audio.thud(30, .45); } catch (e) {} }
    } else if (name === 'aurora') {
      aA = sstep(0, 8, t) * (1 - sstep(38, 50, t)) * .85 * fm;
    } else {
      kk = darkness(t) * fm;
      if (ev.r1 < -1 && kk >= .97) ev.r1 = t;
      if (ev.r2 < -1 && ev.r1 > -1 && t > 30 && kk < .97) ev.r2 = t;
      duck(kk > .8);
      if (!(ev.fl & 64) && t >= 10.5) {
        ev.fl |= 64;
        if (S.mode === 'play' && S.danger === 0 && G.huntersOn().length === 0 && !G.camera.busy() && LI.sunDir.y > .35) G.camera.cut(cutFn, 3.6);
      }
    }
  }
  function bomb() { for (const b of bombs) if (!b.on) { b.on = true; b.x = .17; b.y = .21; b.vx = rnd(-.02, .02); b.vy = rnd(.03, .05); b.age = 0; return; } }
  function ember() {
    for (const e of embers) if (!e.on) {
      const F = G.focus, sp = 1.5 + 2.5 * F.L; e.on = true; e.x = F.x + rnd(-1, 1) * sp; e.z = F.z - 1.2 * F.L + rnd(-1, 1) * sp; e.y = F.y + F.L * rnd(2.5, 4); e.age = 0; e.life = rnd(5, 9); e.ph = rnd(0, TAU); return;
    }
  }

  /* ---------------------------------------------------------------- scheduler */
  m.on('enter', continued => { clearAll(); if (!continued) run.cd = rnd(110, 170); rollT = 0; });
  m.on('mode', mode => { if (mode === 'title' && ev && ev.fade <= 0) { ev.fade = 2; hush(); } });
  m.on('sim', dt => {
    if (ev) return;
    run.cd -= dt; if (run.cd > 0) return;
    if (S.danger >= .5 || G.camera.busy()) return;
    rollT -= dt; if (rollT > 0) return;
    rollT = 10;
    const tm = W.time, deep = tm >= .6 && tm <= .78;
    if (run.n > 0 && Math.random() >= .12) return;
    const el = ['eruption'], wt = [1];
    if (deep) { el.push('meteors', 'aurora'); wt.push(1.3, 1.3); }
    if (tm >= .14 && tm <= .27) { el.push('eclipse'); wt.push(2); }
    let tot = 0;
    for (let i = 0; i < el.length; i++) { if (el[i] === run.last) wt[i] *= .25; if (!(prof.seen[el[i]] > 0)) wt[i] *= 2; tot += wt[i]; }
    let r = Math.random() * tot, i = 0; while (i < el.length - 1 && r >= wt[i]) r -= wt[i++];
    begin(el[i]);
  });
  m.modify('fogScale', v => ash > 0 ? v * (1 - .15 * ash) : v);

  /* ---------------------------------------------------------------- light */
  m.on('light', () => {
    nightRaw = W.night;
    if (!ev) return;
    const hemi = LI.hemi, u = LI.sky;
    if (gl > 0) { const g = Math.min(1, gl); u.uHor.value.lerp(tErHor, .35 * g); LI.fog.color.lerp(tErFog, (nightRaw > .5 ? .25 : .12) * g); hemi.color.lerp(tErHemi, .15 * g); }
    if (aA > 0) { hemi.color.lerp(tAuHemi, .2 * aA); u.uHor.value.lerp(tAuHor, .3 * aA); }
    if (fireB > 0) hemi.intensity *= 1 + .8 * fireB * (red ? .3 : 1);
    if (kk > 0) {
      LI.sun.intensity *= 1 - .94 * kk; hemi.intensity *= 1 - .72 * kk; hemi.color.lerp(tEcHemi, .55 * kk); LI.fog.color.lerp(tEcFog, .75 * kk);
      u.uZen.value.lerp(tEcZen, .9 * kk); u.uHor.value.lerp(tEcHor, .65 * kk); u.uCloud.value.lerp(tEcCloud, .8 * kk); u.uSunCol.value.multiplyScalar(1 - kk);
      W.night = Math.max(W.night, .9 * sstep(.6, 1, kk));
    }
  });

  /* ---------------------------------------------------------------- frame */
  m.on('frame', (dt, mode) => {
    if (!ready) { ready = true; try { G.renderer.compile(G.scene, cam); } catch (e) {} }
    if (ev) tickEvent(dt);
    let spawned = false;
    if (nightRaw > .6 && !(ev && ev.name === 'meteors')) {
      starRT -= dt;
      if (starRT <= 0) { starRT = rnd(18, 40); spawned = loneStar(); if (spawned && mode === 'play') prof.stars++; }
    }
    if (!ev && liveN === 0 && !spawned) return;
    const D = 4.5 * W.fog, Rb = R(), cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, now = G.uni.uTime.value;
    gN = aN = 0; const t = ev ? ev.t : 0, name = ev ? ev.name : '';
    /* eruption: crater glow, bombs, plume, embers */
    if (name === 'eruption' || bombs[0].on || embers[0].on) {
      const nm = nightRaw > .5 ? 1.5 : 1;
      if (gl > .01) {
        bk(.17, .205, -.9, v3, Rb); const gk = Math.min(1, gl * 3);
        bill(v3.x, v3.y, v3.z, .05 * Rb, cCore, (1.2 + 2 * gl) * gk * nm); bill(v3.x, v3.y, v3.z, .16 * Rb, cHalo, .9 * gl * nm);
      }
      for (const b of bombs) {
        if (!b.on) continue; b.age += dt; b.vy -= .03 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.age >= 2.5) { b.on = false; continue; }
        bk(b.x, b.y, -.9, v3, Rb); bill(v3.x, v3.y, v3.z, .006 * Rb, cBomb, 2.5 * (1 - b.age / 2.5));
      }
      if (name === 'eruption') {
        const n = Math.min(40, Math.floor((t - .5) / .5) + 1), nm2 = nightRaw > .5 ? .55 : 1;
        for (let i = 0; i < n; i++) {
          const a = t - (.5 + .5 * i), s = .03 + .05 * Math.min(1, a / 8);
          bk(.17 - .01 * a + .004 * Math.sin(1.3 * a + i), .205 + .09 * (1 - Math.exp(-a / 5)) - .002 * Math.max(0, a - 8), -.9 - .0004 * i, v3, Rb);
          mx.compose(v3, cam.quaternion, v2.set(s * Rb, s * Rb, 1)); ashM.setMatrixAt(aN, mx);
          ashM.setColorAt(aN++, c1.copy(cAshA).lerp(cAshB, sstep(0, 1.5, a)).multiplyScalar(nm2));
        }
      }
      const F = G.focus, fall = .3 + .35 * F.L, es = .03 + .035 * F.L;
      for (const e of embers) {
        if (!e.on) continue; e.age += dt;
        e.y -= fall * dt; e.x += (-.15 * F.L + .2 * F.L * Math.sin(1.7 * e.age + e.ph)) * dt;
        if (e.age >= e.life || e.y < G.height(e.x, e.z, 1)) { e.on = false; continue; }
        const f = (1 - sstep(.6, 1, e.age / e.life)) * Math.min(1, e.age * 2) * (.75 + .25 * Math.sin(17 * e.age + e.ph));
        bill(e.x, e.y, e.z, es, cEmber, 1.6 * f);
      }
    }
    /* meteors and the fireball */
    let fb = 0;
    for (const q of meteors) {
      if (!q.on) continue; q.age += dt;
      const s = q.sp * q.age, tl = Math.min(s, q.fire ? .16 : .09), s0 = s - tl, cs = Math.cos(s), sn = Math.sin(s), c0 = Math.cos(s0), n0 = Math.sin(s0);
      const hy = q.py * cs + q.vy * sn;
      if (q.age >= q.life || hy < .02) { q.on = false; continue; }
      const e = Math.sqrt(Math.sin(Math.PI * q.age / q.life)), hx = q.px * cs + q.vx * sn, hz = q.pz * cs + q.vz * sn;
      if (q.fire) fb = Math.max(fb, Math.sin(Math.PI * q.age / q.life));
      streak(cx + hx * D, cy + hy * D, cz + hz * D, cx + (q.px * c0 + q.vx * n0) * D, cy + (q.py * c0 + q.vy * n0) * D, cz + (q.pz * c0 + q.vz * n0) * D,
        (q.fire ? .008 : .004) * D, q.fire ? cFbTrail : cTrail, (q.fire ? 1.6 : 1.2) * e);
      bill(cx + hx * D, cy + hy * D, cz + hz * D, (q.fire ? .03 : .012) * D, q.fire ? cFbHead : cHead, (q.fire ? 3 : 2) * e);
    }
    fireB = fb;
    /* eclipse corona */
    if (name === 'eclipse') {
      const ck = sstep(.85, 1, kk), sd = LI.sunDir;
      if (ck > 0) {
        v1.set(sd.z, 0, -sd.x); if (v1.lengthSq() < 1e-6) v1.set(1, 0, 0); v1.normalize(); v2.crossVectors(v1, sd);   // u = sunDir x up, v = u x sunDir
        const sx = sd.x, sy = sd.y, sz = sd.z, ux = v1.x, uy = v1.y, uz = v1.z, vx = v2.x, vy = v2.y, vz = v2.z;
        const at = (r, a, o) => { const ca = Math.cos(a), sa = Math.sin(a), cr = Math.cos(r), sr = Math.sin(r);
          o.set(sx * cr + (ux * ca + vx * sa) * sr, sy * cr + (uy * ca + vy * sa) * sr, sz * cr + (uz * ca + vz * sa) * sr); return o; };
        for (let i = 0; i < 14; i++) { at(.046, i * TAU / 14, tmp); bill(cx + tmp.x * D, cy + tmp.y * D, cz + tmp.z * D, .028 * D, cBead, 1.1 * ck * (.85 + .15 * Math.sin(now * 2.6 + i * 2.1))); }
        for (const a of [.4, 1.9, 3.5, 5]) {
          at(.075, a, tmp); const rx = tmp.x - sx, ry = tmp.y - sy, rz = tmp.z - sz, l = Math.hypot(rx, ry, rz) || 1, h = .035 * D / l;
          streak(cx + tmp.x * D + rx * h, cy + tmp.y * D + ry * h, cz + tmp.z * D + rz * h, cx + tmp.x * D - rx * h, cy + tmp.y * D - ry * h, cz + tmp.z * D - rz * h, .018 * D, cStream, .6 * ck);
        }
      }
      for (const r0 of [ev.r1, ev.r2]) {
        const a = t - r0; if (a < 0 || a > 1) continue;
        v1.set(sd.z, 0, -sd.x).normalize(); v2.crossVectors(v1, sd); const ca = Math.cos(2.2), sa = Math.sin(2.2), cr = Math.cos(.036), sr = Math.sin(.036);
        tmp.set(sd.x * cr + (v1.x * ca + v2.x * sa) * sr, sd.y * cr + (v1.y * ca + v2.y * sa) * sr, sd.z * cr + (v1.z * ca + v2.z * sa) * sr);
        bill(cx + tmp.x * D, cy + tmp.y * D, cz + tmp.z * D, .05 * D, cWhite, (red ? 1 : 3) * Math.sin(Math.PI * a));
      }
    }
    /* aurora */
    if (aA > 0) { aurora.visible = true; aurora.position.copy(cam.position); aurora.scale.setScalar(4.2 * W.fog); auMat.uniforms.uA.value = aA; } else aurora.visible = false;
    /* commit */
    if (gN > 0) { glow.count = gN; glow.instanceMatrix.needsUpdate = true; glow.instanceColor.needsUpdate = true; glow.visible = true; } else { glow.count = 0; glow.visible = false; }
    if (aN > 0) { ashM.count = aN; ashM.instanceMatrix.needsUpdate = true; ashM.instanceColor.needsUpdate = true; ashM.visible = true; } else { ashM.count = 0; ashM.visible = false; }
    liveN = gN + aN;
  });

  /* ---------------------------------------------------------------- pause page and debug handle */
  m.css('.m-sky-events-dim b{color:var(--bone-dim)}');
  m.panel({ title: 'Sky', order: 70, render(el) {
    const row = (label, val, dim) => { const r = document.createElement('div'); r.className = 'prow' + (dim ? ' m-sky-events-dim' : ''); r.appendChild(document.createTextNode(label)); const b = document.createElement('b'); b.textContent = val; r.appendChild(b); el.appendChild(r); };
    const h = document.createElement('div'); h.className = 'phead'; h.textContent = 'Seen on this device'; el.appendChild(h);
    for (const n of NAMES) { const c = prof.seen[n] || 0; row(DISPLAY[n], c > 0 ? 'Seen ' + c : 'Not yet', c === 0); }
    row('Shooting stars', String(prof.stars || 0), false);
    const p = document.createElement('div'); p.className = 'pnote'; p.textContent = 'Rare skies come by luck. Meteors and auroras need a deep night; an eclipse needs the high sun.'; el.appendChild(p);
  } });

  window.__sky_events = {
    start(name) { if (S.mode === 'title' || NAMES.indexOf(name) < 0) return false; begin(name); return true; },
    end() { if (ev) endEvent(); },
    star() { return loneStar(); },
    cd(s) { run.cd = s; rollT = 0; },
    state() { return { ev: ev ? ev.name : null, t: ev ? ev.t : 0, k: kk, cd: run.cd, n: run.n, live: liveN, log: log.slice(), seen: Object.assign({}, prof.seen), stars: prof.stars }; }
  };
});
