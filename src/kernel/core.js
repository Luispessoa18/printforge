// Núcleo do kernel, independente de ambiente (roda no Web Worker e nos testes em Node).
import { createEvaluator } from './evaluate.js';
import { createMeshRegistry } from './meshes.js';
import { registerUploadedFont } from './text.js';
import { analyze, bestSupportFor, CLS, optimize, prepare } from './analysis.js';
import { pointInPolys, rotVec } from './util.js';

function meshArrays(m) {
  const mesh = m.getMesh();
  let pos = mesh.vertProperties;
  if (mesh.numProp !== 3) {
    const n = pos.length / mesh.numProp;
    const out = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      out[3 * i] = pos[i * mesh.numProp];
      out[3 * i + 1] = pos[i * mesh.numProp + 1];
      out[3 * i + 2] = pos[i * mesh.numProp + 2];
    }
    pos = out;
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(mesh.triVerts) };
}

function rotScale(positions, t) {
  const s = t?.scale || [1, 1, 1], r = t?.rotation || [0, 0, 0];
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    const v = rotVec([positions[i] * s[0], positions[i + 1] * s[1], positions[i + 2] * s[2]], r);
    out[i] = v[0]; out[i + 1] = v[1]; out[i + 2] = v[2];
  }
  return out;
}

export function createCore(w, { baseUrl = '/' } = {}) {
  const meshes = createMeshRegistry(w);
  const evaluator = createEvaluator(w, { getMesh: (id) => meshes.get(id), baseUrl });
  const prepCache = new Map();

  async function localMesh(node, settings) {
    const r = await evaluator.evaluate(node, settings);
    const arr = r.m ? meshArrays(r.m) : { positions: new Float32Array(r.raw.positions), indices: new Uint32Array(r.raw.indices) };
    return { r, arr };
  }

  async function preparedFor(node, t, settings) {
    const key = JSON.stringify([node, t?.rotation, t?.scale, settings.clearance, settings.resolution]);
    if (prepCache.has(key)) return prepCache.get(key);
    const { r, arr } = await localMesh(node, settings);
    const prep = prepare(rotScale(arr.positions, t), arr.indices);
    const threadAxes = (r.meta.threadAxes || []).map((a) => rotVec(a, t?.rotation || [0, 0, 0]));
    const entry = { prep, meta: r.meta, threadAxes };
    prepCache.set(key, entry);
    if (prepCache.size > 6) prepCache.delete(prepCache.keys().next().value);
    return entry;
  }

  const handlers = {
    registerMesh({ id, positions, indices }) {
      return meshes.register(id, positions, indices);
    },
    registerFont({ name, buffer }) {
      registerUploadedFont(name, buffer);
      return true;
    },
    async evaluate({ node, settings }) {
      const { r, arr } = await localMesh(node, settings);
      let bbox, volume = null, area = null;
      if (r.m) {
        const b = r.m.boundingBox();
        bbox = [b.min, b.max].map((v) => [v[0], v[1], v[2]]);
        volume = r.m.volume();
        area = r.m.surfaceArea();
      } else {
        const p = arr.positions;
        const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[i + k]); mx[k] = Math.max(mx[k], p[i + k]); }
        bbox = [mn, mx];
      }
      return {
        positions: arr.positions, indices: arr.indices, bbox, volume, area,
        solid: !!r.m, meta: r.meta, warnings: r.warnings,
        __transfer: [arr.positions.buffer, arr.indices.buffer],
      };
    },
    // volume da interseção de duas peças em poses dadas (checagem de colisão da simulação)
    async intersectVolume({ a, b, settings }) {
      const r = await evaluator.evaluate({ type: 'boolean', op: 'intersect', children: [{ type: 'xform', t: a.t, child: a.node }, { type: 'xform', t: b.t, child: b.node }] }, settings);
      return { volume: r.m ? r.m.volume() : 0 };
    },
    async worldMesh({ node, t, settings }) {
      const { arr } = await localMesh({ type: 'xform', t, child: node }, settings);
      return { ...arr, __transfer: [arr.positions.buffer, arr.indices.buffer] };
    },
    async analyze({ node, t, settings, important }) {
      const { prep, meta } = await preparedFor(node, t, settings);
      const imp = important ? Uint8Array.from(important) : null;
      const res = analyze(prep, [0, 0, 1], settings, { important: imp });
      // prévia do suporte: prismas descendo de cada triângulo que precisa de suporte
      const { cls, hits } = res;
      const P = prep.positions, I = prep.indices;
      let n = 0;
      for (let t2 = 0; t2 < prep.T; t2++) if (cls[t2] === CLS.SUPPORT && hits[t2] > 0.05) n++;
      const sp = new Float32Array(n * 8 * 9);
      let o = 0;
      const put = (x, y, z) => { sp[o++] = x; sp[o++] = y; sp[o++] = z; };
      for (let t2 = 0; t2 < prep.T; t2++) {
        if (cls[t2] !== CLS.SUPPORT || hits[t2] <= 0.05) continue;
        const d = hits[t2];
        const v = [0, 1, 2].map((k) => [P[3 * I[3 * t2 + k]], P[3 * I[3 * t2 + k] + 1], P[3 * I[3 * t2 + k] + 2]]);
        const b = v.map(([x, y, z]) => [x, y, z - d]);
        put(...v[0]); put(...v[2]); put(...v[1]);
        put(...b[0]); put(...b[1]); put(...b[2]);
        for (let k = 0; k < 3; k++) {
          const k2 = (k + 1) % 3;
          put(...v[k]); put(...v[k2]); put(...b[k2]);
          put(...v[k]); put(...b[k2]); put(...b[k]);
        }
      }
      return {
        cls: res.cls, metrics: res.metrics, hmin: res.hmin, supportPrisms: sp,
        locked: !!meta.lockedOrientation, orientationNote: meta.orientationNote,
        __transfer: [res.cls.buffer, sp.buffer],
      };
    },
    async optimize({ node, t, settings, weights, important }) {
      const { prep, meta, threadAxes } = await preparedFor(node, t, settings);
      const imp = important ? Uint8Array.from(important) : null;
      const out = optimize(prep, settings, { weights, important: imp, threadAxes });
      return { ...out, locked: !!meta.lockedOrientation, orientationNote: meta.orientationNote };
    },
    async cutSuggest({ node, t, settings }) {
      const r = await evaluator.evaluate({ type: 'xform', t: { rotation: t.rotation, scale: t.scale, position: [0, 0, 0] }, child: node }, settings);
      if (!r.m) throw new Error('Corte exige um sólido fechado.');
      const m = r.m;
      const total = m.volume();
      const bb = m.boundingBox();
      const dirs = [];
      for (const a of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) dirs.push(a);
      const whole = prepare(...Object.values(meshArrays(m)), { adjacency: false });
      const baseCur = bestSupportFor(whole, [[0, 0, 1]], settings);
      const baseBest = bestSupportFor(whole, dirs, settings);
      const out = [];
      const axes = { x: 0, y: 1, z: 2 };
      for (const [axis, k] of Object.entries(axes)) {
        const n = [0, 0, 0];
        n[k] = 1;
        const lo = bb.min[k], hi = bb.max[k];
        for (let f = 0.15; f <= 0.851; f += 0.0875) {
          const off = lo + (hi - lo) * f;
          const [above, below] = m.splitByPlane(n, off);
          const va = above.volume(), vb = below.volume();
          if (va < total * 0.06 || vb < total * 0.06) { above.delete(); below.delete(); continue; }
          const pa = prepare(...Object.values(meshArrays(above)), { adjacency: false });
          const pb = prepare(...Object.values(meshArrays(below)), { adjacency: false });
          const nn = [-n[0], -n[1], -n[2]];
          // metade de cima apoiada pela face de corte (up = +n); de baixo, up = -n ou orientação original
          const ba = bestSupportFor(pa, [n, [0, 0, 1]], settings);
          const bbst = bestSupportFor(pb, [nn, [0, 0, 1]], settings);
          const imbalance = Math.abs(va - vb) / total;
          out.push({ axis, offset: off, support: ba.f.supVol + bbst.f.supVol, score: ba.f.supVol + bbst.f.supVol + baseBest.f.supVol * 0.05 * imbalance, upAbove: ba.u, upBelow: bbst.u, partsVolume: [va, vb] });
          above.delete(); below.delete();
        }
      }
      out.sort((a, b) => a.score - b.score);
      const best = [];
      for (const s of out) {
        if (best.length >= 3) break;
        if (best.some((b) => b.axis === s.axis && Math.abs(b.offset - s.offset) < (bb.max[axes[s.axis]] - bb.min[axes[s.axis]]) * 0.2)) continue;
        if (s.support > baseBest.f.supVol * 0.7) continue;
        best.push(s);
      }
      return { current: baseCur.f.supVol, bestWhole: baseBest.f.supVol, bestWholeUp: baseBest.u, suggestions: best };
    },
    async cutPins({ node, axis, offset, pinD, settings }) {
      const r = await evaluator.evaluate(node, settings);
      if (!r.m) throw new Error('Corte exige um sólido fechado.');
      const rot = axis === 'x' ? [0, -90, 0] : axis === 'y' ? [90, 0, 0] : [0, 0, 0];
      const sec = r.m.rotate(rot).slice(offset);
      const wall = 1.2;
      const shrunk = sec.offset(-(pinD / 2 + wall + (settings.clearance || 0.2)), 'Round', 2, 16);
      const toWorld = ([x, y]) => (axis === 'x' ? [offset, y, -x] : axis === 'y' ? [x, offset, -y] : [x, y, offset]);
      const pts = [];
      if (!shrunk.isEmpty()) {
        const comps = shrunk.decompose().sort((a, b) => b.area() - a.area());
        for (const c of comps.slice(0, 3)) {
          if (pts.length >= 4) break;
          const polys = c.toPolygons();
          const outer = polys[0];
          let cx = 0, cy = 0, A = 0;
          for (const poly of polys) {
            for (let i = 0; i < poly.length; i++) {
              const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
              const cr = x1 * y2 - x2 * y1;
              A += cr; cx += (x1 + x2) * cr; cy += (y1 + y2) * cr;
            }
          }
          if (Math.abs(A) < 1e-9) continue;
          cx /= 3 * A; cy /= 3 * A;
          const b = c.bounds();
          const wdt = b.max[0] - b.min[0], hgt = b.max[1] - b.min[1];
          if (Math.max(wdt, hgt) > 3 * pinD && Math.max(wdt, hgt) > 2 * Math.min(wdt, hgt)) {
            // peça alongada: dois pinos nas pontas do eixo longo
            const ax = wdt > hgt ? 0 : 1;
            let lo = outer[0], hi = outer[0];
            for (const p of outer) { if (p[ax] < lo[ax]) lo = p; if (p[ax] > hi[ax]) hi = p; }
            for (const e of [lo, hi]) {
              const q = [e[0] + (cx - e[0]) * 0.15, e[1] + (cy - e[1]) * 0.15];
              pts.push(pointInPolys(q[0], q[1], polys) ? q : e);
            }
          } else {
            pts.push(pointInPolys(cx, cy, polys) ? [cx, cy] : outer[0]);
          }
        }
      }
      return { points: pts.map(toWorld) };
    },
  };

  return { handlers, meshes };
}
