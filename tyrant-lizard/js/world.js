'use strict';
/* Tyrant Lizard — renderer, sky and light, terrain, water, vegetation, particles, shadows. */
(() => {
const T = THREE, { clamp, lerp, sstep, rnd, col, hash, TAU } = G;
const W = G.world = { time: .045, dayLen: 300, fog: 60, cell: 1, flora: 1 };
const U = G.uni = { uTime: { value: 0 }, uCut: { value: new T.Vector4(0, 0, 0, 0) }, uCutD: { value: new T.Vector3(1e6, 1, .76) }, uRes: { value: new T.Vector2(1, 1) } };
let renderer, scene, cam, hemi, sun, sky, skyMat, backdrop, ridgeMats = [], volMat, glowMat, puffs = [], pteros = [], water, terrain, TG;
const TN = 96, TV = TN + 1, TH = new Float32Array(TV * TV);
const Tr = { cell: 0, gx: 1e9, gz: 1e9, x0: 0, z0: 0, lod: 0 };

/* wind sway + a dithered window so plants never hide the player */
G.patch = (mat, wind, ghost) => {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uCut = U.uCut; sh.uniforms.uCutD = U.uCutD; sh.uniforms.uRes = U.uRes; sh.uniforms.uWind = { value: wind }; sh.uniforms.uGhost = { value: ghost || 0 };
    sh.vertexShader = 'uniform float uTime;uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float wph = instanceMatrix[3].x * .37 + instanceMatrix[3].z * .23;
        transformed.x += sin(uTime * 1.4 + wph + position.y * .35) * position.y * uWind;
        transformed.z += cos(uTime * 1.1 + wph * 1.3) * position.y * uWind * .6;
      #endif`);
    sh.fragmentShader = 'uniform vec4 uCut;uniform vec2 uRes;uniform vec3 uCutD;uniform float uGhost;\n' + sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      { vec2 cp = (gl_FragCoord.xy - uCut.xy) / uRes.y; float ca = 1.;
        if (gl_FragCoord.z < uCut.z) ca = smoothstep(uCut.w * .5, uCut.w, length(cp));
        // tall plants standing between the camera and you thin out to a ghost
        float fr = (1. - smoothstep(uCutD.x - uCutD.y * 2.4, uCutD.x - uCutD.y * .6, vViewPosition.z)) * uGhost * (1. - smoothstep(.3, .62, abs(cp.x)));
        ca = min(ca, 1. - uCutD.z * fr);
        float cn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        if (cn > ca) discard; }`);
  };
  return mat;
};

/* ---------- time of day ---------- */
const KEYS = [
  [0.00, '#33508f', '#f2a56c', '#ffb072', 1.9, '#93a8d0', '#5c4b3c', .6, '#f6c9a2', 0],
  [0.07, '#3f77c4', '#f2dcb2', '#ffe6bc', 2.7, '#c0d6f2', '#6c634c', .78, '#fff3df', 0],
  [0.25, '#2d73cc', '#cde3f0', '#fff6e6', 3.0, '#d2e4ff', '#79725c', .85, '#ffffff', 0],
  [0.40, '#3566ad', '#f3d29c', '#ffd596', 2.7, '#c3d0ea', '#70644e', .75, '#ffe9c8', 0],
  [0.49, '#2c3468', '#ef7d4b', '#ff8a4c', 1.6, '#857fae', '#4c3c38', .55, '#f08f66', .05],
  [0.55, '#141b40', '#463c66', '#93a8ee', .6, '#4c598c', '#23273c', .6, '#3c3a5c', .6],
  [0.64, '#080d24', '#1b2646', '#a4b8ff', 1.25, '#4a5c9a', '#1e2440', .9, '#1f2848', 1],
  [0.90, '#080d24', '#1b2646', '#a4b8ff', 1.25, '#4a5c9a', '#1e2440', .9, '#1f2848', 1],
  [0.96, '#1c264e', '#6c4c60', '#c0a8d8', .6, '#5a628f', '#2c2a38', .55, '#5a4660', .5],
  [1.00, '#33508f', '#f2a56c', '#ffb072', 1.9, '#93a8d0', '#5c4b3c', .6, '#f6c9a2', 0]
].map(k => ({ t: k[0], zen: col(k[1]), hor: col(k[2]), sun: col(k[3]), sunI: k[4], hs: col(k[5]), hg: col(k[6]), hi: k[7], cloud: col(k[8]), star: k[9] }));
const tc = { zen: new T.Color(), hor: new T.Color(), sun: new T.Color(), cloud: new T.Color(), tmp: new T.Color(), tmp2: new T.Color() };
const sunDir = new T.Vector3(), moonDir = new T.Vector3(-.45, .62, -.64).normalize(), lightDir = new T.Vector3();
const LI = G.light = { sun: null, hemi: null, fog: null, sky: null, day: 1, night: 0, sunDir, lightDir };
function applyTime() {
  const t = W.time; let i = 1; while (KEYS[i].t < t) i++;
  const a = KEYS[i - 1], b = KEYS[i], f = (t - a.t) / (b.t - a.t || 1);
  tc.zen.copy(a.zen).lerp(b.zen, f); tc.hor.copy(a.hor).lerp(b.hor, f); tc.sun.copy(a.sun).lerp(b.sun, f); tc.cloud.copy(a.cloud).lerp(b.cloud, f);
  const star = lerp(a.star, b.star, f);
  const th = TAU * t, cs = Math.cos(th), sn = Math.sin(th);
  sunDir.set(cs * .8, sn * .88, -.6 * cs * cs + .47 * sn * sn).normalize();
  const day = sstep(-.06, .1, sunDir.y);
  lightDir.copy(moonDir).lerp(sunDir, day).normalize();
  if (lightDir.y < .16) { lightDir.y = .16; lightDir.normalize(); }
  sun.color.copy(tc.sun); sun.intensity = lerp(a.sunI, b.sunI, f);
  hemi.color.copy(a.hs).lerp(b.hs, f); hemi.groundColor.copy(a.hg).lerp(b.hg, f); hemi.intensity = lerp(a.hi, b.hi, f);
  scene.fog.color.copy(tc.hor); renderer.setClearColor(tc.hor);
  const u = skyMat.uniforms;
  u.uZen.value.copy(tc.zen); u.uHor.value.copy(tc.hor); u.uSunDir.value.copy(sunDir); u.uSunCol.value.copy(tc.sun).multiplyScalar(day); u.uCloud.value.copy(tc.cloud); u.uStar.value = star;
  W.night = star; W.day = day;
  // painted backdrop follows the light
  LI.day = day; LI.night = star; if (G.emit) { G.emit('light', LI); renderer.setClearColor(scene.fog.color); }
  ridgeMats[0].color.copy(scene.fog.color).lerp(tc.zen, .22);
  ridgeMats[1].color.copy(tc.zen).multiplyScalar(.55).lerp(tc.hor, .55);
  volMat.color.copy(tc.zen).multiplyScalar(.45).lerp(tc.hor, .5);
  glowMat.color.setRGB(1.6 + star * 1.6, .55 + star * .4, .15);
  water.material.color.copy(tc.zen).lerp(tc.hor, .35).multiplyScalar(.75);
  water.material.specular.copy(tc.sun).multiplyScalar(.6 * day + .25);
}

/* ---------- terrain ---------- */
const TC = { deep: col('#3f5a55'), wet: col('#8d8763'), sand: col('#cdb682'), g1: col('#5c8a3a'), g2: col('#86a244'), dry: col('#a89c58'), floor: col('#45672f'), dirt: col('#6a5a3c'), rock: col('#847c6a'), pale: col('#a39c88') };
function terrainUpdate(px, pz, cell, force) {
  const half = TN / 2, gx = Math.round(px / cell), gz = Math.round(pz / cell);
  if (!force && cell === Tr.cell && Math.abs(gx - Tr.gx) < 6 && Math.abs(gz - Tr.gz) < 6) return false;
  const lod = cell < 2.5 ? 0 : cell < 8 ? 1 : 2;
  Tr.cell = cell; Tr.gx = gx; Tr.gz = gz; Tr.lod = lod;
  const x0 = Tr.x0 = (gx - half) * cell, z0 = Tr.z0 = (gz - half) * cell;
  const pos = TG.attributes.position.array, cl = TG.attributes.color.array, WL = G.WATER;
  for (let j = 0, k = 0; j < TV; j++) for (let i = 0; i < TV; i++, k++) {
    const x = x0 + i * cell, z = z0 + j * cell, h = G.height(x, z, lod);
    TH[k] = h; pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z;
  }
  const c = tc.tmp;
  for (let j = 0, k = 0; j < TV; j++) for (let i = 0; i < TV; i++, k++) {
    const x = pos[k * 3], z = pos[k * 3 + 2], h = TH[k];
    const hr = TH[i < TN ? k + 1 : k - 1], hd = TH[j < TN ? k + TV : k - TV];
    const slope = Math.max(Math.abs(h - hr), Math.abs(h - hd)) / cell;
    if (h < WL + .3) c.copy(TC.deep).lerp(TC.wet, sstep(WL - 3.5, WL + .3, h));
    else if (h < WL + 1.2) c.copy(TC.wet).lerp(TC.sand, sstep(WL + .3, WL + .8, h));
    else {
      const n = G.n2(x * .045, z * .045) * .5 + .5, fo = G.forest(x, z), d = G.n2(x * .011 + 60, z * .011 - 20);
      c.copy(TC.g1).lerp(TC.g2, n);
      c.lerp(TC.dry, sstep(.15, .5, d) * .8);
      c.lerp(TC.floor, sstep(.05, .3, fo) * .85);
      c.lerp(TC.dirt, sstep(.62, .8, G.n2(x * .13, z * .13) * .5 + .5) * .5);
      c.lerp(TC.sand, sstep(WL + 2.2, WL + 1.2, h));
      c.lerp(TC.rock, sstep(.5, .95, slope));
      c.lerp(TC.pale, sstep(15, 20, h));
    }
    const j2 = .93 + .14 * hash(Math.round(x / cell), Math.round(z / cell), 3);
    cl[k * 3] = c.r * j2; cl[k * 3 + 1] = c.g * j2; cl[k * 3 + 2] = c.b * j2;
  }
  TG.attributes.position.needsUpdate = true; TG.attributes.color.needsUpdate = true;
  return true;
}
G.groundY = (x, z) => {
  const c = Tr.cell, fx = (x - Tr.x0) / c, fz = (z - Tr.z0) / c, i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= TN || j >= TN || !c) return G.height(x, z, Tr.lod);
  const u = fx - i, v = fz - j, k = j * TV + i, h00 = TH[k], h10 = TH[k + 1], h01 = TH[k + TV], h11 = TH[k + TV + 1];
  return u + v <= 1 ? h00 + (h10 - h00) * u + (h01 - h00) * v : h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
};

/* ---------- vegetation ---------- */
const LAY = [], trunks = [], felled = new Map(), falling = [];
G.trunks = trunks;
const M4 = new T.Matrix4(), Q = new T.Quaternion(), Q2 = new T.Quaternion(), V3 = new T.Vector3(), SC = new T.Vector3(), YA = new T.Vector3(0, 1, 0), AX = new T.Vector3(), CC = new T.Color();
const mtx = (x, y, z, ry, sx, sy, sz) => { Q.setFromAxisAngle(YA, ry); return M4.compose(V3.set(x, y, z), Q, SC.set(sx, sy, sz)); };
function floraGeos() {
  const tm = (x, y, z, rx, ry, rz, s) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx || 0, ry || 0, rz || 0)), new T.Vector3(s || 1, s || 1, s || 1));
  const bark = col('#5d4733'), bark2 = col('#6f5a44'), pine = col('#2f5f3b'), pine2 = col('#3f7443'), leaf = col('#4f8438'), leaf2 = col('#6c9a3f'), frond = col('#3f7f3e'), fern = col('#4c8f40'), fern2 = col('#6aa548'), grass = col('#86ac4e'), stone = col('#8a857c'), reed = col('#7d9a4a');
  const g = {};
  g.conifer = G.merge([
    { g: new T.CylinderGeometry(.32, .62, 13, 6), m: tm(0, 6.5, 0), c: (x, y) => bark.clone().lerp(bark2, y / 13), j: .12 },
    { g: new T.ConeGeometry(4.4, 5.2, 7), m: tm(0, 12.2, 0), c: (x, y) => pine.clone().lerp(pine2, (y - 9.6) / 5), j: .16 },
    { g: new T.ConeGeometry(3.5, 4.8, 7), m: tm(0, 15.3, 0, 0, .5), c: (x, y) => pine.clone().lerp(pine2, (y - 13) / 5), j: .16 },
    { g: new T.ConeGeometry(2.3, 4.4, 6), m: tm(0, 18.4, 0, 0, 1), c: (x, y) => pine.clone().lerp(pine2, (y - 16) / 4.5), j: .16 }]);
  g.broad = G.merge([
    { g: new T.CylinderGeometry(.28, .5, 6.5, 6), m: tm(0, 3.25, 0), c: bark, j: .12 },
    { g: new T.IcosahedronGeometry(3.1, 0), m: tm(.4, 8, .2), c: (x, y) => leaf.clone().lerp(leaf2, (y - 5) / 6), j: .14 },
    { g: new T.IcosahedronGeometry(2.4, 0), m: tm(-1.9, 6.9, .9, .4, .7), c: (x, y) => leaf.clone().lerp(leaf2, (y - 5) / 6), j: .14 },
    { g: new T.IcosahedronGeometry(2.2, 0), m: tm(1.5, 6.6, -1.4, .2, 1.9), c: (x, y) => leaf.clone().lerp(leaf2, (y - 5) / 6), j: .14 }]);
  const frondTri = (n, len, y0, rise, droop, w) => { // star of drooping fronds as flat kites
    const p = []; for (let i = 0; i < n; i++) { const a = i / n * TAU + (i % 2) * .2, ca = Math.cos(a), sa = Math.sin(a), px = -sa * w, pz = ca * w, l2 = len * (.85 + .3 * ((i * 7) % 3) / 2);
      const mx = ca * l2 * .5, mz = sa * l2 * .5, my = y0 + rise, tx = ca * l2, tz = sa * l2, ty = y0 + rise - droop;
      p.push(0, y0, 0, mx + px, my, mz + pz, tx, ty, tz, 0, y0, 0, tx, ty, tz, mx - px, my, mz - pz); }
    const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3)); return bg; };
  g.cycad = G.merge([
    { g: new T.CylinderGeometry(.3, .42, 1.7, 6), m: tm(0, .85, 0), c: col('#6b5236'), j: .15 },
    { g: frondTri(9, 2.3, 1.6, .9, 1.1, .32), c: (x, y) => frond.clone().lerp(fern2, clamp((Math.hypot(x) + y) / 6, 0, 1)), j: .18 }]);
  g.fern = G.merge([{ g: frondTri(7, .95, .02, .5, .35, .16), c: (x, y, z) => fern.clone().lerp(fern2, clamp(Math.hypot(x, z) / 1, 0, 1)), j: .2 }]);
  { const p = []; for (let i = 0; i < 5; i++) { const a = i * 1.26, r = .05 + .04 * (i % 2), bx = Math.cos(a) * r, bz = Math.sin(a) * r, h = .26 + .1 * (i % 3), lx = Math.cos(a) * .1, lz = Math.sin(a) * .1;
      p.push(bx - .014, 0, bz, bx + .014, 0, bz, bx + lx, h, bz + lz); }
    const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3));
    g.grass = G.merge([{ g: bg, c: (x, y) => grass.clone().multiplyScalar(.7 + y * 1.4), j: .15 }]); }
  { const ico = new T.IcosahedronGeometry(1, 1), a = ico.attributes.position.array;
    for (let i = 0; i < a.length; i += 3) { const k = .78 + .44 * hash(Math.round(a[i] * 50), Math.round(a[i + 1] * 50), Math.round(a[i + 2] * 50)); a[i] *= k; a[i + 1] *= k * .7; a[i + 2] *= k; }
    g.rock = G.merge([{ g: ico, m: tm(0, .35, 0), c: stone, j: .2 }]); }
  { const parts = []; for (let i = 0; i < 5; i++) { const a = i * 1.3, r = .12 + .1 * (i % 2); parts.push({ g: new T.ConeGeometry(.035, 1.2 + .5 * (i % 3), 4), m: tm(Math.cos(a) * r, .6 + .25 * (i % 3), Math.sin(a) * r, .08 * Math.cos(a), 0, .08 * Math.sin(a)), c: reed, j: .2 }); }
    g.reed = G.merge(parts); }
  return g;
}
function mkLayer(o) {
  const mat = G.patch(new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide, shininess: 4, specular: 0x0a0a0a }), o.wind, o.ghost);
  const mesh = new T.InstancedMesh(o.geo, mat, o.max);
  mesh.setColorAt(0, CC.setRGB(1, 1, 1)); mesh.frustumCulled = false; mesh.count = 0; // colour buffer must be sized before count drops
  scene.add(mesh);
  const L = Object.assign({ mesh, cx: 1e9, cz: 1e9, R: 0, dirty: true }, o);
  if (o.shadow) L.sh = mkShadow(o.max, .34);
  LAY.push(L); return L;
}
function buildLayer(L, px, pz) {
  const R = L.rad(), c = L.cell, R2 = R * 1.25, i0 = Math.floor((px - R2) / c), i1 = Math.floor((px + R2) / c), j0 = Math.floor((pz - R2) / c), j1 = Math.floor((pz + R2) / c);
  let n = 0; const max = Math.floor(L.max * (L.thin ? W.flora : 1)), mesh = L.mesh, sh = L.sh;
  // when the view is wide, keep only the larger plants so the budget covers the whole circle
  const keep = Math.min(1, max * .85 / (Math.PI * R2 * R2 / (c * c) * L.fill + 1));
  if (sh) sh.n = 0;
  if (L.solid) { for (let i = trunks.length - 1; i >= 0; i--) if (trunks[i].L === L) trunks.splice(i, 1); }
  L.cx = px; L.cz = pz; L.R = R;
  if (R > 0) for (let gx = i0; gx <= i1 && n < max; gx++) for (let gz = j0; gz <= j1 && n < max; gz++) {
    const h1 = hash(gx, gz, L.seed), h2 = hash(gx, gz, L.seed + 1), h3 = hash(gx, gz, L.seed + 2), h4 = hash(gx, gz, L.seed + 3);
    const x = (gx + h1) * c, z = (gz + h2) * c, d = Math.hypot(x - px, z - pz);
    if (d > R2 || h4 < 1 - keep || !L.ok(x, z, h3)) continue;
    const y = G.groundY(x, z);
    if (L.shore ? (y < G.WATER - .25 || y > G.WATER + 1.3) : y < G.WATER + .5) continue;
    const s = (L.s0 + (L.s1 - L.s0) * h4) * (L.fade ? sstep(R2, R2 * .78, d) : 1);
    if (s < .02) continue;
    const key = L.solid ? gx + ',' + gz + ',' + L.seed : null, fl = key ? felled.get(key) : null;
    if (fl) { AX.set(fl.dz, 0, -fl.dx); Q.setFromAxisAngle(YA, h3 * TAU); Q2.setFromAxisAngle(AX, fl.a); Q2.multiply(Q); M4.compose(V3.set(x, y - .2 * s, z), Q2, SC.set(s, s * (.85 + .3 * h1), s)); }
    else mtx(x, y - .25 * s * (L.sink || 0), z, h3 * TAU, s, s * (.85 + .3 * h1), s);
    mesh.setMatrixAt(n, M4);
    const t = .8 + .4 * h2; mesh.setColorAt(n, CC.setRGB(t * (1 + .15 * (h4 - .5)), t, t * (1 - .2 * h1)));
    if (L.solid) trunks.push({ L, x, z, r: L.solid * s, h: 19 * s, i: n, key, s, ry: h3 * TAU, ys: s * (.85 + .3 * h1), y });
    if (sh && sh.n < sh.max && !fl) { sh.mesh.setMatrixAt(sh.n++, mtx(x, y + .12 + .04 * s, z, 0, L.shadow * s, 1, L.shadow * s)); }
    n++;
  }
  mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  if (sh) { sh.mesh.count = sh.n; sh.mesh.instanceMatrix.needsUpdate = true; }
  L.dirty = false;
}
G.fellTree = (tr, dx, dz) => {
  if (!tr.key || felled.has(tr.key)) return false;
  const st = { dx, dz, a: 0, t: 0, tr }; felled.set(tr.key, st); falling.push(st);
  if (felled.size > 260) felled.delete(felled.keys().next().value);
  return true;
};
G.isFelled = tr => felled.has(tr.key);

/* ---------- particles ---------- */
function mkPts(n, add) {
  const g = new T.BufferGeometry(), p = new Float32Array(n * 3), c = new Float32Array(n * 4), s = new Float32Array(n);
  g.setAttribute('position', new T.BufferAttribute(p, 3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('aColor', new T.BufferAttribute(c, 4).setUsage(T.DynamicDrawUsage));
  g.setAttribute('aSize', new T.BufferAttribute(s, 1).setUsage(T.DynamicDrawUsage));
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, uniforms: { uScale: { value: 400 } },
    vertexShader: 'attribute float aSize;attribute vec4 aColor;varying vec4 vC;uniform float uScale;void main(){vC=aColor;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=aSize*uScale/max(-mv.z,.001);gl_Position=projectionMatrix*mv;}',
    fragmentShader: 'varying vec4 vC;void main(){vec2 d=gl_PointCoord-.5;float r=dot(d,d);if(r>.25)discard;gl_FragColor=vec4(vC.rgb,vC.a*(1.-smoothstep(.1,.25,r)));\n#include <tonemapping_fragment>\n#include <encodings_fragment>\n}' });
  const o = new T.Points(g, m); o.frustumCulled = false; scene.add(o);
  return { o, p, c, s, n, i: 0, d: new Float32Array(n * 12), live: 0 }; // d: vx,vy,vz,life,max,size,grow,grav,drag,r,g,b (alpha in c)
}
let PN, PA;
const FXC = {};
G.fx = {
  // kind: 'dust' | 'blood' | 'leaf' | 'chunk' | 'glow' | 'ember' | 'shell' | 'splash'
  burst(kind, x, y, z, n, sc, dx, dz) {
    const add = kind === 'glow' || kind === 'ember', P = add ? PA : PN; sc = sc || 1;
    for (let q = 0; q < n; q++) {
      const i = P.i; P.i = (P.i + 1) % P.n; const o = i * 12, a = rnd(TAU);
      let sp = rnd(.4, 1) * sc, vy = rnd(.5, 1.6) * sc, life = rnd(.5, 1), size = rnd(.25, .5) * sc, grow = 0, grav = 9, drag = 1.5, c = FXC.dust, al = .8;
      if (kind === 'dust') { sp *= 1.4; vy *= .5; grav = -.4; drag = 2.6; grow = 1.6 * sc; life = rnd(.6, 1.2); al = .45; c = FXC.dust; }
      else if (kind === 'blood') { sp *= 2.4; vy *= 2.2; size *= .45; c = FXC.blood; al = .95; }
      else if (kind === 'chunk') { sp *= 2; vy *= 2.6; size *= .6; c = q % 3 ? FXC.meat : FXC.bone; al = 1; }
      else if (kind === 'leaf') { sp *= 2.2; vy *= 2.4; size *= .5; grav = 3.5; drag = 2.4; life = rnd(.9, 1.8); c = q % 2 ? FXC.leaf : FXC.leaf2; al = 1; }
      else if (kind === 'shell') { sp *= 2.6; vy *= 2.8; size *= .55; c = FXC.shell; al = 1; }
      else if (kind === 'splash') { sp *= 1.6; vy *= 2.4; size *= .4; c = FXC.water; al = .7; }
      else if (kind === 'glow') { sp *= .9; vy = rnd(.6, 2.4) * sc; grav = -1.5 * sc; drag = .8; size *= .9; life = rnd(.7, 1.5); c = q % 3 ? FXC.glow : FXC.glow2; al = .9; }
      else if (kind === 'ember') { sp *= .5; vy = rnd(.3, 1) * sc; grav = -.6 * sc; drag = .5; size *= .35; life = rnd(1.5, 3); c = FXC.glow2; al = .8; }
      P.p[i * 3] = x + Math.cos(a) * rnd(.15) * sc; P.p[i * 3 + 1] = y + rnd(.1) * sc; P.p[i * 3 + 2] = z + Math.sin(a) * rnd(.15) * sc;
      P.d[o] = Math.cos(a) * sp + (dx || 0); P.d[o + 1] = vy; P.d[o + 2] = Math.sin(a) * sp + (dz || 0);
      P.d[o + 3] = 0; P.d[o + 4] = life; P.d[o + 5] = size; P.d[o + 6] = grow; P.d[o + 7] = grav * (kind === 'dust' || add ? 1 : Math.sqrt(sc)); P.d[o + 8] = drag;
      const jt = rnd(.8, 1.15); P.d[o + 9] = c.r * jt; P.d[o + 10] = c.g * jt; P.d[o + 11] = al;
      P.c[i * 4] = c.r * jt; P.c[i * 4 + 1] = c.g * jt; P.c[i * 4 + 2] = c.b * jt; P.c[i * 4 + 3] = al;
    }
  },
  update(dt) {
    for (const P of [PN, PA]) {
      for (let i = 0; i < P.n; i++) {
        const o = i * 12; if (P.d[o + 4] <= 0) continue;
        P.d[o + 3] += dt; const k = P.d[o + 3] / P.d[o + 4];
        if (k >= 1) { P.d[o + 4] = 0; P.s[i] = 0; P.c[i * 4 + 3] = 0; continue; }
        const dr = Math.max(0, 1 - P.d[o + 8] * dt);
        P.d[o] *= dr; P.d[o + 2] *= dr; P.d[o + 1] -= P.d[o + 7] * dt;
        P.p[i * 3] += P.d[o] * dt; P.p[i * 3 + 1] += P.d[o + 1] * dt; P.p[i * 3 + 2] += P.d[o + 2] * dt;
        P.s[i] = P.d[o + 5] + P.d[o + 6] * k; P.c[i * 4 + 3] = P.d[o + 11] * (1 - k * k);
      }
      const g = P.o.geometry.attributes; g.position.needsUpdate = true; g.aColor.needsUpdate = true; g.aSize.needsUpdate = true;
    }
  }
};

/* ---------- blob shadows ---------- */
function mkShadow(max, op) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.55, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const g = new T.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
  const m = new T.MeshBasicMaterial({ map: new T.CanvasTexture(cv), transparent: true, depthWrite: false, opacity: op, color: 0x000000, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new T.InstancedMesh(g, m, max); mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 1; scene.add(mesh);
  return { mesh, n: 0, max };
}
const NV = new T.Vector3();
/* unit ground normal at (x, z), sampled over a span of e metres; writes into out (a Vector3) */
G.groundNormal = (x, z, e, out) => out.set(G.groundY(x - e, z) - G.groundY(x + e, z), 2 * e, G.groundY(x, z - e) - G.groundY(x, z + e)).normalize();
G.shadowBegin = () => { G.dinoShadow.n = 0; };
G.shadowAdd = (x, z, sx, sz, ry) => {
  const S = G.dinoShadow; if (S.n >= S.max) return;
  const e = Math.max(.15, sx * .2), y = G.groundY(x, z), nx = G.groundY(x - e, z) - G.groundY(x + e, z), nz = G.groundY(x, z - e) - G.groundY(x, z + e);
  NV.set(nx, 2 * e, nz).normalize(); Q2.setFromUnitVectors(YA, NV); Q.setFromAxisAngle(YA, ry); Q2.multiply(Q);
  S.mesh.setMatrixAt(S.n++, M4.compose(V3.set(x, y + .02 + sx * .012, z), Q2, SC.set(sx, 1, sz)));
};
G.shadowEnd = () => { const S = G.dinoShadow; S.mesh.count = S.n; S.mesh.instanceMatrix.needsUpdate = true; };

/* ---------- init ---------- */
G.initWorld = canvas => {
  renderer = G.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputEncoding = T.sRGBEncoding; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  G.pr = Math.min(window.devicePixelRatio || 1, 2); renderer.setPixelRatio(G.pr);
  scene = G.scene = new T.Scene(); scene.fog = new T.Fog(0x000000, 10, 100);
  cam = G.cam = new T.PerspectiveCamera(60, 1, .1, 1000);
  hemi = new T.HemisphereLight(0xffffff, 0x444444, 1); sun = new T.DirectionalLight(0xffffff, 1); scene.add(hemi, sun, sun.target);
  LI.sun = sun; LI.hemi = hemi; LI.fog = scene.fog;
  Object.assign(FXC, { dust: col('#b9a47c'), blood: col('#a3211c'), meat: col('#b8322a'), bone: col('#efe6cf'), leaf: col('#4f8f3f'), leaf2: col('#7fae4a'), shell: col('#efe7d2'), water: col('#bfe3ea'), glow: col('#ffc45a'), glow2: col('#ff7a2a') });

  skyMat = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { uZen: { value: new T.Color() }, uHor: { value: new T.Color() }, uSunDir: { value: new T.Vector3(0, 1, 0) }, uSunCol: { value: new T.Color() }, uMoonDir: { value: moonDir }, uCloud: { value: new T.Color() }, uStar: { value: 0 }, uCover: { value: 0 }, uTime: U.uTime, uMet: { value: new T.Vector4(.3, .5, -.8, 0) } },
    vertexShader: 'varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec3 uZen,uHor,uSunDir,uSunCol,uMoonDir,uCloud;uniform float uStar,uTime,uCover;uniform vec4 uMet;varying vec3 vDir;
      float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y);}
      void main(){
        vec3 d=normalize(vDir);float y=max(d.y,0.);
        vec3 c=mix(uHor,uZen,pow(y,.5));
        float sd=max(dot(d,uSunDir),0.);
        c+=uSunCol*(pow(sd,24.)*.16+pow(sd,220.)*.5);
        c=mix(c,uSunCol*7.,smoothstep(.99935,.9997,sd));
        if(uStar>.01){vec3 g=floor(d*170.);float h=fract(sin(dot(g,vec3(12.9898,78.233,37.719)))*43758.5453);
          c+=vec3(step(.9972,h))*uStar*smoothstep(.02,.3,d.y)*(.6+.4*sin(uTime*2.5+h*90.));
          float md=max(dot(d,uMoonDir),0.);c=mix(c,vec3(1.7,1.8,2.),smoothstep(.9992,.9995,md)*uStar);c+=vec3(.25,.3,.45)*pow(md,60.)*uStar*.4;}
        if(d.y>0.){vec2 uv=d.xz/(d.y+.16)*1.25+vec2(uTime*.004,uTime*.0015);float n=vn(uv)*.55+vn(uv*2.3+7.)*.3+vn(uv*5.1+3.)*.15;
          float m=smoothstep(.5-uCover*.36,.74-uCover*.32,n)*smoothstep(0.,.14,d.y);c=mix(c,uCloud*(.75+.5*n)*(1.-uCover*.4),m*(.88+uCover*.1));}
        float mt=max(dot(d,normalize(uMet.xyz)),0.);c+=uMet.w*vec3(1.,.75,.45)*(pow(mt,4000.)*40.+pow(mt,300.)*2.+pow(mt,20.)*.35);
        if(d.y<0.)c=mix(c,uHor,1.-smoothstep(-.03,0.,d.y));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
      }` });
  sky = new T.Mesh(new T.SphereGeometry(1, 24, 14), skyMat); sky.frustumCulled = false; sky.renderOrder = -10; scene.add(sky); LI.sky = skyMat.uniforms;

  // painted horizon: two mountain ridges, one volcano, smoke
  backdrop = new T.Group(); scene.add(backdrop);
  const ridge = (R, h0, h1, seed, N) => {
    const p = [], hg = i => { const a = i / N * TAU, n = G.n2(Math.cos(a) * 2.3 + seed, Math.sin(a) * 2.3 + seed * 1.7) * .5 + .5, m = G.n2(Math.cos(a) * 9 + seed * 3, Math.sin(a) * 9) * .5 + .5; return h0 + (h1 - h0) * (n * .65 + m * .35); };
    for (let i = 0; i < N; i++) {
      const a0 = i / N * TAU, a1 = (i + 1) / N * TAU, am = (a0 + a1) / 2, ha = hg(i), hb = hg(i + 1);
      const b0 = [Math.cos(a0) * R * .9, -.02, Math.sin(a0) * R * .9], b1 = [Math.cos(a1) * R * .9, -.02, Math.sin(a1) * R * .9], t0 = [Math.cos(a0) * R, ha, Math.sin(a0) * R], t1 = [Math.cos(a1) * R, hb, Math.sin(a1) * R], mid = [Math.cos(am) * R * .95, (ha + hb) * .3, Math.sin(am) * R * .95];
      p.push(...b0, ...mid, ...t0, ...b0, ...b1, ...mid, ...b1, ...t1, ...mid, ...t0, ...mid, ...t1);
    }
    const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.BufferAttribute(new Float32Array(p), 3));
    const m = new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide }); ridgeMats.push(m);
    const mesh = new T.Mesh(G.merge([{ g: bg, c: new T.Color(1, 1, 1), j: .14 }]), m); mesh.frustumCulled = false; backdrop.add(mesh);
  };
  ridge(1, .035, .1, 3.1, 72); ridge(.8, .012, .05, 9.4, 64);
  { const pts = [[.004, .21], [.022, .212], [.04, .19], [.075, .13], [.12, .075], [.18, .03], [.25, 0]].map(p => new T.Vector2(p[0], p[1]));
    volMat = new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide });
    const v = new T.Mesh(G.merge([{ g: new T.LatheGeometry(pts, 11), c: new T.Color(1, 1, 1), j: .2 }]), volMat); v.position.set(.17, 0, -.93); v.frustumCulled = false; backdrop.add(v);
    glowMat = new T.MeshBasicMaterial({ fog: false, color: 0xff6a20, toneMapped: false });
    const gl = new T.Mesh(new T.CylinderGeometry(.021, .024, .008, 10), glowMat); gl.position.set(.17, .209, -.93); backdrop.add(gl);
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), gr = x.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(.6, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const tex = new T.CanvasTexture(cv);
    for (let i = 0; i < 9; i++) { const m = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false }); const q = new T.Mesh(new T.PlaneGeometry(1, 1), m); q.frustumCulled = false; backdrop.add(q); puffs.push({ q, m, ph: i / 9 }); } }

  // terrain
  TG = new T.BufferGeometry();
  TG.setAttribute('position', new T.BufferAttribute(new Float32Array(TV * TV * 3), 3).setUsage(T.DynamicDrawUsage));
  TG.setAttribute('color', new T.BufferAttribute(new Float32Array(TV * TV * 3), 3).setUsage(T.DynamicDrawUsage));
  { const ix = new Uint16Array(TN * TN * 6); let o = 0; for (let j = 0; j < TN; j++) for (let i = 0; i < TN; i++) { const k = j * TV + i; ix[o++] = k; ix[o++] = k + TV; ix[o++] = k + 1; ix[o++] = k + 1; ix[o++] = k + TV; ix[o++] = k + TV + 1; } TG.setIndex(new T.BufferAttribute(ix, 1)); }
  terrain = new T.Mesh(TG, new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, shininess: 2, specular: 0x050505 })); terrain.frustumCulled = false; scene.add(terrain);
  { const g = new T.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    water = G.water = new T.Mesh(g, new T.MeshPhongMaterial({ color: 0x3a7f8c, transparent: true, opacity: .8, shininess: 140, specular: 0xffffff, depthWrite: false })); water.frustumCulled = false; scene.add(water); }

  // shadows + vegetation layers
  G.dinoShadow = mkShadow(72, .42);
  const fg = floraGeos(), fo = (x, z) => G.forest(x, z);
  mkLayer({ key: 'conifer', ghost: 1, fill: 0.42, geo: fg.conifer, max: 520, cell: 21, seed: 11, wind: .011, s0: .75, s1: 1.45, solid: .5, shadow: 9, sink: 1, rad: () => Math.min(W.fog * 1.02, 440), ok: (x, z, h) => fo(x, z) > .12 - h * .12 || h > .93 });
  mkLayer({ key: 'broad', ghost: 1, fill: 0.2, geo: fg.broad, max: 320, cell: 17, seed: 23, wind: .014, s0: .8, s1: 1.5, solid: .42, shadow: 8, sink: 1, rad: () => Math.min(W.fog * 1.02, 400), ok: (x, z, h) => { const f = fo(x, z); return f > -.12 && f < .3 && h > .55; } });
  mkLayer({ key: 'cycad', ghost: 1, fill: 0.5, geo: fg.cycad, max: 420, cell: 8.5, seed: 31, wind: .035, s0: .7, s1: 1.9, shadow: 4.6, thin: 1, rad: () => Math.min(W.fog, 150), ok: (x, z, h) => h > (fo(x, z) > 0 ? .35 : .78) });
  mkLayer({ key: 'rock', fill: 0.38, geo: fg.rock, max: 260, cell: 13, seed: 41, wind: 0, s0: .3, s1: 2.6, rad: () => Math.min(W.fog, 230), ok: (x, z, h) => h > .62 });
  mkLayer({ key: 'fern', fill: 0.55, geo: fg.fern, max: 900, cell: 2.5, seed: 53, wind: .05, s0: .6, s1: 1.35, fade: 1, thin: 1, rad: () => Math.min(W.fog, clamp(W.fog * .5, 30, 46)), ok: (x, z, h) => h > (fo(x, z) > -.05 ? .3 : .82) });
  mkLayer({ key: 'grass', fill: 0.6, geo: fg.grass, max: 800, cell: .85, seed: 67, wind: .16, s0: .8, s1: 1.7, fade: 1, thin: 1, rad: () => W.fog < 120 ? 12 : 0, ok: (x, z, h) => h > .4 });
  mkLayer({ key: 'reed', fill: 0.15, geo: fg.reed, max: 300, cell: 3.2, seed: 71, wind: .05, s0: .7, s1: 1.5, shore: 1, thin: 1, rad: () => Math.min(W.fog, 110), ok: (x, z, h) => h > .35 });

  PN = mkPts(420, false); PA = mkPts(320, true);
  // pterosaurs wheeling overhead
  { const mat = new T.MeshBasicMaterial({ color: 0x241f1b, side: T.DoubleSide }), tri = a => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(a), 3)); return g; };
    const wl = tri([0, 0, .32, 0, 0, -.22, 1.55, 0, -.12, 1.55, 0, -.12, 0, 0, .32, 1.05, 0, .26]), wr = tri([0, 0, .32, 0, 0, -.22, -1.55, 0, -.12, -1.55, 0, -.12, 0, 0, .32, -1.05, 0, .26]);
    const body = tri([-.09, 0, -.55, .09, 0, -.55, 0, 0, 1, 0, 0, .62, 0, 0, 1.05, 0, .24, .4]);
    for (let i = 0; i < 4; i++) { const g = new T.Group(), l = new T.Mesh(wl, mat), r = new T.Mesh(wr, mat), b = new T.Mesh(body, mat); for (const m of [l, r, b]) { m.frustumCulled = false; g.add(m); } g.rotation.order = 'YXZ'; scene.add(g);
      pteros.push({ g, l, r, a: rnd(TAU), rad: rnd(.3, .55), h: rnd(.2, .34), sp: rnd(.03, .055) * (i % 2 ? 1 : -1), s: rnd(.8, 1.25), ph: rnd(TAU) }); } }
  G.resize();
};

G.resize = () => {
  const w = window.innerWidth || 360, h = window.innerHeight || 640;
  renderer.setPixelRatio(G.pr); renderer.setSize(w, h, false);
  cam.aspect = w / h; G.portrait = h > w * 1.05; cam.fov = G.portrait ? 76 : 52; cam.updateProjectionMatrix();
  renderer.getDrawingBufferSize(U.uRes.value);
  G.vw = w; G.vh = h;
};

let floraTick = 0;
G.worldUpdate = (dt, px, pz, L, force) => {
  U.uTime.value += dt;
  W.time = (W.time + dt / W.dayLen) % 1;
  applyTime();
  const fog = W.fog = Math.max(44, 34 * L);
  const fs = G.stat ? clamp(G.stat('fogScale', 1), .25, 1) : 1; W.fogVis = fog * fs; // modules may pull the haze closer, never push it past the streamed world
  scene.fog.near = fog * .28 * fs; scene.fog.far = fog * fs;
  cam.near = Math.max(.05, L * .12); cam.far = fog * 6; cam.updateProjectionMatrix();
  const cell = .5 * Math.pow(1.25, Math.ceil(Math.log(fog / 41 / .5) / Math.log(1.25)));
  const moved = terrainUpdate(px, pz, cell, force);
  if (moved && cell !== W.cell) { W.cell = cell; for (const Ly of LAY) Ly.dirty = true; }
  water.position.set(px, G.WATER, pz); water.scale.setScalar(fog * 2.6);
  // vegetation: rebuild at most one layer per frame
  if (force) for (const Ly of LAY) buildLayer(Ly, px, pz);
  else for (let q = 0; q < LAY.length; q++) {
    const Ly = LAY[(floraTick + q) % LAY.length], R = Ly.rad();
    if (Ly.dirty || Math.hypot(px - Ly.cx, pz - Ly.cz) > Math.max(R * .22, Ly.cell * 2) || Math.abs(R - Ly.R) > Ly.R * .12 + .5) {
      buildLayer(Ly, px, pz); floraTick = (floraTick + q + 1) % LAY.length; break;
    }
  }
  // falling trees
  for (let i = falling.length - 1; i >= 0; i--) {
    const f = falling[i], tr = f.tr; f.t += dt;
    const k = Math.min(1, f.t / 1.1), e = k * k; f.a = 1.5 * (e + .06 * Math.sin(k * 9) * (1 - k));
    if (trunks.indexOf(tr) >= 0) {
      AX.set(f.dz, 0, -f.dx); Q.setFromAxisAngle(YA, tr.ry); Q2.setFromAxisAngle(AX, f.a); Q2.multiply(Q);
      tr.L.mesh.setMatrixAt(tr.i, M4.compose(V3.set(tr.x, tr.y - .2 * tr.s, tr.z), Q2, SC.set(tr.s, tr.ys, tr.s))); tr.L.mesh.instanceMatrix.needsUpdate = true;
    }
    if (k >= 1) { f.a = 1.5; falling.splice(i, 1); }
  }
};
G.worldCamera = () => {
  // call after the camera is placed: sky, horizon and light follow it
  const fog = W.fog, R = fog * 2.3;
  sky.position.copy(cam.position); sky.scale.setScalar(cam.far * .9);
  backdrop.position.set(cam.position.x, cam.position.y - R * .012, cam.position.z); backdrop.scale.setScalar(R);
  sun.position.copy(cam.position).addScaledVector(lightDir, 50); sun.target.position.copy(cam.position); sun.target.updateMatrixWorld();
  const t = U.uTime.value;
  for (const p of puffs) {
    const k = (t * .012 + p.ph) % 1, s = .03 + .11 * k;
    p.q.position.set(.17 + .2 * k * k + .012 * Math.sin(p.ph * 40), .215 + .26 * Math.sqrt(k), -.93 + .002 * p.ph); p.q.scale.set(s * 1.3, s, 1);
    p.m.opacity = Math.sin(Math.PI * Math.min(1, k * 1.15)) * .75;
    tc.tmp.copy(tc.zen).multiplyScalar(.5).lerp(tc.hor, .45); tc.tmp2.setRGB(1.2, .45, .15);
    p.m.color.copy(tc.tmp).lerp(tc.tmp2, Math.max(0, 1 - k * 4) * (.35 + .5 * (W.night || 0)));
  }
  for (const p of pteros) { const a = p.a + t * p.sp, d = p.sp > 0 ? 1 : -1;
    p.g.position.set(cam.position.x + Math.cos(a) * p.rad * fog, cam.position.y + p.h * fog, cam.position.z - fog * .35 + Math.sin(a) * p.rad * fog);
    p.g.rotation.y = Math.atan2(-Math.sin(a) * d, Math.cos(a) * d); p.g.rotation.z = -.3 * d; p.g.scale.setScalar(p.s * fog * .011);
    const f = Math.sin(t * 2.6 + p.ph) * .5 * (.5 + .5 * Math.sin(t * .31 + p.ph)); p.l.rotation.z = f; p.r.rotation.z = -f; }
  PN.o.material.uniforms.uScale.value = PA.o.material.uniforms.uScale.value = U.uRes.value.y * .5 / Math.tan(cam.fov * Math.PI / 360);
};
G.skyU = () => skyMat.uniforms;
G.setFlora = f => { W.flora = f; for (const Ly of LAY) Ly.dirty = true; };
})();
