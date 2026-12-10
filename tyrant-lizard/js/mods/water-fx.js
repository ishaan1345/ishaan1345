'use strict';
/* Tyrant Lizard · water-fx — water feels wet: ripple rings at every footfall and entry, a V of foam behind
   anything wading, droplets shaken off on leaving, and a soft glitter along the shallows ahead of the camera.
   One instanced draw call, scaled to body size; a rex throws big slow rings, a hatchling tiny quick ones. */
G.mod('water-fx', m => {
  const T = THREE, { clamp, lerp, sstep, rnd } = G, P = G.P, W = G.world;
  m.run({}); m.profile({ v: 1 });
  const reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const RING = 0, STREAK = 1, GLINT = 2, LO = [0, 96, 192], SIZE = [96, 96, 64], N = 256, PI = Math.PI;
  let glints = 0, level = 2, lowQ = G.quality === 0, lastN = 0, clock = 0, npcSnd = -9, gen = 1;
  const getMode = m.setting({ key: 'water', label: 'Water effects', values: ['Full', 'Light', 'Off'], def: 'Full', onChange: v => { level = v === 'Off' ? 0 : v === 'Light' ? 1 : 2; } });
  const readMode = () => { const v = getMode(); level = v === 'Off' ? 0 : v === 'Light' ? 1 : 2; };
  m.on('quality', q => { lowQ = !q; });

  /* ---- one instanced draw call: rings, streaks and glints drawn procedurally ---- */
  const geo = new T.PlaneGeometry(1, 1); geo.rotateX(-PI / 2);
  const aP = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4); aP.setUsage(T.DynamicDrawUsage); geo.setAttribute('aP', aP);
  const cFoamDay = G.col(0xeafaf6), cFoamNight = G.col(0x9fb8d6), cGlDay = G.col(0xfff1c9), cGlNight = G.col(0xbcd0ff);
  const uni = { uFoam: { value: new T.Color() }, uGlint: { value: new T.Color() }, uInt: { value: 1 } };
  const mat = new T.ShaderMaterial({
    uniforms: uni, transparent: true, depthWrite: false, depthTest: true, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide,
    vertexShader: 'attribute vec4 aP; varying vec2 vUv; varying vec4 vP; void main(){ vUv = uv; vP = aP; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform vec3 uFoam; uniform vec3 uGlint; uniform float uInt; varying vec2 vUv; varying vec4 vP;\n' +
      'void main(){ float a = 0.; float k = vP.x;\n' +
      ' if (k < .5) { float r = length(vUv - .5) * 2.; float w = .05 + .05 * vP.y; a = 1. - smoothstep(0., w, abs(r - .88)); a += .35 * (1. - smoothstep(0., w * 1.4, abs(r - .62))) * (1. - vP.y); }\n' +
      ' else if (k < 1.5) { float u = vUv.x; float v = vUv.y; float ac = 1. - smoothstep(0., .5, abs(v - .5)); float al = smoothstep(0., .3, u) * (1. - smoothstep(.6, 1., u)); a = ac * ac * al * (.75 + .25 * sin(u * 18. + vP.w * 40.)); }\n' +
      ' else { vec2 d = abs(vUv - .5) * 2.; float arms = max(1. - smoothstep(0., .14, d.x), 1. - smoothstep(0., .14, d.y)) * (1. - max(d.x, d.y)); float core = 1. - smoothstep(0., .35, length(d)); a = clamp(arms * arms + core * .6, 0., 1.); }\n' +
      ' a *= vP.z; if (a < .004) discard;\n' +
      ' vec3 c = (k > 1.5 ? uGlint : uFoam) * uInt; gl_FragColor = vec4(c, clamp(a, 0., 1.));\n' +
      ' #include <tonemapping_fragment>\n #include <encodings_fragment>\n}'
  });
  const mesh = new T.InstancedMesh(geo, mat, N); mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.count = 0; mesh.visible = false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); G.scene.add(mesh);

  const items = []; for (let i = 0; i < N; i++) items.push({ on: false, kind: 0, x: 0, z: 0, rot: 0, s1: 1, s2: 1, a: 0, life: 1, a0: 0, f: 0, t: 0, vx: 0, vz: 0, seed: 0 });
  const mx = new T.Matrix4(), q = new T.Quaternion(), pos = new T.Vector3(), scl = new T.Vector3(), up = new T.Vector3(0, 1, 0), dir3 = new T.Vector3();
  const cFoam = new T.Color(), cSun = new T.Color();

  function slotFor(kind) {
    const lo = LO[kind]; let cap = SIZE[kind];
    if (kind !== GLINT && (level === 1 || lowQ)) cap >>= 1;
    let old = lo, oa = -1e9;
    for (let i = lo; i < lo + cap; i++) { const it = items[i]; if (!it.on) return it; if (it.a > oa) { oa = it.a; old = i; } }
    return items[old];
  }
  function put(kind, x, z, rot, s1, s2, f, t, life, a0, delay) {
    const it = slotFor(kind), slow = reduce && kind === RING ? 2.2 : 1;
    it.on = true; it.kind = kind; it.x = x; it.z = z; it.rot = rot; it.s1 = s1; it.s2 = s2; it.f = f; it.t = t; it.life = life * slow; it.a0 = a0;
    it.a = -(delay || 0); it.vx = 0; it.vz = 0; it.seed = Math.random(); return it;
  }
  const ring = (x, z, r0, r1, life, a0, delay) => put(RING, x, z, 0, 0, 0, r0, r1, life, a0, delay);
  const depthAt = (x, z) => G.WATER - G.groundY(x, z);
  function splash(x, z, n, sc, y, dx, dz) { try { G.fx.burst('splash', x, y === undefined ? G.WATER + .05 : y, z, reduce ? Math.max(1, n >> 1) : (level === 1 ? Math.max(1, n >> 1) : n), sc, dx || 0, dz || 0); } catch (e) {} }
  function wake(x, z, hd, L, v, run, swim) {
    const base = hd + PI, len = Math.max(.45, .6 * L), wid = Math.max(.06, .1 * L) * (swim ? 1.6 : 1), drift = reduce ? 0 : .35 * Math.sqrt(L) + .3;
    const a0 = .55 * sstep(.35, Math.max(1, .8 * run), v) + (swim ? .1 : 0), life = swim ? 1.9 : 1.5, bx = x - Math.sin(hd) * .35 * L, bz = z - Math.cos(hd) * .35 * L;
    for (let s = -1; s <= 1; s += 2) {
      const a = base + s * .34, dx = Math.sin(a), dz = Math.cos(a);
      const it = put(STREAK, bx + dx * len * .5, bz + dz * len * .5, Math.atan2(-dz, dx), len, wid, 0, 0, life, a0);
      it.vx = dx * drift; it.vz = dz * drift;
    }
  }

  /* ---- wader records ---- */
  const mk = () => ({ gen: 0, px: 0, pz: 0, v: 0, hd: 0, wet: false, wetT: 0, acc: 0, wakeAcc: 0, idleT: 0, pend: 0, pn: 0, pxx: 0, pzz: 0, py: 0, pdx: 0, pdz: 0, fake: false, vx: 0, vz: 0, left: 0 });
  const recP = mk(), recF = mk(), recX = mk(), npcRec = new WeakMap();
  let fakeL = 1;

  function shake(r, x, z, L, near) {
    if (!near) return;
    const y = Math.max(G.groundY(x, z), G.WATER) + .45 * L, n = clamp(Math.round(6 + L * 1.2), 6, 16), sc = clamp(L * .12, .15, 1);
    try { G.fx.burst('splash', x, y, z, reduce || level === 1 ? n >> 1 : n, sc, Math.sin(r.hd) * .5, Math.cos(r.hd) * .5); } catch (e) {}
    r.pend = .35; r.pn = n >> 1; r.pxx = x; r.pzz = z; r.py = y; r.pdx = Math.sin(r.hd) * .5; r.pdz = Math.cos(r.hd) * .5; r.pSc = sc;
    ring(x, z, .1 * L, .8 * L + .3, 1, .5);
  }
  function wader(r, x, z, L, dt, big, isP, dist) {
    if (r.pend > 0) { r.pend -= dt; if (r.pend <= 0) try { G.fx.burst('splash', r.pxx, r.py, r.pzz, reduce || level === 1 ? Math.max(1, r.pn >> 1) : r.pn, r.pSc, r.pdx, r.pdz); } catch (e) {} }
    const dx = x - r.px, dz = z - r.pz, d = Math.sqrt(dx * dx + dz * dz), dep = r.fake ? (r.left > 0 ? .5 : 0) : depthAt(x, z);
    const wet = dep > .02, fresh = r.gen !== gen || d > Math.max(4, 3 * L);
    r.px = x; r.pz = z;
    if (fresh) { r.gen = gen; r.v = 0; r.wet = wet; r.wetT = 0; r.acc = r.wakeAcc = 0; r.idleT = rnd(.2, 1); return; }
    r.v = lerp(r.v, d / dt, .35); if (d > .002) r.hd = Math.atan2(dx, dz);
    const v = r.v, swim = dep > .3 * L, near = dist < .5 * W.fogVis;
    if (wet && !r.wet) {
      r.wetT = 0; r.acc = r.wakeAcc = 0; r.idleT = rnd(.4, 1);
      if (v > .5) {
        const R = Math.min(1.4 * L + .8, 10); ring(x, z, .12 * L, R, 1.3, .8); ring(x, z, .12 * L, R, 1.3, .55, .14);
        splash(x, z, clamp(Math.round(4 + L * .8), 4, 14), clamp(L * .2, .2, 1.8));
        try {
          if (isP) { if (G.S.mode === 'play') G.audio.splash(clamp(L / 6, .25, 1)); }
          else { const vol = clamp(1 - dist / (W.fog * .4), 0, 1) * .5; if (vol > .1 && L > 1 && clock - npcSnd > .25) { npcSnd = clock; G.audio.splash(vol); } }
        } catch (e) {}
      }
    } else if (!wet && r.wet && r.wetT >= .6) shake(r, x, z, L, near);
    r.wet = wet;
    if (!wet) return;
    r.wetT += dt;
    if (!big && v > .4) {
      r.acc += d; const stride = Math.max(.25, .7 * L);
      if (r.acc >= stride) { r.acc = 0; ring(x, z, .12 * L, Math.min(.55 * L + .3, 9), .9, isP || r.fake ? .7 : .55); if (!isP) splash(x, z, 2, clamp(L * .2, .12, .5)); }
    }
    if (v > .35) {
      r.wakeAcc += d;
      if (r.wakeAcc >= clamp(.35 * L, .2, 3)) { r.wakeAcc = 0; wake(x, z, r.hd, L, v, isP ? P.run : 6, swim); }
    } else if (v < .3) {
      r.idleT -= dt;
      if (r.idleT <= 0) {
        r.idleT = (swim ? 1.1 : 1.6) * rnd(.85, 1.2);
        if (swim) ring(x, z, .15 * L, .7 * L, 2.2, .5); else ring(x, z, .15 * L, .9 * L + .4, 2.2, .35);
      }
    }
  }

  m.on('step', (who, x, z, L) => {
    if (!level || (G.S.mode !== 'play' && G.S.mode !== 'intro' && G.S.mode !== 'apex')) return;
    const fx = G.focus; if (!fx) return;
    if (who === P) { if (!P.dead && depthAt(x, z) > .02) ring(x, z, .12 * L, Math.min(.55 * L + .3, 9), .9, .7); return; }
    if (!who || who.dead || Math.hypot(x - fx.x, z - fx.z) > .6 * W.fogVis || depthAt(x, z) <= .02) return;
    ring(x, z, .12 * L, Math.min(.55 * L + .3, 9), .9, .7);
    splash(x, z, clamp(Math.round(2 + L * .3), 2, 6), clamp(L * .18, .15, 1.6));
  });
  const reset = () => {
    gen++; for (const it of items) it.on = false; mesh.count = 0; mesh.visible = false; lastN = 0; glints = 0; recX.left = 0;
  };
  m.on('enter', reset);
  m.on('mode', () => { gen++; });

  function glint(day, target, cx, cz, yaw, hfov, Rg) {
    for (let k = 0; k < 4 && glints < target; k++) {
      const a = yaw + rnd(-hfov, hfov) * .95, D = rnd(3, Rg), x = cx + Math.sin(a) * D, z = cz + Math.cos(a) * D, gy = G.groundY(x, z);
      if (gy > G.WATER - .02 || gy < G.WATER - 1.2) continue;
      const it = put(GLINT, x, z, rnd(0, PI), clamp(.03 * D, .12, 1), 0, 0, 0, rnd(1.2, 2.4), rnd(.5, .95) * Math.max(.25, .25 + .75 * day) * (1 - sstep(.6 * Rg, Rg, D)), 0);
      it.s2 = it.s1; glints++;
    }
  }

  m.on('frame', (dt, mode, sdt) => {
    readMode();
    if (!level) { if (mesh.visible) { mesh.visible = false; mesh.count = 0; lastN = 0; } return; }
    if (!(dt > 1e-4)) return;
    clock += dt;
    const fx = G.focus; if (!fx || !G.cam) return;
    const day = W.day, emit = mode === 'play' || mode === 'intro' || mode === 'apex' || mode === 'title';
    if (emit) {
      if (mode === 'title') wader(recF, fx.x, fx.z, fx.L, dt, false, false, 0);
      else if (!P.dead) wader(recP, P.x, P.z, P.L, dt, true, true, Math.hypot(P.x - fx.x, P.z - fx.z));
      if (recX.left > 0 || recX.wet) {
        recX.left -= dt; const live = recX.left > 0;
        const nx = recX.px + (live ? recX.vx * dt : 0), nz = recX.pz + (live ? recX.vz * dt : 0);
        wader(recX, nx, nz, fakeL, dt, false, false, Math.hypot(nx - fx.x, nz - fx.z));
      }
      const list = G.npcs; let cnt = 0;
      for (let i = 0; i < list.length && cnt < 12; i++) {
        const n = list[i]; if (!n || n.dead || n.alive === false) continue;
        const d = Math.hypot(n.x - fx.x, n.z - fx.z); if (d > .6 * W.fogVis) continue;
        cnt++; let r = npcRec.get(n); if (!r) { r = mk(); npcRec.set(n, r); }
        wader(r, n.x, n.z, n.L, dt, n.L > 5, false, d);
      }
    }
    /* shoreline glints */
    if (level === 2) {
      const target = Math.round(Math.max(10, 40 * (.2 + .8 * day)) * (lowQ ? .4 : 1));
      if (glints < target) {
        const cam = G.cam; cam.getWorldDirection(dir3);
        glint(day, target, cam.position.x, cam.position.z, Math.atan2(dir3.x, dir3.z), Math.atan(Math.tan(cam.fov * PI / 360) * cam.aspect), clamp(12 + 4 * fx.L, 14, 50));
      }
    }
    /* age and pack live items */
    const fv = W.fogVis; let n = 0;
    for (let i = 0; i < N; i++) {
      const it = items[i]; if (!it.on) continue;
      it.a += sdt; if (it.a < 0) continue;
      const t = it.a / it.life;
      if (t >= 1) { it.on = false; if (it.kind === GLINT) glints--; continue; }
      let al, rot = it.rot, sx, sz;
      if (it.kind === RING) {
        const e = 1 - (1 - t) * (1 - t), rad = it.f + (it.t - it.f) * e; sx = sz = 2 * rad / .88;
        al = it.a0 * sstep(0, .08, t) * Math.pow(1 - t, 1.5);
      } else if (it.kind === STREAK) {
        it.x += it.vx * sdt; it.z += it.vz * sdt; sx = it.s1 * (1 + .7 * t); sz = it.s2 * (1 + .4 * t);
        al = it.a0 * sstep(0, .1, t) * Math.pow(1 - t, 1.5);
      } else {
        sx = sz = it.s1 * 2;
        if (reduce) al = it.a0 * sstep(0, .25, t) * (1 - sstep(.6, 1, t)); else { const s = Math.sin(PI * t); al = it.a0 * s * s; }
      }
      const dx = it.x - fx.x, dz = it.z - fx.z;
      al *= 1 - sstep(.7 * fv, fv, Math.sqrt(dx * dx + dz * dz));
      if (al <= .002) continue;
      pos.set(it.x, G.WATER + .05, it.z); q.setFromAxisAngle(up, rot); scl.set(sx, 1, sz);
      mesh.setMatrixAt(n, mx.compose(pos, q, scl));
      const o = n * 4; aP.array[o] = it.kind; aP.array[o + 1] = t; aP.array[o + 2] = al; aP.array[o + 3] = it.seed; n++;
    }
    mesh.count = n; mesh.visible = n > 0;
    if (n > 0 || lastN > 0) { mesh.instanceMatrix.needsUpdate = true; aP.needsUpdate = true; }
    lastN = n;
    if (n > 0) {
      const night = W.night, dusk = .3 * (1 - night) * (1 - day);
      cFoam.copy(cFoamDay).lerp(cFoamNight, night);
      try { cSun.copy(G.light.sun.color); cFoam.lerp(cSun, dusk); } catch (e) {}
      uni.uFoam.value.copy(cFoam); uni.uGlint.value.copy(cGlDay).lerp(cGlNight, night); uni.uInt.value = .85 * (.55 + .45 * day);
    }
  });

  /* ---- debug handle ---- */
  window.__water_fx = {
    fake(L, secs, speed) {
      L = L || 1; secs = secs || 5; speed = speed || 3; const fx = G.focus; G.cam.getWorldDirection(dir3);
      const yaw = Math.atan2(dir3.x, dir3.z), D = 8 + 2 * L, h = speed * secs / 2, px = Math.cos(yaw), pz = -Math.sin(yaw);
      fakeL = L; recX.fake = true; recX.gen = 0; recX.left = secs; recX.wet = false;
      recX.px = fx.x + Math.sin(yaw) * D - px * h; recX.pz = fx.z + Math.cos(yaw) * D - pz * h; recX.vx = px * speed; recX.vz = pz * speed; return [recX.px, recX.pz];
    },
    ring(x, z, r) { ring(x, z, r * .15, r, 1.2, .7); },
    shake() { const fx = G.focus; recF.hd = 0; shake(recF, fx.x, fx.z, fx.L, true); },
    glints() { const fx = G.focus, cam = G.cam; cam.getWorldDirection(dir3); const Rg = clamp(12 + 4 * fx.L, 14, 50), hf = Math.atan(Math.tan(cam.fov * PI / 360) * cam.aspect), yaw = Math.atan2(dir3.x, dir3.z); for (let i = 0; i < 60; i++) glint(W.day, 40, cam.position.x, cam.position.z, yaw, hf, Rg); return glints; },
    stats() { let r = 0, s = 0, g = 0; for (let i = 0; i < N; i++) if (items[i].on) { if (i < 96) r++; else if (i < 192) s++; else g++; } return { rings: r, streaks: s, glints: g, n: mesh.count, drawCalls: 1, setting: getMode() }; },
    setMode(v) { level = v === 'Off' ? 0 : v === 'Light' ? 1 : 2; try { const st = G.modData.profile._settings; if (st) st['water-fx.water'] = v; } catch (e) {} }
  };
});
