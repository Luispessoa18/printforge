import { DEG, ccw, clearanceOf, segmentsFor } from './util.js';
import { CLEARANCE_FIT, HEATSET, metricRow } from '../shared/standards/metric.js';
import { threadedRod, threadOffset, threadSpec } from './threads.js';

const TOOL_NOTE = 'Ferramenta: a boca do furo fica em Z = profundidade. Posicione e use "Subtrair".';
const FIT_LABEL = { fine: 'fino', medium: 'médio', coarse: 'grosso' };
const hexR = (s) => s / 2 / Math.cos(30 * DEG);

// Seção circular, opcionalmente em gota (ponta para +Y local) para furos impressos na horizontal
function roundSection(w, d, teardrop, settings) {
  const { CrossSection } = w;
  const r = d / 2;
  const segs = segmentsFor(d, settings);
  const c = CrossSection.circle(r, segs);
  if (!teardrop) return c;
  const tip = [0, r * Math.SQRT2];
  const t1 = [r * Math.cos(Math.PI / 4), r * Math.sin(Math.PI / 4)];
  const t2 = [-t1[0], t1[1]];
  return c.add(new CrossSection([ccw([[0, 0], t1, tip, t2])], 'Positive'));
}

// cilindro (ou gota) de z0 a z1
function column(w, d, z0, z1, teardrop, settings) {
  return roundSection(w, d, teardrop, settings).extrude(z1 - z0).translate([0, 0, z0]);
}

// Ferramenta de furo dimensionado pela tabela ISO. Boca em Z = depth.
export function buildHole(w, p, settings) {
  const { Manifold, CrossSection } = w;
  const row = p.size === 'custom' ? null : metricRow(p.size);
  const D = row ? row.d : Number(p.diameter);
  const comp = p.compensate === false ? 0 : clearanceOf(p, settings, 'hole');
  const depth = Number(p.depth);
  const fit = p.fit || 'medium';
  const dClear = (row ? row[CLEARANCE_FIT[fit]] : D * 1.1) + comp;
  const td = !!p.teardrop;
  const top = depth + 1; // passa da boca para cortar limpo
  const rows = [];
  const warnings = [TOOL_NOTE];
  const meta = { tool: true };
  let m;
  const label = row ? row.label : `Ø${D}`;

  switch (p.type) {
    case 'blind':
    case 'through': {
      const z0 = p.type === 'through' ? -1 : 0;
      m = column(w, dClear, z0, top, td, settings);
      rows.push(['Furo passante ISO 273 (' + FIT_LABEL[fit] + ')', dClear - comp, dClear]);
      if (p.type === 'blind') rows.push(['Profundidade', depth, depth]);
      break;
    }
    case 'tapped': {
      if (p.threadMode === 'tapDrill') {
        // furo para macho ou parafuso autoatarraxante
        const dTap = (row ? row.tap : D * 0.8) + comp;
        m = column(w, dTap, p.through ? -1 : 0, top, td, settings);
        rows.push(['Broca para rosca', dTap - comp, dTap]);
      } else {
        const spec = threadSpec(p);
        const offset = threadOffset(p, settings, spec, true);
        const thr = threadedRod(w, { D: spec.D, P: spec.P, trap: spec.trap, starts: spec.starts, acme: spec.acme, length: depth + (p.through ? 2 : 1), offset, internal: true, hand: p.hand, settings });
        const cs = Math.min(spec.P * 0.6, depth / 4);
        m = thr.rod.translate([0, 0, p.through ? -1 : 0])
          .add(Manifold.cylinder(cs + 1, thr.R - 0.01, thr.R + cs + 1, segmentsFor(D * 2, settings)).translate([0, 0, depth - cs]));
        meta.threadAxes = [[0, 0, 1]];
        rows.push(['Rosca', `${label} × ${spec.P}`, `Ø ${(2 * thr.R).toFixed(2)}`], ['Sentido', p.hand === 'left' ? 'Esquerda' : 'Direita']);
      }
      rows.push(['Profundidade', depth, depth]);
      break;
    }
    case 'counterbore': {
      // rebaixo para cabeça cilíndrica (Allen) ou sextavada
      const hex = p.head === 'hex';
      const headD = row ? (hex ? row.s : row.dk) : D * 1.8;
      const headH = row ? (hex ? row.kHex : row.k) : D;
      const cbD = (hex ? hexR(headD) * 2 : headD + 1) + comp;
      const cbDepth = Number(p.cbDepth) > 0 ? Number(p.cbDepth) : headH + 0.3;
      const zc = depth - cbDepth;
      const sac = p.bridge ? settings?.layerHeight ?? 0.2 : 0;
      const cb = hex ? Manifold.cylinder(cbDepth + 1, cbD / 2, cbD / 2, 6).translate([0, 0, zc]) : column(w, cbD, zc, top, td, settings);
      m = cb.add(column(w, dClear, -1, zc - sac + (sac ? 0 : 0.01), td, settings));
      rows.push(['Furo passante (' + FIT_LABEL[fit] + ')', dClear - comp, dClear], ['Ø do rebaixo', hex ? headD : headD + 1, cbD], ['Profundidade do rebaixo', cbDepth, cbDepth]);
      if (sac) warnings.push(`Camada de sacrifício de ${sac} mm no fundo do rebaixo: fure depois de imprimir.`);
      break;
    }
    case 'countersink': {
      const dk = (row ? row.dkCsk : D * 2) + comp;
      const h = (dk - dClear) / 2; // 90°
      m = column(w, dClear, -1, depth - h + 0.01, td, settings)
        .add(Manifold.cylinder(h, dClear / 2, dk / 2, segmentsFor(dk, settings)).translate([0, 0, depth - h]))
        .add(Manifold.cylinder(1, dk / 2, dk / 2, segmentsFor(dk, settings)).translate([0, 0, depth]));
      rows.push(['Furo passante (' + FIT_LABEL[fit] + ')', dClear - comp, dClear], ['Ø do escareado 90° (ISO 10642)', dk - comp, dk]);
      break;
    }
    case 'nutTrap': {
      const s = (row ? row.s : D * 1.6) + comp;
      const nh = (row ? row.m : D * 0.8) + clearanceOf(p, settings, 'z');
      const rc = hexR(s);
      const shaft = column(w, dClear, -1, top, td, settings);
      if (p.nutSide === 'lateral') {
        // porca inserida de lado: centro do sextavado em Z = depth - nutPos, rasgo saindo para +X
        const zc = depth - (Number(p.nutPos) || depth / 2);
        const slotL = Number(p.slotLength) > 0 ? Number(p.slotLength) : 2 * s;
        const trap = Manifold.cylinder(nh, rc, rc, 6).rotate([0, 0, 30]).translate([0, 0, zc - nh / 2]);
        const slot = Manifold.cube([slotL, s, nh]).translate([0, -s / 2, zc - nh / 2]);
        m = shaft.add(trap).add(slot);
        if (zc - nh / 2 < 0.8 || zc + nh / 2 > depth - 0.8) warnings.push('O alojamento lateral está a menos de 0,8 mm de uma face.');
      } else {
        const nd = Number(p.nutDepth) > 0 ? Number(p.nutDepth) : nh;
        m = shaft.add(Manifold.cylinder(nd + 1, rc, rc, 6).translate([0, 0, depth - nd]));
      }
      rows.push(['Chave da porca (s, ISO 4032)', s - comp, s], ['Altura do alojamento', nh, nh], ['Furo passante (' + FIT_LABEL[fit] + ')', dClear - comp, dClear]);
      break;
    }
    case 'heatset': {
      const hs = HEATSET[p.size];
      const [dh, dp] = hs || [D * 1.6, D * 2];
      if (!hs) warnings.push(`Sem dados de inserto para ${label}: usando Ø ${dh.toFixed(1)} × ${dp.toFixed(1)} mm.`);
      const total = dp + Number(p.extraDepth || 0);
      const segs = segmentsFor(dh, settings);
      m = Manifold.cylinder(total + 1, dh / 2, dh / 2, segs).translate([0, 0, depth - total])
        .add(Manifold.cylinder(0.6, dh / 2, dh / 2 + 0.6, segs).translate([0, 0, depth - 0.6]));
      if (total > depth) warnings.push('O inserto é mais profundo que o furo: aumente a profundidade.');
      rows.push(['Furo do inserto', dh, dh], ['Profundidade do inserto', dp, total]);
      break;
    }
    case 'slot': {
      // oblongo em X para ajuste de posição
      const L = Math.max(0, Number(p.slotLength) || 0);
      const r = dClear / 2;
      const segs = segmentsFor(dClear, settings);
      const cs = CrossSection.hull([CrossSection.circle(r, segs).translate([-L / 2, 0]), CrossSection.circle(r, segs).translate([L / 2, 0])]);
      m = cs.extrude(depth + 2).translate([0, 0, -1]);
      rows.push(['Largura', dClear - comp, dClear], ['Curso de ajuste', L, L]);
      break;
    }
    default:
      throw new Error(`Tipo de furo desconhecido: ${p.type}`);
  }
  if (comp) rows.push(['Compensação de furo', 0, comp]);
  meta.engineering = { title: 'Furo ' + label, standard: 'ISO 273 / ISO 4032 / ISO 4762', rows };
  return { m, meta, warnings };
}
