import { clearanceOf, segmentsFor } from './util.js';
import { CLEARANCE_FIT, HEATSET, metricRow } from '../shared/standards/metric.js';
import { ELECTRONICS, SHIELDS } from '../shared/standards/electronics.js';
import { cornerRect } from './shapes.js';

// Componentes eletrônicos: modelo de referência (placa + volume dos componentes + conectores) e
// gerador de bases, espaçadores, suportes, caixa, tampa e recortes a partir dos mesmos dados.
// Coordenadas locais: centro da placa em XY, face de baixo da PCB em Z = 0 (no componente).
const REF_NOTE = 'Componente de referência: não entra no STL/3MF. Confira as medidas do seu módulo (clones variam).';
const box = (w, x0, x1, y0, y1, z0, z1) => w.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
const cyl = (w, d, z0, z1, x, y, settings) => w.Manifold.cylinder(z1 - z0, d / 2, d / 2, segmentsFor(d, settings)).translate([x, y, z0]);

export function partDef(key) {
  return ELECTRONICS[key] || ELECTRONICS.uno;
}

// Dados centrados (o que suportes e vínculos usam)
export function partComponent(key) {
  const e = partDef(key);
  if (e.kind !== 'board') return { type: e.kind, key, ...e };
  const cx = e.w / 2, cy = e.h / 2;
  const conns = (e.conns || []).map((c) => {
    if (c.side === 'top') return { ...c, x0: c.x0 - cx, x1: c.x1 - cx, y0: c.y0 - cy, y1: c.y1 - cy };
    const alongX = c.side === '-y' || c.side === '+y';
    return { ...c, a0: c.a0 - (alongX ? cx : cy), a1: c.a1 - (alongX ? cx : cy) };
  });
  const win = e.window && { x0: e.window.x0 - cx, x1: e.window.x1 - cx, y0: e.window.y0 - cy, y1: e.window.y1 - cy };
  return {
    type: 'board', key, label: e.label, w: e.w, h: e.h, t: e.t, up: e.up, below: e.below,
    holes: e.holes.map(([x, y, d]) => ({ p: [x - cx, y - cy, 0], d })), conns, window: win, note: e.note,
  };
}

// caixa 3D de um conector (coordenadas centradas, PCB em z = zPcb)
function connBox(w, c, comp, zPcb, grow = 0, through = 0) {
  const { w: W, h: H } = comp;
  const z0 = zPcb + c.z0 - grow, z1 = zPcb + c.z1 + grow;
  if (c.side === 'top') return box(w, c.x0 - grow, c.x1 + grow, c.y0 - grow, c.y1 + grow, z0, z1 + through);
  const out = (c.out || 0) + through;
  if (c.side === '-x') return box(w, -W / 2 - out, -W / 2 + 2, c.a0 - grow, c.a1 + grow, z0, z1);
  if (c.side === '+x') return box(w, W / 2 - 2, W / 2 + out, c.a0 - grow, c.a1 + grow, z0, z1);
  if (c.side === '-y') return box(w, c.a0 - grow, c.a1 + grow, -H / 2 - out, -H / 2 + 2, z0, z1);
  return box(w, c.a0 - grow, c.a1 + grow, H / 2 - 2, H / 2 + out, z0, z1);
}

export function buildComponent(w, p, settings) {
  const { Manifold, CrossSection } = w;
  const e = partDef(p.part);
  const features = [];
  let m;
  let component;
  const rows = [];
  if (e.kind === 'board') {
    const comp = partComponent(p.part);
    component = comp;
    m = box(w, -e.w / 2, e.w / 2, -e.h / 2, e.h / 2, 0, e.t);
    if (comp.holes.length) m = m.subtract(Manifold.union(comp.holes.map((h) => cyl(w, h.d, -1, e.t + 1, h.p[0], h.p[1], settings))));
    if (e.up > 0) {
      // volume dos componentes, livre em volta dos furos
      let parts = box(w, -e.w / 2 + 1.5, e.w / 2 - 1.5, -e.h / 2 + 1.5, e.h / 2 - 1.5, e.t, e.t + e.up);
      if (comp.holes.length) parts = parts.subtract(Manifold.union(comp.holes.map((h) => cyl(w, h.d + 4, e.t - 1, e.t + e.up + 1, h.p[0], h.p[1], settings))));
      m = m.add(parts);
    }
    if (e.below > 0) {
      // fileiras de pinos nos lados longos
      const long = e.h >= e.w;
      for (const s of [-1, 1]) {
        m = m.add(long
          ? box(w, s * (e.w / 2 - 1.27) - 1.27, s * (e.w / 2 - 1.27) + 1.27, -e.h / 2 + 1, e.h / 2 - 1, -e.below, 0.01)
          : box(w, -e.w / 2 + 1, e.w / 2 - 1, s * (e.h / 2 - 1.27) - 1.27, s * (e.h / 2 - 1.27) + 1.27, -e.below, 0.01));
      }
    }
    for (const c of comp.conns) m = m.add(connBox(w, c, comp, 0));
    comp.holes.forEach((h, i) => features.push({ name: `Furo ${i + 1}`, o: h.p, d: [0, 0, 1] }));
    rows.push(['Placa', `${e.w} × ${e.h} × ${e.t}`], ['Altura acima / abaixo', `${e.up} / ${e.below}`],
      ['Furos', comp.holes.length ? `${comp.holes.length} × Ø ${comp.holes[0].d}` : 'nenhum'],
      ...comp.conns.map((c) => [c.name, c.side === 'top' ? 'no topo' : `lado ${c.side}`]));
  } else if (e.kind === 'fan') {
    component = { type: 'fan', key: p.part, ...e };
    m = cornerRect(w, e.s, e.s, 'round', e.r, settings).extrude(e.t)
      .subtract(cyl(w, e.s - 2, -1, e.t + 1, 0, 0, settings))
      .add(cyl(w, e.s * 0.38, 0, e.t, 0, 0, settings));
    const hs = e.spacing / 2;
    m = m.subtract(Manifold.union([[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]].map(([x, y]) => cyl(w, e.hole, -1, e.t + 1, x, y, settings))));
    features.push({ name: 'Eixo da ventoinha', o: [0, 0, 0], d: [0, 0, 1] });
    rows.push(['Ventoinha', `${e.s} × ${e.s} × ${e.t}`], ['Furação', `4 × Ø ${e.hole} a ${e.spacing} mm`]);
  } else {
    component = { type: 'panel', key: p.part, ...e };
    const sh = e.shape;
    const prof = sh.circle ? CrossSection.circle((sh.d - 0.3) / 2, segmentsFor(sh.d, settings)) : cornerRect(w, sh.w - 0.3, sh.h - 0.3, 'round', sh.r, settings);
    const flange = sh.circle ? CrossSection.circle(sh.d / 2 + 2, segmentsFor(sh.d + 4, settings)) : cornerRect(w, sh.w + 3, sh.h + 3, 'round', sh.r + 1.5, settings);
    m = prof.extrude(e.depth).translate([0, 0, -e.depth]).add(flange.extrude(1.5));
    features.push({ name: 'Eixo do recorte', o: [0, 0, 0], d: [0, 0, 1] });
    rows.push(['Recorte no painel', sh.circle ? `Ø ${sh.d}` : `${sh.w} × ${sh.h}`], ['Profundidade atrás do painel', e.depth]);
  }
  const warnings = [REF_NOTE];
  if (e.note) warnings.push(e.note);
  return { m, meta: { reference: true, component, features, engineering: { title: e.label, standard: 'Medidas típicas de módulo', rows } }, warnings };
}

// ---------- montagem: base, espaçadores, suporte, caixa, tampa, recorte ----------

// parafuso que passa no furo da placa
function screwFor(d) {
  if (d <= 1.8) return 'M1_6';
  if (d <= 2.2) return 'M2';
  if (d <= 2.8) return 'M2_5';
  if (d <= 3.7) return 'M3';
  return 'M4';
}

// espaçador com furo para o parafuso da placa
function standoff(w, p, settings, h, z0, z1, hc) {
  const size = screwFor(h.d);
  const row = metricRow(size);
  const mode = p.screw || 'tap';
  let holeD, od;
  if (mode === 'insert' && HEATSET[size]) {
    holeD = HEATSET[size][0];
    od = holeD + 2.4;
  } else if (mode === 'through') {
    holeD = row.cM + hc;
    od = Math.max(row.s + 2.4, holeD + 3);
  } else {
    holeD = row.tap + hc; // rosca formada pelo próprio parafuso no plástico
    od = holeD + 3.2;
  }
  od = Math.max(od, Number(p.standoffD) || 0);
  const [x, y] = h.p;
  let body = cyl(w, od, z0, z1, x, y, settings);
  if (mode === 'pin') {
    const pinD = Math.max(1.2, h.d - 0.35);
    body = body.add(cyl(w, pinD, z1 - 0.01, z1 + 2.2, x, y, settings));
    return { body, hole: null, size, od, holeD: 0, mode };
  }
  const hole = cyl(w, holeD, mode === 'insert' ? z1 - HEATSET[size][1] - 0.5 : z0 - 0.01 - (mode === 'through' ? 10 : 0), z1 + 1, x, y, settings);
  return { body, hole, size, od, holeD, mode };
}

function withShield(comp, shieldKey) {
  const sh = SHIELDS[shieldKey] || SHIELDS.none;
  if (sh === SHIELDS.none) return comp;
  return { ...comp, up: comp.up + sh.addHeight, conns: [...comp.conns, ...(sh.conns || [])], window: sh.window || comp.window, shield: sh };
}

function honeycomb(w, W, H, z0, z1, cell, accept = () => true) {
  const holes = [];
  const r = Math.max(1.2, cell / 2);
  const dx = 1.5 * r, dy = Math.sqrt(3) * r;
  for (let col = 0, x = -W / 2 + 2 * r; x <= W / 2 - 2 * r; col++, x += dx) {
    for (let y = -H / 2 + 2 * r + (col % 2) * dy / 2; y <= H / 2 - 2 * r; y += dy) {
      if (accept(x, y, r)) holes.push(w.Manifold.cylinder(z1 - z0, r * 0.78, r * 0.78, 6).translate([x, y, z0]));
    }
  }
  return holes.length ? w.Manifold.union(holes) : null;
}

function layout(p, comp) {
  const below = Math.max(0, comp.below || 0);
  const standoffH = Number(p.standoffH) > 0 ? Number(p.standoffH) : Math.max(5, below + 2);
  return { standoffH, below };
}

// cantoneiras que seguram uma placa sem furos pelas quinas
function cornerClips(w, comp, zBase, zPcb, gap) {
  const { w: W, h: H, t } = comp;
  const s = 5;
  let m = null;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    // bloco na quina: entra `s` sob a placa e sobra 1,6 mm de parede por fora
    const x = sx * (W / 2 + gap), y = sy * (H / 2 + gap);
    const xa = x - sx * s, xb = x + sx * 1.6, ya = y - sy * s, yb = y + sy * 1.6;
    const clip = box(w, Math.min(xa, xb), Math.max(xa, xb), Math.min(ya, yb), Math.max(ya, yb), zBase, zPcb + t + 1.5);
    m = m ? m.add(clip) : clip;
  }
  return m.subtract(box(w, -W / 2 - gap, W / 2 + gap, -H / 2 - gap, H / 2 + gap, zPcb, zPcb + t + 10));
}

export function buildPartMount(w, p, settings) {
  const { Manifold, CrossSection } = w;
  const e = partDef(p.part);
  const type = p.type || 'base';
  const hc = clearanceOf(p, settings, 'hole');
  const clr = clearanceOf(p, settings, 'slide');
  const rows = [];
  const warnings = [];

  if (type === 'cutout') {
    // ferramenta de recorte para ventoinha, peça de painel ou conectores de uma placa numa parede
    const T = Number(p.wallT) || 2;
    let cs;
    if (e.kind === 'fan') {
      const hs = e.spacing / 2;
      cs = CrossSection.union([CrossSection.circle((e.s - 2) / 2, segmentsFor(e.s, settings)),
        ...[[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]].map(([x, y]) => CrossSection.circle((e.hole + hc) / 2, segmentsFor(e.hole, settings)).translate([x, y]))]);
      rows.push(['Recorte da ventoinha', `Ø ${e.s - 2} + 4 × Ø ${(e.hole + hc).toFixed(2)}`]);
    } else if (e.kind === 'panel') {
      const sh = e.shape;
      cs = sh.circle ? CrossSection.circle((sh.d + hc) / 2, segmentsFor(sh.d, settings)) : cornerRect(w, sh.w + hc, sh.h + hc, 'round', sh.r, settings);
      rows.push(['Recorte', sh.circle ? `Ø ${(sh.d + hc).toFixed(2)}` : `${(sh.w + hc).toFixed(2)} × ${(sh.h + hc).toFixed(2)}`]);
    } else throw new Error('Recorte avulso só para ventoinhas e peças de painel. Para placas, use a Caixa: os recortes dos conectores saem nela.');
    return { m: cs.extrude(T + 2).translate([0, 0, -1]), meta: { tool: true, engineering: { title: 'Recorte · ' + e.label, rows } }, warnings: ['Ferramenta: atravessa uma parede de espessura dada, centrada na origem. Posicione e use "Subtrair".'] };
  }
  if (e.kind !== 'board') throw new Error('Este tipo de suporte é para placas. Para ventoinhas e peças de painel, use "Recorte".');

  const comp = withShield(partComponent(p.part), p.shield);
  const { standoffH, below } = layout(p, comp);
  const margin = Math.max(0, Number(p.margin) || 0);
  const r = Math.max(0, Number(p.corner) || 0);
  if (standoffH < below + 1) warnings.push(`Espaçadores (${standoffH} mm) mais baixos que os pinos embaixo da placa (${below} mm).`);
  const noHoles = !comp.holes.length;
  if (noHoles) rows.push(['Fixação', 'Placa sem furos: presa por cantoneiras nas quinas']);

  if (type === 'base' || type === 'standoffs' || type === 'holder') {
    const baseT = type === 'standoffs' ? 0 : Math.max(0.8, Number(p.baseT) || 2);
    const zPcb = baseT + standoffH;
    let m = null;
    const fix = p.fixHoles !== false && type !== 'standoffs';
    const fixRow = metricRow(p.fixSize || 'M3');
    const fixD = (fixRow ? fixRow.cM : 3.4) + hc;
    const mg = fix ? Math.max(margin, fixD + 3) : margin;
    if (baseT > 0) m = cornerRect(w, comp.w + 2 * mg, comp.h + 2 * mg, r > 0 ? 'round' : 'none', r, settings).extrude(baseT);
    if (!noHoles && type !== 'holder') {
      const so = comp.holes.map((h) => standoff(w, p, settings, h, baseT - (baseT ? 0.01 : 0), zPcb, hc));
      const bodies = Manifold.union(so.map((s) => s.body));
      m = m ? m.add(bodies) : bodies;
      const holes = so.map((s) => s.hole).filter(Boolean);
      if (holes.length) m = m.subtract(Manifold.union(holes));
      if (so[0].mode === 'through') {
        // porca por baixo
        const nr = metricRow(so[0].size);
        const hex = (nr.s + hc) / 2 / Math.cos(Math.PI / 6);
        m = m.subtract(Manifold.union(comp.holes.map((h) => Manifold.cylinder(nr.m + 0.3, hex, hex, 6).translate([h.p[0], h.p[1], -0.01]))));
      }
      rows.push(['Espaçadores', `${so.length} × Ø ${so[0].od.toFixed(1)} × ${standoffH} mm`], ['Fixação da placa', `${metricRow(so[0].size).label} · ${so[0].mode === 'insert' ? 'inserto térmico de latão' : so[0].mode === 'through' ? 'passante com porca hexagonal' : so[0].mode === 'pin' ? 'pinos de encaixe' : 'autoatarraxante no plástico'}`]);
    } else {
      const clips = cornerClips(w, comp, baseT - (baseT ? 0.01 : 0), zPcb, clr);
      m = m ? m.add(clips) : clips;
    }
    if (fix) {
      const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [sx * (comp.w / 2 + mg - fixD / 2 - 1.5), sy * (comp.h / 2 + mg - fixD / 2 - 1.5)]);
      m = m.subtract(Manifold.union(pts.map(([x, y]) => cyl(w, fixD, -1, baseT + 1, x, y, settings))));
      rows.push(['Fixação da base', `4 × ${fixRow.label}`]);
    }
    rows.unshift(['Base', `${(comp.w + 2 * mg).toFixed(1)} × ${(comp.h + 2 * mg).toFixed(1)} × ${baseT}`], ['Face de baixo da placa', `Z = ${zPcb.toFixed(2)}`]);
    return { m, meta: { pcbZ: zPcb, engineering: { title: `${TYPE_LABEL[type]} · ${e.label}`, rows }, features: comp.holes.map((h, i) => ({ name: `Furo ${i + 1}`, o: [h.p[0], h.p[1], zPcb], d: [0, 0, 1] })) }, warnings };
  }

  // ---------- caixa e tampa ----------
  const wall = Math.max(0.8, Number(p.wall) || 2);
  const floor = Math.max(0.8, Number(p.floor) || 2);
  const lidScrews = p.lidScrews !== false;
  const postD = 7;
  let gap = Math.max(0.3, Number(p.gap) || 1);
  if (lidScrews) gap = Math.max(gap, postD + 0.5); // colunas da tampa nos cantos internos
  const headroom = Math.max(0, Number(p.headroom) || 3);
  const IW = comp.w + 2 * gap, IH = comp.h + 2 * gap;
  const OW = IW + 2 * wall, OH = IH + 2 * wall;
  const zPcb = floor + standoffH;
  const Hin = standoffH + comp.t + comp.up + headroom;
  const top = floor + Hin;
  const ro = Math.max(r, wall + 0.5);
  const inner = (grow = 0) => cornerRect(w, IW + 2 * grow, IH + 2 * grow, 'round', Math.max(0.5, ro - wall + grow), settings);
  const posts = lidScrews ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [sx * (IW / 2 - postD / 2), sy * (IH / 2 - postD / 2)]) : [];
  const lidRow = metricRow('M3');
  const lidT = Math.max(1, Number(p.lidT) || 2);

  if (type === 'lid') {
    let m = cornerRect(w, OW, OH, 'round', ro, settings).extrude(lidT).translate([0, 0, top]);
    // aba interna que encaixa na caixa
    const lipH = 2.5, lipW = 1.6;
    let lip = inner(-clr).subtract(inner(-clr - lipW)).extrude(lipH + 0.01).translate([0, 0, top - lipH]);
    if (posts.length) lip = lip.subtract(Manifold.union(posts.map(([x, y]) => cyl(w, postD + 2 * clr, top - lipH - 1, top + 0.02, x, y, settings))));
    m = m.add(lip);
    if (posts.length) {
      // furo passante escareado para M3
      const d = lidRow.cM + hc;
      m = m.subtract(Manifold.union(posts.map(([x, y]) => cyl(w, d, top - 1, top + lidT + 1, x, y, settings))));
      m = m.subtract(Manifold.union(posts.map(([x, y]) => w.Manifold.cylinder(Math.min(lidT, (lidRow.dkCsk - d) / 2) + 0.01, d / 2, lidRow.dkCsk / 2 + hc / 2, segmentsFor(lidRow.dkCsk, settings)).translate([x, y, top + lidT - Math.min(lidT, (lidRow.dkCsk - d) / 2)]))));
    }
    if (comp.window) {
      const g = 0.5;
      m = m.subtract(box(w, comp.window.x0 - g, comp.window.x1 + g, comp.window.y0 - g, comp.window.y1 + g, top - lipH - 1, top + lidT + 1));
      rows.push(['Janela do display', `${(comp.window.x1 - comp.window.x0 + 2 * g).toFixed(1)} × ${(comp.window.y1 - comp.window.y0 + 2 * g).toFixed(1)}`]);
    }
    for (const c of comp.conns.filter((c) => c.side === 'top')) m = m.subtract(connBox(w, c, comp, zPcb, 1, 20));
    const cell = Math.max(3, Number(p.honeySize) || 7);
    const fan = Number(p.fanSize) || 40;
    const fanR = Math.max(5, fan / 2 - 2);
    const fanStyle = p.fanStyle || 'none';
    if (p.lidHoneycomb || fanStyle === 'roundHoneyAround') {
      const hc = honeycomb(w, OW - 2 * wall, OH - 2 * wall, top - 1, top + lidT + 1, cell,
        (x, y, rr) => fanStyle !== 'roundHoneyAround' || Math.hypot(x, y) > fanR + rr + 2);
      if (hc) m = m.subtract(hc);
      rows.push(['Tampa ventilada', 'honeycomb']);
    }
    if (fanStyle !== 'none') {
      if (fanStyle === 'round' || fanStyle === 'roundHoneyAround') m = m.subtract(cyl(w, fanR * 2, top - 1, top + lidT + 1, 0, 0, settings));
      if (fanStyle === 'honeyInside') {
        const hc = honeycomb(w, fan, fan, top - 1, top + lidT + 1, cell, (x, y, rr) => Math.hypot(x, y) + rr < fanR);
        if (hc) m = m.subtract(hc);
      }
      const spacing = { 30: 24, 40: 32, 60: 50, 80: 71.5 }[fan] || fan - 8;
      const hd = fan <= 30 ? 3.2 : fan <= 40 ? 3.4 : 4.3;
      const hs = spacing / 2;
      m = m.subtract(Manifold.union([[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]].map(([x, y]) => cyl(w, hd, top - 1, top + lidT + 1, x, y, settings))));
      rows.push(['Ventoinha', `${fan} mm · ${fanStyle === 'honeyInside' ? 'honeycomb interno' : fanStyle === 'roundHoneyAround' ? 'aberta com honeycomb ao redor' : 'abertura redonda'}`]);
    }
    if (comp.up + comp.t + zPcb > top) warnings.push('Os componentes passam da altura da caixa.');
    rows.unshift(['Tampa', `${OW.toFixed(1)} × ${OH.toFixed(1)} × ${lidT}`, ''], ['Encaixe', `aba de ${lipW} mm, folga ${clr} mm`]);
    return { m, meta: { engineering: { title: 'Tampa · ' + e.label, rows } }, warnings };
  }

  // caixa
  let m = cornerRect(w, OW, OH, 'round', ro, settings).extrude(top).subtract(inner().extrude(Hin + 1).translate([0, 0, floor]));
  if (!noHoles) {
    const so = comp.holes.map((h) => standoff(w, p, settings, h, floor - 0.01, zPcb, hc));
    m = m.add(Manifold.union(so.map((s) => s.body)));
    const holes = so.map((s) => s.hole).filter(Boolean);
    if (holes.length) m = m.subtract(Manifold.union(holes));
    rows.push(['Espaçadores', `${so.length} × ${standoffH} mm · ${metricRow(so[0].size).label}`]);
  } else m = m.add(cornerClips(w, comp, floor - 0.01, zPcb, clr));
  if (posts.length) {
    m = m.add(Manifold.union(posts.map(([x, y]) => cyl(w, postD, floor - 0.01, top, x, y, settings))));
    m = m.subtract(Manifold.union(posts.map(([x, y]) => cyl(w, lidRow.tap + hc, top - 10, top + 1, x, y, settings))));
    rows.push(['Colunas da tampa', `4 × ${lidRow.label} (autoatarraxante)`]);
  }
  if (p.floorHoneycomb) {
    const hc = honeycomb(w, IW - 4, IH - 4, -1, floor + 1, Math.max(3, Number(p.honeySize) || 7));
    if (hc) m = m.subtract(hc);
    rows.push(['Fundo ventilado', 'honeycomb']);
  }
  // recortes dos conectores nas paredes
  if (p.connCut !== false) {
    const g = Math.max(0, Number(p.connClear) || 1);
    for (const c of comp.conns.filter((c) => c.side !== 'top')) m = m.subtract(connBox(w, c, comp, zPcb, g, gap + wall + 5));
    const n = comp.conns.filter((c) => c.side !== 'top').length;
    if (n) rows.push(['Recortes de conectores', `${n} (folga ${g} mm)`]);
  }
  // passagem de cabos
  if (p.cableSide && p.cableSide !== 'none') {
    const d = Math.max(2, Number(p.cableD) || 6);
    const zc = floor + Math.max(d / 2 + 1, Hin * 0.5);
    const axis = p.cableSide.endsWith('x') ? 'x' : 'y';
    const sgn = p.cableSide.startsWith('-') ? -1 : 1;
    // cilindro atravessando a parede, de dentro para fora
    let c = w.Manifold.cylinder(wall + 4, d / 2, d / 2, segmentsFor(d, settings));
    c = axis === 'x'
      ? c.rotate([0, 90, 0]).translate([sgn > 0 ? OW / 2 - wall - 2 : -OW / 2 - 2, 0, zc])
      : c.rotate([-90, 0, 0]).translate([0, sgn > 0 ? OH / 2 - wall - 2 : -OH / 2 - 2, zc]);
    m = m.subtract(c);
    rows.push(['Passagem de cabos', `Ø ${d} no lado ${p.cableSide}`]);
  }
  // ventilação: rasgos nas duas paredes maiores
  if (p.vents) {
    const alongX = OW >= OH;
    const len = alongX ? OW : OH;
    const n = Math.max(2, Math.floor((len - 2 * (ro + 6)) / 5));
    const vh = Math.max(4, Hin * 0.45);
    const z0 = floor + (Hin - vh) / 2;
    const slots = [];
    for (let i = 0; i < n; i++) {
      const u = -((n - 1) * 5) / 2 + i * 5;
      for (const s of [-1, 1]) {
        // faixa que atravessa só a parede daquele lado
        const a0 = s > 0 ? (alongX ? OH : OW) / 2 - wall - 1 : -(alongX ? OH : OW) / 2 - 1;
        const a1 = a0 + wall + 2;
        slots.push(alongX ? box(w, u - 1, u + 1, a0, a1, z0, z0 + vh) : box(w, a0, a1, u - 1, u + 1, z0, z0 + vh));
      }
    }
    m = m.subtract(Manifold.union(slots));
    rows.push(['Ventilação', `${2 * n} rasgos de 2 mm`]);
  }
  if (lidScrews && Number(p.gap) < postD + 0.5) rows.push(['Folga interna', `${gap} mm (aumentada para caber as colunas da tampa)`]);
  if (comp.shield) rows.push(['Shield', `${comp.shield.label} (+${comp.shield.addHeight} mm)`]);
  rows.unshift(['Caixa (externo)', `${OW.toFixed(1)} × ${OH.toFixed(1)} × ${top.toFixed(1)}`], ['Interno', `${IW.toFixed(1)} × ${IH.toFixed(1)} × ${Hin.toFixed(1)}`], ['Face de baixo da placa', `Z = ${zPcb.toFixed(2)}`]);
  return { m, meta: { pcbZ: zPcb, engineering: { title: 'Caixa · ' + e.label, rows }, features: comp.holes.map((h, i) => ({ name: `Furo ${i + 1}`, o: [h.p[0], h.p[1], zPcb], d: [0, 0, 1] })) }, warnings };
}

export const TYPE_LABEL = { base: 'Base perfurada', standoffs: 'Espaçadores', holder: 'Suporte com cantoneiras', enclosure: 'Caixa', lid: 'Tampa', cutout: 'Recorte (ferramenta)' };

// posição Z da face de baixo da placa numa montagem (para alinhar a placa de referência)
export function mountPcbZ(p) {
  const comp = partComponent(p.part);
  const { standoffH } = layout(p, comp);
  if (p.type === 'standoffs') return standoffH;
  if (p.type === 'enclosure' || p.type === 'lid') return Math.max(0.8, Number(p.floor) || 2) + standoffH;
  return Math.max(0.8, Number(p.baseT) || 2) + standoffH;
}
