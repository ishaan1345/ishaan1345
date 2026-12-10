'use strict';
/* Tyrant Lizard — shared helpers, noise, and the shape of the land. */
window.G = {};
(() => {
const T = THREE;
const clamp = G.clamp = (v, a, b) => v < a ? a : v > b ? b : v;
G.lerp = (a, b, t) => a + (b - a) * t;
G.sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
G.rnd = (a, b) => a === undefined ? Math.random() : b === undefined ? Math.random() * a : a + Math.random() * (b - a);
G.pick = a => a[(Math.random() * a.length) | 0];
G.TAU = Math.PI * 2;
G.angDiff = (a, b) => { let d = (a - b) % G.TAU; if (d > Math.PI) d -= G.TAU; if (d < -Math.PI) d += G.TAU; return d; };
G.hash = (x, y, s) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
G.col = h => new T.Color(h).convertSRGBToLinear();

/* ---- gradient noise ---- */
const P = new Uint8Array(512);
(() => {
  let s = 20077;
  const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const p = []; for (let i = 0; i < 256; i++) p.push(i);
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; const t = p[i]; p[i] = p[j]; p[j] = t; }
  for (let i = 0; i < 512; i++) P[i] = p[i & 255];
})();
function grad(h, x, y) {
  switch (h & 7) {
    case 0: return x + y; case 1: return x - y; case 2: return y - x; case 3: return -x - y;
    case 4: return x; case 5: return -x; case 6: return y; default: return -y;
  }
}
const n2 = G.n2 = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), X = xi & 255, Y = yi & 255;
  x -= xi; y -= yi;
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10);
  const a = P[X] + Y, b = P[X + 1] + Y;
  const n00 = grad(P[a], x, y), n10 = grad(P[b], x - 1, y), n01 = grad(P[a + 1], x, y - 1), n11 = grad(P[b + 1], x - 1, y - 1);
  const t0 = n00 + (n10 - n00) * u, t1 = n01 + (n11 - n01) * u;
  return t0 + (t1 - t0) * v;
};

/* ---- the land: rolling hills, river valleys, fine bumps close up ---- */
G.WATER = -6.5;
G.height = (x, z, lod) => {
  let h = 15 * n2(x * .0038, z * .0038) + 5 * n2(x * .014 + 31.7, z * .014 - 17.3) + 3.5;
  const r = Math.abs(n2(x * .0021 + 90.5, z * .0021 + 40.2));
  h -= 12 * G.sstep(.07, 0, r) * G.sstep(15, 2, h);
  if (!(lod > 1)) h += 1.2 * n2(x * .052 + 7.1, z * .052 + 3.3);
  if (!lod) h += .22 * n2(x * .23, z * .23) * G.sstep(G.WATER + .3, G.WATER + 2, h);
  return h;
};
G.forest = (x, z) => n2(x * .0055 + 200.3, z * .0055 - 77.1) + .35 * n2(x * .021 + 5.5, z * .021 + 9.1);

/* ---- merge primitive geometries into one vertex-coloured mesh ---- */
G.merge = parts => {
  const gs = []; let n = 0;
  for (const p of parts) {
    let g = p.g.index ? p.g.toNonIndexed() : p.g.clone();
    if (p.m) g.applyMatrix4(p.m);
    gs.push(g); n += g.attributes.position.count;
  }
  const pos = new Float32Array(n * 3), cl = new Float32Array(n * 3); let o = 0;
  parts.forEach((p, i) => {
    const a = gs[i].attributes.position.array, cnt = a.length / 3;
    pos.set(a, o * 3);
    const fixed = p.c.isColor ? p.c : null;
    for (let k = 0; k < cnt; k++) {
      const c = fixed || p.c(a[k * 3], a[k * 3 + 1], a[k * 3 + 2]);
      const j = 1 + (p.j || 0) * (G.hash(((o + k) / 3) | 0, i, 7) - .5) * 2, q = (o + k) * 3;
      cl[q] = c.r * j; cl[q + 1] = c.g * j; cl[q + 2] = c.b * j;
    }
    o += cnt;
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('color', new T.BufferAttribute(cl, 3));
  return g;
};
})();
