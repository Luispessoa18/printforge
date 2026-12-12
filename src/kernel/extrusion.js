// Perfil estrutural impresso (estilo alumínio 2020/2040/4040…), dividido em segmentos encaixáveis.
import { ccw, clearanceOf, segmentsFor } from './util.js';

export const EXTRUSION_SIZES = {
  1515: [15, 1, 1], 1530: [15, 1, 2], 2020: [20, 1, 1], 2040: [20, 1, 2], 2060: [20, 1, 3], 2080: [20, 1, 4],
  4040: [20, 2, 2], 4080: [20, 2, 4], 3030: [30, 1, 1], 3060: [30, 1, 2],
};

// Medidas de um módulo (proporções do 2020: canal 6,2, aba 1,8, cavidade 11, núcleo 9, escoras 2, furo central 4,2)
export function extrusionDims(p) {
  const [M, nx, ny] = p.size === 'custom' ? [Number(p.module), Math.max(1, Math.round(p.nx)), Math.max(1, Math.round(p.ny))] : EXTRUSION_SIZES[p.size] || EXTRUSION_SIZES[2020];
  const a = Number(p.slotW) > 0 ? Number(p.slotW) : 0.31 * M; // abertura do canal
  const t = Number(p.lipT) > 0 ? Number(p.lipT) : 0.09 * M; // espessura da aba
  const core = Math.min(M - 2 * t - 2, Number(p.coreSize) > 0 ? Number(p.coreSize) : 0.45 * M); // quadrado central
  const depth = Number(p.slotDepth) > 0 ? Number(p.slotDepth) : M / 2 - core / 2; // da face até o núcleo
  const b = Math.min(0.55 * M, M - 2 * 1.2); // largura da cavidade interna
  const web = Number(p.webT) > 0 ? Number(p.webT) : 0.1 * M; // escoras diagonais núcleo ↔ cantos
  return { M, nx, ny, a, t, depth, b, core, web, W: nx * M, H: ny * M };
}

// Seção do canal com a boca em y = 0 apontando para +y, entrando em -y
function slotSection(w, style, { a, t, depth, b }, c = 0) {
  const { CrossSection } = w;
  const A = a + c, B = b + c, d = depth + c / 2;
  const P = (pts) => new CrossSection([ccw(pts)], 'Positive');
  switch (style) {
    case 'rect': return P([[-A / 2, 0.5], [A / 2, 0.5], [A / 2, -d], [-A / 2, -d]]);
    case 'dovetail': {
      // rabo de andorinha: abre a 60° a partir da boca
      const k = Math.tan((30 * Math.PI) / 180);
      return P([[-A / 2, 0.5], [A / 2, 0.5], [A / 2 + k * d, -d], [-A / 2 - k * d, -d]]);
    }
    case 'tslot': return P([[-A / 2, 0.5], [A / 2, 0.5], [A / 2, -t], [B / 2, -t], [B / 2, -d], [-B / 2, -d], [-B / 2, -t], [-A / 2, -t]]);
    case 'vslot': {
      // aba, depois rampa de 45° até a largura da cavidade, depois fundo reto
      const r = Math.min((B - A) / 2, d - t - 0.4);
      return P([[-A / 2, 0.5], [A / 2, 0.5], [A / 2, -t], [A / 2 + r, -t - r], [B / 2, -t - r], [B / 2, -d], [-B / 2, -d], [-B / 2, -t - r], [-A / 2 - r, -t - r], [-A / 2, -t]]);
    }
    default: return null;
  }
}

// Seção 2D completa do perfil, centrada na origem
export function extrusionSection(w, p, settings, c = 0) {
  const { CrossSection } = w;
  const D = extrusionDims(p);
  const { M, nx, ny, W, H } = D;
  const cr = Math.min(Number(p.cornerR) || 0, M / 4);
  let cs = cr > 0 ? CrossSection.square([W - 2 * cr, H - 2 * cr], true).offset(cr, 'Round', 2, 16) : CrossSection.square([W, H], true);
  const slot = slotSection(w, p.slot || 'vslot', D);
  const cuts = [];
  if (slot) {
    for (let i = 0; i < nx; i++) {
      const x = -W / 2 + M * (i + 0.5);
      cuts.push(slot.translate([x, H / 2]), slot.rotate(180).translate([x, -H / 2]));
    }
    for (let j = 0; j < ny; j++) {
      const y = -H / 2 + M * (j + 0.5);
      cuts.push(slot.rotate(-90).translate([W / 2, y]), slot.rotate(90).translate([-W / 2, y]));
    }
  }
  const holes = [];
  const hd = Number(p.centerHole) || 0, kd = Number(p.cornerHoles) || 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = -W / 2 + M * (i + 0.5), y = -H / 2 + M * (j + 0.5);
    if (hd > 0) holes.push(CrossSection.circle(hd / 2 + c / 2, segmentsFor(hd, settings)).translate([x, y]));
    if (kd > 0) for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) holes.push(CrossSection.circle(kd / 2 + c / 2, segmentsFor(kd, settings)).translate([x + sx * cornerOffset(D), y + sy * cornerOffset(D)]));
  }
  const outer = cs;
  if (cuts.length) cs = cs.subtract(CrossSection.union(cuts));
  // núcleo + escoras diagonais: ligam os cantos ao centro (sem isso os cantos ficam soltos, presos só pelas abas)
  const { core, web, b: cav } = D;
  const back = [];
  const grooves = [];
  const vg = p.coreGroove !== false && (p.slot || 'vslot') !== 'none';
  const g = Math.min(0.3 * core, 2.6);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = -W / 2 + M * (i + 0.5), y = -H / 2 + M * (j + 0.5);
    back.push(CrossSection.square([core, core], true).translate([x, y]));
    const k = core / 2 - web / 2, q = Math.min(M / 2 - web, cav / 2 + web);
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      back.push(CrossSection.hull([CrossSection.circle(web / 2, 12).translate([x + sx * k, y + sy * k]), CrossSection.circle(web / 2, 12).translate([x + sx * q, y + sy * q])]));
    }
    // vinco em V no meio de cada face do núcleo que dá para um canal
    if (vg) {
      const notch = new CrossSection([ccw([[-g / 2, 0.01], [g / 2, 0.01], [0, -g / 2]])], 'Positive').translate([0, core / 2]);
      const faces = [[0, j === ny - 1], [180, j === 0], [-90, i === nx - 1], [90, i === 0]];
      for (const [ang, open] of faces) if (open) grooves.push(notch.rotate(ang).translate([x, y]));
    }
  }
  cs = cs.add(CrossSection.union(back).intersect(outer));
  if (grooves.length) cs = cs.subtract(CrossSection.union(grooves));
  if (holes.length) cs = cs.subtract(CrossSection.union(holes));
  return { cs, D };
}

// centro dos furos de canto: no meio do bloco entre a cavidade e a quina
const cornerOffset = ({ M, b }) => (b / 2 + M / 2) / 2;

export function buildExtrusion(w, p, settings) {
  const { Manifold } = w;
  const c = clearanceOf(p, settings, 'slide');
  const { cs, D } = extrusionSection(w, p, settings);
  const L = Math.max(1, Number(p.length));
  const nSeg = Math.max(1, Math.round(Number(p.segments) || 1));
  const segL = L / nSeg;
  const joint = nSeg > 1 ? p.joint || 'pins' : 'none';
  const warnings = [];
  const kd = Number(p.cornerHoles) || 0, hd = Number(p.centerHole) || 0;
  const pinL = Math.min(Number(p.pinL) || 8, segL / 2);
  // pinos "lego": nos furos de canto (ou no central), saindo do topo de cada segmento menos o último
  const pinSet = () => {
    const pins = [];
    if (!(kd > 0) && !(hd > 0)) return null;
    // ponta chanfrada para entrar fácil
    const pin = (dPin, px, py) => {
      const r = dPin / 2 - c / 2;
      return Manifold.cylinder(pinL - 0.6, r, r, segmentsFor(dPin, settings)).add(Manifold.cylinder(0.6, r, Math.max(0.3, r - 0.5), segmentsFor(dPin, settings)).translate([0, 0, pinL - 0.6])).translate([px, py, 0]);
    };
    for (let i = 0; i < D.nx; i++) for (let j = 0; j < D.ny; j++) {
      const x = -D.W / 2 + D.M * (i + 0.5), y = -D.H / 2 + D.M * (j + 0.5);
      // pino central (o mais forte) + pinos nos cantos (travam o giro)
      if (hd > 0) pins.push(pin(hd, x, y));
      if (kd > 0) for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) pins.push(pin(kd, x + sx * cornerOffset(D), y + sy * cornerOffset(D)));
    }
    return Manifold.union(pins);
  };
  const pins = joint === 'pins' ? pinSet() : null;
  if (joint === 'pins' && !pins) warnings.push('Encaixe por pinos precisa de furos de canto ou furo central.');
  const body = cs.extrude(segL);
  const segments = [];
  for (let k = 0; k < nSeg; k++) {
    let m = body;
    if (pins && k < nSeg - 1) m = m.add(pins.translate([0, 0, segL - 0.01]));
    segments.push(m);
  }
  // chavetas: barras com o formato do canal (menos folga) que atravessam cada emenda
  const keys = [];
  if (joint === 'keys' && (p.slot || 'vslot') !== 'none') {
    const keyL = Math.min(Number(p.keyL) || 20, segL);
    const sec = slotSection(w, p.slot || 'vslot', D, -2 * c);
    // só a parte de dentro (abaixo da boca) + a própria boca
    const key = sec.intersect(w.CrossSection.square([D.b + 4, D.depth], false).translate([-(D.b + 4) / 2, -D.depth + 0.01])).extrude(keyL);
    const perJoint = 2 * (D.nx + D.ny);
    for (let k = 0; k < (nSeg - 1) * perJoint; k++) keys.push(key);
  } else if (joint === 'keys') warnings.push('Chavetas precisam de um perfil com canal.');
  const layout = p.layout || 'assembled';
  let m;
  if (layout === 'pieces') {
    // peças em pé lado a lado, prontas para imprimir
    const gap = 4, step = D.W + gap;
    const parts = segments.map((s, k) => s.translate([k * step, 0, 0]));
    keys.forEach((kk, i) => parts.push(kk.translate([nSeg * step + (i % 6) * (D.b + 3), Math.floor(i / 6) * (D.depth + 3), 0])));
    m = Manifold.union(parts).translate([-((nSeg - 1) * step) / 2, 0, 0]);
  } else {
    m = Manifold.union(segments.map((s, k) => s.translate([0, 0, k * segL])));
  }
  if (segL > (settings?.bedZ || 250)) warnings.push(`Cada segmento tem ${segL.toFixed(0)} mm: maior que a altura da impressora. Aumente o número de partes.`);
  const area = cs.area();
  return {
    m,
    meta: {
      features: [{ name: 'Eixo do perfil', o: [0, 0, 0], d: [0, 0, 1] }],
      orientationNote: layout === 'pieces' ? 'Imprima os segmentos em pé (canais sem suporte).' : undefined,
      engineering: { title: `Perfil ${p.size === 'custom' ? `${D.W}×${D.H}` : p.size}`, rows: [
        ['Seção', `${D.W} × ${D.H} mm`], ['Canal', { vslot: 'V-slot', tslot: 'T-slot', dovetail: 'Rabo de andorinha', rect: 'Retangular', none: 'Liso' }[p.slot || 'vslot']],
        ['Abertura / aba', `${D.a.toFixed(1)} / ${D.t.toFixed(1)} mm`], ['Comprimento', L], ['Partes', `${nSeg} × ${segL.toFixed(1)} mm`],
        ['Encaixe', { none: '—', pins: 'Pinos (lego)', keys: `Chavetas (${keys.length})` }[joint]], ['Área da seção', `${area.toFixed(0)} mm²`], ['Massa aprox. (PLA)', `${((area * L) / 1000 * 1.24).toFixed(0)} g`],
      ] },
    },
    warnings,
  };
}
