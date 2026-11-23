import { ccw, clearanceOf, segmentsFor } from './util.js';
import { HEATSET, metricRow } from '../shared/standards/metric.js';
import { buildHole } from './holes.js';
import { cornerRect } from './shapes.js';
import { BEARINGS } from '../shared/standards/bearings.js';

// cilindro ao longo de +X, começando em x=0
function xCyl(w, len, r1, r2, segs) {
  return w.Manifold.cylinder(len, r1, r2 ?? r1, segs).rotate([0, 90, 0]);
}

// furo em gota ao longo de X, com a ponta para +Z (imprime sem suporte)
function xTeardrop(w, len, r, segs) {
  const { CrossSection } = w;
  const s = Math.SQRT1_2 * r;
  const c = CrossSection.circle(r, segs).add(new CrossSection([[[s, s], [0, r * Math.SQRT2], [-s, s]]], 'Positive').add(CrossSection.square([2 * s, s]).translate([-s, 0])));
  // perfil no plano XY com ponta em +Y; extrusão em Z e depois giramos para o eixo X
  return c.extrude(len).rotate([0, 0, 90]).rotate([0, 90, 0]);
}

// ---------- extras das dobradiças: cantos, furos de fixação, reforços e eixo elevado ----------
const HOLE_DEFAULTS = { fit: 'medium', compensate: true, teardrop: false, threadMode: 'helical', through: true, hand: 'right', tolerance: 'print', pitchType: 'coarse', profile: 'iso', extraDepth: 0, nutSide: 'axial', nutDepth: 0, cbDepth: 0, head: 'socket' };

// Contorno de uma aba (y de y0 a y1) com os cantos externos (longe do eixo) trabalhados
function leafSolid(w, L, y0, y1, t, p, settings) {
  const { Manifold } = w;
  const plain = Manifold.cube([L, y1 - y0, t]).translate([0, y0, 0]);
  if (!p.corner || p.corner === 'none' || !(Number(p.cornerR) > 0)) return plain;
  const W = y1 - y0;
  // retângulo com o dobro da largura centrado na borda do eixo: só os cantos de fora ficam trabalhados
  const outer = y0 < 0 ? y0 : y1;
  const cs = cornerRect(w, L, 2 * W, p.corner, Number(p.cornerR), settings).translate([L / 2, outer === y0 ? y1 : y0]);
  return cs.extrude(t).intersect(Manifold.cube([L, W, t + 1]).translate([0, y0, -0.5]));
}

// posições (x, y) dos furos de uma aba; side = -1 (aba A) ou +1 (aba B)
function holeSpots(p, L, rFree, wl, side) {
  const n = Math.max(0, Math.round(Number(p.holes) || 0));
  if (!n) return [];
  const rows = Number(p.holeRows) === 2 ? [0.3, 0.72] : [0.5];
  const out = [];
  for (const f of rows) for (let i = 0; i < n; i++) out.push([(L * (i + 0.5)) / n, side * (rFree + (wl - rFree) * f)]);
  return out;
}

function hingeHoleData(p) {
  const n = Math.max(0, Math.round(Number(p.holes) || 0));
  const row = metricRow(p.holeSize || 'M3');
  const d = row ? row.d : 3;
  const bossH = n ? Math.max(0, Number(p.bossH) || 0) : 0;
  const bossD = Number(p.bossD) > 0 ? Number(p.bossD) : Math.max(d * 2.2, (row?.dkCsk || d * 2) + 1.6, (HEATSET[p.holeSize]?.[0] || 0) + 2.4);
  return { n, d, bossH, bossD };
}

// aplica reforços e furos numa aba já pronta (topo em z = t)
function drillLeaf(w, leaf, spots, t, hd, p, settings, warnings) {
  if (!spots.length) return leaf;
  const { Manifold } = w;
  const top = t + hd.bossH;
  if (hd.bossH > 0) leaf = leaf.add(Manifold.union(spots.map(([x, y]) => Manifold.cylinder(hd.bossH + 0.01, hd.bossD / 2, hd.bossD / 2, segmentsFor(hd.bossD, settings)).translate([x, y, t - 0.01]))));
  const hp = { ...HOLE_DEFAULTS, type: p.holeType || 'countersink', size: p.holeSize || 'M3', depth: top, clearance: p.clearance };
  const tool = buildHole(w, hp, settings);
  for (const msg of tool.warnings.slice(1)) if (!warnings.includes(msg)) warnings.push(msg);
  return leaf.subtract(Manifold.union(spots.map(([x, y]) => tool.m.translate([x, y, 0]))));
}

// Corpo comum das dobradiças de dedos (print-in-place e com pino).
// Retorna as duas abas, o eixo (z) e os dedos de cada lado; quem chama adiciona pinos/furos do eixo.
function knuckleHinge(w, p, settings, { odd }) {
  const { Manifold } = w;
  const c = clearanceOf(p, settings, 'slide');
  let n = Math.max(odd ? 3 : 2, Math.round(p.knuckles));
  if (odd && n % 2 === 0) n += 1;
  const L = p.length, d = p.diameter, r = d / 2, wl = p.leafWidth;
  const legacy = p.axisH === undefined || Number(p.axisH) < 0;
  const hd = hingeHoleData(p);
  const t = legacy ? Math.min(p.thickness, d) : Math.max(0.6, Number(p.thickness));
  // fechada, a aba B gira 180° em torno do eixo: os topos (com reforço) precisam de um vão ≥ folga
  const zMin = t + hd.bossH + c / 2;
  const az = legacy ? r : Number(p.axisH) > 0 ? Math.max(r, Number(p.axisH)) : Math.max(r, zMin);
  const warnings = [];
  if (!legacy && az < zMin - 1e-6) warnings.push(`Eixo baixo demais: fechada, as abas/reforços colidem (mínimo ${zMin.toFixed(2)} mm).`);
  const segs = segmentsFor(d, settings);
  const seg = (L - (n - 1) * c) / n;
  const raised = az > r + 1e-6;
  const x0 = (i) => i * (seg + c);
  // dedo = cilindro no eixo + alma até a mesa (só do lado da própria aba)
  const knuckle = (i, side) => {
    const cyl = xCyl(w, seg, r, r, segs).translate([x0(i), 0, az]);
    if (!raised) return cyl;
    const web = Manifold.cube([seg, r, az]).translate([x0(i), side < 0 ? -r : 0, 0]);
    return cyl.add(web);
  };
  const env = (i, side) => {
    const cyl = xCyl(w, seg + 2 * c, r + c, r + c, segs).translate([x0(i) - c, 0, az]);
    if (!raised) return cyl;
    return cyl.add(Manifold.cube([seg + 2 * c, r + 2 * c, az + c]).translate([x0(i) - c, side < 0 ? -r - c : -c, -0.5]));
  };
  const aKn = [], bKn = [], aEnv = [], bEnv = [];
  for (let i = 0; i < n; i++) {
    if (i % 2 === 0) aKn.push(knuckle(i, -1)), aEnv.push(env(i, -1));
    else bKn.push(knuckle(i, 1)), bEnv.push(env(i, 1));
  }
  let leafA = leafSolid(w, L, -wl, 0, t, p, settings);
  let leafB = leafSolid(w, L, 0, wl, t, p, settings);
  if (hd.n) {
    const free = r + c + 0.4;
    if (free + hd.bossD / 2 > wl - 0.8 || hd.d + 1.6 > wl - free) warnings.push('Aba estreita para os furos/reforços: aumente a largura da aba.');
    leafA = drillLeaf(w, leafA, holeSpots(p, L, free, wl, -1), t, hd, p, settings, warnings);
    leafB = drillLeaf(w, leafB, holeSpots(p, L, free, wl, 1), t, hd, p, settings, warnings);
  }
  leafA = leafA.subtract(Manifold.union(bEnv));
  leafB = leafB.subtract(Manifold.union(aEnv));
  const engineering = legacy && !hd.n ? null : {
    title: 'Dobradiça',
    rows: [
      ['Altura do eixo', +az.toFixed(2)], ['Espessura da aba', t],
      ['Vão com ela fechada', +(2 * az - 2 * (t + hd.bossH)).toFixed(2)],
      ...(hd.n ? [['Furos por aba', hd.n * (Number(p.holeRows) === 2 ? 2 : 1)], ['Tipo / tamanho', `${p.holeType || 'countersink'} ${(p.holeSize || 'M3').replace('_', '.')}`], ['Reforço', hd.bossH ? `Ø ${hd.bossD.toFixed(1)} × ${hd.bossH}` : 'sem']] : []),
    ],
  };
  return { c, n, L, d, r, wl, t, az, seg, segs, leafA, leafB, aKn, bKn, warnings, engineering };
}

export function buildHingePip(w, p, settings) {
  const { Manifold } = w;
  const h = knuckleHinge(w, p, settings, { odd: true });
  const { c, n, d, r, seg, segs, az, warnings } = h;
  const rc = 0.32 * d; // raio da base do cone-pino
  const rt = 0.25;
  const cl = rc - rt; // comprimento (45°)
  if (seg < 2 * (cl + 2 * c) + 0.8) warnings.push('Dedos curtos demais para os pinos cônicos: aumente o comprimento ou reduza o nº de dedos.');
  // pinos cônicos de A entrando nos encaixes de B (45°: imprime sem suporte)
  const cones = [], sockets = [];
  for (let i = 1; i < n; i += 2) {
    const x0 = i * (seg + c); // face esquerda do dedo B
    const x1 = x0 + seg; // face direita
    cones.push(xCyl(w, cl + c, rc, rt, segs).translate([x0 - c, 0, az]));
    sockets.push(xCyl(w, cl + c + 0.01, rc + c * 1.5, rt + c * 1.5, segs).translate([x0 - 0.01, 0, az]));
    cones.push(xCyl(w, cl + c, rc, rt, segs).rotate([0, 0, 180]).translate([x1 + c, 0, az]));
    sockets.push(xCyl(w, cl + c + 0.01, rc + c * 1.5, rt + c * 1.5, segs).rotate([0, 0, 180]).translate([x1 + 0.01, 0, az]));
  }
  const A = Manifold.union([h.leafA, ...h.aKn, ...cones]);
  const B = Manifold.union([h.leafB, ...h.bKn]).subtract(Manifold.union(sockets));
  const m = A.add(B).translate([-h.L / 2, 0, 0]);
  const meta = { lockedOrientation: true, orientationNote: 'Imprima deitada como gerada: abas na mesa, eixo na horizontal.' };
  if (h.engineering) meta.engineering = { ...h.engineering, title: 'Dobradiça print-in-place' };
  return { m, meta, warnings };
}

export function buildHingePin(w, p, settings) {
  const { Manifold } = w;
  const h = knuckleHinge(w, p, settings, { odd: false });
  const { c, L, d, wl, az, warnings } = h;
  if (p.pinD + 2 * c > d - 1.6) warnings.push('Pino grosso demais para o diâmetro dos dedos.');
  const hole = xTeardrop(w, L + 2, p.pinD / 2 + c, segmentsFor(p.pinD, settings)).translate([-1, 0, az]);
  const A = Manifold.union([h.leafA, ...h.aKn]).subtract(hole);
  const B = Manifold.union([h.leafB, ...h.bKn]).subtract(hole);
  // pino impresso em pé, ao lado
  const pinSegs = segmentsFor(p.pinD, settings);
  const pin = Manifold.cylinder(1.2, d / 2, d / 2, h.segs)
    .add(Manifold.cylinder(L + 0.5, p.pinD / 2, p.pinD / 2, pinSegs).translate([0, 0, 1.19]))
    .translate([L / 2, wl + d + 3, 0]);
  const m = Manifold.union([A, B, pin]).translate([-L / 2, 0, 0]);
  const meta = { orientationNote: 'Furos em gota já apontam para cima: imprima como gerada.' };
  if (h.engineering) meta.engineering = { ...h.engineering, title: 'Dobradiça com pino' };
  return { m, meta, warnings };
}

export function buildLivingHinge(w, p, settings) {
  const { CrossSection, Manifold } = w;
  const t = p.thickness, ht = Math.min(p.hingeThickness, t);
  const x1 = p.leafLength, x2 = p.leafLength + p.hingeLength, Lt = 2 * p.leafLength + p.hingeLength;
  const k = Math.min(t - ht, p.leafLength / 2);
  const pts = [[0, 0], [Lt, 0], [Lt, t], [x2 + k, t], [x2, ht], [x1, ht], [x1 - k, t], [0, t]];
  let m = new CrossSection([ccw(pts)], 'Positive').extrude(p.width).rotate([90, 0, 0]).translate([-Lt / 2, p.width / 2, 0]);
  const warnings = [];
  if (ht < 0.3) warnings.push('Articulação muito fina: talvez não feche bem em uma camada.');
  if (p.corner && p.corner !== 'none' && Number(p.cornerR) > 0) m = m.intersect(cornerRect(w, Lt, p.width, p.corner, Number(p.cornerR), settings).extrude(t + 2).translate([0, 0, -1]));
  const hd = hingeHoleData(p);
  if (hd.n) {
    // furos no meio de cada aba, distribuídos na largura
    const rows = Number(p.holeRows) === 2 ? [0.3, 0.7] : [0.5];
    const spots = [];
    for (const xc of [-Lt / 2, Lt / 2 - p.leafLength]) for (const f of rows) for (let i = 0; i < hd.n; i++) spots.push([xc + p.leafLength * f, -p.width / 2 + (p.width * (i + 0.5)) / hd.n]);
    if (hd.d + 1.6 > Math.min(p.leafLength - k, p.width / hd.n)) warnings.push('Abas pequenas para os furos escolhidos.');
    m = drillLeaf(w, m, spots, t, { ...hd, bossH: 0 }, p, settings, warnings);
  }
  return { m, meta: { lockedOrientation: true, orientationNote: 'Imprima deitada (articulação colada na mesa). Use PP, PETG ou TPU.' }, warnings };
}

export function buildHiddenHinge(w, p, settings) {
  const { Manifold } = w;
  const flange = Math.max(2, Number(p.flangeT)), linkT = Math.max(3, Number(p.linkT));
  const gapH = linkT + Math.max(0.1, Number(p.slotClearance)), cH = gapH + 2 * flange;
  const depth = Math.max(8, Number(p.slotDepth)), plateT = Math.max(2, Number(p.plateT));
  const plateH = Math.max(cH, Number(p.plateH)), pinD = Math.max(2, Number(p.pinD)), mountD = Math.max(2, Number(p.mountD));
  const bracket = (spacing, moving) => {
    const W = spacing + 34, z0 = (plateH - cH) / 2;
    let fork = Manifold.cube([W, 30, cH]).translate([0, 0, z0]);
    const slotY = moving ? 0 : 30 - depth;
    fork = fork.subtract(Manifold.cube([W + 2, depth + 2, gapH]).translate([-1, slotY, z0 + flange]));
    const py = moving ? depth / 2 : 30 - depth / 2;
    fork = fork.subtract(Manifold.union([17, 17 + spacing].map((x) => Manifold.cylinder(cH + 2, pinD / 2, pinD / 2, segmentsFor(pinD, settings)).translate([x, py, z0 - 1]))));
    const y0 = moving ? 30 - plateT : 0;
    let plate = Manifold.cube([W, plateT, plateH]).translate([0, y0, 0]);
    const holes = [];
    for (const x of [10, W - 10]) for (const z of [10, plateH - 10]) holes.push(Manifold.cylinder(plateT + 2, mountD / 2, mountD / 2, segmentsFor(mountD, settings)).rotate([90, 0, 0]).translate([x, moving ? y0 - 1 : plateT + 1, z]));
    return fork.add(plate.subtract(Manifold.union(holes)));
  };
  const link = () => {
    const L = Math.max(40, Number(p.linkLength)), d = Math.max(pinD + 5, 20);
    const pts = [[0, 0], [0.32 * L, 0.37 * L], [0.68 * L, 0.37 * L], [L, 0]], segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const disc = ([x, y]) => Manifold.cylinder(linkT, d / 2, d / 2, segmentsFor(d, settings)).translate([x, y, 0]);
      segs.push(Manifold.hull([disc(pts[i]), disc(pts[i + 1])]));
    }
    let m = Manifold.union(segs);
    m = m.subtract(Manifold.union([[0, 0], [L, 0]].map(([x, y]) => Manifold.cylinder(linkT + 2, pinD / 2, pinD / 2, segmentsFor(pinD, settings)).translate([x, y, -1]))));
    return m;
  };
  const fixed = bracket(Number(p.baseSpacing), false), moving = bracket(Number(p.movingSpacing), true), arm = link();
  const m = p.part === 'fixed' ? fixed : p.part === 'moving' ? moving : p.part === 'link' ? arm : fixed.add(arm.translate([0, 70, 0])).add(arm.translate([0, 150, 0])).add(moving.translate([0, 230, 0]));
  return { m, meta: { engineering: { title: 'Dobradiça invisível rototranslante', rows: [['Pinos', `Ø ${pinD}`], ['Braço entre centros', Number(p.linkLength)], ['Fenda', `${gapH.toFixed(2)} mm`], ['Peça', p.part]] } }, warnings: p.part === 'set' ? ['Monte com dois braços e quatro pinos; valide o curso antes da instalação.'] : [] };
}

export function buildFlexureSpring(w, p, settings) {
  const { Manifold } = w;
  const s = Math.max(0.4, Number(p.strength)), gap = Math.max(0.4, Number(p.spacing));
  const n = Math.max(3, Math.round(Number(p.layers))), width = Math.max(Number(p.diameter), 2 * s + gap), depth = Math.max(2, Number(p.depth)), pitch = s + gap;
  const pieces = [];
  for (let i = 0; i < n; i++) pieces.push(Manifold.cube([s, width, depth]).translate([i * pitch, -width / 2, 0]));
  const ro = gap / 2 + s, ri = gap / 2;
  for (let i = 0; i < n - 1; i++) {
    let ring = Manifold.cylinder(depth, ro, ro, segmentsFor(2 * ro, settings)).subtract(Manifold.cylinder(depth + 2, ri, ri, segmentsFor(2 * ro, settings)).translate([0, 0, -1]));
    const top = i % 2 === 0;
    ring = ring.intersect(Manifold.cube([2 * ro + 2, ro + 1, depth + 2]).translate([-ro - 1, top ? -1 : -ro, -1])).translate([i * pitch + pitch / 2, top ? width / 2 : -width / 2, 0]);
    pieces.push(ring);
  }
  let m = Manifold.union(pieces);
  const sideMap = { xenopod: 8, hexcore: 6, quadplate: 4, pentaform: 5, dodecalith: 12 };
  const sides = sideMap[p.shape] || (p.shape === 'smoothshell' ? 36 : p.shape === 'hexastar' ? 12 : 10);
  const star = p.shape === 'starburst' || p.shape === 'hexastar';
  const maskPts = [];
  for (let i = 0; i < sides; i++) {
    const a = (2 * Math.PI * i) / sides + (p.shape === 'quadplate' ? Math.PI / 4 : 0);
    const k = star && i % 2 ? 0.48 : 1;
    maskPts.push([(depth / 2 + 0.2) * Math.cos(a) * k, (width / 2 + 0.2) * Math.sin(a) * k]);
  }
  const length = (n - 1) * pitch + s + 4;
  const mask = new w.CrossSection([ccw(maskPts)], 'Positive').extrude(length).rotate([0, 90, 0]).translate([-2, 0, depth / 2]);
  m = m.intersect(mask);
  const bore = Math.max(0, Number(p.bore));
  if (bore > 0) m = m.subtract(Manifold.cylinder(length, bore / 2, bore / 2, segmentsFor(bore, settings)).rotate([0, 90, 0]).translate([-2, 0, depth / 2]));
  m = m.rotate([45, 0, 0]);
  return { m, meta: { lockedOrientation: true, orientationNote: 'Imprima na orientação gerada para manter as lâminas contínuas.', engineering: { title: 'Mola flexível multiformato', rows: [['Formato', p.shape], ['Lâminas', n], ['Espessura / vão', `${s} / ${gap}`], ['Largura', width], ['Furo axial', bore || 'sem']] } }, warnings: s < 0.8 ? ['Lâminas abaixo de 0,8 mm: confirme a largura de extrusão e use material flexível.'] : [] };
}

// Furo central de peças giratórias: redondo (Ø), sextavado por porca métrica ou por medida entre faces.
// Retorna { Rin: raio onde o material começa, Rmax: raio circunscrito (para paredes), cut(h): sólido a subtrair, label }
export function centerBore(w, p, settings, c) {
  const { Manifold } = w;
  const mode = p.boreMode || 'round';
  if (mode === 'round') {
    const Rb = Number(p.bore) / 2;
    return { Rin: Rb, Rmax: Rb, cut: null, label: `Ø ${Number(p.bore)}` };
  }
  if (mode === 'd') {
    // eixo em D (motores NEMA / 28BYJ): círculo com uma face plana
    const d = Number(p.bore) + c, flat = Number(p.flatDepth) || 0.5, r = d / 2;
    return {
      Rin: r - flat - 0.05, Rmax: r,
      cut: (h) => Manifold.cylinder(h + 2, r, r, segmentsFor(d, settings)).intersect(Manifold.cube([d + 2, d + 2, h + 4]).translate([-r - 1, -r - 1 + flat, -2])).translate([0, 0, -1]),
      label: `Ø ${Number(p.bore)} em D (face a ${flat} mm)`,
    };
  }
  const row = mode === 'nut' ? metricRow(p.nutSize || 'M3') : null;
  const s = (row ? row.s : Number(p.hexAF) || 5.5) + c;
  const Rc = s / Math.sqrt(3);
  return {
    Rin: s / 2 - 0.05, Rmax: Rc,
    cut: (h) => Manifold.cylinder(h + 2, Rc, Rc, 6).translate([0, 0, -1]),
    label: mode === 'nut' ? `sextavado p/ porca ${row.label} (${s.toFixed(2)} entre faces)` : `sextavado ${s.toFixed(2)} entre faces`,
  };
}

export function buildBearing(w, p, settings) {
  const { Manifold, CrossSection } = w;
  const c = clearanceOf(p, settings, 'slide') * 1.4; // folga radial efetiva (flancos a 45°)
  const std = p.standard && p.standard !== 'custom' ? BEARINGS[p.standard] : null;
  const od = std ? std.D : p.od, H = std ? std.B : p.height;
  const hole = centerBore(w, std && (p.boreMode || 'round') === 'round' ? { ...p, bore: std.d } : p, settings, clearanceOf(p, settings, 'hole'));
  const Rb = hole.Rmax, Ro = od / 2;
  const wall = Math.max(1.6, (Ro - Rb) * 0.22);
  const ri = Rb + wall, ro = Ro - wall;
  const dr = ro - ri - 2 * c;
  const warnings = [];
  const finish = (m) => (hole.cut ? m.subtract(hole.cut(H)) : m);
  if (dr < 2) {
    warnings.push('Espaço insuficiente para os roletes: aumente o Ø externo ou diminua o furo.');
    return { m: finish(Manifold.cylinder(H, Ro, Ro, 64).subtract(Manifold.cylinder(H + 2, hole.Rin, hole.Rin, 64).translate([0, 0, -1]))), meta: {}, warnings };
  }
  const barrel = (p.rollerShape || 'v') === 'barrel';
  const h2 = H / 2;
  const segs = segmentsFor(od, settings);
  const R0 = hole.Rin;
  let rings, roller, b;
  if (!barrel) {
    b = Math.max(0.3, Math.min(dr * 0.3, H * 0.3, wall - 0.8));
    const inner = new CrossSection([ccw([[R0, 0], [ri, 0], [ri, h2 - b], [ri - b, h2], [ri, h2 + b], [ri, H], [R0, H]])], 'Positive');
    const outer = new CrossSection([ccw([[ro, 0], [Ro, 0], [Ro, H], [ro, H], [ro, h2 + b], [ro + b, h2], [ro, h2 - b]])], 'Positive');
    rings = inner.revolve(segs).add(outer.revolve(segs));
    const rr = dr / 2;
    roller = new CrossSection([ccw([[0, 0], [rr, 0], [rr, h2 - b], [rr + b, h2], [rr, h2 + b], [rr, H], [0, H]])], 'Positive').revolve(segmentsFor(dr + 2 * b, settings));
  } else {
    // rolo em barril: perfil senoidal (inclinação máx. ≤ 45°), as pistas acompanham com a mesma folga
    b = Math.max(0.3, Math.min((H / Math.PI) * 0.9, dr * 0.3, wall - 0.8));
    const N = Math.min(24, Math.max(10, Math.ceil(H / 0.5)));
    const bulge = (z) => b * Math.sin((Math.PI * z) / H);
    const zs = Array.from({ length: N + 1 }, (_, k) => (H * k) / N);
    const inner = [[R0, 0], ...zs.map((z) => [ri - bulge(z), z]), [R0, H]];
    const outer = [...zs.map((z) => [ro + bulge(z), z]), [Ro, H], [Ro, 0]];
    rings = new CrossSection([ccw(inner)], 'Positive').revolve(segs).add(new CrossSection([ccw(outer)], 'Positive').revolve(segs));
    const rr = dr / 2;
    roller = new CrossSection([ccw([[0, 0], ...zs.map((z) => [rr + bulge(z), z]), [0, H]])], 'Positive').revolve(segmentsFor(dr + 2 * b, settings));
    if (b < 2 * c) warnings.push('Barril raso: os rolos podem escapar. Aumente a altura ou o Ø externo.');
  }
  const rm = (ri + ro) / 2;
  const count = Math.max(3, Math.floor((2 * Math.PI * rm) / (dr + 2 * b + 2 * c + 0.6)));
  const rollers = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    rollers.push(roller.translate([rm * Math.cos(a), rm * Math.sin(a), 0]));
  }
  const meta = { lockedOrientation: true, orientationNote: 'Imprima deitado (eixo vertical). Gire com força na primeira vez para soltar.' };
  if (barrel || p.boreMode || std) {
    meta.engineering = { title: 'Rolamento print-in-place', rows: [['Externo × altura', `Ø ${od} × ${H}`], ['Centro', hole.label], ['Rolos', `${count} × Ø ${dr.toFixed(2)} (${barrel ? 'barril' : 'V'})`], ['Abaulamento', +b.toFixed(2)], ['Folga radial', +c.toFixed(2)]] };
  }
  return { m: finish(Manifold.union([rings, ...rollers])), meta, warnings };
}

export function buildSnapFit(w, p) {
  const { CrossSection } = w;
  const L = p.armLength, t = p.armThickness, hd = p.hookDepth;
  const ramp = hd / Math.tan((p.rampAngle * Math.PI) / 180);
  const hl = 0.4 + ramp;
  const baseH = t + hd + 1.5;
  const base = CrossSection.square([p.baseLength, baseH]).translate([-p.baseLength, 0]);
  const arm = CrossSection.square([L, t]);
  const hook = new CrossSection([ccw([[L - hl, t - 0.01], [L, t - 0.01], [L - hl + 0.4, t + hd], [L - hl, t + hd]])], 'Positive');
  const cs = base.add(arm).add(hook);
  const warnings = [];
  const strain = (1.5 * t * hd) / (L * L);
  if (strain > 0.04) warnings.push(`Deformação estimada ${(strain * 100).toFixed(1)}%: alta para PLA (aumente o braço ou reduza o gancho).`);
  return { m: cs.extrude(p.width), meta: { lockedOrientation: true, orientationNote: 'Imprima com o perfil na mesa (braço flexiona no plano das camadas).' }, warnings };
}

export function buildHeatSet(w, p, settings) {
  const { Manifold } = w;
  const [d, depth] = HEATSET[p.size] || HEATSET.M3;
  const total = depth + Number(p.extraDepth || 0);
  const segs = segmentsFor(d, settings);
  const m = Manifold.cylinder(total + 1, d / 2, d / 2, segs).add(Manifold.cylinder(0.6, d / 2, d / 2 + 0.6, segs).translate([0, 0, total - 0.6]));
  return { m, meta: { tool: true }, warnings: ['Ferramenta: a boca do furo fica em Z = profundidade. Posicione e use "Subtrair".'] };
}

export function buildMagnetHole(w, p, settings) {
  const c = clearanceOf(p, settings, 'hole');
  const d = p.diameter + c;
  const depth = p.depth + 0.2;
  return {
    m: w.Manifold.cylinder(depth + 1, d / 2, d / 2, segmentsFor(d, settings)),
    meta: { tool: true },
    warnings: ['Ferramenta: a boca do furo fica em Z = profundidade. Posicione e use "Subtrair".'],
  };
}
