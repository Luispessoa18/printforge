import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { MeshBVH } from 'three-mesh-bvh';
import { cross, dot, norm } from './util.js';

// Classes por triângulo
export const CLS = { OK: 0, NEAR: 1, SUPPORT: 2, BRIDGE: 3, BED: 4 };

export function prepare(positions, indices, { adjacency = true } = {}) {
  const T = indices.length / 3;
  const normals = new Float32Array(T * 3);
  const areas = new Float32Array(T);
  const cent = new Float32Array(T * 3);
  let area = 0, vol = 0;
  for (let t = 0; t < T; t++) {
    const a = indices[3 * t] * 3, b = indices[3 * t + 1] * 3, c = indices[3 * t + 2] * 3;
    const ax = positions[a], ay = positions[a + 1], az = positions[a + 2];
    const bx = positions[b], by = positions[b + 1], bz = positions[b + 2];
    const cx = positions[c], cy = positions[c + 1], cz = positions[c + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz);
    areas[t] = l / 2;
    area += l / 2;
    if (l > 0) { nx /= l; ny /= l; nz /= l; }
    normals[3 * t] = nx; normals[3 * t + 1] = ny; normals[3 * t + 2] = nz;
    cent[3 * t] = (ax + bx + cx) / 3; cent[3 * t + 1] = (ay + by + cy) / 3; cent[3 * t + 2] = (az + bz + cz) / 3;
    vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
  }
  const prep = { positions, indices, T, normals, areas, cent, surfaceArea: area, volume: Math.abs(vol) };
  if (adjacency) {
    const nv = positions.length / 3;
    const nbr = new Int32Array(T * 3).fill(-1);
    const edges = new Map();
    for (let t = 0; t < T; t++) {
      for (let k = 0; k < 3; k++) {
        const a = indices[3 * t + k], b = indices[3 * t + ((k + 1) % 3)];
        const key = a < b ? a * nv + b : b * nv + a;
        const o = edges.get(key);
        if (o === undefined) edges.set(key, t * 3 + k);
        else {
          nbr[t * 3 + k] = Math.floor(o / 3);
          nbr[o] = t;
        }
      }
    }
    prep.nbr = nbr;
  }
  return prep;
}

function bvhOf(prep) {
  if (!prep.bvh) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(prep.positions, 3));
    // cópia + modo indireto: o MeshBVH não pode reordenar os triângulos (as classes/faces dependem da ordem)
    g.setIndex(new BufferAttribute(new Uint32Array(prep.indices), 1));
    prep.bvh = new MeshBVH(g, { indirect: true });
    prep.geometry = g;
  }
  return prep.bvh;
}

function hullOf(prep) {
  if (prep.hull) return prep.hull;
  const P = prep.positions;
  const nv = P.length / 3;
  const step = Math.max(1, Math.floor(nv / 60000));
  const pts = [];
  for (let i = 0; i < nv; i += step) pts.push(new Vector3(P[3 * i], P[3 * i + 1], P[3 * i + 2]));
  let hull = { faces: [] };
  try { hull = new ConvexHull().setFromPoints(pts); } catch { /* malha plana/degenerada */ }
  const verts = [];
  const faces = new Map();
  const seenPts = new Set();
  for (const f of hull.faces) {
    if (f.mark !== 0) continue;
    let he = f.edge;
    do {
      const p = he.head().point;
      if (!seenPts.has(p)) {
        seenPts.add(p);
        verts.push([p.x, p.y, p.z]);
      }
      he = he.next;
    } while (he !== f.edge);
    const n = f.normal;
    const k = `${Math.round(n.x * 200)},${Math.round(n.y * 200)},${Math.round(n.z * 200)}`;
    const e = faces.get(k) || { n: [n.x, n.y, n.z], area: 0 };
    e.area += f.area;
    faces.set(k, e);
  }
  if (verts.length < 4) for (const p of pts) verts.push([p.x, p.y, p.z]);
  prep.hull = { verts, faces: [...faces.values()].sort((a, b) => b.area - a.area) };
  return prep.hull;
}

export function heightRange(prep, u) {
  const { verts } = hullOf(prep);
  let lo = Infinity, hi = -Infinity;
  for (const v of verts) {
    const h = dot(v, u);
    if (h < lo) lo = h;
    if (h > hi) hi = h;
  }
  return [lo, hi];
}

function basis(u) {
  const a = Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const e1 = norm(cross(u, a));
  const e2 = cross(u, e1);
  return [e1, e2];
}

// ---------------- classificação ----------------
export function classify(prep, u, settings, { bridges = true, important = null } = {}) {
  const { T, normals, areas, cent, positions, indices } = prep;
  const th = settings.overhangAngle ?? 45;
  const sinTh = Math.sin(((th + 0.5) * Math.PI) / 180); // meio grau de tolerância (faces a 45° exatos, ex.: gotas)
  const sinNear = Math.sin((Math.max(0, th - 10) * Math.PI) / 180);
  const [hmin] = heightRange(prep, u);
  const cls = new Uint8Array(T);
  const lh = settings.layerHeight ?? 0.2;
  for (let t = 0; t < T; t++) {
    const nz = normals[3 * t] * u[0] + normals[3 * t + 1] * u[1] + normals[3 * t + 2] * u[2];
    if (nz >= 0) continue;
    const h = cent[3 * t] * u[0] + cent[3 * t + 1] * u[1] + cent[3 * t + 2] * u[2] - hmin;
    const down = -nz; // = sen(ângulo do overhang em relação à vertical)
    if (down > 0.985 && h < lh * 0.5) cls[t] = CLS.BED;
    else if (down > sinTh) cls[t] = CLS.SUPPORT;
    else if (down > sinNear) cls[t] = CLS.NEAR;
  }
  if (bridges && prep.nbr) detectBridges(prep, u, hmin, cls, settings);
  return { cls, hmin };
}

function detectBridges(prep, u, hmin, cls, settings) {
  const { T, normals, cent, positions, indices, nbr } = prep;
  const maxB = settings.maxBridge ?? 10;
  const ledgeMax = settings.lineWidth ?? 0.45;
  const flat = Math.cos((12 * Math.PI) / 180);
  const [e1, e2] = basis(u);
  const H = (t) => cent[3 * t] * u[0] + cent[3 * t + 1] * u[1] + cent[3 * t + 2] * u[2];
  const P2 = (vi) => {
    const x = positions[3 * vi], y = positions[3 * vi + 1], z = positions[3 * vi + 2];
    return [x * e1[0] + y * e1[1] + z * e1[2], x * e2[0] + y * e2[1] + z * e2[2], x * u[0] + y * u[1] + z * u[2]];
  };
  const isCand = (t) => cls[t] === CLS.SUPPORT && -(normals[3 * t] * u[0] + normals[3 * t + 1] * u[1] + normals[3 * t + 2] * u[2]) > flat;
  const seen = new Uint8Array(T);
  for (let s = 0; s < T; s++) {
    if (seen[s] || !isCand(s)) continue;
    const region = [s];
    seen[s] = 1;
    const h0 = H(s);
    for (let i = 0; i < region.length; i++) {
      const t = region[i];
      for (let k = 0; k < 3; k++) {
        const nb = nbr[3 * t + k];
        if (nb >= 0 && !seen[nb] && isCand(nb) && Math.abs(H(nb) - h0) < 0.05) {
          seen[nb] = 1;
          region.push(nb);
        }
      }
    }
    const inRegion = new Set(region);
    const anchors = [];
    for (const t of region) {
      for (let k = 0; k < 3; k++) {
        const nb = nbr[3 * t + k];
        if (nb >= 0 && inRegion.has(nb)) continue;
        const a = P2(indices[3 * t + k]), b = P2(indices[3 * t + ((k + 1) % 3)]);
        const he = (a[2] + b[2]) / 2;
        if (nb >= 0 && cls[nb] !== CLS.SUPPORT && H(nb) < he - 0.05) anchors.push([a[0], a[1], b[0], b[1]]);
      }
    }
    if (anchors.length < 1) continue;
    const anc = anchors.length > 4000 ? anchors.filter((_, i) => i % Math.ceil(anchors.length / 4000) === 0) : anchors;
    const step = Math.max(1, Math.floor(region.length / 800));
    let ok = anchors.length >= 2;
    let ledge = true; // beiral estreito (≤ largura de linha) imprime sem suporte
    for (let i = 0; i < region.length; i += step) {
      const t = region[i];
      const px = cent[3 * t] * e1[0] + cent[3 * t + 1] * e1[1] + cent[3 * t + 2] * e1[2];
      const py = cent[3 * t] * e2[0] + cent[3 * t + 1] * e2[1] + cent[3 * t + 2] * e2[2];
      let d1 = Infinity, v1x = 0, v1y = 0;
      const vs = [];
      for (const [ax, ay, bx, by] of anc) {
        const dx = bx - ax, dy = by - ay;
        const l2 = dx * dx + dy * dy || 1e-12;
        let q = ((px - ax) * dx + (py - ay) * dy) / l2;
        q = q < 0 ? 0 : q > 1 ? 1 : q;
        const vx = ax + q * dx - px, vy = ay + q * dy - py;
        const d = Math.hypot(vx, vy);
        vs.push([vx, vy, d]);
        if (d < d1) { d1 = d; v1x = vx; v1y = vy; }
      }
      let d2 = Infinity;
      for (const [vx, vy, d] of vs) if (vx * v1x + vy * v1y < 0 && d < d2) d2 = d;
      if (d1 + d2 > maxB) ok = false;
      if (d1 > ledgeMax) ledge = false;
      if (!ok && !ledge) break;
    }
    if (ledge) for (const t of region) cls[t] = CLS.NEAR;
    else if (ok) for (const t of region) cls[t] = CLS.BRIDGE;
  }
}

// ---------------- suporte por raycast ----------------
export function supportVolume(prep, u, cls, hmin, important = null) {
  const bvh = bvhOf(prep);
  const { T, normals, areas, cent } = prep;
  const ray = new Ray(new Vector3(), new Vector3(-u[0], -u[1], -u[2]));
  let vol = 0, onModel = 0, scarImportant = 0, area = 0;
  const hits = new Float32Array(T).fill(-1);
  for (let t = 0; t < T; t++) {
    if (cls[t] !== CLS.SUPPORT) continue;
    const nz = normals[3 * t] * u[0] + normals[3 * t + 1] * u[1] + normals[3 * t + 2] * u[2];
    const proj = areas[t] * -nz;
    const cx = cent[3 * t], cy = cent[3 * t + 1], cz = cent[3 * t + 2];
    const hBed = cx * u[0] + cy * u[1] + cz * u[2] - hmin;
    ray.origin.set(cx - u[0] * 0.02, cy - u[1] * 0.02, cz - u[2] * 0.02);
    const hit = bvh.raycastFirst(ray, DoubleSide);
    let d = hBed;
    if (hit && hit.distance + 0.02 < hBed) {
      d = hit.distance + 0.02;
      onModel += proj;
      if (important && important[hit.faceIndex]) scarImportant += proj;
    }
    hits[t] = d;
    vol += proj * d;
    area += proj;
  }
  return { volume: vol, area, onModelArea: onModel, scarImportant, hits };
}

// ---------------- métricas de impressão ----------------
export function printMetrics(prep, u, cls, hmin, settings, supportVol, extra = {}) {
  const { T, normals, areas } = prep;
  const lh = settings.layerHeight, lw = settings.lineWidth;
  let lateral = 0, skin = 0, bed = 0, supArea = 0, important = 0;
  for (let t = 0; t < T; t++) {
    const nz = normals[3 * t] * u[0] + normals[3 * t + 1] * u[1] + normals[3 * t + 2] * u[2];
    const a = areas[t];
    lateral += a * Math.sqrt(Math.max(0, 1 - nz * nz));
    skin += a * Math.abs(nz);
    if (cls[t] === CLS.BED) bed += a;
    if (cls[t] === CLS.SUPPORT) {
      supArea += a * -nz;
      if (extra.important && extra.important[t]) important += a;
    }
  }
  const [lo, hi] = heightRange(prep, u);
  const height = hi - lo;
  const layers = Math.max(1, Math.ceil(height / lh));
  const per = settings.perimeters;
  const perimVol = lateral * per * lw;
  const skinVol = (skin / 2) * 3 * lh * 2; // 3 camadas sólidas em cima e embaixo (área projetada ≈ skin/2 por lado)
  const infillVol = Math.max(0, prep.volume - perimVol - skinVol) * settings.infill;
  const supVol = supportVol * settings.supportDensity;
  const path = (v) => v / (lh * lw);
  const seconds =
    path(perimVol) / settings.speedPerimeter +
    path(skinVol + infillVol) / settings.speedInfill +
    path(supVol) / settings.speedSupport +
    path(supVol) * 0.3 / settings.speedTravel +
    layers * settings.layerOverhead;
  const grams = ((perimVol + skinVol + infillVol + supVol) / 1000) * settings.filamentDensity;
  const supportGrams = (supVol / 1000) * settings.filamentDensity;
  return { height, layers, seconds, grams, supportGrams, supportVolume: supportVol, supportArea: supArea, bedArea: bed, importantSupportArea: important + (extra.scarImportant || 0), onModelArea: extra.onModelArea || 0 };
}

export function analyze(prep, u, settings, { important = null } = {}) {
  const { cls, hmin } = classify(prep, u, settings, { bridges: true });
  const sv = supportVolume(prep, u, cls, hmin, important);
  const metrics = printMetrics(prep, u, cls, hmin, settings, sv.volume, { important, scarImportant: sv.scarImportant, onModelArea: sv.onModelArea });
  let bridgeArea = 0;
  for (let t = 0; t < prep.T; t++) if (cls[t] === CLS.BRIDGE) bridgeArea += prep.areas[t];
  metrics.bridgeArea = bridgeArea;
  return { cls, hits: sv.hits, hmin, metrics };
}

// ---------------- otimizador de orientação ----------------
function fibonacci(n) {
  const out = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    out.push([Math.cos(g * i) * r, Math.sin(g * i) * r, y]);
  }
  return out;
}

// estimativa rápida (sem raycast): suporte até a mesa
export function fastEval(prep, u, settings, sample = null) {
  const { normals, areas, cent } = prep;
  const sinTh = Math.sin((((settings.overhangAngle ?? 45) + 0.5) * Math.PI) / 180);
  const [hmin, hmax] = heightRange(prep, u);
  const lh = settings.layerHeight;
  let supVol = 0, supArea = 0, lateral = 0, skin = 0, bed = 0;
  const idx = sample || null;
  const n = idx ? idx.length : prep.T;
  const k = idx ? prep.T / idx.length : 1;
  for (let i = 0; i < n; i++) {
    const t = idx ? idx[i] : i;
    const nz = normals[3 * t] * u[0] + normals[3 * t + 1] * u[1] + normals[3 * t + 2] * u[2];
    const a = areas[t] * k;
    lateral += a * Math.sqrt(Math.max(0, 1 - nz * nz));
    skin += a * Math.abs(nz);
    if (nz < 0) {
      const h = cent[3 * t] * u[0] + cent[3 * t + 1] * u[1] + cent[3 * t + 2] * u[2] - hmin;
      if (-nz > 0.985 && h < lh * 0.5) bed += a;
      else if (-nz > sinTh) {
        supVol += a * -nz * h;
        supArea += a * -nz;
      }
    }
  }
  return { supVol, supArea, height: hmax - hmin, lateral, skin, bed };
}

export function optimize(prep, settings, { weights = { time: 1, support: 1, quality: 1 }, important = null, threadAxes = [], top = 5 } = {}) {
  const hull = hullOf(prep);
  const cands = [];
  const push = (u) => {
    u = norm(u);
    for (const c of cands) if (dot(c, u) > 0.9995) return;
    cands.push(u);
  };
  push([0, 0, 1]);
  for (const a of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, -1]]) push(a);
  for (const f of hull.faces.slice(0, 60)) push([-f.n[0], -f.n[1], -f.n[2]]); // face do casco apoiada na mesa
  for (const d of fibonacci(prep.T > 200000 ? 300 : 600)) push(d);

  let sample = null;
  if (prep.T > 50000) {
    const step = prep.T / 50000;
    sample = new Uint32Array(50000);
    for (let i = 0; i < 50000; i++) sample[i] = Math.floor(i * step);
  }
  const fast = cands.map((u) => {
    const f = fastEval(prep, u, settings, sample);
    return { u, f };
  });
  // custo rápido normalizado
  const rng = (key) => {
    let lo = Infinity, hi = -Infinity;
    for (const c of fast) { lo = Math.min(lo, c.f[key]); hi = Math.max(hi, c.f[key]); }
    return (v) => (hi - lo < 1e-9 ? 0 : (v - lo) / (hi - lo));
  };
  const nS = rng('supVol'), nH = rng('height'), nL = rng('lateral');
  for (const c of fast) {
    const threadPen = threadAxes.length ? threadAxes.reduce((s, a) => s + (1 - Math.abs(dot(norm(a), c.u))), 0) / threadAxes.length : 0;
    c.fastCost = weights.support * nS(c.f.supVol) + weights.time * (0.6 * nH(c.f.height) + 0.4 * nL(c.f.lateral)) + threadPen;
  }
  fast.sort((a, b) => a.fastCost - b.fastCost);

  // refino com pontes + raycast nos melhores
  const refine = [];
  for (const c of fast) {
    if (refine.length >= 24) break;
    if (refine.some((r) => dot(r.u, c.u) > 0.97)) continue;
    refine.push(c);
  }
  if (!refine.some((r) => dot(r.u, [0, 0, 1]) > 0.9999)) refine.push(fast.find((c) => dot(c.u, [0, 0, 1]) > 0.9999));
  const results = refine.map((c) => {
    const { metrics } = analyze(prep, c.u, settings, { important });
    const threadPen = threadAxes.length ? threadAxes.reduce((s, a) => s + (1 - Math.abs(dot(norm(a), c.u))), 0) / threadAxes.length : 0;
    const tip = metrics.height / (2 * Math.sqrt(Math.max(metrics.bedArea, 1)));
    return { u: c.u, metrics, threadPen, tipRisk: tip, current: dot(c.u, [0, 0, 1]) > 0.9999 };
  });
  const r2 = (key) => {
    let lo = Infinity, hi = -Infinity;
    for (const c of results) { lo = Math.min(lo, c.metrics[key]); hi = Math.max(hi, c.metrics[key]); }
    return (v) => (hi - lo < 1e-9 ? 0 : (v - lo) / (hi - lo));
  };
  const nT = r2('seconds'), nSup = r2('supportVolume'), nQ = r2('importantSupportArea'), nB = r2('bedArea'), nO = r2('onModelArea');
  for (const r of results) {
    r.cost =
      weights.time * nT(r.metrics.seconds) +
      weights.support * (0.8 * nSup(r.metrics.supportVolume) + 0.2 * nO(r.metrics.onModelArea)) +
      weights.quality * nQ(r.metrics.importantSupportArea) +
      1.5 * r.threadPen +
      (r.tipRisk > 3 ? 0.4 : 0) +
      0.15 * (1 - nB(r.metrics.bedArea));
    r.flags = [];
    if (r.threadPen > 0.15) r.flags.push('Rosca fora da vertical');
    if (r.tipRisk > 3) r.flags.push('Risco de tombar / pouca adesão');
    if (r.metrics.importantSupportArea > 0.5) r.flags.push('Suporte em face marcada');
    if (r.metrics.onModelArea > 1) r.flags.push('Suporte apoiado na peça');
  }
  results.sort((a, b) => a.cost - b.cost);
  const picked = [];
  for (const r of results) {
    if (picked.length >= top) break;
    if (picked.some((p) => dot(p.u, r.u) > 0.966)) continue; // > 15° de diferença
    picked.push(r);
  }
  const current = results.find((r) => r.current);
  return { options: picked, current, evaluated: cands.length };
}

// avaliação rápida + raycast de uma metade (usada na sugestão de corte)
export function bestSupportFor(prep, ups, settings) {
  let best = null;
  for (const u of ups) {
    const f = fastEval(prep, u, settings);
    if (!best || f.supVol < best.f.supVol) best = { u, f };
  }
  return best;
}
