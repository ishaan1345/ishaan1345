'use strict';
/* Tyrant Lizard — every animal is one procedurally built, procedurally animated mesh.
   A body is a chain of rings (tail tip to neck) with lofted skin; legs are ring chains
   posed by a walk-cycle IK each frame; the skull and jaw are rigid pieces on the neck. */
(() => {
const T = THREE, { clamp, lerp, TAU } = G;
const ringTab = K => { const c = [], s = []; for (let k = 0; k < K; k++) { const a = Math.PI / 2 + k * TAU / K; c.push(Math.cos(a)); s.push(Math.sin(a)); } return { c, s }; };
const RK = { 8: ringTab(8), 6: ringTab(6), 4: ringTab(4) };
const mix = (a, b, t) => a.clone().lerp(b, t);

const BASE = {
  biped: 1, hh: .27, tail: .47, tailR: .055, tailRise: .015, body: .2, bw: .058, bh: .075, chestDy: 0,
  neck: .07, neckRise: .07, neckR: .034, hl: .2, hH: .085, hW: .05, snout: .75, teeth: 1, stripes: 1,
  leg: { a: .13, b: .14, c: .085, d: .06, w: .036, hipW: .05, stride: .27, lift: .06, m0: .5, fz0: .02 },
  arm: { len: .07, w: .012 },
  c: { base: '#7c9a4a', back: '#4d6b33', belly: '#d9d2a0', stripe: '#2f4424', eye: '#ffcf40', acc: '#e0522f' },
  spd: 1, flee: .95, chase: 1.02, tough: 1, feroc: 1, diet: 'c', temper: 'hunt', herd: [1, 1], wind: .55, rk: 1, call: 1
};
const QLEG = { m0: .16, fz0: 0, lift: .035, stride: .2 };
function def(o) {
  const r = Object.assign({}, BASE, o);
  r.leg = Object.assign({}, BASE.leg, o.biped === 0 ? QLEG : {}, o.leg || {});
  if (o.biped === 0) r.fleg = Object.assign({}, r.leg, o.fleg || {});
  r.arm = Object.assign({}, BASE.arm, o.arm || {});
  r.c = Object.assign({}, BASE.c, o.c || {});
  r.feat = o.feat || {};
  return r;
}

G.defSpecies = def;
G.SP = {
  /* ---- your lineage ---- */
  compy: def({ name: 'Compsognathus', mean: 'elegant jaw', when: 'Late Jurassic · 150 million years ago', len: 1.0, j0: .6, mass: [.5, 3],
    hh: .24, tail: .5, tailR: .035, body: .17, bw: .04, bh: .05, neck: .1, neckRise: .1, neckR: .022, hl: .12, hH: .05, hW: .03,
    leg: { a: .11, b: .13, c: .09, w: .022, hipW: .035 }, arm: { len: .08, w: .009 }, spd: 1.05, flee: 1,
    c: { base: '#86a24c', back: '#4f6e33', belly: '#e0d9a6', stripe: '#33492a', eye: '#ffd23f' } }),
  raptor: def({ name: 'Velociraptor', mean: 'swift thief', when: 'Late Cretaceous · 73 million years ago', len: 2.0, j0: .6, mass: [4, 15],
    hh: .25, tail: .48, tailR: .04, body: .19, bw: .048, bh: .062, neck: .09, neckRise: .1, neckR: .026, hl: .16, hH: .055, hW: .034,
    leg: { w: .028, hipW: .042 }, arm: { len: .1, w: .012 }, spd: 1.12, chase: 1.05, feat: { tailFan: 1, wings: 1, quills: 1 },
    c: { base: '#b8783a', back: '#6f401f', belly: '#eedcb8', stripe: '#3b2616', eye: '#ffe14a', acc: '#2f9bb0' } }),
  dilo: def({ name: 'Dilophosaurus', mean: 'two-crested lizard', when: 'Early Jurassic · 190 million years ago', len: 6.5, j0: .46, mass: [40, 400],
    hh: .25, tail: .5, tailR: .045, body: .2, bw: .05, bh: .066, neck: .1, neckRise: .09, neckR: .028, hl: .15, hH: .06, hW: .036,
    leg: { w: .03, hipW: .044 }, arm: { len: .08 }, feat: { crests: 1 },
    c: { base: '#6f9470', back: '#3d5c47', belly: '#ddd4a0', stripe: '#2a3f31', eye: '#ffd23f', acc: '#e8552c' } }),
  carno: def({ name: 'Carnotaurus', mean: 'meat-eating bull', when: 'Late Cretaceous · 70 million years ago', len: 8, j0: .85, mass: [600, 1500],
    hh: .29, tail: .46, tailR: .058, body: .21, bw: .06, bh: .08, neck: .075, neckRise: .075, neckR: .04, hl: .13, hH: .1, hW: .055, snout: .8,
    leg: { a: .14, b: .15, w: .04 }, arm: { len: .03, w: .01 }, feat: { horns: 1, bumps: 1 }, spd: 1.08,
    c: { base: '#a84e33', back: '#5f2b1f', belly: '#e4cb9e', stripe: '#3c1b14', eye: '#ffe07a', acc: '#eadfc4' } }),
  allo: def({ name: 'Allosaurus', mean: 'different lizard', when: 'Late Jurassic · 150 million years ago', len: 9.5, j0: .86, mass: [1600, 2500],
    hh: .28, tail: .47, tailR: .06, body: .21, bw: .06, bh: .078, neck: .08, neckRise: .07, neckR: .04, hl: .17, hH: .085, hW: .048,
    leg: { w: .04 }, arm: { len: .085, w: .014 }, feat: { brow: 1 },
    c: { base: '#8c9156', back: '#4c5331', belly: '#e0d5a6', stripe: '#2f351f', eye: '#ffc13f', acc: '#d9482f' } }),
  rex: def({ name: 'Tyrannosaurus rex', mean: 'tyrant lizard king', when: 'Late Cretaceous · 66 million years ago', len: 12.3, j0: .8, mass: [3000, 8400],
    hh: .29, tail: .44, tailR: .07, body: .22, bw: .075, bh: .095, neck: .06, neckRise: .06, neckR: .05, hl: .2, hH: .115, hW: .068, snout: .85,
    leg: { a: .13, b: .13, c: .08, w: .05, hipW: .058 }, arm: { len: .035, w: .01 }, feroc: 1.15, tough: 1.15,
    c: { base: '#6f5c46', back: '#3b3027', belly: '#d2bd96', stripe: '#2b221b', eye: '#ff9a2a', acc: '#b5462f' } }),
  /* ---- everything else in the valley ---- */
  lizard: def({ name: 'Lizard', mean: 'a quick mouthful', len: .35, biped: 0, diet: 'h', temper: 'flee', herd: [1, 2], teeth: 0,
    hh: .07, body: .22, bw: .04, bh: .035, tail: .5, tailR: .03, neck: .05, neckRise: .012, neckR: .026, hl: .13, hH: .04, hW: .04,
    leg: { a: .04, b: .04, c: .015, d: .03, w: .016, hipW: .05, stride: .12, lift: .02 }, spd: .95, flee: .9, stripes: 1,
    c: { base: '#6fb05c', back: '#3f7a3c', belly: '#e6e2a8', stripe: '#2c5a2c', eye: '#141414' } }),
  mammal: def({ name: 'Shrew-like mammal', mean: 'your distant future, briefly', len: .3, biped: 0, diet: 'h', temper: 'flee', herd: [1, 2], teeth: 0, stripes: 0,
    hh: .17, body: .28, bw: .08, bh: .085, tail: .3, tailR: .022, neck: .06, neckRise: .02, neckR: .05, hl: .2, hH: .075, hW: .055, snout: .6,
    leg: { a: .07, b: .07, c: .04, d: .04, w: .03, hipW: .06, stride: .16 }, spd: .9, flee: .9, feat: { ears: 1 },
    c: { base: '#7d5c44', back: '#4f382a', belly: '#dcc8ac', stripe: '#4f382a', eye: '#0e0e0e' } }),
  hypsi: def({ name: 'Hypsilophodon', mean: 'high-ridged tooth', len: 1.8, diet: 'h', temper: 'flee', herd: [3, 5], teeth: 0,
    hh: .26, tailR: .04, bw: .045, bh: .06, neck: .08, neckRise: .09, neckR: .024, hl: .11, hH: .055, hW: .035, snout: .7,
    leg: { w: .026, hipW: .04 }, spd: 1.05, flee: 1,
    c: { base: '#cfa650', back: '#7f5d2b', belly: '#f1e6c0', stripe: '#5c3f1d', eye: '#151515' } }),
  pachy: def({ name: 'Pachycephalosaurus', mean: 'thick-headed lizard', len: 4.5, diet: 'h', temper: 'defend', herd: [2, 3], teeth: 0, tough: 1.4, feroc: .6,
    hh: .27, bw: .056, bh: .076, neck: .07, neckRise: .08, hl: .13, hH: .085, hW: .05, snout: .6, feat: { dome: 1 },
    c: { base: '#8f7d60', back: '#58492f', belly: '#e2d6b2', stripe: '#463a26', eye: '#151515', acc: '#cf7248' } }),
  para: def({ name: 'Parasaurolophus', mean: 'near crested lizard', len: 9, biped: 0, diet: 'h', temper: 'flee', herd: [3, 5], teeth: 0, tough: 1.5, rk: .9,
    hh: .27, chestDy: -.03, body: .25, bw: .065, bh: .09, tail: .43, tailR: .06, neck: .1, neckRise: .07, neckR: .035, hl: .12, hH: .06, hW: .04, snout: .8,
    leg: { a: .12, b: .12, c: .06, d: .04, w: .04, hipW: .05, stride: .24, lift: .045 }, fleg: { a: .09, b: .1, c: .045, w: .026, hipW: .045 },
    spd: 1, flee: 1, feat: { tube: 1 },
    c: { base: '#5f918c', back: '#2f5c5e', belly: '#dcdab4', stripe: '#274a4c', eye: '#151515', acc: '#dba63c' } }),
  stego: def({ name: 'Stegosaurus', mean: 'roof lizard', len: 8, biped: 0, diet: 'h', temper: 'defend', herd: [1, 3], teeth: 0, tough: 2, feroc: .75, spd: .7,
    hh: .29, chestDy: -.07, body: .26, bw: .075, bh: .095, tail: .42, tailR: .05, neck: .1, neckRise: -.03, neckR: .028, hl: .07, hH: .04, hW: .03,
    leg: { a: .12, b: .11, c: .05, d: .035, w: .04, hipW: .055 }, fleg: { a: .09, b: .085, c: .04, w: .034, hipW: .05 }, feat: { plates: 1, thago: 1 }, stripes: 0,
    c: { base: '#7f8c51', back: '#4e5b31', belly: '#d3cc9e', stripe: '#3c4626', eye: '#151515', acc: '#cc6638' } }),
  trike: def({ name: 'Triceratops', mean: 'three-horned face', len: 8.5, biped: 0, diet: 'h', temper: 'defend', herd: [2, 3], teeth: 0, tough: 2.2, feroc: .85, spd: .8,
    hh: .25, chestDy: -.01, body: .3, bw: .1, bh: .11, tail: .3, tailR: .06, neck: .05, neckRise: 0, neckR: .06, hl: .24, hH: .1, hW: .065, snout: .7,
    leg: { a: .1, b: .1, c: .045, d: .035, w: .045, hipW: .07 }, fleg: { a: .095, b: .09, c: .04, hipW: .07 }, feat: { frill: 1 }, stripes: 0,
    c: { base: '#8c7155', back: '#5b4736', belly: '#dccba8', stripe: '#463628', eye: '#151515', acc: '#cc5238' } }),
  ankylo: def({ name: 'Ankylosaurus', mean: 'fused lizard', len: 7, biped: 0, diet: 'h', temper: 'defend', herd: [1, 2], teeth: 0, tough: 3, feroc: .9, spd: .6, rk: 1.1,
    hh: .17, body: .3, bw: .12, bh: .075, tail: .38, tailR: .05, neck: .05, neckRise: -.01, neckR: .05, hl: .11, hH: .06, hW: .06, snout: .8,
    leg: { a: .07, b: .07, c: .03, d: .03, w: .04, hipW: .08, stride: .16, lift: .025 }, feat: { club: 1, spikes: 1 }, stripes: 0,
    c: { base: '#706c59', back: '#46443b', belly: '#bcb28f', stripe: '#3a382f', eye: '#151515', acc: '#ddd3b2' } }),
  alamo: def({ name: 'Alamosaurus', mean: 'Ojo Alamo lizard', len: 26, biped: 0, diet: 'h', temper: 'titan', herd: [1, 2], teeth: 0, tough: 2.4, feroc: .5, spd: .42, rk: .55,
    hh: .17, chestDy: .01, body: .2, bw: .055, bh: .07, tail: .36, tailR: .04, neck: .34, neckRise: .2, neckR: .02, hl: .04, hH: .022, hW: .018,
    leg: { a: .075, b: .075, c: .02, d: .018, w: .03, hipW: .04, stride: .14, lift: .02 }, fleg: { a: .08, b: .08 }, stripes: 0,
    c: { base: '#928977', back: '#5f594d', belly: '#ccc3a9', stripe: '#5f594d', eye: '#151515' } })
};
for (const k in G.SP) G.SP[k].key = k;

const MOUTH = G.col('#7c2126'), TOOTH = G.col('#f4ecd6'), BONE = G.col('#e9dfc4'), DARK = G.col('#0c0c0c'), GOLD = G.col('#f6d27a'), PALE = G.col('#f3ede0');
G.dinoMat = new T.MeshPhongMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide, shininess: 14, specular: G.col('#22221c') });

G.makeDino = (key, opt) => {
  opt = opt || {};
  const sp = G.SP[key], tr = opt.traits || {};
  const C = {};
  for (const k in sp.c) C[k] = G.col(sp.c[k]);
  if (opt.legend) { C.base = PALE.clone(); C.back = GOLD.clone(); C.stripe = GOLD.clone().multiplyScalar(.7); C.belly = G.col('#ffffff'); C.acc = GOLD.clone(); C.eye = G.col('#d8362a'); }
  if (opt.pal) for (const k in opt.pal) if (C[k]) C[k] = G.col(opt.pal[k]);
  const colr = [], idx = [], rings = [], att = [], rigid = [[], []];
  let nv = 0;
  const addV = c => { colr.push(c.r, c.g, c.b); return nv++; };
  const addRing = (K, rx, ry, cf) => { const vo = nv; for (let k = 0; k < K; k++) addV(cf(k)); rings.push({ vo, K, rx, ry }); return rings.length - 1; };
  const loft = (r0, r1) => { const A = rings[r0], B = rings[r1], K = A.K; for (let k = 0; k < K; k++) { const a = A.vo + k, b = A.vo + (k + 1) % K, c = B.vo + k, d = B.vo + (k + 1) % K; idx.push(a, c, b, b, c, d); } };
  const attV = (r, x, y, z, c) => { const v = addV(c); att.push(v, r, x, y, z); return v; };
  const rigV = (bone, x, y, z, c) => { const v = addV(c); rigid[bone].push(v, x, y, z); return v; };
  const tri = (a, b, c) => idx.push(a, b, c);

  /* ---- spine: tail tip -> hip -> chest -> neck ---- */
  const S = [], nT = 6;
  for (let i = 0; i < nT; i++) {
    const f = i / nT, pr = .07 + .93 * Math.pow(f, .85);
    S.push({ z: -sp.tail * (1 - f), y: sp.hh + sp.tailRise * (1 - f) - .02 * (1 - f) * (1 - f), rx: sp.tailR * pr * .85, ry: sp.tailR * pr, wt: 1 - f, wn: 0 });
  }
  if (sp.feat.club) { S[0].rx = sp.tailR * .9; S[0].ry = sp.tailR * .6; S[1].rx *= 1.4; }
  S.push({ z: 0, y: sp.hh, rx: sp.bw * .92, ry: sp.bh * .95, wt: 0, wn: 0 });
  S.push({ z: sp.body * .5, y: sp.hh - sp.bh * .1 + sp.chestDy * .5, rx: sp.bw, ry: sp.bh, wt: 0, wn: 0 });
  S.push({ z: sp.body, y: sp.hh + sp.chestDy, rx: sp.bw * .86, ry: sp.bh * .88, wt: 0, wn: 0 });
  const iHip = nT, iChest = nT + 2, nN = sp.neck > .2 ? 5 : 3;
  for (let i = 1; i <= nN; i++) {
    const f = i / nN, e = f * f * (3 - 2 * f), q = Math.pow(f, .6);
    S.push({ z: sp.body + sp.neck * f, y: sp.hh + sp.chestDy + sp.neckRise * (sp.neckRise > 0 ? e : f), rx: lerp(sp.bw * .7, sp.neckR * .9, q), ry: lerp(sp.bh * .7, sp.neckR, q), wt: 0, wn: f });
  }
  const nS = S.length;
  for (let i = 0; i < nS; i++) {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(nS - 1, i + 1)];
    let dy = b.y - a.y, dz = b.z - a.z; const d = Math.hypot(dy, dz) || 1; dy /= d; dz /= d;
    S[i].uy = dz; S[i].uz = -dy;
    const st = sp.stripes && i % 2 === 0 && i < nS - 1;
    addRing(8, S[i].rx, S[i].ry, k => {
      const kk = k > 4 ? 8 - k : k;
      let c = kk === 0 ? C.back : kk === 1 ? mix(C.back, C.base, .55) : kk === 2 ? C.base : kk === 3 ? mix(C.base, C.belly, .6) : C.belly;
      if (st && kk <= 1) c = C.stripe; else if (st && kk === 2) c = mix(C.base, C.stripe, .45);
      return c;
    });
    if (i) loft(i - 1, i);
  }

  /* ---- legs ---- */
  const legs = [];
  const addLeg = (side, hz, hy, lp, kd, ph) => {
    const w = lp.w, prof = [[w * .85, w * 1.6], [w * .62, w * .85], [w * .45, w * .52], [w * .4, w * .42], [w * .5, w * .34], [w * .62, w * .1]];
    const r0 = rings.length;
    for (let j = 0; j < 6; j++) {
      const cj = j < 2 ? C.base : j < 4 ? mix(C.base, C.back, .4) : j === 4 ? mix(C.base, C.back, .7) : C.stripe;
      addRing(6, prof[j][0], prof[j][1], () => cj);
      if (j) loft(r0 + j - 1, r0 + j);
    }
    legs.push({ r0, hx: side * lp.hipW, hy, hz, lp, kd, ph });
  };
  addLeg(1, 0, sp.hh - sp.bh * .3, sp.leg, 1, 0);
  addLeg(-1, 0, sp.hh - sp.bh * .3, sp.leg, 1, Math.PI);
  if (!sp.biped) {
    const sy = sp.hh + sp.chestDy - sp.bh * .3;
    addLeg(1, sp.body, sy, sp.fleg, -1, Math.PI);
    addLeg(-1, sp.body, sy, sp.fleg, -1, 0);
  }
  /* ---- arms (bipeds) ---- */
  const arms = [];
  if (sp.biped) for (const side of [1, -1]) {
    const w = sp.arm.w, r0 = rings.length;
    addRing(4, w * 1.3, w * 1.3, () => C.base); addRing(4, w, w, () => mix(C.base, C.back, .4)); addRing(4, w * .8, w * .5, () => C.stripe);
    loft(r0, r0 + 1); loft(r0 + 1, r0 + 2);
    arms.push({ r0, side });
    if (sp.feat.wings) { const a = attV(r0, 0, 0, 0, C.acc), b = attV(r0 + 2, 0, 0, 0, C.acc), c = attV(r0 + 1, side * .012, -.005, -.085, mix(C.acc, C.back, .5)); tri(a, b, c); }
  }

  /* ---- ring-mounted features ---- */
  if (sp.feat.tailFan) { const a = attV(0, 0, .004, -.055, C.acc), b = attV(0, .04, .004, .0, mix(C.acc, C.back, .4)), c = attV(0, -.04, .004, .0, mix(C.acc, C.back, .4)), d = attV(1, 0, .004, 0, C.back); tri(a, b, d); tri(a, d, c); }
  if (sp.feat.plates) for (let i = 2; i < nS - 1; i++) {
    const u = (i - 2) / (nS - 4), ph = .085 * Math.sin(Math.PI * clamp(u * .92 + .06, 0, 1)) + .012, sx = i % 2 ? .012 : -.012, ry = S[i].ry;
    const a = attV(i, sx * .4, ry * .8, .026, C.back), b = attV(i, sx * .4, ry * .8, -.026, C.back), c = attV(i, sx, ry + ph, 0, C.acc); tri(a, b, c);
  }
  if (sp.feat.thago) for (const s of [1, -1]) for (const i of [0, 1]) { const r = S[i + 1].rx; const a = attV(i + 1, s * r * .5, .006, .012, C.back), b = attV(i + 1, s * r * .5, .006, -.012, C.back), c = attV(i + 1, s * (r + .06), .035, -.02, BONE); tri(a, b, c); }
  if (sp.feat.spikes || sp.feat.bumps || tr.hide) for (let i = 3; i <= iChest; i++) for (const s of [1, -1]) {
    const rx = S[i].rx, ry = S[i].ry, big = sp.feat.spikes ? 1 : .55;
    const a = attV(i, s * rx * .62, ry * .72, .014, C.back), b = attV(i, s * rx * .62, ry * .72, -.014, C.back), c = attV(i, s * rx * (.8 + .25 * big), ry * (.9 + .25 * big), 0, BONE); tri(a, b, c);
    if (sp.feat.spikes) { const d = attV(i, s * rx * .98, 0, .014, C.base), e = attV(i, s * rx * .98, 0, -.014, C.base), f = attV(i, s * (rx + .035), .004, 0, BONE); tri(d, e, f); }
  }
  if (sp.feat.sail) { let pb = -1, pt = -1; const i0 = 3, i1 = nS - 3; // one tall fin along the back; feat.sail is its height in body lengths
    for (let i = i0; i <= i1; i++) { const u = (i - i0) / (i1 - i0), h = sp.feat.sail * Math.pow(Math.sin(Math.PI * clamp(u * .9 + .05, 0, 1)), .7), b = attV(i, 0, S[i].ry * .85, 0, C.back), t = attV(i, 0, S[i].ry + h, 0, C.acc);
      if (pb >= 0) { tri(pb, b, t); tri(pb, t, pt); } pb = b; pt = t; } }
  if (tr.plume || sp.feat.quills) for (let i = iHip + 1; i < nS; i++) { const ry = S[i].ry; const a = attV(i, 0, ry * .9, .016, C.back), b = attV(i, 0, ry * .9, -.016, C.back), c = attV(i, 0, ry + .03, -.026, C.acc); tri(a, b, c); }

  /* ---- skull + jaw (rigid on the neck) ---- */
  const hl = sp.hl, hH = sp.hH, hW = sp.hW, yO = -hH * .34, domeK = sp.feat.dome ? 1.5 : 1;
  const SK = [[-.14, .6, .78], [.1, 1, domeK], [.48, .74, .74 * sp.snout], [.84, .52, .52 * sp.snout], [1, .3, .3 * sp.snout]];
  const wAt = zf => { for (let i = 1; i < SK.length; i++) if (zf <= SK[i][0]) { const t = (zf - SK[i - 1][0]) / (SK[i][0] - SK[i - 1][0]); return lerp(SK[i - 1][1], SK[i][1], t) * hW; } return SK[4][1] * hW; };
  const hAt = zf => { for (let i = 1; i < SK.length; i++) if (zf <= SK[i][0]) { const t = (zf - SK[i - 1][0]) / (SK[i][0] - SK[i - 1][0]); return lerp(SK[i - 1][2], SK[i][2], t) * hH + yO; } return SK[4][2] * hH + yO; };
  const lip = mix(C.base, C.stripe, .3), topC = sp.feat.dome ? C.acc : C.back;
  const skV = [];
  SK.forEach((s, si) => {
    const z = s[0] * hl, w = s[1] * hW, h = s[2] * hH, row = [];
    const pts = [[-w, 0], [-w * .85, h * .7], [-w * .4, h], [w * .4, h], [w * .85, h * .7], [w, 0]];
    pts.forEach((p, pi) => row.push(rigV(0, p[0], p[1] + yO, z, pi === 2 || pi === 3 ? (si === 1 ? topC : C.back) : pi === 1 || pi === 4 ? mix(C.back, C.base, .55) : lip)));
    skV.push(row);
    if (si) for (let pi = 0; pi < 5; pi++) { const a = skV[si - 1][pi], b = skV[si - 1][pi + 1], c = row[pi], d = row[pi + 1]; idx.push(a, c, b, b, c, d); }
  });
  { const c0 = rigV(0, 0, yO + hH * .4, SK[0][0] * hl - .004, C.back); for (let pi = 0; pi < 5; pi++) tri(c0, skV[0][pi], skV[0][pi + 1]);
    const c1 = rigV(0, 0, yO + hH * .12 * sp.snout, hl * 1.01, lip); for (let pi = 0; pi < 5; pi++) tri(c1, skV[4][pi], skV[4][pi + 1]); }
  for (let si = 1; si < SK.length; si++) { // roof of the mouth
    const z0 = SK[si - 1][0] * hl, z1 = SK[si][0] * hl, w0 = SK[si - 1][1] * hW, w1 = SK[si][1] * hW;
    const a = rigV(0, -w0, yO + .001, z0, MOUTH), b = rigV(0, w0, yO + .001, z0, MOUTH), c = rigV(0, -w1, yO + .001, z1, MOUTH), d = rigV(0, w1, yO + .001, z1, MOUTH);
    idx.push(a, c, b, b, c, d);
  }
  const JW = [[-.05, .9, .36], [.5, .68, .3], [.93, .3, .14]], jwV = [];
  JW.forEach((s, si) => {
    const z = s[0] * hl, w = s[1] * hW, d = s[2] * hH, row = [];
    const pts = [[-w, 0], [w, 0], [w * .8, -d * .7], [0, -d], [-w * .8, -d * .7]];
    pts.forEach((p, pi) => row.push(rigV(1, p[0], p[1] + yO, z, pi < 2 ? lip : pi === 3 ? C.belly : mix(C.base, C.belly, .55))));
    jwV.push(row);
    if (si) { for (let pi = 1; pi < 5; pi++) { const a = jwV[si - 1][pi], b = jwV[si - 1][(pi + 1) % 5], c = row[pi], e = row[(pi + 1) % 5]; idx.push(a, c, b, b, c, e); }
      const w0 = JW[si - 1][1] * hW, z0 = JW[si - 1][0] * hl;
      const a = rigV(1, -w0, yO - .001, z0, MOUTH), b = rigV(1, w0, yO - .001, z0, MOUTH), c = rigV(1, -w, yO - .001, z, MOUTH), e = rigV(1, w, yO - .001, z, MOUTH); idx.push(a, c, b, b, c, e); }
  });
  { const c1 = rigV(1, 0, yO - JW[2][2] * hH * .4, hl * .95, lip); for (let pi = 1; pi < 4; pi++) tri(c1, jwV[2][pi], jwV[2][pi + 1]);
    const c0 = rigV(1, 0, yO - JW[0][2] * hH * .5, JW[0][0] * hl, C.belly); for (let pi = 1; pi < 4; pi++) tri(c0, jwV[0][pi], jwV[0][pi + 1]); }
  if (sp.teeth) for (const s of [1, -1]) for (let t = 0; t < 6; t++) {
    const zf = .22 + t * .13, w = wAt(zf) * .97, z = zf * hl, dl = hl * .03, th = hH * .17 * (t < 4 ? 1 : .7);
    tri(rigV(0, s * w, yO, z - dl, TOOTH), rigV(0, s * w, yO, z + dl, TOOTH), rigV(0, s * w * .96, yO - th, z, TOOTH));
    if (t < 5) { const z2 = z + hl * .06, w2 = wAt(zf + .06) * .88; tri(rigV(1, s * w2, yO, z2 - dl, TOOTH), rigV(1, s * w2, yO, z2 + dl, TOOTH), rigV(1, s * w2, yO + th * .8, z2, TOOTH)); }
  }
  for (const s of [1, -1]) { // eyes
    const ex = s * hW * .94, ey = yO + hH * .62 * Math.min(domeK, 1.15), ez = hl * .16, re = hH * .14;
    const o = rigV(0, ex + s * re * .5, ey, ez, DARK), u = rigV(0, ex, ey + re, ez, C.eye), d = rigV(0, ex, ey - re, ez, C.eye), f = rigV(0, ex, ey, ez + re * 1.2, C.eye), b = rigV(0, ex, ey, ez - re * 1.2, C.eye);
    tri(o, u, f); tri(o, f, d); tri(o, d, b); tri(o, b, u);
  }
  const top = zf => hAt(zf);
  if (sp.feat.crests) for (const s of [1, -1]) { const x = s * hW * .36, n = 5, base = rigV(0, x, top(.4), .4 * hl, C.back); let prev = rigV(0, x, top(.02), .02 * hl, C.back);
    for (let i = 1; i <= n; i++) { const u = i / n, zf = .02 + .8 * u, cur = rigV(0, x * 1.15, top(zf) + hH * .85 * Math.sin(Math.PI * Math.min(u * 1.05, 1)) * (i < n ? 1 : 0), zf * hl, C.acc); tri(base, prev, cur); prev = cur; } }
  if (sp.feat.horns) for (const s of [1, -1]) { const bx = s * hW * .62, by = top(.12), bz = .12 * hl, r = hW * .3;
    const a = rigV(0, bx - r, by, bz, C.back), b = rigV(0, bx + r, by, bz, C.back), c = rigV(0, bx, by, bz + r * 1.6, C.back), t = rigV(0, s * hW * 1.2, by + hH * .62, bz - hl * .04, BONE); tri(a, b, t); tri(b, c, t); tri(c, a, t); }
  if (sp.feat.brow) for (const s of [1, -1]) { const bx = s * hW * .66, by = top(.26), bz = .26 * hl, r = hW * .22;
    const a = rigV(0, bx - r, by, bz - r, C.back), b = rigV(0, bx + r, by, bz - r, C.back), c = rigV(0, bx, by, bz + r * 2, C.back), t = rigV(0, bx, by + hH * .32, bz, C.acc); tri(a, b, t); tri(b, c, t); tri(c, a, t); }
  if (sp.feat.quills) for (const x of [-.4, 0, .4]) { const a = rigV(0, x * hW - hW * .15, top(.1), .1 * hl, C.back), b = rigV(0, x * hW + hW * .15, top(.1), .1 * hl, C.back), c = rigV(0, x * hW * 1.3, top(.1) + hH * .45, -.35 * hl, C.acc); tri(a, b, c); }
  if (sp.feat.ears) for (const s of [1, -1]) { const a = rigV(0, s * hW * .5, top(.05), .0, C.back), b = rigV(0, s * hW * .95, top(.05) * .7, .02 * hl, C.back), c = rigV(0, s * hW * 1.05, top(.05) + hH * .55, -.08 * hl, mix(C.base, C.belly, .4)); tri(a, b, c); }
  if (sp.feat.tube) { const a = rigV(0, -hW * .3, top(.1), .15 * hl, C.back), b = rigV(0, hW * .3, top(.1), .15 * hl, C.back), c = rigV(0, 0, top(.0) * .7, -.12 * hl, C.back), t = rigV(0, 0, top(.1) + hH * .65, -1.05 * hl, C.acc), m = rigV(0, 0, top(.1) + hH * .5, -.3 * hl, C.acc);
    tri(a, m, t); tri(b, m, t); tri(a, c, t); tri(b, c, t); tri(a, b, m); }
  if (sp.feat.frill) {
    const cz = -.1 * hl, cy = yO + hH * .55, fr = hH * 1.45, n = 8, cen = rigV(0, 0, cy, cz + .004, C.back); let prev = null;
    for (let i = 0; i <= n; i++) { const a = -.35 + (Math.PI + .7) * i / n, v = rigV(0, Math.cos(a) * fr * .95, cy + Math.sin(a) * fr, cz - fr * .32 * Math.max(0, Math.sin(a)) - .01, i % 2 ? C.acc : BONE); if (prev !== null) tri(cen, prev, v); prev = v; }
    for (const s of [1, -1]) { const bx = s * hW * .55, by = top(.2), bz = .2 * hl, r = hW * .22; const a = rigV(0, bx - r, by, bz, C.back), b = rigV(0, bx + r, by, bz, C.back), c = rigV(0, bx, by - r, bz + r, C.back), t = rigV(0, s * hW * .8, by + hH * .75, bz + hl * .62, BONE); tri(a, b, t); tri(b, c, t); tri(c, a, t); }
    { const by = top(.8), bz = .8 * hl, r = hW * .16; const a = rigV(0, -r, by, bz, C.back), b = rigV(0, r, by, bz, C.back), c = rigV(0, 0, by, bz + r * 2, C.back), t = rigV(0, 0, by + hH * .42, bz + hl * .06, BONE); tri(a, b, t); tri(b, c, t); tri(c, a, t); }
  }

  /* ---- buffers ---- */
  const pos = new Float32Array(nv * 3);
  const geo = new T.BufferGeometry();
  const pa = new T.BufferAttribute(pos, 3); pa.setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position', pa);
  geo.setAttribute('color', new T.BufferAttribute(new Float32Array(colr), 3));
  geo.setIndex(new T.BufferAttribute(new Uint16Array(idx), 1));
  geo.boundingSphere = new T.Sphere(new T.Vector3(0, .3, 0), .85);
  const mat = G.dinoMat.clone();
  mat.emissive = new T.Color(0, 0, 0);
  const mesh = new T.Mesh(geo, mat);
  mesh.rotation.order = 'YXZ';

  const nR = rings.length, RC = new Float32Array(nR * 3), RU = new Float32Array(nR * 2);
  const setR = (r, x, y, z, uy, uz) => { RC[r * 3] = x; RC[r * 3 + 1] = y; RC[r * 3 + 2] = z; RU[r * 2] = uy; RU[r * 2 + 1] = uz; };
  const st = { ph: Math.random() * TAU, t: Math.random() * 20, lag: 0, amp: 0, yaw: 0, eat: 0, roar: 0, seed: Math.random() * 10 };
  const hingeY = yO;

  /* a: { v: body lengths per second, turn: rad/s, bite: 0..1 or -1, roar: 0..1, eat: 0..1, look: yaw, fear: 0..1, limp: 0..1 } */
  function update(dt, a) {
    st.t += dt;
    const v = a.v || 0, limp = a.limp || 0;
    const sEff = sp.leg.stride * (.6 + .5 * Math.min(v / 3, 1.6));
    st.ph += Math.min(v * .55 / sEff, 5) * TAU * dt;
    st.amp += (clamp(v / .5, 0, 1) * (1 - limp) - st.amp) * Math.min(1, dt * 8);
    st.eat += ((a.eat || 0) - st.eat) * Math.min(1, dt * 5);
    st.roar += ((a.roar || 0) - st.roar) * Math.min(1, dt * 10);
    st.yaw += (clamp(a.look || 0, -.7, .7) - st.yaw) * Math.min(1, dt * 6);
    st.lag += (clamp(-(a.turn || 0) * .1, -.45, .45) - st.lag) * Math.min(1, dt * 4);
    const amp = st.amp, bob = -.014 * amp * Math.abs(Math.sin(st.ph)) - .02 * limp;
    const bt = a.bite >= 0 ? a.bite : -1;
    const lunge = bt >= 0 ? Math.sin(Math.PI * clamp(bt / .7, 0, 1)) * .05 : 0;
    const tremble = (a.fear || 0) * Math.sin(st.t * 55) * .004;
    const headDy = -st.eat * (sp.hh + sp.chestDy + sp.neckRise - hH * .8) * .92 + st.roar * .03 * (sp.neckRise > 0 ? 1 : .3);
    const sway = st.t * (1.5 + v * 1.1) + st.seed, breath = 1 + .022 * Math.sin(st.t * 1.9 + st.seed);
    // spine
    for (let i = 0; i < nS; i++) {
      const s = S[i]; let x = tremble, y = s.y + bob, z = s.z;
      if (s.wt > 0) { const w = s.wt * s.wt; x += w * sp.tail * (.15 * Math.sin(sway - s.wt * 2.6) * (.35 + .65 * amp) + st.lag * .9) * (1 - limp); y += w * sp.tail * .035 * Math.sin(st.t * 1.1 + st.seed) - limp * w * sp.hh * .5; }
      if (s.wn > 0) { const w = s.wn, e = w * w * (3 - 2 * w); y += e * headDy; z += w * lunge + st.eat * w * (1 - w) * sp.neck * .5; x += w * st.yaw * sp.neck * .25; }
      setR(i, x, y, z, s.uy, s.uz);
      rings[i].sc = s.wt === 0 && s.wn === 0 ? breath : 1;
    }
    // legs
    for (let li = 0; li < legs.length; li++) {
      const lg = legs[li], lp = lg.lp;
      let p = ((st.ph + lg.ph) / TAU) % 1; if (p < 0) p += 1;
      const S2 = sEff * (lp.stride / sp.leg.stride) * amp, lift = lp.lift * amp * (1 + .4 * Math.min(v, 3) / 3);
      let fz, fy, m;
      if (p < .55) { const q = p / .55; fz = S2 * (.5 - q); fy = 0; m = lp.m0 * (.8 + .9 * q); }
      else { const q = (p - .55) / .45, e = q * q * (3 - 2 * q); fz = S2 * (-.5 + e); fy = lift * Math.sin(Math.PI * q); m = lp.m0 * (1.7 - .9 * e) + .3 * Math.sin(Math.PI * q) * (lp.m0 > .3 ? 1 : .3); }
      m = lerp(lp.m0, m, amp);
      const Hy = lg.hy + bob, Hz = lg.hz, Fz = lg.hz + lp.fz0 + fz;
      let Ay = fy + lp.c * Math.cos(m), Az = Fz - lp.c * Math.sin(m);
      let dy = Ay - Hy, dz = Az - Hz, d = Math.hypot(dy, dz) || 1e-4;
      const dmax = (lp.a + lp.b) * .985;
      if (d > dmax) { dy *= dmax / d; dz *= dmax / d; d = dmax; Ay = Hy + dy; Az = Hz + dz; }
      const al = Math.acos(clamp((lp.a * lp.a + d * d - lp.b * lp.b) / (2 * lp.a * d), -1, 1)) * lg.kd, ny = dy / d, nz = dz / d, ca = Math.cos(al), sa = Math.sin(al);
      const ky = ny * ca + nz * sa, kz = nz * ca - ny * sa, Ky = Hy + lp.a * ky, Kz = Hz + lp.a * kz;
      let sy = Ay - Ky, sz = Az - Kz; const sl = Math.hypot(sy, sz) || 1; sy /= sl; sz /= sl;
      const Fy = Ay - lp.c * Math.cos(m), Fz2 = Az + lp.c * Math.sin(m), cm = -Math.cos(m), sm = Math.sin(m);
      const x = lg.hx, r = lg.r0, toe = fy > .001 ? -.4 : 0;
      setR(r, x, Hy, Hz, kz, -ky);
      setR(r + 1, x, Ky, Kz, (kz + sz) * .5, -(ky + sy) * .5);
      setR(r + 2, x, (Ky + Ay) * .5, (Kz + Az) * .5, sz, -sy);
      setR(r + 3, x, Ay, Az, (sz + sm) * .5, -(sy + cm) * .5);
      setR(r + 4, x * 1.02, Fy + lp.w * .3, Fz2, sm * .5 + .5, -cm * .5);
      setR(r + 5, x * 1.04, Fy + lp.w * .1 + lp.d * toe * .5, Fz2 + lp.d, 1, 0);
    }
    // arms
    for (let ai = 0; ai < arms.length; ai++) {
      const ar = arms[ai], c = iChest * 3, L = sp.arm.len, sw = Math.sin(st.ph + ai * Math.PI) * .012 * amp;
      const sx = RC[c] + ar.side * sp.bw * .72, sy = RC[c + 1] - sp.bh * .5, sz = RC[c + 2] - .005;
      setR(ar.r0, sx, sy, sz, 0, 1);
      setR(ar.r0 + 1, sx + ar.side * .004, sy - L * .5, sz - L * .35 + sw, 0, 1);
      setR(ar.r0 + 2, sx + ar.side * .002, sy - L * .85, sz + L * .15 + sw, .5, .8);
    }
    // write ring vertices
    for (let r = 0; r < nR; r++) {
      const R = rings[r], tab = RK[R.K], sc = R.sc || 1, cx = RC[r * 3], cy = RC[r * 3 + 1], cz = RC[r * 3 + 2], uy = RU[r * 2], uz = RU[r * 2 + 1];
      let o = R.vo * 3;
      for (let k = 0; k < R.K; k++) { const e = R.ry * sc * tab.s[k]; pos[o++] = cx + R.rx * sc * tab.c[k]; pos[o++] = cy + uy * e; pos[o++] = cz + uz * e; }
    }
    for (let i = 0; i < att.length; i += 5) { const o = att[i] * 3, r = att[i + 1] * 3; pos[o] = RC[r] + att[i + 2]; pos[o + 1] = RC[r + 1] + att[i + 3]; pos[o + 2] = RC[r + 2] + att[i + 4]; }
    // head + jaw
    const jr = (nS - 1) * 3, Jx = RC[jr], Jy = RC[jr + 1], Jz = RC[jr + 2];
    let jaw = .06 + .04 * Math.sin(st.t * 2.2 + st.seed);
    if (bt >= 0) jaw = bt < .45 ? .95 * Math.sin(Math.PI * .5 * Math.min(bt / .3, 1)) : .95 * Math.max(0, 1 - (bt - .45) / .12);
    jaw = Math.max(jaw, st.roar * .85, st.eat > .5 && a.chew ? .28 * Math.abs(Math.sin(st.t * 9)) : 0);
    if (limp) jaw = .35 * limp;
    const pitch = .85 * st.eat - .5 * st.roar - (bt >= 0 ? .12 * Math.sin(Math.PI * clamp(bt / .5, 0, 1)) : 0) + limp * .5;
    const cp = Math.cos(pitch), sn = Math.sin(pitch), cw = Math.cos(st.yaw), sw2 = Math.sin(st.yaw), cj = Math.cos(jaw), sj = Math.sin(jaw);
    for (let b = 0; b < 2; b++) {
      const L = rigid[b];
      for (let i = 0; i < L.length; i += 4) {
        const x = L[i + 1]; let y = L[i + 2], z = L[i + 3];
        if (b) { const yy = y - hingeY; y = yy * cj - z * sj + hingeY; z = yy * sj + z * cj; }
        const y1 = y * cp - z * sn, z1 = y * sn + z * cp, o = L[i] * 3;
        pos[o] = Jx + x * cw + z1 * sw2; pos[o + 1] = Jy + y1; pos[o + 2] = Jz - x * sw2 + z1 * cw;
      }
    }
    pa.needsUpdate = true;
  }
  update(0, {});
  return { mesh, sp, mat, update, st, headZ: sp.body + sp.neck + sp.hl * .6, headY: sp.hh + sp.chestDy + sp.neckRise };
};
})();
