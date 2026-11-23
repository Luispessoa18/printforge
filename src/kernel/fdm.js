import { DEG, clearanceOf, segmentsFor } from './util.js';
import { CLEARANCE_FIT, metricRow } from '../shared/standards/metric.js';
import { BEARINGS } from '../shared/standards/bearings.js';
import { cornerRect } from './shapes.js';

// Peças de apoio para impressão FDM: espaçador, bucha, mancal de rolamento, suporte de eixo,
// caixa genérica com tampa e encaixe macho-fêmea. Folgas vêm do perfil de tolerância (kind).
const cyl = (w, d, z0, z1, settings, x = 0, y = 0) => w.Manifold.cylinder(z1 - z0, d / 2, d / 2, segmentsFor(d, settings)).translate([x, y, z0]);
const axisZ = [{ name: 'Eixo', o: [0, 0, 0], d: [0, 0, 1] }];

function boreFor(p, settings) {
  // furo do parafuso (tamanho métrico) ou Ø livre
  if (p.size && p.size !== 'custom') {
    const row = metricRow(p.size);
    return row[CLEARANCE_FIT[p.fit || 'medium']] + clearanceOf(p, settings, 'hole');
  }
  return Number(p.id) + clearanceOf(p, settings, 'hole');
}

export function buildSpacer(w, p, settings) {
  const { Manifold } = w;
  const id = boreFor(p, settings);
  const od = Math.max(id + 1.2, Number(p.od));
  const h = Number(p.height);
  const outer = p.hex ? Manifold.cylinder(h, od / 2 / Math.cos(30 * DEG), od / 2 / Math.cos(30 * DEG), 6) : cyl(w, od, 0, h, settings);
  const m = outer.subtract(cyl(w, id, -1, h + 1, settings));
  const warnings = (od - id) / 2 < 1.2 ? ['Parede do espaçador fina (< 1,2 mm).'] : [];
  return { m, meta: { features: axisZ, engineering: { title: 'Espaçador', rows: [['Furo', p.size !== 'custom' ? p.size.replace('_', '.') : Number(p.id), id], [p.hex ? 'Sextavado (entre faces)' : 'Ø externo', od], ['Altura', h]] } }, warnings };
}

export function buildBushing(w, p, settings) {
  const c = clearanceOf(p, settings, p.fitKind === 'press' ? 'press' : 'slide');
  const id = Number(p.shaftD) + c;
  const od = Number(p.od);
  const L = Number(p.length);
  let m = cyl(w, od, 0, L, settings);
  if (Number(p.flangeD) > od && Number(p.flangeT) > 0) m = m.add(cyl(w, Number(p.flangeD), 0, Number(p.flangeT), settings));
  // chanfro de entrada nas duas pontas
  const ch = Math.min(0.6, L / 6);
  m = m.subtract(cyl(w, id, -1, L + 1, settings))
    .subtract(w.Manifold.cylinder(ch + 0.01, id / 2 + ch, id / 2, segmentsFor(id, settings)).translate([0, 0, -0.01]))
    .subtract(w.Manifold.cylinder(ch + 0.01, id / 2, id / 2 + ch, segmentsFor(id, settings)).translate([0, 0, L - ch]));
  const warnings = (od - id) / 2 < 1.2 ? ['Parede da bucha fina (< 1,2 mm).'] : [];
  return { m, meta: { features: axisZ, engineering: { title: 'Bucha', rows: [['Eixo', Number(p.shaftD), id], ['Ø externo', od], ['Comprimento', L]] } }, warnings };
}

// Mancal com assento de rolamento (eixo vertical, imprime deitado na mesa)
export function buildBearingHousing(w, p, settings) {
  const { Manifold } = w;
  const b = BEARINGS[p.bearing] || BEARINGS['608'];
  const seat = b.D + clearanceOf(p, settings, 'press');
  const wall = Math.max(1.2, Number(p.wall) || 3);
  const lip = 0.8;
  const H = b.B + lip;
  const fixRow = metricRow(p.fixSize || 'M3');
  const fixD = fixRow.cM + clearanceOf(p, settings, 'hole');
  let m;
  let holes;
  if (p.style === 'flange') {
    // flange redonda com 3 furos
    const pcd = seat + 2 * wall + fixD + 2;
    const fd = pcd + fixD + 5;
    m = cyl(w, fd, 0, Math.max(3, Number(p.baseT) || 4), settings).add(cyl(w, seat + 2 * wall, 0, H, settings));
    holes = [0, 120, 240].map((a) => [(pcd / 2) * Math.cos(a * DEG), (pcd / 2) * Math.sin(a * DEG)]);
  } else {
    // bloco com 2 furos
    const L = seat + 2 * wall + 2 * (fixD + 4);
    const W = seat + 2 * wall;
    m = cornerRect(w, L, W, 'round', 2, settings).extrude(Math.max(3, Number(p.baseT) || 4)).add(cyl(w, W, 0, H, settings));
    holes = [-1, 1].map((s) => [s * (L / 2 - fixD / 2 - 2.5), 0]);
  }
  m = m.subtract(cyl(w, seat, lip, H + 1, settings)).subtract(cyl(w, b.d + 2, -1, H + 1, settings));
  m = m.subtract(Manifold.union(holes.map(([x, y]) => cyl(w, fixD, -1, H + 1, settings, x, y))));
  return {
    m,
    meta: { features: axisZ, engineering: { title: `Mancal ${b.label}`, rows: [['Rolamento', `Ø${b.d} × Ø${b.D} × ${b.B}`], ['Assento (prensado)', b.D, seat], ['Degrau de apoio', lip], ['Fixação', `${holes.length} × ${fixRow.label}`]] } },
    warnings: [],
  };
}

// Suporte de eixo (tipo SK): bloco com furo horizontal, fenda de aperto e parafuso transversal
export function buildShaftSupport(w, p, settings) {
  const { Manifold } = w;
  const d = Number(p.shaftD) + clearanceOf(p, settings, 'press');
  const axisH = Math.max(d / 2 + 3, Number(p.axisH) || 20);
  const T = Math.max(6, Number(p.thick) || 14); // ao longo do eixo (Y)
  const fixRow = metricRow(p.fixSize || 'M4');
  const fixD = fixRow.cM + clearanceOf(p, settings, 'hole');
  const towerW = d + 8;
  const W = towerW + 2 * (fixD + 5);
  const baseT = 5;
  let m = Manifold.cube([W, T, baseT]).translate([-W / 2, -T / 2, 0])
    .add(Manifold.cube([towerW, T, axisH + d / 2 + 4]).translate([-towerW / 2, -T / 2, 0]));
  const shaft = Manifold.cylinder(T + 2, d / 2, d / 2, segmentsFor(d, settings)).rotate([-90, 0, 0]).translate([0, -T / 2 - 1, axisH]);
  m = m.subtract(shaft);
  // fenda de aperto do topo até o eixo + parafuso M3 atravessando
  m = m.subtract(Manifold.cube([1.2, T + 2, d / 2 + 5]).translate([-0.6, -T / 2 - 1, axisH]));
  const clamp = metricRow('M3');
  m = m.subtract(Manifold.cylinder(towerW + 2, (clamp.cM + 0.2) / 2, (clamp.cM + 0.2) / 2, 16).rotate([0, 90, 0]).translate([-towerW / 2 - 1, 0, axisH + d / 2 + 2]));
  m = m.subtract(Manifold.union([-1, 1].map((s) => cyl(w, fixD, -1, baseT + 1, settings, s * (W / 2 - fixD / 2 - 2.5), 0))));
  return {
    m,
    meta: { features: [{ name: 'Eixo apoiado', o: [0, 0, axisH], d: [0, 1, 0] }], engineering: { title: 'Suporte de eixo', rows: [['Eixo', Number(p.shaftD), d], ['Altura do eixo', axisH], ['Fixação', `2 × ${fixRow.label}`], ['Aperto', 'M3 transversal na fenda']] } },
    warnings: [],
  };
}

// Caixa genérica (medidas internas) e tampa com aba
export function buildBox(w, p, settings) {
  const { Manifold } = w;
  const IW = Number(p.x), ID = Number(p.y), IH = Number(p.z);
  const wall = Math.max(0.8, Number(p.wall) || 2);
  const floor = Math.max(0.8, Number(p.floor) || 2);
  const r = Math.max(wall + 0.5, Number(p.corner) || 3);
  const clr = clearanceOf(p, settings, 'slide');
  const outer = cornerRect(w, IW + 2 * wall, ID + 2 * wall, 'round', r, settings);
  const inner = (g = 0) => cornerRect(w, IW + 2 * g, ID + 2 * g, 'round', Math.max(0.5, r - wall + g), settings);
  if (p.part === 'lid') {
    const lidT = Math.max(1, Number(p.lidT) || 2);
    const lipW = 1.6, lipH = Math.min(3, IH / 3);
    const m = outer.extrude(lidT).add(inner(-clr).subtract(inner(-clr - lipW)).extrude(lipH + 0.01).translate([0, 0, -lipH]));
    return { m: m.translate([0, 0, lipH]), meta: { engineering: { title: 'Tampa', rows: [['Tampa', `${(IW + 2 * wall).toFixed(1)} × ${(ID + 2 * wall).toFixed(1)} × ${lidT}`], ['Aba', `${lipW} × ${lipH.toFixed(1)}, folga ${clr}`]] } }, warnings: ['Tampa: imprima com a face lisa na mesa (já está nessa posição).'] };
  }
  const m = outer.extrude(floor + IH).subtract(inner().extrude(IH + 1).translate([0, 0, floor]));
  return { m, meta: { engineering: { title: 'Caixa', rows: [['Interno', `${IW} × ${ID} × ${IH}`], ['Externo', `${(IW + 2 * wall).toFixed(1)} × ${(ID + 2 * wall).toFixed(1)} × ${(floor + IH).toFixed(1)}`]] } }, warnings: [] };
}

// Encaixe macho-fêmea: pino (macho) ou alojamento (fêmea, ferramenta), redondo ou quadrado
export function buildPegJoint(w, p, settings) {
  const { Manifold, CrossSection } = w;
  const d = Number(p.size);
  const L = Number(p.length);
  const kind = p.fitKind === 'press' ? 'press' : 'slide';
  const c = clearanceOf(p, settings, kind);
  const square = p.shape === 'square';
  const prof = (s) => (square ? cornerRect(w, s, s, 'round', 0.3, settings) : CrossSection.circle(s / 2, segmentsFor(s, settings)));
  if (p.part === 'female') {
    const s = d + c;
    const depth = L + clearanceOf(p, settings, 'z');
    const ch = 0.5;
    const m = prof(s).extrude(depth + 1).translate([0, 0, -depth]).add(Manifold.hull([prof(s).extrude(0.01).translate([0, 0, -ch]), prof(s + 2 * ch).extrude(0.01).translate([0, 0, 0])]))
      .translate([0, 0, depth]);
    return { m, meta: { tool: true, features: axisZ, engineering: { title: 'Encaixe fêmea', rows: [['Nominal', d, s], ['Profundidade', L, depth], ['Ajuste', kind === 'press' ? 'Pressão' : 'Deslizante']] } }, warnings: ['Ferramenta: a boca fica em Z = profundidade. Posicione e use "Subtrair".'] };
  }
  const ch = Math.min(0.6, d / 6);
  const base = Math.max(0, Number(p.base) || 0);
  let m = prof(d).extrude(L - ch).add(Manifold.hull([prof(d).extrude(0.01).translate([0, 0, L - ch]), prof(d - 2 * ch).extrude(0.01).translate([0, 0, L - 0.01])]));
  if (base > 0) m = m.translate([0, 0, base]).add(prof(d * 2).extrude(base + 0.01));
  return { m, meta: { features: axisZ, engineering: { title: 'Encaixe macho', rows: [['Pino', d], ['Comprimento', L], ['Ajuste da fêmea', kind === 'press' ? `Pressão (+${c})` : `Deslizante (+${c})`]] } }, warnings: [] };
}
