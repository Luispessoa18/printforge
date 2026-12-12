import { applyTransform, ccw, clearanceOf, rotVec, segmentsFor, DEG } from './util.js';
import { buildBevelGear, buildGear, buildInternalGear, buildRack } from './gears.js';
import { buildBolt, buildBoltHole, buildNut, buildThread, buildThreadedHole } from './threads.js';
import { buildHole } from './holes.js';
import { buildMotorMount } from './mounts.js';
import { buildCapstan, buildGT2Belt, buildGT2Pulley, buildLinearGuide, buildPulley, buildWorm, buildWormWheel } from './drives.js';
import { buildBearingTire, buildORing, buildVWheel } from './seals.js';
import { buildComponent, buildPartMount } from './electronics.js';
import { buildBearingHousing, buildBox, buildBushing, buildPegJoint, buildShaftSupport, buildSpacer } from './fdm.js';
import { buildMotor, buildMotorCutout, buildMotorPlate } from './motors.js';
import { buildBearing, buildFlexureSpring, buildHeatSet, buildHiddenHinge, buildHingePin, buildHingePip, buildLivingHinge, buildMagnetHole, buildSnapFit } from './mechanisms.js';
import { buildText } from './text.js';
import { buildExtrusion } from './extrusion.js';
import { buildAxisCarriage, buildAxisClearance, buildAxisEnd, buildCoupler } from './axis.js';
import { edgedBox } from './shapes.js';
import { buildBottle } from './bottle.js';
import { buildMmu } from './mmu.js';
import { activeToleranceProfile } from '../shared/standards/tolerances.js';

// ---------- primitivas ----------
function buildPrimitive(w, gen, p, settings) {
  const { Manifold, CrossSection } = w;
  switch (gen) {
    case 'cube':
      if (p.edgeStyle && p.edgeStyle !== 'none') return edgedBox(w, p.x, p.y, p.z, p.edgeStyle, p.edgeSize, p.edges || 'vertical', settings).m;
      return Manifold.cube([p.x, p.y, p.z]).translate([-p.x / 2, -p.y / 2, 0]);
    case 'cylinder': {
      const r = p.d / 2;
      const segs = segmentsFor(p.d, settings);
      if (!p.teardrop) return Manifold.cylinder(p.h, r, r, segs);
      const a = (p.tdAngle ?? 90) * DEG;
      const tip = [r * Math.SQRT2 * Math.cos(a), r * Math.SQRT2 * Math.sin(a)];
      const t1 = [r * Math.cos(a - Math.PI / 4), r * Math.sin(a - Math.PI / 4)];
      const t2 = [r * Math.cos(a + Math.PI / 4), r * Math.sin(a + Math.PI / 4)];
      const cs = CrossSection.circle(r, segs).add(new CrossSection([ccw([[0, 0], t1, tip, t2])], 'Positive'));
      return cs.extrude(p.h);
    }
    case 'sphere':
      return Manifold.sphere(p.d / 2, segmentsFor(p.d, settings)).translate([0, 0, p.d / 2]);
    case 'cone':
      return Manifold.cylinder(p.h, p.d1 / 2, p.d2 / 2, segmentsFor(Math.max(p.d1, p.d2), settings));
    case 'tube': {
      const segs = segmentsFor(p.od, settings);
      return Manifold.cylinder(p.h, p.od / 2, p.od / 2, segs).subtract(Manifold.cylinder(p.h + 2, p.id / 2, p.id / 2, segs).translate([0, 0, -1]));
    }
    case 'prism':
      return Manifold.cylinder(p.h, p.d / 2, p.d / 2, Math.round(p.sides));
  }
  return null;
}

import { buildSketch } from './sketch.js';

const GEN = {
  bottle: (w, p, settings) => buildBottle(w, p, settings, buildSvg),
  mmu: buildMmu,
  sketch: buildSketch,
  gear: buildGear, bevelGear: buildBevelGear, internalGear: buildInternalGear, rack: buildRack,
  bolt: buildBolt, boltHole: buildBoltHole, nut: buildNut, threadedHole: buildThreadedHole, thread: buildThread, hole: buildHole,
  motor: buildMotor, motorCutout: buildMotorCutout, motorPlate: buildMotorPlate, motorMount: buildMotorMount,
  gt2Pulley: buildGT2Pulley, gt2Belt: buildGT2Belt, worm: buildWorm, wormWheel: buildWormWheel, linearGuide: buildLinearGuide,
  eComponent: buildComponent, partMount: buildPartMount,
  spacer: buildSpacer, bushing: buildBushing, bearingHousing: buildBearingHousing, shaftSupport: buildShaftSupport, box: buildBox, pegJoint: buildPegJoint,
  hingePip: buildHingePip, hingePin: buildHingePin, livingHinge: buildLivingHinge, hiddenHinge: buildHiddenHinge, flexureSpring: buildFlexureSpring,
  bearing: buildBearing, snapFit: buildSnapFit, pulley: buildPulley, extrusion: buildExtrusion, axisCarriage: buildAxisCarriage, axisEnd: buildAxisEnd, coupler: buildCoupler, axisClearance: buildAxisClearance, capstan: buildCapstan, oRing: buildORing, bearingTire: buildBearingTire, vWheel: buildVWheel, heatSet: buildHeatSet, magnetHole: buildMagnetHole,
};

// eixo Z local das peças de revolução (para vínculos de montagem)
const AXIAL = {
  cylinder: 'Eixo do cilindro', tube: 'Eixo do tubo', cone: 'Eixo do cone', prism: 'Eixo do prisma',
  gear: 'Eixo da engrenagem', bevelGear: 'Eixo da engrenagem', pulley: 'Eixo da polia', capstan: 'Eixo do tambor', internalGear: 'Eixo da engrenagem', rack: 'Normal da cremalheira', bolt: 'Eixo do parafuso', boltHole: 'Eixo do furo', nut: 'Eixo da porca', thread: 'Eixo da rosca',
  hole: 'Eixo do furo', oRing: 'Eixo do anel', bearingTire: 'Eixo da roda', vWheel: 'Eixo da roda', coupler: 'Eixo do acoplador', threadedHole: 'Eixo do furo', heatSet: 'Eixo do furo', magnetHole: 'Eixo do furo', bearing: 'Eixo do rolamento',
};
const axialFeature = (gen) => (AXIAL[gen] ? [{ name: AXIAL[gen], o: [0, 0, 0], d: [0, 0, 1] }] : undefined);

// ---------- SVG / polilinhas ----------
function strokeSection(w, stroke) {
  const { CrossSection } = w;
  const r = stroke.width / 2;
  const polys = [];
  const pts = stroke.pts;
  const n = pts.length;
  const last = stroke.closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % n];
    const dx = x2 - x1, dy = y2 - y1;
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) continue;
    const nx = (-dy / l) * r, ny = (dx / l) * r;
    polys.push(ccw([[x1 + nx, y1 + ny], [x2 + nx, y2 + ny], [x2 - nx, y2 - ny], [x1 - nx, y1 - ny]]));
  }
  for (const [x, y] of pts) {
    const c = [];
    for (let k = 0; k < 12; k++) c.push([x + r * Math.cos((k / 12) * 2 * Math.PI), y + r * Math.sin((k / 12) * 2 * Math.PI)]);
    polys.push(c);
  }
  return new CrossSection(polys, 'Positive');
}

function buildSvg(w, node) {
  const { CrossSection } = w;
  const parts = [];
  for (const shape of node.shapes || []) {
    const contours = Array.isArray(shape) ? shape : shape.c;
    if (!contours?.length) continue;
    parts.push(new CrossSection(contours, Array.isArray(shape) ? 'EvenOdd' : shape.r || 'NonZero'));
  }
  for (const s of node.strokes || []) if (s.pts.length > 1) parts.push(strokeSection(w, s));
  if (!parts.length) return null;
  let cs = CrossSection.union(parts);
  if (node.offset) cs = cs.offset(node.offset, 'Round', 2, 12);
  return cs.extrude(node.height);
}

// ---------- malhas importadas ----------
export function rawTransform(raw, t) {
  const pos = new Float32Array(raw.positions);
  const s = t.scale || [1, 1, 1], r = t.rotation || [0, 0, 0], p = t.position || [0, 0, 0];
  for (let i = 0; i < pos.length; i += 3) {
    const v = rotVec([pos[i] * s[0], pos[i + 1] * s[1], pos[i + 2] * s[2]], r);
    pos[i] = v[0] + p[0]; pos[i + 1] = v[1] + p[1]; pos[i + 2] = v[2] + p[2];
  }
  return { positions: pos, indices: raw.indices };
}

// ---------- chanfro 45° automático ----------
function chamfer45(w, m, size, dz, settings) {
  const { Manifold, CrossSection } = w;
  const bb = m.boundingBox();
  const zmin = bb.min[2], zmax = bb.max[2];
  const N = Math.max(1, Math.ceil((zmax - zmin) / dz));
  const K = Math.max(1, Math.round(size / dz));
  const S = [];
  for (let i = 0; i < N; i++) S.push(m.slice(zmin + (i + 0.5) * dz));
  const adds = new Array(N).fill(null);
  for (let i = 0; i < N; i++) {
    const terms = [];
    for (let k = 1; k <= K && i + k < N; k++) {
      if (S[i + k].isEmpty()) continue;
      const o = S[i + k].offset(-k * dz, 'Miter', 2);
      if (!o.isEmpty()) terms.push(o);
    }
    if (!terms.length) continue;
    const a = CrossSection.union(terms).subtract(S[i]);
    if (a.area() > 1e-4) adds[i] = a;
  }
  // de baixo para cima: só fica o que está apoiado a 45° na camada de baixo
  const onBed = zmin <= (settings?.layerHeight ?? 0.2);
  const kept = new Array(N).fill(null);
  for (let i = 0; i < N; i++) {
    if (!adds[i]) continue;
    if (i === 0) {
      kept[i] = onBed ? adds[i] : null;
      continue;
    }
    const below = kept[i - 1] ? S[i - 1].add(kept[i - 1]) : S[i - 1];
    const k = adds[i].intersect(below.offset(dz, 'Miter', 2));
    if (k.area() > 1e-4) kept[i] = k;
  }
  const slabs = [];
  for (let i = 0; i < N; i++) if (kept[i]) slabs.push(kept[i].extrude(dz + 0.001).translate([0, 0, zmin + i * dz]));
  if (!slabs.length) return { m: m.translate([0, 0, 0]), added: 0 };
  const extra = Manifold.union(slabs);
  const added = extra.volume();
  return { m: m.add(extra), added };
}

// ---------- avaliador ----------
export function createEvaluator(w, { getMesh, baseUrl }) {
  const { Manifold } = w;
  const cache = new Map();
  let pinned = new Set();

  function keyOf(node, settings) {
    const s = settings || {};
    return `${s.clearance}|${s.resolution}|${s.layerHeight}|${JSON.stringify(activeToleranceProfile(s))}|` + JSON.stringify(node);
  }

  function evict() {
    const MAX = 120;
    if (cache.size <= MAX) return;
    for (const [k, v] of cache) {
      if (cache.size <= MAX) break;
      if (pinned.has(k)) continue;
      cache.delete(k);
      try { v.m?.delete?.(); } catch {}
    }
  }

  async function evalNode(node, settings) {
    const key = keyOf(node, settings);
    pinned.add(key);
    if (cache.has(key)) {
      const v = cache.get(key);
      cache.delete(key); cache.set(key, v); // LRU
      return v;
    }
    const res = await evalUncached(node, settings);
    cache.set(key, res);
    return res;
  }

  function needSolid(r, what) {
    if (r.m) return r.m;
    throw new Error(`${what}: a malha importada não é um sólido fechado (manifold), então operações booleanas não estão disponíveis para ela.`);
  }

  async function evalUncached(node, settings) {
    const warnings = [];
    const meta = {};
    switch (node.type) {
      case 'gen': {
        const prim = buildPrimitive(w, node.gen, node.params, settings);
        if (prim) return { m: prim, meta: { features: axialFeature(node.gen) }, warnings };
        if (node.gen === 'text') {
          const r = await buildText(w, node.params, settings, baseUrl);
          if (!r.m) throw new Error(r.warnings[0] || 'Texto vazio');
          return r;
        }
        const fn = GEN[node.gen];
        if (!fn) throw new Error(`Gerador desconhecido: ${node.gen}`);
        const r = fn(w, node.params, settings);
        const meta2 = r.meta || {};
        if (!meta2.features) meta2.features = axialFeature(node.gen);
        return { m: r.m, meta: meta2, warnings: r.warnings || [] };
      }
      case 'svg': {
        const m = buildSvg(w, node);
        if (!m) throw new Error('SVG sem formas preenchidas.');
        return { m, meta, warnings };
      }
      case 'mesh': {
        const mesh = getMesh(node.meshId);
        if (!mesh) throw new Error('Malha importada não encontrada (reimporte o arquivo).');
        if (mesh.manifold) return { m: mesh.manifold.translate([0, 0, 0]), meta, warnings };
        return { m: null, raw: mesh.raw, meta, warnings: ['Malha aberta/não-manifold: exibida e analisada, mas sem booleanas.'] };
      }
      case 'xform': {
        const r = await evalNode(node.child, settings);
        const t = node.t;
        const meta2 = { ...r.meta };
        if (r.meta.threadAxes) meta2.threadAxes = r.meta.threadAxes.map((a) => rotVec(a, t.rotation || [0, 0, 0]));
        if (!r.m) return { m: null, raw: rawTransform(r.raw, t), meta: meta2, warnings: r.warnings };
        let out = applyTransform(r.m, t);
        if (out === r.m) out = r.m.translate([0, 0, 0]); // wrapper próprio (o cache libera cada um)
        return { m: out, meta: meta2, warnings: r.warnings };
      }
      case 'clearance': {
        const r = await evalNode(node.child, settings);
        const m0 = needSolid(r, 'Folga');
        const margin = Math.max(0, Number(node.margin) || 0);
        if (!margin) return { m: m0.translate([0, 0, 0]), meta: { ...r.meta, tool: true }, warnings: r.warnings };
        const b = m0.boundingBox();
        const size = b.max.map((v, i) => Math.max(1e-6, v - b.min[i]));
        const center = b.max.map((v, i) => (v + b.min[i]) / 2);
        const scale = size.map((v) => (v + 2 * margin) / v);
        const m = m0.translate(center.map((v) => -v)).scale(scale).translate(center);
        return { m, meta: { ...r.meta, tool: true, clearance: margin }, warnings: r.warnings };
      }
      case 'boolean': {
        const rs = [];
        for (const c of node.children) rs.push(await evalNode(c, settings));
        const ms = rs.map((r) => needSolid(r, 'Booleana'));
        let m;
        if (node.op === 'union') m = Manifold.union(ms);
        else if (node.op === 'subtract') m = ms.length > 1 ? ms[0].subtract(Manifold.union(ms.slice(1))) : ms[0].translate([0, 0, 0]);
        else m = Manifold.intersection(ms);
        const threadAxes = rs.flatMap((r) => r.meta.threadAxes || []);
        const allW = rs.flatMap((r) => r.warnings.filter((x) => !x.startsWith('Ferramenta')));
        if (m.isEmpty()) allW.push('Resultado vazio: as peças não se sobrepõem?');
        const lk = rs.find((r) => r.meta.lockedOrientation);
        return { m, meta: { threadAxes: threadAxes.length ? threadAxes : undefined, lockedOrientation: lk ? true : undefined, orientationNote: lk?.meta.orientationNote }, warnings: allW };
      }
      case 'cut': {
        const r = await evalNode(node.child, settings);
        const m0 = needSolid(r, 'Corte');
        const n = node.axis === 'x' ? [1, 0, 0] : node.axis === 'y' ? [0, 1, 0] : [0, 0, 1];
        const [above, below] = m0.splitByPlane(n, node.offset);
        let m = node.keep === 'above' ? above : below;
        const c = clearanceOf({}, settings);
        if (node.pins?.length) {
          const holes = node.pins.map((pin) => {
            const d = pin.d + c;
            const L = 2 * (pin.depth + 0.4);
            let cyl = Manifold.cylinder(L, d / 2, d / 2, segmentsFor(d, settings), true);
            if (node.axis === 'x') cyl = cyl.rotate([0, 90, 0]);
            if (node.axis === 'y') cyl = cyl.rotate([90, 0, 0]);
            return cyl.translate(pin.p);
          });
          m = m.subtract(Manifold.union(holes));
        }
        if (m.isEmpty()) warnings.push('Este lado do corte ficou vazio.');
        return { m, meta: { threadAxes: r.meta.threadAxes }, warnings: [...r.warnings, ...warnings] };
      }
      case 'pin': {
        // pino de encaixe gerado pelo corte (impresso em pé, ponta chanfrada)
        const L = 2 * node.depth - 0.4;
        const r = node.d / 2;
        const segs = segmentsFor(node.d, settings);
        const ch = Math.min(0.4, r / 3);
        const m = Manifold.cylinder(L - ch, r, r, segs).add(Manifold.cylinder(ch, r, r - ch, segs).translate([0, 0, L - ch]));
        return { m, meta, warnings };
      }
      case 'chamfer45': {
        const r = await evalNode(node.child, settings);
        const m0 = needSolid(r, 'Chanfro');
        const out = chamfer45(w, m0, node.size, node.dz || 0.4, settings);
        if (!out.added) warnings.push('Nenhum beiral dentro do limite foi encontrado.');
        return { m: out.m, meta: { ...r.meta, chamferAdded: out.added }, warnings: [...r.warnings, ...warnings] };
      }
    }
    throw new Error(`Tipo de nó desconhecido: ${node.type}`);
  }

  async function evaluate(node, settings) {
    pinned = new Set();
    try {
      return await evalNode(node, settings);
    } finally {
      evict();
    }
  }

  return { evaluate };
}
