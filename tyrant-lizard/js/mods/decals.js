'use strict';
/* Tyrant Lizard · decals — the world remembers you: three-toed footprints behind you and big animals, dark stains
   where kills happen, dusty drag marks where bodies fall. One instanced mesh, 300 slots, purely visual, fades away. */
G.mod('decals', m => {
  const T = THREE, { clamp, rnd, lerp, sstep, TAU } = G, W = G.world;
  const PRINT_CAP = 220, CAP = 300, MARK_END = 300;
  const KIND_PRINT = 0, KIND_BLOOD = 1, KIND_SCUFF = 2;
  /* per kind: life s, max alpha, fade-in s, fade-out start (fraction of life) */
  const LIFE = [40, 70, 18], A0 = [.6, .8, .55], FIN = [.12, .4, .35], FOUT = [.55, .6, .4];
  const getMode = m.setting({ key: 'stains', label: 'Tracks and stains', values: ['All', 'Tracks only', 'Off'], def: 'All' });
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  /* ---- slot records, preallocated ---- */
  const on = new Uint8Array(CAP), kind = new Uint8Array(CAP), age = new Float32Array(CAP);
  let pc = 0, mc = PRINT_CAP, pHigh = 0, mHigh = 0, dirty = false, mesh = null, ap = null, uni = null;
  const mx = new T.Matrix4(), qa = new T.Quaternion(), qb = new T.Quaternion(), pos = new T.Vector3(), scl = new T.Vector3();
  const nrm = new T.Vector3(), UP = new T.Vector3(0, 1, 0), YAXIS = new T.Vector3(0, 1, 0);
  let acc = 0, npcPrints = 0, footFlip = false, lastSet = 'All', lastFx = 0, lastFz = 0, titleDist = 0, haveLast = false;

  /* ---- atlas: 4 x 2 cells of 128 px. Greyscale luminance + alpha shape; colour comes from the shader ---- */
  function buildAtlas() {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    const c = cv.getContext('2d');
    let seed = 20240611; const r = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const grey = (v, a) => 'rgba(' + v + ',' + v + ',' + v + ',' + a + ')';
    const cell = (i, fn) => { c.save(); c.translate((i % 4) * 128, Math.floor(i / 4) * 128); c.beginPath(); c.rect(0, 0, 128, 128); c.clip(); fn(); c.restore(); };
    const toe = (x0, y0, x1, y1, w) => {          // tapered toe, wide at (x0,y0), pointed at (x1,y1)
      const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy), nx = -dy / d, ny = dx / d;
      c.beginPath(); c.moveTo(x0 + nx * w, y0 + ny * w); c.lineTo(x1 + nx * w * .35, y1 + ny * w * .35); c.lineTo(x1 - nx * w * .35, y1 - ny * w * .35); c.lineTo(x0 - nx * w, y0 - ny * w);
      c.arc(x0, y0, w, Math.atan2(-ny, -nx), Math.atan2(ny, nx), true); c.closePath(); c.fill();
    };
    const claw = (x0, y0, x1, y1, w) => {         // small dark claw tip beyond the toe
      const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy), nx = -dy / d, ny = dx / d;
      c.beginPath(); c.moveTo(x1 + nx * w * .4, y1 + ny * w * .4); c.lineTo(x1 + dx / d * 9, y1 + dy / d * 9); c.lineTo(x1 - nx * w * .4, y1 - ny * w * .4); c.closePath(); c.fill();
    };
    const toes = [[64, 78, 64, 24, 8], [50, 84, 30, 40, 7], [78, 84, 98, 40, 7]];
    const foot = (ox, oy) => {
      c.beginPath(); c.ellipse(64 + ox, 92 + oy, 17, 14, 0, 0, TAU); c.fill();
      for (const t of toes) toe(t[0] + ox, t[1] + oy, t[2] + ox, t[3] + oy, t[4]);
    };
    cell(0, () => {
      c.fillStyle = grey(255, .35); foot(-3, -3);                      // pressed rim on the sun side
      const g = c.createRadialGradient(64, 70, 6, 64, 70, 54); g.addColorStop(0, grey(170, 1)); g.addColorStop(1, grey(105, 1));
      c.fillStyle = g; foot(0, 0);
      c.fillStyle = grey(40, 1); for (const t of toes) claw(t[0], t[1], t[2], t[3], t[4]);
    });
    cell(1, () => {
      const lobe = (ox, oy) => { c.beginPath(); c.ellipse(64 + ox, 66 + oy, 21, 38, 0, 0, TAU); c.fill(); };
      c.fillStyle = grey(255, .35); lobe(-3, -3);
      const g = c.createRadialGradient(64, 66, 6, 64, 66, 48); g.addColorStop(0, grey(170, 1)); g.addColorStop(1, grey(105, 1));
      c.fillStyle = g; c.beginPath(); c.ellipse(64, 66, 40, 42, 0, 0, TAU); c.fill();
      c.strokeStyle = grey(70, 1); c.lineWidth = 5; c.beginPath(); c.moveTo(64, 30); c.lineTo(64, 98); c.stroke();   // split hoof
      c.strokeStyle = grey(255, .3); c.lineWidth = 3; c.beginPath(); c.ellipse(61, 63, 38, 40, 0, Math.PI * .95, Math.PI * 1.6); c.stroke();
    });
    cell(2, () => {
      const blob = (x, y, rad, a) => {
        const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, grey(150, a)); g.addColorStop(.7, grey(190, a * .9)); g.addColorStop(1, grey(220, 0));
        c.fillStyle = g; c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill();
      };
      for (let i = 0; i < 6; i++) { const a = r() * TAU, d = r() * 16; blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 26 + r() * 10, 1); }
      for (let i = 0; i < 12; i++) { const a = r() * TAU, d = 28 + r() * 10; blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 5 + r() * 7, .85); }   // ragged edge
      blob(64, 64, 20, 1);
    });
    cell(3, () => {
      const drop = (x, y, rad) => { const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, grey(150, 1)); g.addColorStop(.75, grey(190, .95)); g.addColorStop(1, grey(220, 0)); c.fillStyle = g; c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill(); };
      const n = 7 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) { const a = r() * TAU, d = 8 + r() * 44; drop(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 3 + r() * 9); }
      c.strokeStyle = grey(170, .9); c.lineCap = 'round';
      for (let i = 0; i < 2; i++) { const a = r() * TAU, d0 = 10 + r() * 10; c.lineWidth = 3 + r() * 2; c.beginPath(); c.moveTo(64 + Math.cos(a) * d0, 64 + Math.sin(a) * d0); c.lineTo(64 + Math.cos(a) * (d0 + 22 + r() * 12), 64 + Math.sin(a) * (d0 + 22 + r() * 12)); c.stroke(); }
    });
    const scuff = (i, streaks, flip) => cell(i, () => {
      c.lineCap = 'round';
      for (let k = 0; k < streaks; k++) {
        const x = 22 + (k + r() * .6) * (84 / streaks), bend = (r() - .5) * 26 * (flip ? -1 : 1), w = 3 + r() * 5;
        const y0 = 14 + r() * 14, y1 = 100 + r() * 14;
        const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, grey(220, 0)); g.addColorStop(.25, grey(235, .9)); g.addColorStop(.7, grey(225, .75)); g.addColorStop(1, grey(220, 0));
        c.strokeStyle = g; c.lineWidth = w; c.beginPath(); c.moveTo(x, y0); c.quadraticCurveTo(x + bend, (y0 + y1) / 2, x + bend * .4, y1); c.stroke();
      }
    });
    scuff(4, 5, false); scuff(5, 4, true);
    const tex = new T.CanvasTexture(cv);
    tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter; tex.magFilter = T.LinearFilter;
    tex.anisotropy = G.quality === 0 ? 1 : Math.min(4, G.renderer && G.renderer.capabilities ? G.renderer.capabilities.getMaxAnisotropy() : 1);
    return tex;
  }

  /* ---- mesh and material ---- */
  try {
    const geo = new T.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    uni = T.UniformsUtils.merge([T.UniformsLib.fog, { uMap: { value: buildAtlas() }, uLit: { value: 1 }, uWet: { value: G.col(0x6a1410) }, uDry: { value: G.col(0x2c0d0a) }, uPrint: { value: G.col(0x3b2a1b) }, uDust: { value: G.col(0xb9a27a) } }]);
    const mat = new T.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, side: T.DoubleSide, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: [
        'attribute vec4 aP;', 'varying vec2 vUv; varying float vA; varying float vK; varying float vMix;',
        '#include <common>', '#include <fog_pars_vertex>',
        'void main() {',
        '  float col = mod(aP.x, 4.); float row = floor(aP.x / 4.);',
        '  vUv = (vec2(col, 1. - row) + (.01 + .98 * uv)) / vec2(4., 2.);',
        '  vA = aP.y; vK = aP.x; vMix = aP.z;',
        '  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.);',
        '  gl_Position = projectionMatrix * mvPosition;',
        '#include <fog_vertex>', '}'].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMap; uniform float uLit; uniform vec3 uWet; uniform vec3 uDry; uniform vec3 uPrint; uniform vec3 uDust;',
        'varying vec2 vUv; varying float vA; varying float vK; varying float vMix;',
        '#include <common>', '#include <fog_pars_fragment>',
        'void main() {',
        '  vec4 t = texture2D(uMap, vUv);',
        '  vec3 tint = vK < 1.5 ? uPrint * 1.5 : (vK < 3.5 ? mix(uWet, uDry, vMix) * 1.25 : uDust * .9);',
        '  gl_FragColor = vec4(tint * t.rgb * uLit, t.a * vA);',
        '  if (gl_FragColor.a < .01) discard;',
        '#include <tonemapping_fragment>', '#include <encodings_fragment>', '#include <fog_fragment>', '}'].join('\n')
    });
    mesh = new T.InstancedMesh(geo, mat, CAP);
    ap = new T.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); ap.setUsage(T.DynamicDrawUsage);
    geo.setAttribute('aP', ap);
    mx.makeScale(0, 0, 0); for (let i = 0; i < CAP; i++) mesh.setMatrixAt(i, mx);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.count = 0; G.scene.add(mesh);
  } catch (e) { mesh = null; m.log('decals disabled: ' + e); }

  /* ---- placement ---- */
  const wet = (x, z) => G.groundY(x, z) > G.WATER + .08;
  const alphaOf = i => {
    const k = kind[i], a = age[i], fin = mq && mq.matches ? 1 : sstep(0, FIN[k], a);
    return A0[k] * fin * (1 - sstep(FOUT[k], 1, a / LIFE[k]));
  };
  function setAlpha(i, night) {
    const o = i * 4;
    if (!on[i]) { ap.array[o + 1] = 0; return; }
    ap.array[o + 1] = alphaOf(i) * night;
    ap.array[o + 2] = kind[i] === KIND_BLOOD ? Math.min(1, age[i] / 20) : 0;
  }
  const nightK = () => 1 - .25 * (W && W.night || 0);

  /* lay one decal; sx across, sz along the heading; mirror flips the texture */
  function place(k, cellIdx, x, z, sx, sz, yaw, mirror) {
    let i;
    if (k === KIND_PRINT) { i = pc; pc = (pc + 1) % PRINT_CAP; if (i + 1 > pHigh) pHigh = i + 1; }
    else { i = mc; mc = mc + 1 >= MARK_END ? PRINT_CAP : mc + 1; if (i - PRINT_CAP + 1 > mHigh) mHigh = i - PRINT_CAP + 1; }
    const big = Math.max(sx, sz), e = Math.max(.15, big * .5);
    G.groundNormal(x, z, e, nrm);
    pos.set(x, G.groundY(x, z) + .05 + .02 * big, z);
    qa.setFromUnitVectors(UP, nrm); qb.setFromAxisAngle(YAXIS, yaw + Math.PI); qa.multiply(qb);
    scl.set(mirror ? -sx : sx, 1, sz);
    mesh.setMatrixAt(i, mx.compose(pos, qa, scl));
    on[i] = 1; kind[i] = k; age[i] = 0; ap.array[i * 4] = cellIdx;
    setAlpha(i, nightK());
    mesh.count = mHigh > 0 ? PRINT_CAP + mHigh : pHigh;
    dirty = true; ap.needsUpdate = true;
  }

  function printSize(L) { return clamp(.1 * L + .12, .16, 1.6); }
  function footprint(x, z, L, th, cellIdx, right) {
    const s = printSize(L), side = (right ? 1 : -1) * .13 * L, fw = -.1 * L, j = .02 * L;
    const px = x + Math.cos(th) * side + Math.sin(th) * fw + rnd(-j, j), pz = z - Math.sin(th) * side + Math.cos(th) * fw + rnd(-j, j);
    if (!wet(px, pz)) return;
    place(KIND_PRINT, cellIdx, px, pz, s * .9, s, th + rnd(-.1, .1), right);
  }

  function blood(x, z, L, rho, fromX, fromZ, hasFrom) {
    if (rho < .5) { const s = clamp(.3 + .25 * L, .25, .9); place(KIND_BLOOD, 2, x, z, s, s, rnd(0, TAU), Math.random() < .5); return; }
    const s = clamp(.45 + .42 * L, .6, 6);
    place(KIND_BLOOD, 2, x, z, s, s, rnd(0, TAU), Math.random() < .5);
    if (G.quality === 0) return;
    const n = 2 + Math.floor(Math.random() * 3), base = hasFrom ? Math.atan2(x - fromX, z - fromZ) : rnd(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = base + (hasFrom ? rnd(-1.1, 1.1) : rnd(0, TAU)), d = rnd(.45, .9) * s, ds = s * rnd(.25, .45), dx = x + Math.sin(a) * d, dz = z + Math.cos(a) * d;
      if (wet(dx, dz)) place(KIND_BLOOD, 3, dx, dz, ds, ds, rnd(0, TAU), Math.random() < .5);
    }
  }
  function scuff(x, z, L, th, scale) {
    if (!wet(x, z)) return;
    place(KIND_SCUFF, G.hash(Math.floor(x * 3), Math.floor(z * 3), 7) > .5 ? 4 : 5, x, z, .7 * L * scale, 1.3 * L * scale, th, false);
  }
  function killMarks(npc, by, rho, bloodOn) {
    const x = npc.x, z = npc.z, L = npc.L || 1;
    if (!wet(x, z)) return;
    const hasFrom = !!(by && typeof by.x === 'number' && typeof by.z === 'number');
    if (bloodOn) blood(x, z, L, rho, hasFrom ? by.x : 0, hasFrom ? by.z : 0, hasFrom);
    if (!bloodOn || L < 2) return;
    const th = npc.th || 0, fx = Math.sin(th), fz = Math.cos(th);
    scuff(x + fx * .2 * L, z + fz * .2 * L, L, th, 1);
    if (L >= 6 && G.quality !== 0) scuff(x + fx * .7 * L, z + fz * .7 * L, L, th, .7);
  }

  /* ---- lifecycle ---- */
  function clear() {
    for (let i = 0; i < CAP; i++) { on[i] = 0; age[i] = 0; }
    pc = 0; mc = PRINT_CAP; pHigh = 0; mHigh = 0; haveLast = false; titleDist = 0; acc = 0;
    if (!mesh) return;
    mx.makeScale(0, 0, 0); for (let i = 0; i < CAP; i++) { mesh.setMatrixAt(i, mx); ap.array[i * 4 + 1] = 0; }
    mesh.count = 0; mesh.instanceMatrix.needsUpdate = true; ap.needsUpdate = true; dirty = false;
  }
  function tick(step) {
    const night = nightK(), live = pHigh + mHigh;
    if (!live) return;
    for (let i = 0; i < CAP; i++) {
      if (!on[i]) continue;
      age[i] += step;
      if (age[i] >= LIFE[kind[i]]) on[i] = 0;
      setAlpha(i, night);
    }
    ap.needsUpdate = true;
  }
  const active = () => mesh && getMode() !== 'Off';

  m.on('enter', () => { try { clear(); } catch (e) { m.log(e); } });
  m.on('step', (who, x, z, L) => {
    if (!active() || !who || G.S.mode !== 'play' || !(L > 0) || who.dead) return;
    const isP = who === G.P;
    let right;
    if (typeof who.stepI === 'number') right = (who.stepI & 1) === 1; else { footFlip = !footFlip; right = footFlip; }
    if (isP) { if (wet(x, z)) footprint(x, z, L, who.th, 0, right); return; }
    if (who.nest || who.ally || L < 3 || npcPrints >= (G.quality === 0 ? 2 : 6)) return;
    const f = G.focus || G.P;
    if (f && Math.hypot(x - f.x, z - f.z) > .85 * (W && W.fogVis || 80)) return;
    npcPrints++;
    footprint(x, z, L, who.th, who.sp && who.sp.diet === 'h' ? 1 : 0, right);
  });
  m.on('kill', (npc, by, rho) => {
    if (!active() || !npc || npc.nest || npc.ally) return;
    const f = G.focus || G.P;
    if (f && Math.hypot(npc.x - f.x, npc.z - f.z) > (W && W.fogVis || 80)) return;
    killMarks(npc, by, rho, getMode() === 'All');
  });
  m.on('frame', (dt, mode) => {
    npcPrints = 0;
    if (!mesh) return;
    const set = getMode();
    if (set !== lastSet) { if (set === 'Off') clear(); else if (set === 'Tracks only') { for (let i = PRINT_CAP; i < CAP; i++) { on[i] = 0; ap.array[i * 4 + 1] = 0; } ap.needsUpdate = true; } lastSet = set; }
    mesh.visible = set !== 'Off';
    if (set === 'Off') return;
    if (mode === 'title') {
      const f = G.focus;
      if (f) {
        if (haveLast) {
          const dx = f.x - lastFx, dz = f.z - lastFz, d = Math.hypot(dx, dz);
          if (d > 8) titleDist = 0; else titleDist += d;
          if (d > 1e-4 && titleDist >= .45 * f.L) { titleDist = 0; footFlip = !footFlip; footprint(f.x, f.z, f.L, Math.atan2(dx, dz), 0, footFlip); }
        }
        lastFx = f.x; lastFz = f.z; haveLast = true;
      }
    } else haveLast = false;
    if (uni) uni.uLit.value = .3 + .7 * (G.light && typeof G.light.day === 'number' ? G.light.day : 1);
    acc += Math.min(dt, .25);
    if (acc >= .1) { const step = acc; acc = 0; tick(step); }
    if (dirty) { mesh.instanceMatrix.needsUpdate = true; dirty = false; }
  });

  /* ---- debug handle ---- */
  window.__decals = {
    mesh,
    stats() { let p = 0, k = 0; for (let i = 0; i < CAP; i++) if (on[i]) { if (i < PRINT_CAP) p++; else k++; } return { prints: p, marks: k, cap: CAP, count: mesh ? mesh.count : 0 }; },
    print(x, z, L, th, c) { try { if (mesh && wet(x, z)) { const s = printSize(L); place(KIND_PRINT, c || 0, x, z, s * .9, s, th || 0, false); } } catch (e) { m.log(e); } },
    blood(x, z, L) { try { if (mesh && wet(x, z)) blood(x, z, L, 1, 0, 0, false); } catch (e) { m.log(e); } },
    scuff(x, z, L, th) { try { if (mesh) scuff(x, z, L, th || 0, 1); } catch (e) { m.log(e); } },
    kill(n) { try { const npc = typeof n === 'string' ? G.npcs.find(o => o.key === n) : n; if (npc && mesh) killMarks(npc, G.P, G.rhoOf ? G.rhoOf(npc) : 1, true); } catch (e) { m.log(e); } },
    clear() { try { clear(); } catch (e) { m.log(e); } },
    fade(secs) { try { tick(secs); if (mesh) mesh.visible = getMode() !== 'Off'; } catch (e) { m.log(e); } }
  };
});
