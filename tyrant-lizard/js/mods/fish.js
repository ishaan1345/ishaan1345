'use strict';
/* Tyrant Lizard · fish — shoals of dark fish darting in the shallows that scatter from you, and silver leapers.
   Wade into a shoal and you snap one up on your own: a small heal and a sliver of growth. A leaper caught
   in mid-air is worth double. A dependable early larder that makes rivers worth visiting. */
G.mod('fish', m => {
  const T = THREE, { clamp, rnd, TAU } = G, P = G.P, S = G.S, W = G.world;
  const run = m.run({ caught: 0, air: 0 });
  const prof = m.profile({ total: 0, best: 0, air: 0, told: 0 });
  const GAIN = [0.025, 0.02, 0.012, 0.008, 0.005, 0.004];
  const CAP = [3, 3, 3, 2, 2, 2];
  const NS = 4, PER = 12, NF = NS * PER, NJ = 4;
  const HIDE = 2;                                  // fish flag: 0 free, 1 swimming, 2 in the air

  /* ---- geometry: one low-poly fish, unit length along +Z, shared by both meshes ---- */
  const dark = G.col(0x4f6a6b);
  const geo = (() => {
    const body = new T.SphereGeometry(.5, 6, 3); body.scale(.28, .22, 1);
    const tail = new T.ConeGeometry(.2, .32, 3); tail.rotateX(Math.PI / 2); tail.scale(.25, 1, 1); tail.translate(0, 0, -.58);
    const fin = new T.ConeGeometry(.08, .18, 3); fin.translate(0, .12, .05);
    const silver = G.col(0xc7d3cf), belly = G.col(0xe8eeeb);
    return G.merge([
      { g: body, c: (x, y) => y < 0 ? belly : silver },
      { g: tail, c: dark }, { g: fin, c: dark }]);
  })();
  const shoalMat = new T.MeshPhongMaterial({ color: 0xffffff, flatShading: true, transparent: true, opacity: .7, depthWrite: false, shininess: 10 });
  const leapMat = new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 90, specular: G.col(0xffffff) });
  const shoalMesh = new T.InstancedMesh(geo, shoalMat, NF), leapMesh = new T.InstancedMesh(geo, leapMat, NJ);
  const tmpC = new T.Color();
  shoalMesh.setColorAt(0, tmpC);
  for (const mesh of [shoalMesh, leapMesh]) { mesh.frustumCulled = false; mesh.count = 0; G.scene.add(mesh); }
  shoalMesh.renderOrder = 2;
  const sMat = shoalMesh.instanceMatrix.array, sCol = shoalMesh.instanceColor.array;

  /* ---- pools: shoal k owns fish indices PER*k .. PER*k+PER-1 ---- */
  const shoals = [], jumpers = [];
  for (let k = 0; k < NS; k++) shoals.push({ on: false, leave: false, gen: 0, k, n: 0, cx: 0, cz: 0, th: 0, turn: 0, R: 1, FL: .2, vc: .4, bites: 0, a: 0, look: 0 });
  for (let i = 0; i < NJ; i++) jumpers.push({ on: false, frozen: false, sh: null, gen: 0, fi: -1, x0: 0, z0: 0, x1: 0, z1: 0, D: 1, H: 1, T: 1, t: 0, hd: 0, FL: .2 });
  const fx = new Float32Array(NF), fz = new Float32Array(NF), fvx = new Float32Array(NF), fvz = new Float32Array(NF);
  const fh = new Float32Array(NF), fwag = new Float32Array(NF), fdart = new Float32Array(NF), fflee = new Float32Array(NF);
  const fsc = new Float32Array(NF), fsx = new Float32Array(NF), fsz = new Float32Array(NF), flive = new Uint8Array(NF);
  const waterCol = G.col(0x3a7f8c), fishCol = new T.Color(), moon = G.col(0x7d9a9a), wTint = G.col(0xffffff), wMoon = G.col(0x9fb3b8);
  const mx = new T.Matrix4(), q = new T.Quaternion(), eu = new T.Euler(0, 0, 0, 'YXZ'), pos = new T.Vector3(), scl = new T.Vector3();

  let lastMade = null, cd = 0, since = 99, spawnT = 0, jumpT = rnd(3, 6), imm = true, frameN = 0, discT = 0;
  let chipT = 0, chipShown = -1, chipGold = false, chipOn = false, feats = 0;

  const wet = (x, z, d) => G.height(x, z, 1) < G.WATER - d;
  const flBy = L => clamp(.12 + .06 * L, .16, .9);
  const maxN = () => G.quality === 0 ? 7 : 11;
  const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);

  /* ---- HUD chip ---- */
  m.css('.m-fish.chip { pointer-events: none; }');
  const chip = m.hud('tl', 'chip'); chip.hidden = true;
  const chipLab = document.createElement('b'); chipLab.textContent = 'Fish';
  const chipVal = document.createTextNode(' 0'); chip.appendChild(chipLab); chip.appendChild(chipVal);
  function paintChip() {
    const on = chipT > 0, gold = on && chipGold, n = run.caught | 0;
    if (n !== chipShown) { chipShown = n; chipVal.textContent = ' ' + n; }
    if (on !== chipOn) { chipOn = on; chip.hidden = !on; }
    if (gold !== chip.classList.contains('gold')) chip.classList.toggle('gold', gold);
  }

  /* ---- shoals ---- */
  function release(sh) { for (let i = sh.k * PER; i < sh.k * PER + PER; i++) if (flive[i] === 1) flive[i] = 0; sh.on = false; sh.n = 0; }
  function clearAll() {
    for (const sh of shoals) { release(sh); sh.gen++; }
    for (const j of jumpers) j.on = false;
    flive.fill(0); shoalMesh.count = 0; leapMesh.count = 0;
    cd = 0; jumpT = rnd(3, 6); imm = true; chipT = 0; paintChip();
  }
  function makeShoal(cx, cz, L) {
    let sh = null;
    for (const s of shoals) if (!s.on) { sh = s; break; }
    if (!sh) return null;
    const FL = flBy(L), n = Math.min(7 + Math.floor(rnd(0, 5)), maxN());
    lastMade = sh; sh.on = true; sh.leave = false; sh.gen++; sh.n = n; sh.cx = cx; sh.cz = cz; sh.th = rnd(0, TAU); sh.turn = 0; sh.FL = FL;
    sh.R = .8 + 3.5 * FL; sh.vc = .25 + .6 * FL; sh.bites = 0; sh.a = 0; sh.look = rnd(0, .25);
    const b = sh.k * PER, c = Math.cos(sh.th), s = Math.sin(sh.th);
    for (let i = 0; i < PER; i++) {
      const f = b + i;
      if (i >= n) { flive[f] = 0; continue; }
      const r = .8 * sh.R * Math.sqrt(Math.random()), a = rnd(0, TAU);
      fsx[f] = Math.cos(a) * r; fsz[f] = Math.sin(a) * r;
      fx[f] = cx + fsx[f] * c + fsz[f] * s; fz[f] = cz - fsx[f] * s + fsz[f] * c;
      fvx[f] = fvz[f] = 0; fh[f] = sh.th; fwag[f] = rnd(0, TAU); fdart[f] = rnd(.6, 2.2); fflee[f] = 0; fsc[f] = rnd(.85, 1.15); flive[f] = 1;
    }
    return sh;
  }
  function trySpawn(tries, L, fx0, fz0) {
    const rMin = Math.max(3, 2.5 * L), rMax = Math.min(.75 * W.fogVis, 12 + 8 * L);
    if (!(rMax > rMin)) return false;
    const FL = flBy(L), R = .8 + 3.5 * FL, dc = Math.max(.4, .05 * L);
    for (let t = 0; t < tries; t++) {
      const a = rnd(0, TAU), r = rnd(rMin, rMax), x = fx0 + Math.sin(a) * r, z = fz0 + Math.cos(a) * r;
      if (!wet(x, z, dc) || !wet(x + R, z, .25) || !wet(x - R, z, .25) || !wet(x, z + R, .25) || !wet(x, z - R, .25)) continue;
      return !!makeShoal(x, z, L);
    }
    return false;
  }
  const active = () => { let n = 0; for (const sh of shoals) if (sh.on && !sh.leave) n++; return n; };
  function startLeave(sh) { sh.leave = true; }

  /* ---- the leaper ---- */
  const inFlight = () => { for (const j of jumpers) if (j.on) return true; return false; };
  function launch(sh, force, mode, aim) {
    let j = null;
    for (const o of jumpers) if (!o.on) { j = o; break; }
    if (!j) return false;
    const b = sh.k * PER; let fi = -1;
    for (let i = b; i < b + PER; i++) if (flive[i] === 1) { fi = i; break; }
    if (fi < 0) return false;
    const FL = sh.FL;
    let hd = sh.th + rnd(-.5, .5), D = FL * rnd(4, 7) + .4, H = FL * rnd(2.5, 4) + .25;
    const Tm = clamp(.55 + .5 * FL, .6, 1.1);
    let x0 = fx[fi], z0 = fz[fi];
    if (aim) { H = Math.max(.3, aim.y - G.WATER); x0 = aim.x - Math.sin(hd) * D / 2; z0 = aim.z - Math.cos(hd) * D / 2; }
    let x1 = x0 + Math.sin(hd) * D, z1 = z0 + Math.cos(hd) * D;
    if (!force && !wet(x1, z1, .2)) {
      hd += Math.PI; x1 = x0 + Math.sin(hd) * D; z1 = z0 + Math.cos(hd) * D;
      if (!wet(x1, z1, .2)) return false;
    }
    flive[fi] = HIDE;
    Object.assign(j, { on: true, frozen: mode === 'freeze', sh, gen: sh.gen, fi, x0, z0, x1, z1, D, H, T: Tm, t: 0, hd, FL });
    G.fx.burst('splash', x0, G.WATER + .05, z0, 8, Math.max(.3, 1.6 * FL));
    return true;
  }
  function land(j) {
    j.on = false;
    G.fx.burst('splash', j.x1, G.WATER + .05, j.z1, 8, Math.max(.3, 1.6 * j.FL));
    const d = Math.hypot(j.x1 - G.focus.x, j.z1 - G.focus.z), vis = W.fogVis;
    if (d < vis && G.audio && typeof G.audio.splash === 'function') G.audio.splash(.5 * (1 - d / vis));
    if (j.sh.on && j.sh.gen === j.gen && flive[j.fi] === HIDE) { flive[j.fi] = 1; fx[j.fi] = j.x1; fz[j.fi] = j.z1; fvx[j.fi] = fvz[j.fi] = 0; fh[j.fi] = j.hd; }
  }
  function nearestShoal(minA, maxD) {
    const F = G.focus; let best = null, bd = maxD;
    for (const sh of shoals) {
      if (!sh.on || sh.a < minA) continue;
      const d = Math.hypot(sh.cx - F.x, sh.cz - F.z);
      if (d < bd) { bd = d; best = sh; }
    }
    return best;
  }

  /* ---- catching ---- */
  function reward(x, y, z, air) {
    const L = P.L, FL = flBy(L), gain = GAIN[clamp(S.stage | 0, 0, 5)] * (air ? 2 : 1);
    cd = .7;
    G.feed(gain, x, y, z, null);
    G.fx.burst('splash', x, G.WATER + .05, z, 6, Math.max(.3, 1.5 * FL));
    if (G.audio) {
      if (typeof G.audio.splash === 'function') G.audio.splash(clamp(.35 + L / 10, .35, 1));
      if (typeof G.audio.gulp === 'function') G.audio.gulp();
    }
    G.ui.buzz(15);
    const first = (+prof.total || 0) === 0, firstAir = air && (+prof.air || 0) === 0;
    run.caught = (+run.caught || 0) + 1; prof.total = (+prof.total || 0) + 1; prof.best = Math.max(+prof.best || 0, run.caught);
    if (air) { run.air = (+run.air || 0) + 1; prof.air = (+prof.air || 0) + 1; G.ui.float(x, y + .3 * L, z, 'Snatched', ''); }
    chipT = 4; chipGold = air; paintChip();
    G.emit('feat', 'fish:caught', { air, total: run.caught });
    if (first) G.ui.note('First catch', 'The rivers will always feed you.', 'gold');
    if (firstAir) G.ui.note('Snatched from the air', 'A leaping fish, taken mid-arc.', 'gold');
  }
  function catches() {
    const L = P.L, FL = flBy(L), snapR = .35 * L + FL + .3;
    const hx = P.x + Math.sin(P.th) * .4 * L, hz = P.z + Math.cos(P.th) * .4 * L, hy = P.y + .45 * L;
    const lim = 1.3 * snapR;
    for (const j of jumpers) {
      if (!j.on) continue;
      const u = j.frozen ? .5 : j.t / j.T;
      const x = j.x0 + (j.x1 - j.x0) * u, z = j.z0 + (j.z1 - j.z0) * u, y = G.WATER + 4 * j.H * u * (1 - u);
      const dx = x - hx, dy = y - hy, dz = z - hz;
      if (dx * dx + dy * dy + dz * dz < lim * lim) { j.on = false; reward(x, y, z, true); return; }
    }
    for (const sh of shoals) {
      if (!sh.on || sh.a < .5 || Math.hypot(sh.cx - hx, sh.cz - hz) > sh.R + snapR) continue;
      let bi = -1, bd = snapR * snapR;
      for (let i = sh.k * PER; i < sh.k * PER + PER; i++) {
        if (flive[i] !== 1) continue;
        const d = (fx[i] - hx) * (fx[i] - hx) + (fz[i] - hz) * (fz[i] - hz);
        if (d < bd) { bd = d; bi = i; }
      }
      if (bi < 0) continue;
      flive[bi] = 0; sh.bites++;
      reward(fx[bi], G.WATER + .3 * L, fz[bi], false);
      return;
    }
  }

  /* ---- per-frame motion ---- */
  function stepShoal(sh, sdt, F, fleeR, fleeV) {
    sh.a = clamp(sh.a + (sh.leave ? -sdt / 1.2 : sdt / .8), 0, 1);
    const b = sh.k * PER, vc = sh.vc, R = sh.R, FL = sh.FL;
    if (sh.leave) {
      if (sh.a <= 0) { release(sh); return; }
    } else {
      sh.look -= sdt;
      if (sh.look <= 0) {
        sh.look = .25;
        const sx = Math.sin(sh.th), cz0 = Math.cos(sh.th), ahead = R + 1;
        if (!wet(sh.cx, sh.cz, 0)) sh.bites = 3;
        else if (wet(sh.cx + sx * ahead, sh.cz + cz0 * ahead, .35)) sh.turn = 0;
        else {
          const l = sh.th - .8, r = sh.th + .8;
          sh.turn = wet(sh.cx + Math.sin(r) * ahead, sh.cz + Math.cos(r) * ahead, .35) ? 1 : wet(sh.cx + Math.sin(l) * ahead, sh.cz + Math.cos(l) * ahead, .35) ? -1 : 1;
        }
      }
      sh.th += (sh.turn ? sh.turn * 2.2 : rnd(-.6, .6)) * sdt;
      let dx = sh.cx - F.x, dz = sh.cz - F.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.2 * fleeR && dist > .01) {
        dx /= dist; dz /= dist;
        sh.th += clamp(wrap(Math.atan2(dx, dz) - sh.th), -2.2 * sdt, 2.2 * sdt);
        const nx = sh.cx + dx * 1.5 * vc * sdt, nz = sh.cz + dz * 1.5 * vc * sdt;
        if (wet(nx, nz, .25)) { sh.cx = nx; sh.cz = nz; }
      } else { sh.cx += Math.sin(sh.th) * vc * sdt; sh.cz += Math.cos(sh.th) * vc * sdt; }
      if (sh.bites >= 3 || Math.hypot(sh.cx - F.x, sh.cz - F.z) > 1.3 * Math.min(.75 * W.fogVis, 12 + 8 * F.L)) startLeave(sh);
    }
    const c = Math.cos(sh.th), s = Math.sin(sh.th), cruise = 1.6 * vc + 3 * FL, sep = .9 * FL;
    for (let i = 0; i < PER; i++) {
      const f = b + i;
      if (flive[f] !== 1) continue;
      let vx = fvx[f], vz = fvz[f];
      if (sh.leave) {
        const ax = fx[f] - sh.cx, az = fz[f] - sh.cz, al = Math.hypot(ax, az) || 1;
        vx += ax / al * 6 * sdt; vz += az / al * 6 * sdt;
      } else {
        vx += 2.5 * (sh.cx + fsx[f] * c + fsz[f] * s - fx[f]) * sdt; vz += 2.5 * (sh.cz - fsx[f] * s + fsz[f] * c - fz[f]) * sdt;
        for (let o = -1; o <= 1; o += 2) {
          const n = f + o;
          if (i + o < 0 || i + o >= PER || flive[n] !== 1) continue;
          const ex = fx[f] - fx[n], ez = fz[f] - fz[n], ed = Math.hypot(ex, ez);
          if (ed < sep && ed > .001) { const k = (sep - ed) / ed * 4 * sdt; vx += ex * k; vz += ez * k; }
        }
      }
      const damp = Math.exp(-2.5 * sdt); vx *= damp; vz *= damp;
      fflee[f] = Math.max(0, fflee[f] - sdt);
      const px = fx[f] - F.x, pz = fz[f] - F.z, pd = Math.hypot(px, pz);
      if (pd < fleeR && fflee[f] === 0 && !sh.leave && pd > .001) {
        fflee[f] = 1; const a = Math.atan2(px, pz) + rnd(-.5, .5); vx = Math.sin(a) * fleeV; vz = Math.cos(a) * fleeV;
      }
      let sp = Math.hypot(vx, vz);
      const cap = sh.leave ? fleeV : fflee[f] > 0 ? fleeV : cruise;
      if (sp > cap) { vx *= cap / sp; vz *= cap / sp; sp = cap; }
      fdart[f] -= sdt;
      if (fdart[f] <= 0) {
        fdart[f] = rnd(.6, 2.2); const a = fh[f] + rnd(-.7, .7), imp = 2.2 * vc + 3 * FL;
        vx += Math.sin(a) * imp; vz += Math.cos(a) * imp; sp = Math.hypot(vx, vz);
      }
      if ((frameN & 3) === (i & 3) && !wet(fx[f], fz[f], .2)) {
        const ex = sh.cx - fx[f], ez = sh.cz - fz[f], el = Math.hypot(ex, ez) || 1, v = Math.max(sp, .5);
        vx = ex / el * v; vz = ez / el * v;
      }
      fvx[f] = vx; fvz[f] = vz; fx[f] += vx * sdt; fz[f] += vz * sdt;
      if (sp > .05) { const target = Math.atan2(vx, vz); fh[f] += clamp(wrap(target - fh[f]), -8 * sdt, 8 * sdt); }
      fwag[f] += (9 + 2 * sp / FL) * sdt;
    }
  }

  m.on('frame', (dt, mode, sdt) => {
    frameN++;
    const F = G.focus;
    if (!F || !W || typeof G.height !== 'function') { shoalMesh.count = 0; leapMesh.count = 0; return; }
    if (chipT > 0) { chipT -= dt; if (chipT <= 0) { chipT = 0; paintChip(); } }
    const title = mode === 'title', L = F.L || 1;
    since += sdt; spawnT -= sdt;
    if (imm) {
      if (mode === 'play' || title) {
        imm = false; const cap = title ? 2 : CAP[clamp(S.stage | 0, 0, 5)];
        for (let g = active(); g < cap; g++) if (!trySpawn(40, L, F.x, F.z)) break;
        if (active()) since = 0;
      }
    } else if (spawnT <= 0) {
      spawnT = .25;
      const cap = title ? 2 : CAP[clamp(S.stage | 0, 0, 5)];
      if (active() < cap && since >= 6 && trySpawn(6, L, F.x, F.z)) since = 0;
    }
    jumpT -= sdt;
    if (jumpT <= 0) {
      let ok = false;
      const sh = nearestShoal(1, .8 * W.fogVis);
      if (sh && !inFlight()) ok = launch(sh, false);
      jumpT = ok ? rnd(5, 11) * (G.quality === 0 ? 1.5 : 1) : 2;
    }
    const fleeR = 1.6 * L + 2, fleeV = clamp(.55 * (+P.run || 4), 1.2, 6);
    let any = false;
    for (const sh of shoals) if (sh.on) { any = true; stepShoal(sh, sdt, F, fleeR, fleeV); }

    /* shoal instances */
    let n = 0;
    if (any) {
      const wc = G.water && G.water.material && G.water.material.color;
      if (wc) waterCol.copy(wc);
      fishCol.copy(waterCol).multiplyScalar(.3).lerp(moon, .5 * (W.night || 0));
      const y = G.WATER + .015;
      for (const sh of shoals) {
        if (!sh.on) continue;
        tmpC.copy(waterCol).lerp(fishCol, sh.a);
        const FL = sh.FL * (1 + .2 / sh.FL);
        for (let i = sh.k * PER; i < sh.k * PER + PER; i++) {
          if (flive[i] !== 1) continue;
          const h = fh[i] + Math.sin(fwag[i]) * .22, c = Math.cos(h), s = Math.sin(h), sx = .4 * FL * fsc[i], sy = .16 * FL, sz = FL * fsc[i], o = n * 16, oc = n * 3;
          sMat[o] = c * sx; sMat[o + 1] = 0; sMat[o + 2] = -s * sx; sMat[o + 3] = 0;
          sMat[o + 4] = 0; sMat[o + 5] = sy; sMat[o + 6] = 0; sMat[o + 7] = 0;
          sMat[o + 8] = s * sz; sMat[o + 9] = 0; sMat[o + 10] = c * sz; sMat[o + 11] = 0;
          sMat[o + 12] = fx[i]; sMat[o + 13] = y; sMat[o + 14] = fz[i]; sMat[o + 15] = 1;
          sCol[oc] = tmpC.r; sCol[oc + 1] = tmpC.g; sCol[oc + 2] = tmpC.b;
          n++;
        }
      }
    }
    shoalMesh.count = n;
    if (n) { shoalMesh.instanceMatrix.needsUpdate = true; shoalMesh.instanceColor.needsUpdate = true; }

    /* leaper instances */
    let nj = 0;
    for (const j of jumpers) {
      if (!j.on) continue;
      if (!j.frozen) { j.t += sdt; if (j.t >= j.T) { land(j); continue; } }
      const u = j.frozen ? .5 : j.t / j.T, FL = j.FL;
      pos.set(j.x0 + (j.x1 - j.x0) * u, G.WATER + 4 * j.H * u * (1 - u), j.z0 + (j.z1 - j.z0) * u);
      eu.set(-Math.atan2(4 * j.H * (1 - 2 * u), j.D), j.hd, .6 * u, 'YXZ');
      q.setFromEuler(eu); scl.set(.32 * FL * 1.1, .3 * FL * 1.1, FL * 1.1);
      leapMesh.setMatrixAt(nj++, mx.compose(pos, q, scl));
    }
    leapMesh.count = nj;
    if (nj) {
      leapMesh.instanceMatrix.needsUpdate = true;
      leapMat.color.copy(wTint).lerp(wMoon, W.night || 0);
    }

    /* discovery, once per device */
    if (!prof.told && mode === 'play') {
      discT -= dt;
      if (discT <= 0) {
        discT = .5;
        const sh = nearestShoal(1, .5 * W.fogVis);
        if (sh) { const p = G.project(sh.cx, G.WATER, sh.cz); if (p && p.on) { G.ui.note('Fish in the shallows', 'Wade into a shoal to snap one up.', ''); prof.told = 1; } }
      }
    }
  });

  m.on('sim', dt => {
    if (cd > 0) cd -= dt;
    if (P.dead || cd > 0 || S.mode !== 'play') return;
    catches();
  });
  m.on('enter', () => { clearAll(); });
  m.on('mode', mode => { if (mode === 'title') clearAll(); });
  m.on('evolve', () => { for (const sh of shoals) if (sh.on) startLeave(sh); since = 99; });
  m.on('feat', id => { if (id === 'fish:caught') feats++; });

  m.panel({
    title: 'Fish', order: 60,
    render(el) {
      const head = document.createElement('div'); head.className = 'phead'; head.textContent = 'The shallows'; el.appendChild(head);
      const row = (label, v) => {
        const r = document.createElement('div'); r.className = 'prow'; r.textContent = label;
        const b = document.createElement('b'); b.textContent = String(+v || 0); r.appendChild(b); el.appendChild(r);
      };
      row('Caught this life', run.caught); row('Snatched mid-leap', run.air); row('Most in one life', prof.best); row('All lives', prof.total);
      const note = document.createElement('div'); note.className = 'pnote';
      note.textContent = 'Ray-finned fish such as Lepidotes, armoured in thick enamel scales, swam the rivers of the Jurassic and Cretaceous. Lepidotes scales were found in the stomach of Baryonyx, a fish-eating dinosaur.';
      el.appendChild(note);
    }
  });

  /* ---- debug handle, for tests ---- */
  const safe = fn => (a, b) => { try { return fn(a, b); } catch (e) { return null; } };
  window.__fish = {
    toWater: safe(() => {
      const e = 1.5 * P.L;
      for (let pass = 0; pass < 2; pass++) for (let r = 4; r <= 400; r += 4) for (let k = 0; k < 24; k++) {
        const a = k / 24 * TAU, x = P.x + Math.sin(a) * r, z = P.z + Math.cos(a) * r;
        if (!wet(x, z, .8) || (!pass && !(wet(x + e, z, .3) && wet(x - e, z, .3) && wet(x, z + e, .3) && wet(x, z - e, .3)))) continue;
        const d = Math.hypot(x - P.x, z - P.z);
        if (typeof G.worldUpdate === 'function') G.worldUpdate(0, x, z, P.L, true);
        G.placePlayer(x, z); return d;
      }
      return -1;
    }),
    spawnShoal: safe((dx, dz) => {
      const F = G.focus, c = Math.cos(P.th), s = Math.sin(P.th);
      const x = F.x + Math.sin(P.th) * dz + c * (+dx || 0), z = F.z + Math.cos(P.th) * dz - s * (+dx || 0);
      if (shoals.every(sh => sh.on)) {
        let far = shoals[0], fd = -1;
        for (const sh of shoals) { const d = Math.hypot(sh.cx - F.x, sh.cz - F.z); if (d > fd) { fd = d; far = sh; } }
        release(far); far.gen++;
      }
      if (!makeShoal(x, z, P.L)) return false;
      since = 0; return wet(x, z, 0);
    }),
    jump: safe(mode => {
      const sh = lastMade && lastMade.on ? lastMade : nearestShoal(.01, 1e9); if (!sh) return false;
      for (const j of jumpers) if (j.frozen) { j.on = false; j.frozen = false; }
      const aim = mode === 'head' ? { x: P.x + Math.sin(P.th) * .4 * P.L, y: P.y + .45 * P.L, z: P.z + Math.cos(P.th) * .4 * P.L } : null;
      return launch(sh, true, mode, aim);
    }),
    state: safe(() => {
      let sc = 0, fc = 0, lp = 0;
      for (const sh of shoals) if (sh.on) sc++;
      for (let i = 0; i < NF; i++) if (flive[i]) fc++;
      for (const j of jumpers) if (j.on) lp++;
      return { shoals: sc, fish: fc, leaping: lp, caught: run.caught, air: run.air, total: prof.total, feats, told: prof.told };
    })
  };
});
