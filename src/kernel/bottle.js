import { threadedRod } from './threads.js';

const TAU = 2 * Math.PI;
const WALL = 2;
const PITCH = 3;
const THREAD_LENGTH = 8;
const CAP_HEIGHT = 15;
const CAP_TOP = 3;
const CAP_WALL = 2.4;
const FIT = 0.35;
const EPS = 0.025;
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const mix = (a, b, t) => a + (b - a) * t;

function profileRadius(x, y, a, b, corner, ellipse) {
  if (ellipse) return 1 / Math.hypot(x / a, y / b);
  const u = Math.abs(x), v = Math.abs(y);
  const edge = Math.min(a / u, b / v);
  if (edge * u <= a - corner || edge * v <= b - corner) return edge;
  const along = u * (a - corner) + v * (b - corner);
  const across = v * (a - corner) - u * (b - corner);
  return along + Math.sqrt(Math.max(0, corner * corner - across * across));
}

// Each texture returns an outward displacement. The diamond is a faceted
// pyramid with a single tip and a rhombus footprint in the unwrapped surface.
function textureAt(kind, turn, row) {
  if (kind === 'smooth') return 0;
  const x = Math.abs((turn * 24) % 1 - 0.5) * 2;
  const y = Math.abs(row % 1 - 0.5) * 2;
  if (kind === 'ribs') return 1 - x;
  if (kind === 'rings') return 1 - y;
  return Math.max(0, 1 - x - y);
}

function loft(w, levels, radius, texture) {
  const segments = 144;
  const verts = [];
  const tris = [];
  for (const [z, data] of levels) {
    for (let i = 0; i < segments; i++) {
      const turn = i / segments, angle = turn * TAU;
      const x = Math.cos(angle), y = Math.sin(angle);
      const r = radius(data, turn, x, y);
      verts.push(r * x, r * y, z);
    }
  }
  for (let j = 0; j < levels.length - 1; j++) {
    const lower = levels[j][1].row;
    const upper = levels[j + 1][1].row;
    const row = (lower + upper) / 2;
    for (let i = 0; i < segments; i++) {
      const a = j * segments + i, b = j * segments + (i + 1) % segments;
      // Align the triangle edge with the boundary between pyramid facets.
      const flipped = texture === 'diamond' && upper > lower && (i % 6 < 3) === (row % 1 < 0.5);
      if (flipped) tris.push(a, b, a + segments, b, b + segments, a + segments);
      else tris.push(a, b, b + segments, a, b + segments, a + segments);
    }
  }
  const last = (levels.length - 1) * segments;
  const baseCenter = verts.length / 3;
  verts.push(0, 0, levels[0][0], 0, 0, levels.at(-1)[0]);
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    tris.push(baseCenter, next, i, baseCenter + 1, last + i, last + next);
  }
  return new w.Manifold(new w.Mesh({ numProp: 3, vertProperties: new Float32Array(verts), triVerts: new Uint32Array(tris) }));
}

function surfaceLevels(z0, z1, texture, taper = false) {
  const rows = Math.max(1, Math.round((z1 - z0) / 5));
  const steps = texture === 'smooth' || (texture === 'ribs' && !taper) ? 1 : rows * 6;
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const fade = taper ? Math.min(1, t * rows * 2, (1 - t) * rows * 2) : 1;
    return [mix(z0, z1, t), { t, row: t * rows, fade }];
  });
}

function capThread(w, neck, settings, clearance) {
  // The same helical profile makes the male thread and the clearance cutter.
  const major = neck + 2 * 0.6134 * PITCH;
  return threadedRod(w, { D: major, P: PITCH, length: THREAD_LENGTH, offset: 2 * clearance, settings }).rod;
}

function makeBody(w, p, settings, buildSvg, dimensions, warnings) {
  const { Manifold } = w;
  const { a, b, neck } = dimensions;
  const top = p.height;
  const shoulder = top - 15;
  const straight = shoulder - clamp(top * 0.18, 9, 32);
  const ellipse = p.shape === 'round' || p.shape === 'oval';
  const corner = clamp(Math.min(a, b) * 0.4, 2, 12);
  const base = 2;
  const neckRadius = neck / 2;
  const texture = p.bodyTexture;
  const outline = (x, y, inset) => profileRadius(x, y, a - inset, b - inset, Math.max(0.1, corner - inset), ellipse);
  const skin = (inset, texture, extra = 0) => {
    const bottom = inset > 0 ? 3 : 0;
    const middle = surfaceLevels(bottom + base, straight, texture);
    const slope = surfaceLevels(straight, shoulder, texture, true);
    const levels = [
      [bottom, { zone: 'base' }],
      ...middle.map(([z, d]) => [z, { ...d, zone: 'body' }]),
      ...slope.slice(1).map(([z, d]) => [z, { ...d, zone: 'shoulder' }]),
      [top + (inset > 0 ? EPS : 0), { zone: 'neck' }],
    ];
    return loft(w, levels, (d, turn, x, y) => {
      const r = outline(x, y, inset);
      const relief = (p.bodyRelief * textureAt(texture, turn, d.row || 0) + extra) * (d.fade ?? 1);
      if (d.zone === 'base') return r - base;
      if (d.zone === 'neck') return neckRadius - inset;
      if (d.zone === 'shoulder') return mix(r, neckRadius - inset, d.t) + relief;
      return r + relief;
    }, texture);
  };

  const outer = skin(0, texture);
  const inner = skin(WALL, 'smooth');
  let blank = outer;
  if (p.closure === 'thread') {
    const ridge = capThread(w, neck, settings, 0);
    const thread = ridge.translate([0, 0, top - 9]);
    blank = Manifold.union([outer, thread]);
    ridge.delete();
    thread.delete();
  }
  let solid = blank.subtract(inner);
  inner.delete();
  if (blank !== outer) blank.delete();
  if (p.artwork) {
    const art = buildSvg(w, { ...p.artwork, height: b + p.bodyRelief + p.artRelief + 2 });
    if (art && !art.isEmpty()) {
      const bounds = art.boundingBox();
      const artW = bounds.max[0] - bounds.min[0], artH = bounds.max[1] - bounds.min[1];
      const scale = Math.min(p.artWidth / artW, (2 * a - 4) / artW, (straight - base - 2) / artH);
      const half = artH * scale / 2;
      const z = clamp(p.artHeight, base + 1 + half, straight - 1 - half);
      if (scale < p.artWidth / artW - EPS || Math.abs(z - p.artHeight) > EPS) {
        warnings.push('A imagem foi ajustada para caber na frente da garrafa.');
      }
      const xOffset = -scale * (bounds.min[0] + bounds.max[0]) / 2;
      const zOffset = z - scale * (bounds.min[1] + bounds.max[1]) / 2;
      const mask = art.transform([
        scale, 0, 0, 0,
        0, 0, scale, 0,
        0, -1, 0, 0,
        xOffset, -EPS, zOffset, 1,
      ]);
      const expanded = skin(0, texture, p.artRelief);
      const front = expanded.intersect(mask);
      const backing = skin(EPS * 4, 'smooth');
      const relief = front.subtract(backing);
      const decorated = solid.add(relief);
      for (const part of [mask, expanded, front, backing, relief, solid]) part.delete();
      solid = decorated;
    } else warnings.push('A imagem não contém uma área que possa receber relevo.');
    art?.delete();
  }
  outer.delete();
  return solid;
}

function makeCap(w, p, settings, neck, warnings) {
  const { Manifold } = w;
  const threaded = p.closure === 'thread';
  const bore = neck / 2 + (threaded ? FIT : -0.08);
  const major = bore + (threaded ? 0.6134 * PITCH : 0);
  const radius = major + CAP_WALL;
  const cyl = (h, r, top = r, z = 0) => {
    const cylinder = Manifold.cylinder(h, r, top, 144);
    const placed = cylinder.translate([0, 0, z]);
    cylinder.delete();
    return placed;
  };
  const levels = [[0, { row: 0, fade: 0 }], ...surfaceLevels(1, CAP_HEIGHT - 1, p.capTexture, true), [CAP_HEIGHT, { row: 0, fade: 0 }]];
  const exterior = loft(w, levels, ({ row, fade }, turn) => radius + p.capRelief * fade * textureAt(p.capTexture, turn, row), p.capTexture);
  const cavity = cyl(CAP_HEIGHT - CAP_TOP + EPS, bore, bore, -EPS);
  const lead = cyl(1.25, major + 0.15, bore - 0.01, -EPS);
  const cutters = [cavity, lead];
  if (threaded) {
    const screw = capThread(w, neck, settings, FIT);
    cutters.push(screw.translate([0, 0, 3]));
    screw.delete();
  }
  const cut = Manifold.difference([exterior, ...cutters]);
  for (const part of [exterior, ...cutters]) part.delete();
  let cap = cut;
  const center = Math.min(p.centerDiameter / 2, radius - 1.5);
  if (p.center !== 'flat' && center * 2 < p.centerDiameter - EPS) warnings.push('O diâmetro do centro foi limitado para manter a borda da tampa.');
  if (p.center === 'raised') {
    const boss = cyl(p.centerRelief + EPS, center, Math.max(0.5, center - p.centerRelief / 2), CAP_HEIGHT - EPS);
    cap = cut.add(boss);
    cut.delete();
    boss.delete();
  }
  if (p.center === 'recessed') {
    const pocket = cyl(p.centerRelief + EPS, center, center, CAP_HEIGHT - p.centerRelief);
    cap = cut.subtract(pocket);
    cut.delete();
    pocket.delete();
  }
  if (p.center === 'raised' || p.capOrientation === 'top') {
    warnings.push('Tampa com a abertura para baixo. Confira a ponte interna no fatiador.');
    return cap;
  }
  const flipped = cap.transform([1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, 0, CAP_HEIGHT, 1]);
  cap.delete();
  return flipped;
}

export function buildBottle(w, p, settings, buildSvg) {
  const a = p.width / 2;
  const b = ['round', 'square'].includes(p.shape) ? a : p.depth / 2;
  const warnings = [];
  const neck = p.neck;
  if (p.part !== 'cap' && neck > 2 * Math.min(a, b)) warnings.push('O gargalo é mais largo que o corpo. Confira a inclinação do ombro no fatiador.');
  if (p.part === 'cap') return { m: makeCap(w, p, settings, neck, warnings), warnings };
  const body = makeBody(w, p, settings, buildSvg, { a, b, neck }, warnings);
  if (p.part === 'body') return { m: body, warnings };
  const cap = makeCap(w, p, settings, neck, warnings);
  const gap = body.boundingBox().max[0] - cap.boundingBox().min[0] + 8;
  const placedCap = cap.translate([gap, 0, 0]);
  const m = w.Manifold.union([body, placedCap]);
  for (const part of [body, cap, placedCap]) part.delete();
  return { m, warnings };
}
