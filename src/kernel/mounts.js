import { clearanceOf, segmentsFor } from './util.js';
import { CLEARANCE_FIT, metricRow } from '../shared/standards/metric.js';
import { BEARINGS } from '../shared/standards/bearings.js';
import { buildMotor, cutoutSection, motorFeatures, plateBlank, plateWarnings } from './motors.js';
import { cornerRect } from './shapes.js';

// Suportes de motor gerados a partir da biblioteca. Tudo é desenhado nas coordenadas do motor
// (eixo em +Z, corpo do lado −Z da face), então o suporte nasce alinhado ao motor que o criou.
// Tipos: base plana · L · vertical (L elevado, com reforços) · ajustável (L com oblongos) · U ·
// alojamento (luva em volta do corpo) · adaptador entre motores · com redução por engrenagem.
const SCREW_LENGTHS = [3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 25, 30, 35, 40, 45, 50];

const box = (w, x0, x1, y0, y1, z0, z1) => w.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);

// furo passante ao longo de um eixo ('x' | 'y' | 'z'), opcionalmente oblongo na direção `slot`
function bore(w, axis, p0, len, d, settings, slot = null) {
  const { Manifold } = w;
  const one = (q) => {
    let c = Manifold.cylinder(len, d / 2, d / 2, segmentsFor(d, settings));
    if (axis === 'y') c = c.rotate([-90, 0, 0]);
    if (axis === 'x') c = c.rotate([0, 90, 0]);
    return c.translate(q);
  };
  if (!slot) return one(p0);
  const [v, L] = slot;
  return Manifold.hull([one(p0.map((x, i) => x - (v[i] * L) / 2)), one(p0.map((x, i) => x + (v[i] * L) / 2))]);
}

function fixHoleD(p, settings) {
  const row = metricRow(p.fixSize || 'M3');
  return (row ? row[CLEARANCE_FIT[p.fixFit || 'medium']] : 3.4) + clearanceOf(p, settings, 'hole');
}

// ---------- escoras internas e borda reforçada (comum aos suportes em L) ----------
// Zona proibida: corpo do motor (com folga) + cilindro do eixo/acoplador. Escoras e bordas são recortadas nela.
export function motorKeepout(w, p, comp, gap = 0.6) {
  const e = comp.envelope;
  let k = box(w, e.min[0] - gap, e.max[0] + gap, e.min[1] - gap, e.max[1] + gap, e.min[2] - gap, e.max[2] + gap);
  const sh = comp.shaft;
  if (sh) {
    const rr = Math.max(sh.d / 2 + 1, (Number(p.shaftClearD) || 22) / 2);
    const len = Math.max(sh.L || 0, Number(p.shaftClearL) || 30);
    k = k.add(w.Manifold.cylinder(len + 1, rr, rr, 48).translate([sh.origin[0], sh.origin[1], sh.origin[2] - 1]));
  }
  return k;
}

// Escoras triangulares (ou vazadas) no canto interno de um L.
// corner = [y, z] da quina interna; dirZ = sentido do pé em Z (±1); faceTop = y máximo da chapa vertical;
// footFree = comprimento livre do pé; xs = posições em X (borda esquerda de cada escora).
export function innerGussets(w, { corner, dirZ, faceTop, footFree, xs, t, angleDeg, size, shape, strutW }) {
  const [y0, zc] = corner;
  const th = (Math.max(15, Math.min(75, angleDeg)) * Math.PI) / 180;
  let a = Number(size) > 0 ? Number(size) : footFree; // perna ao longo do pé
  let b = a * Math.tan(th); // perna ao longo da chapa
  const bMax = faceTop - y0;
  if (b > bMax) { b = bMax; a = b / Math.tan(th); }
  if (a > footFree) { a = footFree; b = a * Math.tan(th); }
  if (!(a > 1 && b > 1)) return null;
  let pts2 = [[0, 0], [a, 0], [0, b]];
  if (shape === 'strut') {
    // barra diagonal de largura strutW apoiada nas duas chapas
    const sw = Math.max(1.2, Number(strutW) || 3);
    const su = Math.min(a * 0.9, sw / Math.sin(th)), sv = Math.min(b * 0.9, sw / Math.cos(th));
    pts2 = [[a, 0], [a - su, 0], [0, b - sv], [0, b]];
  }
  const out = [];
  for (const x of xs) {
    const pts = [];
    for (const xx of [x, x + t]) for (const [u, v] of pts2) pts.push([xx, y0 + v, zc + dirZ * u]);
    out.push(w.Manifold.hull(pts));
  }
  return { m: w.Manifold.union(out), a, b };
}

function reinforceL(w, p, settings, ctx, { yTop, front, x0, x1, fz0, fz1 }) {
  const { comp, t, z0 } = ctx;
  const mode = p.gussetMode || 'none';
  if (!(mode === 'inner' || mode === 'both') && !p.rim) return null;
  const keep = motorKeepout(w, p, comp);
  let add = null;
  if (mode === 'inner' || mode === 'both') {
    const n = Math.max(1, Math.min(6, Math.round(Number(p.innerCount) || 2)));
    const gt = Number(p.innerT) > 0 ? Number(p.innerT) : t;
    const xs = n === 1 ? [(x0 + x1) / 2 - gt / 2] : Array.from({ length: n }, (_, i) => x0 + ((x1 - gt - x0) * i) / (n - 1));
    const corner = [yTop, front ? z0 + t : z0];
    const footFree = front ? fz1 - (z0 + t) : z0 - fz0;
    const faceTop = ctx.c[1] + ctx.H / 2;
    const ang = Number(p.innerAngle) || 45;
    const g = innerGussets(w, { corner, dirZ: front ? 1 : -1, faceTop, footFree, xs, t: gt, angleDeg: ang, size: p.innerSize, shape: p.innerShape, strutW: p.strutW });
    if (g) {
      const raw = g.m.volume();
      const clipped = g.m.subtract(keep);
      const kept = raw > 0 ? clipped.volume() / raw : 0;
      ctx.rows.push(['Escoras internas', `${n} × ${ang}° · pernas ${g.a.toFixed(1)} / ${g.b.toFixed(1)} mm`], ['Escoras que sobram fora do motor', `${(kept * 100).toFixed(0)} %`]);
      if (kept < 0.3) ctx.warnings.push('Quase nada das escoras cabe sem tocar o motor/acoplador: use o pé para a frente, eleve o motor ou mude o ângulo.');
      else if (kept < 0.999) ctx.warnings.push(`Escoras recortadas onde tocariam o motor ou o acoplador (sobrou ${(kept * 100).toFixed(0)} %).`);
      add = clipped;
    } else ctx.warnings.push('Sem espaço para escoras internas neste L.');
  }
  if (p.rim) {
    // borda engrossada: moldura atrás da chapa vertical e nervuras nas bordas do pé
    const rw = Math.max(1, Number(p.rimW) || 3), rh = Math.max(0.6, Number(p.rimH) || 3);
    const { W, H, c } = ctx;
    const zb = z0 - rh;
    const frame = box(w, c[0] - W / 2, c[0] + W / 2, yTop - t, c[1] + H / 2, zb, z0 + 0.01)
      .subtract(box(w, c[0] - W / 2 + rw, c[0] + W / 2 - rw, yTop + rw, c[1] + H / 2 - rw, zb - 1, z0 + 1));
    const ribs = w.Manifold.union([x0, x1 - rw].map((x) => box(w, x, x + rw, yTop - 0.01, yTop + rh, fz0, fz1)));
    const rim = frame.add(ribs).subtract(keep);
    add = add ? add.add(rim) : rim;
    ctx.rows.push(['Borda reforçada', `${rw} × ${rh} mm`]);
  }
  return add;
}

// Pé em L: chapa no plano XZ, embaixo do motor (lado −Y), indo para o corpo (−Z) ou para a frente (+Z)
function lFoot(w, p, settings, ctx, { gussets: sideG, slotFoot }) {
  const { comp, W, t, z0 } = ctx;
  const env = comp.envelope;
  const raise = Math.max(0, Number(p.raise) || 0);
  const yTop = Math.min(ctx.c[1] - ctx.H / 2, env.min[1]) - raise; // topo do pé, livre do corpo
  const footL = Math.max(t + 4, Number(p.footL) || 20);
  const front = p.footSide === 'front';
  const fz0 = front ? z0 : z0 + t - footL, fz1 = front ? z0 + footL : z0 + t;
  const mode = p.gussetMode || 'none';
  const gussets = sideG || mode === 'sides' || mode === 'both';
  const g = gussets ? t : 0;
  const x0 = ctx.c[0] - W / 2 - g, x1 = ctx.c[0] + W / 2 + g;
  let m = box(w, x0, x1, yTop - t, yTop, fz0, fz1);
  // a chapa da face desce até o pé
  m = m.add(box(w, ctx.c[0] - W / 2, ctx.c[0] + W / 2, yTop - t, ctx.c[1], z0, z0 + t));
  if (gussets) {
    // reforços triangulares nas laterais, fora da largura do motor, ligando a face ao pé
    const gl = Math.min(footL - t, ctx.H + raise) * 0.7;
    const zA = front ? z0 + t - 0.01 : z0 + 0.01, dz = front ? gl : -gl;
    const yStrip = Math.min(yTop + gl, ctx.c[1] + ctx.H / 2);
    for (const xs of [x0, x1 - t]) {
      const pts = [];
      for (const x of [xs, xs + t]) pts.push([x, yTop - 0.01, zA], [x, yTop + gl, zA], [x, yTop - 0.01, zA + dz]);
      m = m.add(w.Manifold.hull(pts));
      m = m.add(box(w, xs, xs + t, yTop - t, yStrip, z0, z0 + t));
    }
  }
  const extra = reinforceL(w, p, settings, ctx, { yTop, front, x0, x1, fz0, fz1 });
  if (extra) m = m.add(extra);
  // furos de fixação do pé (verticais em Y), oblongos ao longo de Z se ajustável
  const hd = fixHoleD(p, settings);
  const zFree0 = front ? z0 + t : fz0, zFree1 = front ? fz1 : z0;
  const zc = (zFree0 + zFree1) / 2;
  const edge = Math.max(hd, 4);
  const slotLen = slotFoot ? Math.max(0, Math.min(Number(p.slotLength) || 6, zFree1 - zFree0 - hd - 2)) : 0;
  const holes = [x0 + edge, x1 - edge].map((x) => bore(w, 'y', [x, yTop - t - 1, zc], t + 2, hd, settings, slotLen ? [[0, 0, 1], slotLen] : null));
  if (zFree1 - zFree0 < hd + 2) ctx.warnings.push('Pé curto demais para os furos de fixação: aumente o comprimento do pé.');
  m = m.subtract(w.Manifold.union(holes));
  ctx.rows.push(['Pé', `${(x1 - x0).toFixed(1)} × ${footL} × ${t}`], ['Altura do eixo sobre a base', +(ctx.comp.shaft.origin[1] - (yTop - t)).toFixed(2)]);
  return m;
}

function cornerHoles(w, p, settings, ctx, inset) {
  const hd = fixHoleD(p, settings);
  const { W, H, c, t, z0 } = ctx;
  const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [c[0] + sx * (W / 2 - inset), c[1] + sy * (H / 2 - inset)]);
  return w.Manifold.union(pts.map(([x, y]) => bore(w, 'z', [x, y, z0 - 1], t + 2, hd, settings)));
}

export function buildMotorMount(w, p, settings) {
  const { Manifold, CrossSection } = w;
  const type = p.type || 'flat';
  const base = { ...p };
  if (type === 'flat') base.margin = Math.max(Number(p.margin) || 0, fixHoleD(p, settings) + 4);
  if (type === 'adjustable' && (!p.slot || p.slot === 'none')) base.slot = 'horizontal';
  const sec = cutoutSection(w, base, settings);
  const { comp, rows, warnings, title } = sec;
  let cs = sec.cs;
  const blank = plateBlank(w, base, settings, comp);
  const ctx = { comp, rows, warnings, W: blank.W, H: blank.H, t: blank.t, z0: blank.z0, c: blank.c };
  const t = blank.t, z0 = blank.z0;
  let m = blank.m;
  const extraFeatures = [];

  switch (type) {
    case 'flat': {
      const inset = fixHoleD(p, settings) / 2 + 2.5;
      m = m.subtract(cornerHoles(w, p, settings, ctx, inset));
      rows.push(['Fixação da base', `4 × ${(p.fixSize || 'M3').replace('_', '.')} nos cantos`]);
      if (comp.face.side === 'above') warnings.push('Base plana: o corpo do motor fica embaixo da placa. Apoie a placa sobre espaçadores ou sobre um vão.');
      break;
    }
    case 'L':
    case 'vertical':
    case 'adjustable':
      if (type === 'vertical' && !(Number(p.raise) > 0)) p = { ...p, raise: 15 };
      m = m.add(lFoot(w, p, settings, ctx, { gussets: type === 'vertical' || (!p.gussetMode && !!p.gussets), slotFoot: type === 'adjustable' }));
      break;
    case 'U': {
      // duas pernas ao longo do corpo (−Z) com abas para fora: o eixo fica para cima com o U apoiado nas abas
      const bodyL = comp.face.z - comp.envelope.min[2];
      const legL = Number(p.legL) > 0 ? Number(p.legL) : bodyL + 2;
      const fw = Math.max(fixHoleD(p, settings) + 5, Number(p.flangeW) || 10);
      const { W, H, c } = ctx;
      const xL = c[0] - W / 2, xR = c[0] + W / 2;
      const zEnd = z0 - legL;
      for (const [xa, xb, fa, fb] of [[xL - t, xL, xL - t - fw, xL - t], [xR, xR + t, xR + t, xR + t + fw]]) {
        m = m.add(box(w, xa, xb, c[1] - H / 2, c[1] + H / 2, zEnd, z0 + t));
        let flange = box(w, fa, fb, c[1] - H / 2, c[1] + H / 2, zEnd, zEnd + t);
        const hd = fixHoleD(p, settings);
        flange = flange.subtract(Manifold.union([-1, 1].map((s) => bore(w, 'z', [(fa + fb) / 2, c[1] + s * (H / 2 - hd), zEnd - 1], t + 2, hd, settings))));
        m = m.add(flange);
      }
      m = m.add(box(w, xL - t, xL, c[1] - H / 2, c[1] + H / 2, z0, z0 + t)).add(box(w, xR, xR + t, c[1] - H / 2, c[1] + H / 2, z0, z0 + t));
      rows.push(['Pernas do U', `${legL} mm`], ['Abas de fixação', `${fw} mm`]);
      if (legL < bodyL) warnings.push(`As pernas (${legL} mm) são mais curtas que o corpo do motor (${bodyL.toFixed(1)} mm): o motor encosta na mesa.`);
      break;
    }
    case 'housing': {
      // luva em volta do corpo, presa na placa da face, com pé embaixo
      const wall = Math.max(0.8, Number(p.wall) || 2);
      const clr = clearanceOf(p, settings, 'slide');
      const b = comp.body;
      const sleeveL = Number(p.sleeveL) > 0 ? Number(p.sleeveL) : Math.max(5, (comp.face.z - b.z0) * 0.8);
      const segs = segmentsFor((b.d || Math.max(b.w, b.h)) + 2 * wall, settings);
      const prof = (off) => (b.shape === 'circle'
        ? CrossSection.circle(b.d / 2 + off, segs)
        : cornerRect(w, b.w + 2 * off, b.h + 2 * off, b.style, b.style === 'chamfer' ? b.size + off * (2 - Math.SQRT2) : b.size + off, settings));
      const ring = prof(clr + wall).subtract(prof(clr));
      const zs0 = z0 - sleeveL;
      m = m.add(ring.extrude(sleeveL + 0.01).translate([0, 0, zs0]));
      const outerH = (b.shape === 'circle' ? b.d : b.h) + 2 * (clr + wall);
      const outerW = (b.shape === 'circle' ? b.d : b.w) + 2 * (clr + wall);
      const ctx2 = { ...ctx, H: Math.max(ctx.H, outerH), W: Math.max(ctx.W, outerW) };
      if (p.foot !== false) m = m.add(lFoot(w, { ...p, footSide: 'body', footL: Math.max(Number(p.footL) || 0, sleeveL + t) }, settings, ctx2, { gussets: false, slotFoot: false }));
      rows.push(['Luva', `parede ${wall} mm, comprimento ${sleeveL.toFixed(1)} mm, folga ${clr} mm`]);
      break;
    }
    case 'adapter': {
      // placa que recebe o motor A e se encaixa num suporte feito para o motor B (eixos alinhados)
      const secB = cutoutSection(w, { ...p, model: p.model2, variant: p.variant2, slot: 'none' }, settings);
      const compB = secB.comp;
      const dx = comp.shaft.origin[0] - compB.shaft.origin[0], dy = comp.shaft.origin[1] - compB.shaft.origin[1];
      const oB = compB.outline;
      const W = Math.max(ctx.W, oB.w + 2 * (Number(p.margin) || 0)), H = Math.max(ctx.H, oB.h + 2 * (Number(p.margin) || 0));
      m = cornerRect(w, W, H, blank.style, blank.size, settings).extrude(t).translate([0, 0, z0]);
      // furos de B: broca de rosca (os parafusos do suporte B rosqueiam na placa)
      const hc = clearanceOf(p, settings, 'hole');
      const rot = ((Number(p.angle2) || 0) * Math.PI) / 180;
      const [ox, oy] = comp.shaft.origin;
      const bHoles = compB.mountHoles.map((h) => {
        const row = h.thread ? metricRow(h.thread) : null;
        const x = h.p[0] + dx - ox, y = h.p[1] + dy - oy;
        return { x: ox + x * Math.cos(rot) - y * Math.sin(rot), y: oy + x * Math.sin(rot) + y * Math.cos(rot), d: (row ? row.tap : h.d * 0.85) + hc };
      });
      m = m.subtract(Manifold.union(bHoles.map((h) => bore(w, 'z', [h.x, h.y, z0 - 1], t + 2, h.d, settings))));
      if (secB.cs) {
        // cavidade central também para o ressalto de B
        const cB = Math.max(compB.pilot?.d || 0, compB.shaft.d) + 1 + hc;
        m = m.subtract(bore(w, 'z', [comp.shaft.origin[0], comp.shaft.origin[1], z0 - 1], t + 2, cB, settings));
      }
      // furos de A rebaixados do lado do suporte B, para as cabeças não ficarem entre as peças
      const aRow = comp.mountHoles[0].thread ? metricRow(comp.mountHoles[0].thread) : null;
      if (aRow && p.holes !== false) {
        const cb = aRow.dk + 1 + hc;
        const cbDepth = Math.min(t - 1, aRow.k + 0.3);
        if (comp.face.side === 'above') {
          m = m.subtract(Manifold.union(comp.mountHoles.map((h) => bore(w, 'z', [h.p[0], h.p[1], z0 + t - cbDepth], cbDepth + 1, cb, settings))));
          rows.push(['Rebaixo das cabeças de A', `Ø ${cb.toFixed(1)} × ${cbDepth.toFixed(1)}`]);
        }
      }
      // conflito entre furos
      const clash = comp.mountHoles.some((a) => bHoles.some((b) => Math.hypot(a.p[0] - b.x, a.p[1] - b.y) < (a.d + b.d) / 2 + 0.8));
      if (clash) warnings.push('Os furos dos dois motores se sobrepõem: mude o giro do padrão de B (45° costuma resolver).');
      ctx.W = W; ctx.H = H;
      rows.push(['Adapta para', secB.title], ['Furos de B (para rosquear)', `${bHoles.length} × Ø ${bHoles[0].d.toFixed(2)}, girados ${Number(p.angle2) || 0}°`]);
      break;
    }
    case 'gearbox': {
      // segundo eixo à distância entre centros do par de engrenagens
      const mod = Number(p.module) || 1, z1 = Math.round(Number(p.z1) || 12), z2 = Math.round(Number(p.z2) || 36);
      const a = (mod * (z1 + z2)) / 2;
      const ang = ((Number(p.angle) || 0) * Math.PI) / 180;
      const [sx, sy] = comp.shaft.origin;
      const ax = sx + a * Math.cos(ang), ay = sy + a * Math.sin(ang);
      const wall = 3;
      let seatD, seatH = 0;
      if (p.seat === 'bearing') {
        const bb = BEARINGS[p.bearing] || BEARINGS['608'];
        seatD = bb.D + clearanceOf(p, settings, 'press');
        seatH = bb.B;
        rows.push(['Rolamento', `${p.bearing || '608'} (Ø${bb.d} × Ø${bb.D} × ${bb.B})`]);
      } else {
        seatD = (Number(p.shaftD2) || 5) + clearanceOf(p, settings, 'slide');
        rows.push(['Eixo de saída', `Ø ${Number(p.shaftD2) || 5} (furo ${seatD.toFixed(2)})`]);
      }
      const rOut = Math.max((mod * z2) / 2 * 0.25, seatD / 2 + wall);
      const plate2d = CrossSection.hull([cornerRect(w, ctx.W, ctx.H, blank.style, blank.size, settings).translate(ctx.c), CrossSection.circle(rOut, segmentsFor(2 * rOut, settings)).translate([ax, ay])]);
      m = plate2d.extrude(t).translate([0, 0, z0]);
      // assento: se o rolamento é mais largo que a placa, cresce um ressalto para a frente (lado das engrenagens)
      const top = z0 + Math.max(t, seatH);
      if (seatH > t) m = m.add(Manifold.cylinder(seatH - t + 0.01, seatD / 2 + wall, seatD / 2 + wall, segmentsFor(seatD + 2 * wall, settings)).translate([ax, ay, z0 + t - 0.01]));
      if (p.seat === 'bearing') {
        const bb = BEARINGS[p.bearing] || BEARINGS['608'];
        const lip = Math.min(0.8, Math.max(0, top - z0 - bb.B));
        m = m.subtract(bore(w, 'z', [ax, ay, z0 + lip], top - z0 - lip + 1, seatD, settings)); // degrau atrás segura o rolamento
        m = m.subtract(bore(w, 'z', [ax, ay, z0 - 1], top - z0 + 2, bb.d + 2, settings));
        if (lip <= 0) rows.push(['Degrau do rolamento', 'sem espaço: aumente a espessura (o rolamento fica passante)']);
      } else m = m.subtract(bore(w, 'z', [ax, ay, z0 - 1], top - z0 + 2, seatD, settings));
      extraFeatures.push({ name: 'Eixo de saída (redução)', o: [ax, ay, z0 + t], d: [0, 0, 1] });
      rows.push(['Par de engrenagens', `m${mod} · ${z1}:${z2}`], ['Relação', `${(z2 / z1).toFixed(3)} : 1`], ['Distância entre centros', a]);
      if (z1 < 17) warnings.push(`Pinhão com ${z1} dentes: risco de adelgaçamento.`);
      break;
    }
    default:
      throw new Error(`Tipo de suporte desconhecido: ${type}`);
  }
  if (cs) m = m.subtract(cs.extrude(t + 2).translate([0, 0, z0 - 1]));
  const ko = clearanceOf(p, settings, 'slide');
  for (const k of comp.keepOut || []) m = m.subtract(box(w, k.min[0] - ko, k.max[0] + ko, k.min[1] - ko, k.max[1] + ko, k.min[2] - ko, k.max[2] + ko));
  warnings.push(...plateWarnings(base, comp, ctx.W, ctx.H, t));

  // parafuso recomendado para prender o motor na placa
  const th = comp.mountHoles[0].thread;
  const row = th ? metricRow(th) : null;
  if (row && comp.face.side === 'above') {
    const need = t + (comp.mountHoles[0].depth || 3) - 0.5;
    const L = [...SCREW_LENGTHS].reverse().find((x) => x <= need) || SCREW_LENGTHS[0];
    rows.push(['Parafuso do motor', `${row.label} × ${L} (Allen ISO 4762)`]);
  }
  // colisões: corpo do motor e cabeças dos parafusos × suporte
  const ref = buildMotor(w, { model: p.model, variant: p.variant }, settings);
  const hit = m.intersect(ref.m).volume();
  if (hit > 0.5) warnings.push(`Colisão: ${hit.toFixed(1)} mm³ do suporte invadem o corpo do motor. Aumente a elevação, a folga ou a margem.`);
  if (row && comp.face.side === 'above') {
    const heads = Manifold.union(comp.mountHoles.map((h) => Manifold.cylinder(row.k, row.dk / 2, row.dk / 2, segmentsFor(row.dk, settings)).translate([h.p[0], h.p[1], z0 + t + 0.05])));
    const hh = m.intersect(heads).volume();
    if (hh > 0.1) warnings.push(`Colisão: as cabeças dos parafusos (Ø ${row.dk}) batem no suporte.`);
  }
  rows.unshift(['Tipo', MOUNT_LABEL[type]], ['Placa da face', `${ctx.W.toFixed(1)} × ${ctx.H.toFixed(1)} × ${t}`]);
  return {
    m,
    meta: { engineering: { title: 'Suporte para ' + title, standard: 'Furação do motor + ISO 273', rows }, features: [...motorFeatures(comp), ...extraFeatures] },
    warnings,
  };
}

export const MOUNT_LABEL = {
  flat: 'Base plana', L: 'Suporte em L', vertical: 'Suporte vertical (L elevado com reforços)', adjustable: 'Ajustável (oblongos)',
  U: 'Suporte em U', housing: 'Alojamento (luva)', adapter: 'Adaptador entre motores', gearbox: 'Com redução por engrenagens',
};
