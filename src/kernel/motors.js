import { clearanceOf, segmentsFor } from './util.js';
import { CLEARANCE_FIT, metricRow } from '../shared/standards/metric.js';
import { MOTORS } from '../shared/standards/motors.js';
import { edgedBox } from './shapes.js';

// Motor como componente de referência: corpo 3D + dados de montagem em coordenadas locais.
// meta.component descreve a montagem (face, furos, eixo, contorno, corpo) e é o que suportes,
// furações e vínculos usam; a malha é só para visualizar e checar colisão. Não é exportado por padrão.
const REF_NOTE = 'Componente de referência: não entra no STL/3MF. Confira as medidas do seu motor (variam por fabricante).';
const tl = (t) => (t ? t.replace('_', '.') : '');

export function motorDef(model, variant) {
  const def = MOTORS[model] || MOTORS.nema17;
  return { def, model: MOTORS[model] ? model : 'nema17', variant: def.variants[variant] ? variant : def.defaultVariant };
}

export function buildMotor(w, p, settings) {
  const { def, model, variant } = motorDef(p.model, p.variant);
  const build = { nema, byj: byj48, dc, servo }[def.kind];
  const r = build(w, def, variant, settings);
  r.meta.reference = true;
  r.meta.component.type = 'motor';
  r.meta.component.model = model;
  r.meta.component.variant = variant;
  r.meta.features = motorFeatures(r.meta.component);
  r.warnings = [REF_NOTE, ...(r.warnings || [])];
  return r;
}

function shaftWithFlat(w, d, L, flat, flatL, settings, twoFlats = false) {
  const { Manifold } = w;
  let s = Manifold.cylinder(L, d / 2, d / 2, segmentsFor(d, settings));
  if (flat > 0 && flatL > 0) {
    // face em D (ou duas faces paralelas) no trecho final
    const cutX = d / 2 - flat;
    s = s.subtract(Manifold.cube([d, d + 2, flatL + 1]).translate([cutX, -d / 2 - 1, L - flatL]));
    if (twoFlats) s = s.subtract(Manifold.cube([d, d + 2, flatL + 1]).translate([-cutX - d, -d / 2 - 1, L - flatL]));
  }
  return s;
}

const holeCyls = (w, holes, z, depth, settings) =>
  w.Manifold.union(holes.map((h) => w.Manifold.cylinder(depth + 1, h.d / 2, h.d / 2, segmentsFor(h.d, settings)).translate([h.p[0], h.p[1], z - depth])));

function nema(w, def, variant, settings) {
  const { Manifold } = w;
  const L = def.variants[variant].L;
  const F = def.flange;
  const hs = def.holes.spacing / 2;
  const mountHoles = [[-hs, -hs], [hs, -hs], [hs, hs], [-hs, hs]].map(([x, y]) => ({ p: [x, y, L], d: def.holes.d, thread: def.holes.thread, depth: def.holes.depth }));
  let body = edgedBox(w, F, F, L, 'chamfer', def.corner, 'vertical', settings).m;
  body = body.subtract(holeCyls(w, mountHoles, L, def.holes.depth, settings));
  const pilot = Manifold.cylinder(def.pilot.h + 0.01, def.pilot.d / 2, def.pilot.d / 2, segmentsFor(def.pilot.d, settings)).translate([0, 0, L - 0.01]);
  const sh = def.shaft;
  const shaft = shaftWithFlat(w, sh.d, sh.L, sh.flat, sh.flatL, settings).translate([0, 0, L]);
  return {
    m: body.add(pilot).add(shaft),
    meta: {
      component: {
        face: { z: L, side: 'above' },
        mountHoles,
        pilot: { p: [0, 0, L], d: def.pilot.d, h: def.pilot.h },
        shaft: { origin: [0, 0, L], axis: [0, 0, 1], d: sh.d, L: sh.L, flat: sh.flat },
        envelope: { min: [-F / 2, -F / 2, 0], max: [F / 2, F / 2, L] },
        outline: { w: F, h: F, c: [0, 0], style: 'chamfer', size: def.corner },
        body: { shape: 'rect', w: F, h: F, style: 'chamfer', size: def.corner, z0: 0, z1: L },
      },
      engineering: {
        title: def.label, standard: 'Flange NEMA ICS 16 · corpo e eixo conforme modelo comum de mercado',
        rows: [
          ['Flange', `${F} × ${F}`], ['Comprimento do corpo', L], ['Furação', `4 × ${tl(def.holes.thread)} a ${def.holes.spacing} mm`],
          ['Profundidade da rosca', def.holes.depth], ['Ressalto frontal', `Ø ${def.pilot.d} × ${def.pilot.h}`],
          ['Eixo', `Ø ${sh.d} × ${sh.L} (face D ${sh.flat})`],
        ],
      },
    },
  };
}

function byj48(w, def, variant, settings) {
  const { Manifold, CrossSection } = w;
  const { d, h } = def.body;
  const e = def.ears;
  let body = Manifold.cylinder(h, d / 2, d / 2, segmentsFor(d, settings));
  // orelhas de fixação no topo
  const er = e.width / 2;
  const segs = segmentsFor(e.width, settings);
  const ears = CrossSection.hull([CrossSection.circle(er, segs).translate([-e.spacing / 2, 0]), CrossSection.circle(er, segs).translate([e.spacing / 2, 0])])
    .subtract(CrossSection.circle(e.hole / 2, segmentsFor(e.hole, settings)).translate([-e.spacing / 2, 0]))
    .subtract(CrossSection.circle(e.hole / 2, segmentsFor(e.hole, settings)).translate([e.spacing / 2, 0]));
  body = body.add(ears.extrude(e.t).translate([0, 0, h - e.t]));
  const b = def.wireBox;
  body = body.add(Manifold.cube([b.w, b.depth - d / 2 + 3, b.h]).translate([-b.w / 2, -b.depth, h - b.h]));
  const so = def.shaftOffset;
  const boss = Manifold.cylinder(def.boss.h + 0.01, def.boss.d / 2, def.boss.d / 2, segmentsFor(def.boss.d, settings)).translate([0, so, h - 0.01]);
  const sh = def.shaft;
  const shaft = shaftWithFlat(w, sh.d, sh.L, (sh.d - sh.flats) / 2, sh.flatL, settings, true).translate([0, so, h + def.boss.h]);
  return {
    m: body.add(boss).add(shaft),
    meta: {
      component: {
        face: { z: h, side: 'above' },
        mountHoles: [-1, 1].map((s) => ({ p: [(s * e.spacing) / 2, 0, h], d: e.hole })),
        pilot: { p: [0, so, h], d: def.boss.d, h: def.boss.h },
        shaft: { origin: [0, so, h + def.boss.h], axis: [0, 0, 1], d: sh.d, L: sh.L, flats: sh.flats },
        envelope: { min: [-e.spacing / 2 - er, -b.depth, 0], max: [e.spacing / 2 + er, d / 2, h] },
        outline: { w: e.spacing + e.width, h: d, c: [0, 0], style: 'round', size: er },
        body: { shape: 'circle', d, z0: 0, z1: h },
        keepOut: [
          { min: [-b.w / 2, -b.depth, h - b.h - 1], max: [b.w / 2, -d / 2 + 3, h - 0.01] }, // caixa dos fios
          { min: [-e.spacing / 2 - er, -er, h - e.t - 0.3], max: [e.spacing / 2 + er, er, h - 0.01] }, // orelhas
        ],
      },
      engineering: {
        title: def.label, standard: 'Motor de passo unipolar 28BYJ-48 · medidas típicas',
        rows: [
          ['Corpo', `Ø ${d} × ${h}`], ['Furação', `2 × Ø ${e.hole} a ${e.spacing} mm`], ['Eixo deslocado', so],
          ['Ressalto', `Ø ${def.boss.d} × ${def.boss.h}`], ['Eixo', `Ø ${sh.d} × ${sh.L} (faces a ${sh.flats} mm)`],
        ],
      },
    },
  };
}

// Motor DC de carcaça cilíndrica (com ou sem faces planas)
function dc(w, def, variant, settings) {
  const { Manifold, CrossSection } = w;
  const { d, flat, L } = def.body;
  let prof = CrossSection.circle(d / 2, segmentsFor(d, settings));
  if (flat > 0) prof = prof.intersect(CrossSection.square([d + 2, flat], true));
  const hs = def.holes.spacing / 2;
  const mountHoles = [-hs, hs].map((x) => ({ p: [x, 0, L], d: def.holes.d, thread: def.holes.thread, depth: def.holes.depth }));
  let body = prof.extrude(L).subtract(holeCyls(w, mountHoles, L, def.holes.depth, settings));
  body = body.add(Manifold.cylinder(def.rear.h + 0.01, def.rear.d / 2, def.rear.d / 2, segmentsFor(def.rear.d, settings)).translate([0, 0, -def.rear.h]));
  const boss = Manifold.cylinder(def.boss.h + 0.01, def.boss.d / 2, def.boss.d / 2, segmentsFor(def.boss.d, settings)).translate([0, 0, L - 0.01]);
  const sh = def.shaft;
  const shaft = shaftWithFlat(w, sh.d, sh.L, sh.flat || 0, sh.flatL || 0, settings).translate([0, 0, L]);
  const h = flat > 0 ? flat : d;
  return {
    m: body.add(boss).add(shaft),
    meta: {
      component: {
        face: { z: L, side: 'above' },
        mountHoles,
        pilot: { p: [0, 0, L], d: def.boss.d, h: def.boss.h },
        shaft: { origin: [0, 0, L], axis: [0, 0, 1], d: sh.d, L: sh.L },
        envelope: { min: [-d / 2, -h / 2, -def.rear.h], max: [d / 2, h / 2, L] },
        outline: flat > 0 ? { w: d, h: flat, c: [0, 0], style: 'round', size: Math.min(3, flat / 2) } : { w: d, h: d, c: [0, 0], style: 'round', size: d / 2 - 0.01 },
        body: { shape: 'circle', d, flat, z0: -def.rear.h, z1: L },
      },
      engineering: {
        title: def.label, standard: 'Motor DC com escovas · medidas típicas de catálogo',
        rows: [
          ['Carcaça', flat > 0 ? `Ø ${d} (faces a ${flat}) × ${L}` : `Ø ${d} × ${L}`], ['Furação', `2 × ${tl(def.holes.thread)} a ${def.holes.spacing} mm`],
          ['Ressalto frontal', `Ø ${def.boss.d} × ${def.boss.h}`], ['Eixo', `Ø ${sh.d} × ${sh.L}`],
        ],
      },
    },
  };
}

// Servo: corpo em pé, abas de fixação; a placa fica embaixo das abas e o corpo passa por um recorte
function servo(w, def, variant, settings) {
  const { Manifold } = w;
  const { w: bw, d: bd, h: bh } = def.body;
  const t = def.tabs;
  let body = Manifold.cube([bw, bd, bh]).translate([-bw / 2, -bd / 2, 0]);
  const mountHoles = t.holes.map(([x, y]) => ({ p: [x, y, t.z], d: t.hole, thread: t.thread }));
  const tabs = Manifold.cube([t.span, bd, t.t]).translate([-t.span / 2, -bd / 2, t.z])
    .subtract(Manifold.union(mountHoles.map((h) => Manifold.cylinder(t.t + 2, h.d / 2, h.d / 2, segmentsFor(h.d, settings)).translate([h.p[0], h.p[1], t.z - 1]))));
  body = body.add(tabs);
  const o = def.output;
  const top = Manifold.cylinder(def.top.h + 0.01, def.top.d / 2, def.top.d / 2, segmentsFor(def.top.d, settings)).translate([o.x, 0, bh - 0.01]);
  const z1 = bh + def.top.h;
  const spline = Manifold.cylinder(o.L + 0.01, o.d / 2, o.d / 2, 24).translate([o.x, 0, z1 - 0.01]);
  return {
    m: body.add(top).add(spline),
    meta: {
      component: {
        face: { z: t.z, side: 'below' },
        mountHoles,
        pilot: null,
        shaft: { origin: [o.x, 0, z1], axis: [0, 0, 1], d: o.d, L: o.L },
        envelope: { min: [-t.span / 2, -bd / 2, 0], max: [t.span / 2, bd / 2, z1] },
        outline: { w: t.span + 4, h: bd + 8, c: [0, 0], style: 'round', size: 2 },
        body: { shape: 'rect', w: bw, h: bd, style: 'none', size: 0, z0: 0, z1: t.z },
        bodyCut: { w: bw, h: bd, c: [0, 0] },
      },
      engineering: {
        title: def.label, standard: 'Servo de hobby · medidas típicas de catálogo',
        rows: [
          ['Corpo', `${bw} × ${bd} × ${bh}`], ['Abas', `${t.span} mm, altura ${t.z} mm`], ['Furação', `${t.holes.length} × Ø ${t.hole}`],
          ['Saída', `Ø ${o.d}, a ${o.x} mm do centro`],
        ],
      },
    },
    warnings: ['Servo: a placa fica embaixo das abas e o corpo passa por um recorte retangular.'],
  };
}

// ---------- furação e placa de montagem (para qualquer motor) ----------

// início em Z de uma chapa de espessura t encostada na face do motor
export const plateZ = (comp, t) => (comp.face.side === 'below' ? comp.face.z - t : comp.face.z);

// Desenho 2D da furação: furos dos parafusos (redondos ou oblongos) + cavidade central
// (círculo em volta do eixo; nos servos, recorte retangular do corpo)
export function cutoutSection(w, p, settings) {
  const { CrossSection } = w;
  const ref = buildMotor(w, { model: p.model, variant: p.variant }, settings);
  ref.m.delete?.();
  const comp = ref.meta.component;
  const hc = p.compensate === false ? 0 : clearanceOf(p, settings, 'hole');
  const slotL = p.slot && p.slot !== 'none' ? Math.max(0, Number(p.slotLength) || 0) : 0;
  const dir = p.slot === 'vertical' ? [0, 1] : [1, 0];
  const along = (x, y, cs) => {
    if (!slotL) return cs.translate([x, y]);
    return CrossSection.hull([cs.translate([x - (dir[0] * slotL) / 2, y - (dir[1] * slotL) / 2]), cs.translate([x + (dir[0] * slotL) / 2, y + (dir[1] * slotL) / 2])]);
  };
  const circle = (x, y, d) => along(x, y, CrossSection.circle(d / 2, segmentsFor(d, settings)));
  const parts = [];
  const rows = [];
  const warnings = [];
  if (p.holes !== false) {
    for (const mh of comp.mountHoles) {
      const row = mh.thread ? metricRow(mh.thread) : null;
      parts.push(circle(mh.p[0], mh.p[1], (row ? row[CLEARANCE_FIT[p.fit || 'medium']] : mh.d) + hc));
    }
    const mh = comp.mountHoles[0];
    const nominal = mh.thread ? metricRow(mh.thread)?.[CLEARANCE_FIT[p.fit || 'medium']] : mh.d;
    rows.push(['Furos de fixação', `${comp.mountHoles.length} × Ø ${nominal}${mh.thread ? ` (${tl(mh.thread)})` : ''}`, `Ø ${(nominal + hc).toFixed(2)}`]);
  }
  if (p.center !== false) {
    if (comp.bodyCut) {
      const c = clearanceOf(p, settings, 'slide');
      const bc = comp.bodyCut;
      parts.push(along(bc.c[0], bc.c[1], CrossSection.square([bc.w + 2 * c, bc.h + 2 * c], true)));
      rows.push(['Recorte do corpo', `${bc.w} × ${bc.h}`, `${(bc.w + 2 * c).toFixed(2)} × ${(bc.h + 2 * c).toFixed(2)}`]);
    } else {
      const [sx, sy] = comp.shaft.origin;
      const autoD = Math.max(comp.pilot?.d || 0, comp.shaft.d) + 1;
      let centerD = Number(p.centerD) > 0 ? Number(p.centerD) : autoD;
      if (centerD <= comp.shaft.d) {
        warnings.push(`A cavidade central (Ø ${centerD}) precisa ser maior que o eixo (Ø ${comp.shaft.d}): usando Ø ${comp.shaft.d + 1}.`);
        centerD = comp.shaft.d + 1;
      }
      parts.push(circle(sx, sy, centerD + hc));
      rows.push(['Cavidade central', centerD, centerD + hc], ['Ø do eixo', comp.shaft.d]);
    }
  }
  if (slotL) rows.push(['Oblongo de ajuste', `${slotL} mm na ${p.slot === 'vertical' ? 'vertical (Y)' : 'horizontal (X)'}`]);
  rows.push(['Espessura da chapa', Number(p.thickness)]);
  return { cs: parts.length ? CrossSection.union(parts) : null, comp, rows, warnings, title: ref.meta.engineering.title, ref };
}

export function buildMotorCutout(w, p, settings) {
  const { cs, comp, rows, warnings, title } = cutoutSection(w, p, settings);
  if (!cs) throw new Error('Ative os furos ou a cavidade central.');
  const t = Number(p.thickness);
  const m = cs.extrude(t + 2).translate([0, 0, plateZ(comp, t) - 1]);
  warnings.push('Ferramenta: começa na face do motor e atravessa a chapa. Use "Gerar furação" no motor para criá-la alinhada, depois "Subtrair".');
  return { m, meta: { tool: true, engineering: { title: 'Furação para ' + title, standard: 'Furo passante ISO 273', rows } }, warnings };
}

// Placa no contorno do motor (sem furos), usada também pelos suportes
export function plateBlank(w, p, settings, comp) {
  const o = comp.outline;
  const margin = Math.max(0, Number(p.margin) || 0);
  const W = o.w + 2 * margin + (Number(p.extraX) || 0), H = o.h + 2 * margin + (Number(p.extraY) || 0);
  const t = Number(p.thickness);
  const style = p.cornerStyle === 'auto' || !p.cornerStyle ? o.style : p.cornerStyle;
  const size = Number(p.cornerSize) > 0 ? Number(p.cornerSize) : o.size + (style === 'round' ? margin : margin * (2 - Math.SQRT2));
  const z0 = plateZ(comp, t);
  const m = edgedBox(w, W, H, t, style, size, p.edges || 'vertical', settings).m.translate([o.c[0], o.c[1], z0]);
  return { m, W, H, t, z0, style, size, c: o.c };
}

export function plateWarnings(p, comp, W, H, t) {
  const out = [];
  const o = comp.outline;
  const edgeGap = Math.min(...comp.mountHoles.map((h) => Math.min(W / 2 - Math.abs(h.p[0] - o.c[0]), H / 2 - Math.abs(h.p[1] - o.c[1]))));
  const slotHalf = p.slot && p.slot !== 'none' ? (Number(p.slotLength) || 0) / 2 : 0;
  if (p.holes !== false && edgeGap - slotHalf - 2 < 1) out.push('Os furos ficam a menos de 1 mm da borda da placa: aumente a margem.');
  if (t < 2) out.push('Placa fina (< 2 mm): pode flexionar com o torque do motor.');
  return out;
}

// Placa de montagem: continua o contorno do motor (mesmos cantos), encostada na face, já furada.
export function buildMotorPlate(w, p, settings) {
  const { cs, comp, rows, warnings, title } = cutoutSection(w, p, settings);
  const { m: blank, W, H, t, z0, style, size } = plateBlank(w, p, settings, comp);
  const m = cs ? blank.subtract(cs.extrude(t + 2).translate([0, 0, z0 - 1])) : blank;
  rows.unshift(['Placa', `${W.toFixed(1)} × ${H.toFixed(1)} × ${t}`], ['Cantos', style === 'round' ? `Arredondados R${size.toFixed(1)}` : style === 'chamfer' ? `Chanfro ${size.toFixed(1)}` : 'Vivos']);
  warnings.push(...plateWarnings(p, comp, W, H, t));
  return { m, meta: { engineering: { title: 'Placa para ' + title, standard: 'Contorno do motor + furo passante ISO 273', rows }, features: motorFeatures(comp) }, warnings };
}

// eixos úteis para vínculos (mesmas coordenadas do motor)
export function motorFeatures(comp) {
  return [
    { name: 'Eixo do motor', o: comp.shaft.origin, d: comp.shaft.axis },
    ...comp.mountHoles.map((h, i) => ({ name: `Furo ${i + 1}`, o: h.p, d: [0, 0, 1] })),
  ];
}
