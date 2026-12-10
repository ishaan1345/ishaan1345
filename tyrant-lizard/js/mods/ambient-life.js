'use strict';
/* Tyrant Lizard · ambient-life — the world is never still: butterflies and pollen by day, dragonflies over water,
   fireflies in the forest at night, and beetles that scatter from every footfall. Follows the camera, title screen included.
   One instanced draw call; purely visual. */
G.mod('ambient-life', m => {
  const T = THREE, { clamp, lerp, rnd, TAU, sstep } = G, W = G.world, F = G.focus;
  const BUTTERFLY = 0, DRAGONFLY = 1, FIREFLY = 2, FLUFF = 3, BEETLE = 4;
  const N = 320;
  let reduced = false;
  try { reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
  let cap = reduced ? 110 : N;

  /* ---- one geometry: a flat pair of wing-kites around a small diamond body ---- */
  const V = [
    0, 0, .1, -1, 0, .7, -.9, 0, 0,   0, 0, .1, -.9, 0, 0, -.1, 0, -.1,   0, 0, -.1, -.9, 0, 0, -.5, 0, -.6,
    0, 0, .1, .9, 0, 0, 1, 0, .7,     0, 0, .1, .1, 0, -.1, .9, 0, 0,     0, 0, -.1, .5, 0, -.6, .9, 0, 0,
    0, .22, 0, .16, 0, 0, 0, 0, .5,   0, .22, 0, 0, 0, .5, -.16, 0, 0,   0, .22, 0, -.16, 0, 0, 0, 0, -.45,   0, .22, 0, 0, 0, -.45, .16, 0, 0,
    0, -.18, 0, 0, 0, .5, .16, 0, 0,  0, -.18, 0, -.16, 0, 0, 0, 0, .5,  0, -.18, 0, 0, 0, -.45, -.16, 0, 0,  0, -.18, 0, .16, 0, 0, 0, 0, -.45
  ];
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(V, 3));
  const mat = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide, fog: true });
  const mesh = new T.InstancedMesh(geo, mat, N); mesh.frustumCulled = false; mesh.renderOrder = 1;
  const arr = mesh.instanceMatrix.array;

  const PAL = [
    [0xf0a030, 0xf2d24a, 0xf4efe0, 0x9fc8e8, 0xd9733a],   // butterflies
    [0x3fb7c8, 0x4f86d6, 0x7bd1a4],                        // dragonflies
    [0xd8f060],                                            // fireflies
    [0xfff6e0, 0xf4e6c0],                                  // seed fluff and pollen
    [0x2a2018, 0x1f2f26, 0x3a2a1c]                         // beetles
  ].map(a => a.map(h => G.col(h)));
  const tint = new T.Color();

  /* ---- pooled state, typed arrays ---- */
  const ty = new Int8Array(N).fill(-1);
  const X = new Float32Array(N), Y = new Float32Array(N), Z = new Float32Array(N), TH = new Float32Array(N);
  const SPD = new Float32Array(N), PH = new Float32Array(N), TURN = new Float32Array(N), TT = new Float32Array(N);
  const GY = new Float32Array(N), A = new Float32Array(N), AX = new Float32Array(N), AZ = new Float32Array(N), SZ = new Float32Array(N);
  for (let i = 0; i < N; i++) { mesh.setColorAt(i, tint.setScalar(1)); }
  let t = 0, tick = 0, cursor = 0;

  const living = () => { let n = 0; for (let i = 0; i < cap; i++) if (ty[i] >= 0) n++; return n; };

  function clear() {
    ty.fill(-1); A.fill(0);
    for (let i = 0; i < N; i++) { const o = i * 16; arr.fill(0, o, o + 16); }
    mesh.instanceMatrix.needsUpdate = true; cursor = 0;
  }

  function setColor(i, kind, boost) {
    const p = PAL[kind]; tint.copy(p[(Math.random() * p.length) | 0]);
    if (boost !== 1) tint.multiplyScalar(boost);
    mesh.setColorAt(i, tint); mesh.instanceColor.needsUpdate = true;
  }

  /* try to place one creature in slot i, somewhere habitable around the focus; returns true on success */
  function place(i, R) {
    const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * R * .95;
    const x = F.x + Math.sin(a) * r, z = F.z + Math.cos(a) * r, gy = G.groundY(x, z), day = W.day, night = W.night, f = G.forest(x, z), q = Math.random();
    let kind = -1;
    if (gy < G.WATER + .05) { if (day > .35 && q < .7) kind = DRAGONFLY; }
    else if (night > .35) kind = f > -.1 ? (q < .85 ? FIREFLY : BEETLE) : (q < .12 ? FIREFLY : q < .4 ? BEETLE : -1);
    else if (day > .35) kind = q < .4 ? (f < .35 ? BUTTERFLY : FLUFF) : q < .8 ? FLUFF : BEETLE;
    if (kind < 0) return false;
    ty[i] = kind; X[i] = x; Z[i] = z; AX[i] = x; AZ[i] = z; GY[i] = gy; Y[i] = gy; A[i] = 0;
    TH[i] = Math.random() * TAU; PH[i] = Math.random() * TAU; TURN[i] = 0; TT[i] = 0; SPD[i] = 0;
    SZ[i] = kind === BUTTERFLY ? rnd(.8, 1.25) : kind === BEETLE ? rnd(.8, 1.3) : rnd(.85, 1.2);
    setColor(i, kind, kind === FIREFLY ? 3.5 : 1);
    return true;
  }

  const wanted = k => k === FIREFLY ? sstep(.2, .4, W.night) : k === BEETLE ? 1 : sstep(.2, .4, W.day);
  const wrap = a => a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a;

  m.on('enter', () => { clear(); });

  /* beetles bolt from footfalls */
  m.on('step', (who, x, z, L) => {
    const reach = 1.2 + (L || 1) * .9;
    for (let i = 0; i < cap; i++) {
      if (ty[i] !== BEETLE) continue;
      const dx = X[i] - x, dz = Z[i] - z, d2 = dx * dx + dz * dz;
      if (d2 < reach * reach) { TH[i] = Math.atan2(dx, dz) + rnd(-.5, .5); SPD[i] = 2.4 + Math.random(); TT[i] = rnd(.6, 1.4); }
    }
  });

  m.on('frame', (dt, mode, sdt) => {
    const d = clamp(sdt === undefined ? dt : sdt, 0, .05); if (d <= 0) return;
    t += d; tick++;
    const k = clamp(.55 + F.L * .28, .7, 4), R = 9 + F.L * 2.4, R2 = R * R, edge = R * .72;
    const day = W.day, flapRate = reduced ? 5 : 9;
    mat.color.setScalar(lerp(.42, 1, day));
    const wx = (.55 + .3 * Math.sin(t * .13)) * k, wz = (.2 + .25 * Math.sin(t * .09 + 1)) * k;

    /* fill empty slots a few at a time (many at once when the field is empty) */
    let dead = 0; for (let i = 0; i < cap; i++) if (ty[i] < 0) dead++;
    let tries = dead > cap * .5 ? 48 : 7;
    for (let n = 0; n < cap && tries > 0 && dead > 0; n++) {
      cursor = (cursor + 1) % cap;
      if (ty[cursor] >= 0) continue;
      tries--; if (place(cursor, R)) dead--;
    }

    for (let i = 0; i < N; i++) {
      const o = i * 16, kind = i < cap ? ty[i] : -1;
      if (kind < 0) { if (arr[o + 5] !== 0) { arr[o + 5] = 0; arr[o] = 0; arr[o + 2] = 0; arr[o + 8] = 0; arr[o + 10] = 0; } continue; }
      let x = X[i], z = Z[i], th = TH[i];
      const dx = x - F.x, dz = z - F.z, dist2 = dx * dx + dz * dz;
      if (dist2 > R2) { ty[i] = -1; continue; }

      /* ground height, refreshed in turns so the cost stays flat */
      if ((i & 7) === (tick & 7)) GY[i] = G.groundY(x, z);
      const gy = GY[i];

      /* fade in on birth, out when the time of day no longer suits it, and thin out toward the field's rim */
      const tgt = wanted(kind);
      A[i] += (tgt - A[i]) * Math.min(1, d * 1.6);
      if (tgt === 0 && A[i] < .02) { ty[i] = -1; continue; }
      const rim = 1 - sstep(edge * edge, R2, dist2);
      const vis = A[i] * rim;

      let spd = SPD[i], sx, sy, sz, y, size = SZ[i] * k;
      PH[i] += d;
      TT[i] -= d;

      if (kind === BEETLE) {
        if (TT[i] <= 0) { TT[i] = rnd(.8, 3); TURN[i] = rnd(-2, 2); spd = Math.random() < .4 ? 0 : rnd(.08, .22) * k; SPD[i] = spd; }
        else if (spd > .3 * k && TT[i] < .5) { SPD[i] = spd *= 1 - d * 4; }
        th += TURN[i] * d * (spd > .02 ? 1 : 0);
        x += Math.sin(th) * spd * d; z += Math.cos(th) * spd * d;
        if (gy < G.WATER + .1) { ty[i] = -1; continue; }
        const s = .07 * size;
        sx = s * .55; sz = s * .95; sy = s * 1.1; y = gy + s * .2;
      } else {
        if (TT[i] <= 0) {
          if (kind === BUTTERFLY) { TT[i] = rnd(.5, 1.4); TURN[i] = rnd(-2.6, 2.6); SPD[i] = rnd(.7, 1.3) * k; }
          else if (kind === DRAGONFLY) { TT[i] = rnd(.3, 1.2); TH[i] = th += rnd(-1.4, 1.4); SPD[i] = Math.random() < .3 ? 0 : rnd(2.5, 4.5) * k; TURN[i] = 0; }
          else if (kind === FIREFLY) { TT[i] = rnd(1, 3); TURN[i] = rnd(-1.2, 1.2); SPD[i] = rnd(.2, .5) * k; }
          else { TT[i] = rnd(1.5, 4); TURN[i] = rnd(-.8, .8); SPD[i] = rnd(.15, .4) * k; }
          spd = SPD[i];
        }
        /* stay around the spot it was born at */
        const ax = AX[i] - x, az = AZ[i] - z, home = kind === FLUFF ? 1e9 : (kind === DRAGONFLY ? 7 : 5) * k;
        if (ax * ax + az * az > home * home) th += wrap(Math.atan2(ax, az) - th) * Math.min(1, d * 3);
        th += TURN[i] * d;
        x += Math.sin(th) * spd * d; z += Math.cos(th) * spd * d;
        if (kind === FLUFF) { x += wx * d; z += wz * d; AX[i] += wx * d; AZ[i] += wz * d; }
        TH[i] = th;
        const base = Math.max(gy, G.WATER);
        if (kind === BUTTERFLY) {
          const flap = Math.abs(Math.sin(PH[i] * flapRate * (.9 + SZ[i] * .1) + i));
          const s = .15 * size; sx = s * (.18 + .82 * flap); sz = s; sy = s;
          y = base + (.7 + .35 * Math.sin(PH[i] * 1.7 + i)) * k * .8 + flap * s * .3;
        } else if (kind === DRAGONFLY) {
          const s = .1 * size; sx = s * (.8 + .2 * Math.sin(PH[i] * 40)); sz = s * 3.2; sy = s * .6;
          y = base + (.55 + .15 * Math.sin(PH[i] * 2.3 + i)) * k;
        } else if (kind === FIREFLY) {
          const glow = clamp(Math.sin(PH[i] * (1.3 + (i % 5) * .13) + i * 1.7) * 1.8 - .2, 0, 1);
          const s = .04 * size * (.15 + .85 * glow); sx = s * .5; sz = s * .5; sy = s * 1.3;
          y = base + (.5 + .45 * Math.sin(PH[i] * .8 + i * .7)) * k * 1.1;
        } else {
          const s = .03 * size; sx = s * .5; sz = s * .5; sy = s * 1.4;
          y = base + (.5 + 1.1 * (.5 + .5 * Math.sin(PH[i] * .45 + i))) * k * .8;
          TH[i] = th += d * 1.5;
        }
      }
      X[i] = x; Z[i] = z; Y[i] = y;
      if (kind === BEETLE) TH[i] = th;
      const c = Math.cos(th), sn = Math.sin(th), v = vis < .02 ? 0 : vis;
      arr[o] = c * sx * v; arr[o + 1] = 0; arr[o + 2] = -sn * sx * v; arr[o + 3] = 0;
      arr[o + 4] = 0; arr[o + 5] = sy * v; arr[o + 6] = 0; arr[o + 7] = 0;
      arr[o + 8] = sn * sz * v; arr[o + 9] = 0; arr[o + 10] = c * sz * v; arr[o + 11] = 0;
      arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  G.scene.add(mesh);
  clear();

  m.on('quality', q => { cap = reduced ? 110 : q ? N : 190; for (let i = cap; i < N; i++) ty[i] = -1; });

  window.__ambient_life = {
    counts() { const c = [0, 0, 0, 0, 0]; for (let i = 0; i < N; i++) if (ty[i] >= 0) c[ty[i]]++; return c; },
    living,
    plant(kind, x, z) { for (let i = 0; i < cap; i++) if (ty[i] < 0 || ty[i] === BEETLE) { ty[i] = kind; X[i] = AX[i] = x; Z[i] = AZ[i] = z; GY[i] = G.groundY(x, z); A[i] = 1; SZ[i] = 1; PH[i] = 0; TT[i] = 5; SPD[i] = 0; setColor(i, kind, kind === FIREFLY ? 3.5 : 1); return i; } return -1; }
  };
});
