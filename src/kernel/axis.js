// Eixo linear paramétrico: carro (porca + guias + topo), suportes de ponta (motor / mancal) e acoplador.
// Referencial comum: o curso é ao longo de +X, o fuso fica em y = 0, z = altura do eixo; a base (mesa) é z = 0.
// A ponta do motor tem a face interna em x = 0 e o pé para fora (x < 0); a outra ponta é a mesma peça girada 180°.
import { DEG, ccw, clearanceOf, segmentsFor } from './util.js';
import { LEADSCREWS, LM_BEARINGS } from '../shared/standards/leadscrews.js';
import { BEARINGS } from '../shared/standards/bearings.js';
import { CLEARANCE_FIT, HEATSET, metricRow } from '../shared/standards/metric.js';
import { cutoutSection } from './motors.js';
import { innerGussets, motorKeepout } from './mounts.js';
import { threadedRod } from './threads.js';
import { extrusionDims } from './extrusion.js';

export { LM_BEARINGS };
const hexR = (s) => s / Math.sqrt(3);
const IDLER_BEARING = { 5: '625', 6: '626', 8: '608', 10: '6000', 12: '6001', 3: '623', 4: '684' };

export function screwOf(p) {
  return LEADSCREWS[p.screw] || LEADSCREWS.T8_8;
}

// Guias e suas posições no plano YZ
export function axisLayout(p) {
  const h = Number(p.axisH) || 30;
  const rodD = Number(p.rodD) || 8;
  const guide = p.guide || 'rod2';
  const g = [];
  if (guide === 'rod1') g.push({ type: 'rod', y: Number(p.rodOffset) || 30, z: h + (Number(p.rodDz) || 0), d: rodD });
  if (guide === 'rod2') {
    const s = Number(p.rodSpacing) || 60;
    g.push({ type: 'rod', y: -s / 2, z: h + (Number(p.rodDz) || 0), d: rodD }, { type: 'rod', y: s / 2, z: h + (Number(p.rodDz) || 0), d: rodD });
  }
  if (guide === 'vslot') {
    const D = extrusionDims({ size: p.profileSize || '2020' });
    g.push({ type: 'profile', y: Number(p.profileOffset) || 40, z: h, W: D.W, H: D.H, D });
  }
  if (guide === 'dovetail') g.push({ type: 'dovetail', y: Number(p.railOffset) || 0, W: Number(p.railW) || 12, H: Number(p.railH) || 5, angle: Number(p.railAngle) || 60, base: Number(p.railBase) || 3 });
  return { h, guide, guides: g, screw: screwOf(p), lead: screwOf(p).pitch * screwOf(p).starts };
}

// cilindro ao longo de X de x0 a x1
const xCyl = (w, x0, x1, y, z, d, settings, n) => w.Manifold.cylinder(x1 - x0, d / 2, d / 2, n || segmentsFor(d, settings)).rotate([0, 90, 0]).translate([x0, y, z]);
const zCyl = (w, z0, z1, x, y, d, settings) => w.Manifold.cylinder(z1 - z0, d / 2, d / 2, segmentsFor(d, settings)).translate([x, y, z0]);
const yCyl = (w, y0, y1, x, z, d, settings) => w.Manifold.cylinder(y1 - y0, d / 2, d / 2, segmentsFor(d, settings)).rotate([-90, 0, 0]).translate([x, y0, z]);
const box = (w, x0, x1, y0, y1, z0, z1) => w.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);
// seção (u = y, v = z) extrudada ao longo de X, de x0 a x1
const yzExtrude = (cs, x0, x1) => cs.extrude(x1 - x0).rotate([90, 0, 90]).translate([x0, 0, 0]);

function screwHoleD(size, mode, settings, p) {
  const row = metricRow(size || 'M3');
  const c = clearanceOf(p, settings, 'hole');
  if (mode === 'heatset') return (HEATSET[size]?.[0] || 4) + 0;
  if (mode === 'tap') return (row ? row.tap : 2.5) + c / 2;
  return (row ? row[CLEARANCE_FIT.medium] : 3.4) + c;
}

// ---------- carro ----------
export function buildAxisCarriage(w, p, settings) {
  const { Manifold, CrossSection } = w;
  const c = clearanceOf(p, settings, 'slide');
  const lay = axisLayout(p);
  const { h, screw } = lay;
  const L = Math.max(10, Number(p.length) || 40);
  const wall = Math.max(1.6, Number(p.wall) || 3);
  const warnings = [];
  const rows = [];
  const nutType = p.nut === 'auto' || !p.nut ? (screw.nut.type === 'flange' ? 'flange' : 'hex') : p.nut;
  const nutCount = Math.max(1, Math.min(2, Math.round(Number(p.nutCount) || 1)));
  const fl = screw.nut.type === 'flange' ? screw.nut : null;
  const hx = screw.nut.type === 'hex' ? screw.nut : { s: screw.d * 1.6, m: screw.d * 0.8 };
  // raio do material em volta do fuso
  let rScrew = screw.d / 2 + wall + 1;
  if (nutType === 'flange' && fl) rScrew = Math.max(fl.bodyD / 2 + wall, fl.holePCD / 2 + fl.holeD / 2 + 1.6);
  if (nutType === 'hex') rScrew = hexR(hx.s + c) + wall;
  const circles = [CrossSection.circle(rScrew, 48).translate([0, h])];
  const cuts = [];
  const adds = [];
  const x0 = -L / 2, x1 = L / 2;
  // ----- guias -----
  const bushing = p.bushing || 'lm';
  for (const g of lay.guides) {
    if (g.type === 'rod') {
      const lm = LM_BEARINGS[g.d];
      const useLm = bushing === 'lm' && lm;
      const rr = useLm ? lm[0] / 2 + wall : g.d / 2 + 0.3 + wall * 1.3;
      circles.push(CrossSection.circle(rr, 48).translate([g.y, g.z]));
      cuts.push(xCyl(w, x0 - 1, x1 + 1, g.y, g.z, g.d + (useLm ? 1 : 2 * c + 0.1), settings));
      if (useLm) {
        const [D, Lb] = lm;
        const dP = D + c / 2;
        if (L >= 2 * Lb + 4) cuts.push(xCyl(w, x0 - 1, x0 + Lb, g.y, g.z, dP, settings), xCyl(w, x1 - Lb, x1 + 1, g.y, g.z, dP, settings));
        else cuts.push(xCyl(w, -Math.min(Lb, L) / 2 - (Lb >= L ? 1 : 0), Math.min(Lb, L) / 2 + (Lb >= L ? 1 : 0), g.y, g.z, dP, settings));
        if (L < Lb) warnings.push(`Carro mais curto que o LM${g.d}UU (${Lb} mm).`);
        rows.push(['Guia', `barra Ø${g.d} · LM${g.d}UU${L >= 2 * Lb + 4 ? ' × 2' : ''}`]);
      } else rows.push(['Guia', `barra Ø${g.d} · bucha impressa`]);
    }
    if (g.type === 'dovetail') {
      // canal do trilho aberto embaixo; o carro desce até o flange do trilho
      const ang = Math.max(45, Math.min(80, g.angle)) * DEG;
      const Wt = g.W + 2 * c, Hh = g.H + c;
      const k = Hh / Math.tan(ang);
      const cw = g.W + 2 * Math.max(3, wall + 1);
      circles.push(CrossSection.square([cw, Math.max(1, h - g.base)]).translate([g.y - cw / 2, g.base + c]));
      const ch = new CrossSection([ccw([[g.y - Wt / 2 + k, g.base - 0.5], [g.y + Wt / 2 - k, g.base - 0.5], [g.y + Wt / 2, g.base + Hh], [g.y - Wt / 2, g.base + Hh]])], 'Positive');
      cuts.push(yzExtrude(ch, x0 - 1, x1 + 1));
      rows.push(['Guia', `rabo de andorinha ${g.W} × ${g.H}`]);
    }
  }
  if (lay.guide === 'none') {
    // patim: o carro desliza na mesa
    const sw = rScrew * 2 + 10;
    circles.push(CrossSection.square([sw, Math.max(1, h)]).translate([-sw / 2, 0.4]));
    rows.push(['Guia', 'patim deslizante (sem guia)']);
  }
  // ----- topo -----
  let sec = CrossSection.hull(circles);
  const bb = sec.bounds();
  const yMin = bb.min[0], yMax = bb.max[0];
  const topExtra = Math.max(0, Number(p.topExtra) || 0);
  const featTop = bb.max[1];
  const topT = p.top === 'none' ? 0 : Math.max(2, Number(p.topT) || 4);
  const zTop = featTop + topExtra + topT; // placa do topo acima do fuso e das guias
  if (zTop > featTop + 0.01) sec = CrossSection.hull([sec, CrossSection.square([yMax - yMin, zTop - featTop + 1]).translate([yMin, featTop - 1])]);
  // ----- V-slot: placa vertical com rodas nos canais de cima e de baixo do perfil -----
  let wheelPlate = null;
  const prof = lay.guides.find((g) => g.type === 'profile');
  if (prof) {
    const wOD = Number(p.wheelOD) || 24, wW = Number(p.wheelW) || 10.2, sp = Number(p.wheelSpacer) || 6, pt = Math.max(3, Number(p.plateT) || 5);
    const eng = 0.1075 * prof.D.M; // o V da roda entra no canal
    const zw = prof.H / 2 + wOD / 2 - eng;
    const yFace = prof.y - wW / 2 - sp; // face da placa do lado das rodas
    const zLo = prof.z - zw - 7, zHi = Math.max(prof.z + zw + 7, zTop);
    wheelPlate = box(w, x0, x1, yFace - pt, yFace, zLo, zHi);
    // ponte entre o bloco da porca e a placa
    adds.push(yzExtrude(CrossSection.hull([CrossSection.circle(rScrew, 48).translate([0, h]), CrossSection.square([pt, zHi - Math.min(zLo, h - rScrew)]).translate([yFace - pt, Math.min(zLo, h - rScrew)])]), x0, x1));
    const pitch = Math.max(wOD + 4, Number(p.wheelPitch) || L - 14);
    const ecc = p.eccentric !== false;
    for (const sx of [-1, 1]) {
      cuts.push(yCyl(w, yFace - pt - 1, yFace + 1, (sx * pitch) / 2, prof.z + zw, 5.3, settings));
      cuts.push(yCyl(w, yFace - pt - 1, yFace + 1, (sx * pitch) / 2, prof.z - zw, ecc ? 7.2 : 5.3, settings));
    }
    if (pitch > L) warnings.push('Distância entre rodas maior que o carro: aumente o comprimento.');
    if (yFace - pt < rScrew + 1) warnings.push('A placa das rodas encosta no bloco da porca: aumente o afastamento do perfil.');
    if (prof.z - zw - wOD / 2 < 0.5) warnings.push(`As rodas de baixo encostam na mesa: suba a altura do eixo para pelo menos ${(zw + wOD / 2 + 1).toFixed(1)} mm.`);
    rows.push(['Guia', `perfil ${p.profileSize || '2020'} · 4 rodas Ø${wOD}${ecc ? ' (2 com bucha excêntrica Ø7,2)' : ''}`], ['Entre eixos das rodas', `${pitch.toFixed(1)} × ${(2 * zw).toFixed(1)} mm`]);
  }
  let m = yzExtrude(sec, x0, x1);
  if (wheelPlate) m = m.add(wheelPlate);
  for (const a of adds) m = m.add(a);
  // ----- porca -----
  const lead = lay.lead;
  if (nutType === 'flange' && fl) {
    cuts.push(xCyl(w, x0 - 1, x1 + 1, 0, h, fl.bodyD + c, settings));
    const hd = screwHoleD(fl.holeD > 4 ? 'M4' : 'M3', p.nutScrew || 'tap', settings, p);
    const faces = nutCount === 2 ? [x0, x1] : [x1];
    for (const xf of faces) for (let i = 0; i < fl.holes; i++) {
      const a = (Math.PI / 4) + (2 * Math.PI * i) / fl.holes;
      const yy = (fl.holePCD / 2) * Math.cos(a), zz = h + (fl.holePCD / 2) * Math.sin(a);
      const depth = Math.min(10, L - 2);
      cuts.push(xf > 0 ? xCyl(w, xf - depth, xf + 1, yy, zz, hd, settings) : xCyl(w, xf - 1, xf + depth, yy, zz, hd, settings));
    }
    rows.push(['Porca', `flange ${screw.label.split(' ')[0]}${nutCount === 2 ? ' × 2 (uma em cada face, anti-folga)' : ''}`]);
  } else if (nutType === 'hex') {
    cuts.push(xCyl(w, x0 - 1, x1 + 1, 0, h, screw.d + 1, settings));
    const R = hexR(hx.s + c), dm = hx.m + 0.4;
    const hexX = (xa, xb) => w.Manifold.cylinder(xb - xa, R, R, 6).rotate([0, 0, 30]).rotate([0, 90, 0]).translate([xa, 0, h]);
    if (p.nutEntry === 'side') {
      // alojamento com rasgo até o topo: a porca entra por cima
      const xs = nutCount === 2 ? [x0 + L / 4, x1 - L / 4] : [0];
      for (const xc of xs) cuts.push(w.Manifold.hull([hexX(xc - dm / 2, xc + dm / 2), hexX(xc - dm / 2, xc + dm / 2).translate([0, 0, zTop + 1 - h])]));
    } else {
      cuts.push(hexX(x1 - dm, x1 + 1));
      if (nutCount === 2) cuts.push(hexX(x0 - 1, x0 + dm));
    }
    rows.push(['Porca', `sextavada ${hx.s.toFixed(2)} × ${hx.m.toFixed(2)}${nutCount === 2 ? ' × 2 (anti-folga)' : ''}${p.nutEntry === 'side' ? ' · entra por cima' : ''}`]);
  } else if (nutType === 'printed') {
    const thr = threadedRod(w, { D: screw.d, P: screw.pitch, trap: screw.profile !== 'iso', acme: screw.profile === 'acme', starts: screw.starts, length: L + 2, offset: clearanceOf(p, settings, 'thread'), internal: true, mode: p.threadMode || 'helical', settings });
    cuts.push(thr.rod.rotate([0, 90, 0]).translate([x0 - 1, 0, h]));
    rows.push(['Porca', `rosca impressa ${screw.label}`]);
  }
  rows.unshift(['Fuso', `${screw.label} · ${lead} mm/volta`], ['Altura do eixo', h], ['Comprimento do carro', L]);
  // ----- furos do topo (grade universal) -----
  const top = p.top || 'grid';
  if (top === 'grid' || top === 'corners') {
    const gs = p.gridSize || 'M3';
    const mode = p.gridHole || 'heatset';
    const hd = screwHoleD(gs, mode, settings, p);
    const depth = mode === 'heatset' ? (HEATSET[gs]?.[1] || 5) + 1 : Math.min(8, topT + 4);
    const pitch = Math.max(hd + 2, Number(p.gridPitch) || 10);
    const pts = [];
    const mx = 4 + hd / 2;
    if (top === 'corners') for (const xx of [x0 + mx, x1 - mx]) for (const yy of [yMin + mx, yMax - mx]) pts.push([xx, yy]);
    else {
      const nx = Math.floor((L - 2 * mx) / pitch), ny = Math.floor((yMax - yMin - 2 * mx) / pitch);
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) pts.push([-(nx * pitch) / 2 + i * pitch, (yMin + yMax) / 2 - (ny * pitch) / 2 + j * pitch]);
    }
    // sobre o fuso/porca e as guias o furo fica raso (só na placa do topo); entre eles vai na profundidade toda
    const obstacles = [[0, h, rScrew], ...lay.guides.filter((g) => g.type === 'rod').map((g) => [g.y, g.z, (LM_BEARINGS[g.d]?.[0] || g.d) / 2 + 1])];
    let n = 0;
    for (const [x, y] of pts) {
      let dz = depth;
      for (const [oy, oz, r] of obstacles) if (Math.abs(y - oy) < r + hd / 2 + 0.8) dz = Math.min(dz, zTop - (oz + r) - 0.8);
      if (dz < 3) continue;
      cuts.push(zCyl(w, zTop - dz, zTop + 1, x, y, hd, settings));
      n++;
    }
    const ok = { length: n };
    rows.push(['Topo', `${ok.length} furos ${gs.replace('_', '.')} ${{ heatset: 'p/ inserto', tap: 'p/ rosquear', through: 'passantes' }[mode]}${top === 'grid' ? ` a cada ${pitch} mm` : ''}`]);
  }
  if (cuts.length) m = m.subtract(Manifold.union(cuts));
  return {
    m,
    meta: {
      nut: { o: [0, 0, h], d: [1, 0, 0], lead, starts: screw.starts },
      features: [{ name: 'Eixo do fuso', o: [0, 0, h], d: [1, 0, 0] }, ...lay.guides.filter((g) => g.type === 'rod').map((g, i) => ({ name: `Guia ${i + 1}`, o: [0, g.y, g.z], d: [1, 0, 0] }))],
      engineering: { title: 'Carro do eixo linear', rows },
      orientationNote: 'Imprima com o topo para cima; os furos do fuso e das guias ficam na horizontal.',
    },
    warnings,
  };
}

// Ferramenta de passagem do carro (fuso + guias + canal), usada para "transformar uma peça em carro"
export function buildAxisClearance(w, p, settings) {
  const c = clearanceOf(p, settings, 'slide');
  const lay = axisLayout(p);
  const L = 2000;
  const parts = [xCyl(w, -L / 2, L / 2, 0, lay.h, Math.max(lay.screw.d + 2, (lay.screw.nut.bodyD || 0) + c), settings)];
  for (const g of lay.guides) {
    if (g.type === 'rod') parts.push(xCyl(w, -L / 2, L / 2, g.y, g.z, (LM_BEARINGS[g.d]?.[0] || g.d) + 1, settings));
    if (g.type === 'profile') parts.push(box(w, -L / 2, L / 2, g.y - g.W / 2 - 1, g.y + g.W / 2 + 1, g.z - g.H / 2 - 1, g.z + g.H / 2 + 1));
  }
  return { m: w.Manifold.union(parts), meta: { tool: true }, warnings: [] };
}

// ---------- suporte de ponta (motor ou mancal) ----------
export function buildAxisEnd(w, p, settings) {
  const { Manifold } = w;
  const lay = axisLayout(p);
  const { h, screw } = lay;
  const t = Math.max(2, Number(p.thickness) || 5);
  const wall = Math.max(1.6, Number(p.wall) || 3);
  const margin = Math.max(0, Number(p.margin) || 4);
  const footL = Math.max(t + 6, Number(p.footL) || 30);
  const warnings = [];
  const rows = [];
  const isMotor = (p.end || 'motor') === 'motor';
  // regiões a cobrir no plano YZ
  const regs = [];
  let comp = null, toWorld = null, motorCs = null;
  if (isMotor) {
    const sec = cutoutSection(w, { model: p.model || 'nema17', variant: p.variant, holes: true, center: true, centerD: 0, thickness: t, clearance: p.clearance }, settings);
    comp = sec.comp;
    motorCs = sec.cs;
    const S = comp.shaft.origin;
    // coordenadas do motor (eixo +Z) -> mundo (eixo +X), face do motor encostada na face externa da chapa
    toWorld = (m) => m.rotate([0, 90, 0]).translate([-t - S[2], -S[1], h + S[0]]);
    // (x, y, z) do motor -> (z, y, −x) no mundo: Y do motor vira Y, X do motor vira −Z
    const o = comp.outline;
    regs.push([o.c[1] - S[1] - o.h / 2, h + S[0] - o.c[0] - o.w / 2, o.h, o.w]);
    const lowest = h + S[0] - comp.envelope.max[0]; // ponto mais baixo do corpo do motor
    rows.push(['Motor', `${p.model || 'nema17'}`], ['Folga corpo do motor × pé', +(lowest - t).toFixed(2)]);
    if (lowest < t + 0.3) warnings.push(`O corpo do motor bate no pé (folga ${(lowest - t).toFixed(1)} mm): aumente a altura do eixo para pelo menos ${(h - lowest + t + 0.5).toFixed(1)} mm.`);
  }
  const bearKey = p.endBearing === 'auto' || !p.endBearing ? IDLER_BEARING[Math.round(screw.d)] : p.endBearing;
  const brg = !isMotor && bearKey !== 'none' ? BEARINGS[bearKey] : null;
  const rB = brg ? brg.D / 2 + wall : screw.d / 2 + wall + 1;
  if (!isMotor) regs.push([-rB, h - rB, 2 * rB, 2 * rB]);
  const rodBossL = Math.max(t, Number(p.rodBossL) || 12);
  for (const g of lay.guides) {
    if (g.type === 'rod') { const r = g.d / 2 + wall + 1; regs.push([g.y - r, g.z - r, 2 * r, 2 * r + (p.rodMount === 'clamp' ? 6 : 0)]); }
    if (g.type === 'profile') regs.push([g.y - g.W / 2, g.z - g.H / 2, g.W, g.H]);
  }
  const yMin = Math.min(...regs.map((r) => r[0])) - margin - (Number(p.sideExtra) || 0);
  const yMax = Math.max(...regs.map((r) => r[0] + r[2])) + margin + (Number(p.sideExtra) || 0);
  const zTop = Math.max(...regs.map((r) => r[1] + r[3])) + margin;
  // chapa (x de -t a 0) e pé para fora (x < 0)
  let m = box(w, -t, 0, yMin, yMax, 0, zTop).add(box(w, -footL, 0, yMin, yMax, 0, t));
  const cuts = [];
  const adds = [];
  if (isMotor) {
    cuts.push(toWorld(motorCs.extrude(t + 2).translate([0, 0, comp.shaft.origin[2] - 1])));
  } else {
    cuts.push(xCyl(w, -t - 1, 40, 0, h, screw.d + 1.5, settings));
    if (brg) {
      // ressalto do rolamento para dentro do eixo; o rolamento entra pela face interna
      const bossIn = Math.max(0, brg.B + 1.2 - t);
      if (bossIn > 0) adds.push(xCyl(w, -0.01, bossIn, 0, h, brg.D + 2 * wall, settings));
      const cH = clearanceOf(p, settings, 'hole') / 2;
      cuts.push(xCyl(w, bossIn - brg.B, bossIn + 1, 0, h, brg.D + cH, settings));
      rows.push(['Mancal', `${brg.label} (${brg.d}×${brg.D}×${brg.B})`]);
    } else rows.push(['Mancal', 'furo livre (ponta solta)']);
  }
  // fixação das guias
  for (const g of lay.guides) {
    if (g.type === 'rod') {
      const bd = g.d + 2 * wall + 2;
      adds.push(xCyl(w, -0.01, rodBossL - t, g.y, g.z, bd, settings));
      const press = p.rodMount !== 'clamp';
      cuts.push(xCyl(w, -t - 1, rodBossL - t + 1, g.y, g.z, g.d + (press ? clearanceOf(p, settings, 'press') : 0.15), settings));
      if (!press) {
        // abraçadeira: rasgo para cima e parafuso M3 atravessando
        const top = g.z + g.d / 2 + wall + 6;
        adds.push(box(w, -0.01, rodBossL - t, g.y - 5, g.y + 5, g.z, top));
        cuts.push(box(w, -t - 1, rodBossL - t + 1, g.y - 0.6, g.y + 0.6, g.z, top + 1));
        const sy = g.z + g.d / 2 + 3.2, xm = (rodBossL - t) / 2;
        cuts.push(yCyl(w, g.y - 6, g.y + 6, xm, sy, 3.4, settings));
        cuts.push(w.Manifold.cylinder(3, hexR(5.5 + 0.3), hexR(5.5 + 0.3), 6).rotate([-90, 0, 0]).translate([xm, g.y + 5 - 2.4, sy]));
      }
    }
    if (g.type === 'profile') {
      // parafusos M5 na ponta do perfil (furo central de cada célula)
      for (let i = 0; i < g.D.nx; i++) for (let j = 0; j < g.D.ny; j++) {
        const yy = g.y - g.W / 2 + g.D.M * (i + 0.5), zz = g.z - g.H / 2 + g.D.M * (j + 0.5);
        cuts.push(xCyl(w, -t - 1, 1, yy, zz, 5.4, settings), xCyl(w, -t - 1, -t + 3, yy, zz, 9.5, settings));
      }
      rows.push(['Perfil', `${p.profileSize || '2020'} parafusado na ponta (M5)`]);
    }
  }
  for (const a of adds) m = m.add(a);
  // escoras e borda: no canto entre a chapa e o pé, do lado de fora (onde fica o motor)
  const keep = isMotor ? toWorld(motorKeepout(w, { shaftClearD: 0, shaftClearL: 0 }, { ...comp, shaft: null })) : null;
  const n = Math.max(0, Math.min(6, Math.round(Number(p.gussetCount) ?? 2)));
  if (n > 0) {
    const gt = Number(p.gussetT) > 0 ? Number(p.gussetT) : t;
    const xs = n === 1 ? [(yMin + yMax) / 2 - gt / 2] : Array.from({ length: n }, (_, i) => yMin + ((yMax - gt - yMin) * i) / (n - 1));
    const g = innerGussets(w, { corner: [t, -t], dirZ: -1, faceTop: zTop, footFree: footL - t, xs, t: gt, angleDeg: Number(p.gussetAngle) || 45, size: p.gussetSize, shape: p.gussetShape, strutW: p.strutW });
    if (g) {
      let gm = g.m.rotate([90, 0, 90]);
      const raw = gm.volume();
      if (keep) gm = gm.subtract(keep);
      const kept = raw > 0 ? gm.volume() / raw : 1;
      m = m.add(gm);
      rows.push(['Escoras', `${n} × ${Number(p.gussetAngle) || 45}° · ${g.a.toFixed(1)} / ${g.b.toFixed(1)} mm`]);
      if (kept < 0.999) rows.push(['Escoras fora do motor', `${(kept * 100).toFixed(0)} %`]);
      if (kept < 0.3) warnings.push('As escoras quase não cabem sem tocar o motor: aumente "Largura extra nas laterais" para elas ficarem ao lado do motor.');
      else if (kept < 0.999) warnings.push(`Escoras recortadas onde tocariam o motor (sobrou ${(kept * 100).toFixed(0)} %).`);
    }
  }
  if (p.rim) {
    const rw = Math.max(1, Number(p.rimW) || 3), rh = Math.max(0.6, Number(p.rimH) || 3);
    let rim = box(w, -t - rh, -t + 0.01, yMin, yMax, 0, zTop).subtract(box(w, -t - rh - 1, -t + 1, yMin + rw, yMax - rw, t + rw, zTop - rw));
    rim = rim.add(box(w, -footL, -t + 0.01, yMin, yMin + rw, t - 0.01, t + rh)).add(box(w, -footL, -t + 0.01, yMax - rw, yMax, t - 0.01, t + rh));
    if (keep) rim = rim.subtract(keep);
    m = m.add(rim);
    rows.push(['Borda reforçada', `${rw} × ${rh} mm`]);
  }
  // furos de fixação do pé
  const fd = screwHoleD(p.fixSize || 'M4', 'through', settings, p);
  const xf = -(footL + t) / 2;
  for (const y of [yMin + Math.max(fd, 4) + 1, yMax - Math.max(fd, 4) - 1]) cuts.push(zCyl(w, -1, t + 1, xf, y, fd, settings));
  if (cuts.length) m = m.subtract(Manifold.union(cuts));
  rows.unshift(['Ponta', isMotor ? 'Motor' : 'Mancal'], ['Fuso', screw.label], ['Altura do eixo', h], ['Chapa / pé', `${t} mm · pé ${footL} mm`]);
  return {
    m,
    meta: { features: [{ name: 'Eixo do fuso', o: [0, 0, h], d: [1, 0, 0] }], engineering: { title: isMotor ? 'Suporte do motor (eixo linear)' : 'Mancal da ponta (eixo linear)', rows }, orientationNote: 'Imprima com o pé na mesa.' },
    warnings,
  };
}

// ---------- acoplador motor → fuso ----------
export function buildCoupler(w, p, settings) {
  const { Manifold, CrossSection } = w;
  const c = clearanceOf(p, settings, 'slide');
  const d1 = Number(p.d1) || 5;
  const d2 = LEADSCREWS[p.screw] ? LEADSCREWS[p.screw].d : Number(p.d2) || 8;
  const L = Math.max(10, Number(p.length) || 25), OD = Math.max(Math.max(d1, d2) + 6, Number(p.od) || 20);
  const half = L / 2;
  let m = Manifold.cylinder(L, OD / 2, OD / 2, segmentsFor(OD, settings));
  let b1 = Manifold.cylinder(half + 0.5, (d1 + c) / 2, (d1 + c) / 2, segmentsFor(d1, settings)).translate([0, 0, -0.5]);
  if (p.dFlat !== false) b1 = b1.intersect(Manifold.cube([d1 + 2, d1 + 2, half + 2], false).translate([-(d1 + 2) / 2, -(d1 + 2) / 2 + 0.5, -1]));
  const b2 = Manifold.cylinder(half + 0.5, (d2 + c) / 2, (d2 + c) / 2, segmentsFor(d2, settings)).translate([0, 0, half]);
  m = m.subtract(b1).subtract(b2);
  const rows = [['Motor → fuso', `Ø${d1} → Ø${d2}`], ['Ø × comprimento', `${OD} × ${L}`]];
  // parafusos de aperto M3 radiais com porca presa
  const tap = metricRow('M3').tap;
  for (const z of [half / 2, half + half / 2]) {
    m = m.subtract(Manifold.cylinder(OD / 2 + 1, tap / 2 + 0.25, tap / 2 + 0.25, 16).rotate([-90, 0, 0]).translate([0, 0, z]));
    const ny = Math.max(d1, d2) / 2 + 1.2;
    m = m.subtract(Manifold.hull([Manifold.cylinder(5.5 + 0.3, hexR(5.5 + 0.3), hexR(5.5 + 0.3), 6).rotate([0, 0, 30]), Manifold.cylinder(5.5 + 0.3, hexR(5.5 + 0.3), hexR(5.5 + 0.3), 6).rotate([0, 0, 30]).translate([0, 0, -(L)])]).rotate([-90, 0, 0]).translate([0, ny + 2.7, z + 0.01]).intersect(Manifold.cube([OD, 2.7, L + OD], false).translate([-OD / 2, ny, -1])));
  }
  if (p.style === 'flex') {
    // rasgo helicoidal no meio: absorve desalinhamento
    const turns = Number(p.flexTurns) || 2, fl = Math.min(L * 0.4, Number(p.flexL) || 8);
    const sector = new CrossSection([ccw([[0, 0], [OD, -0.6], [OD, 0.6]])], 'Positive').subtract(CrossSection.circle(Math.max(d1, d2) / 2 + 1.2, 32));
    m = m.subtract(sector.extrude(fl, Math.ceil(turns * 36), 360 * turns).translate([0, 0, half - fl / 2]));
    rows.push(['Flexível', `${turns} voltas em ${fl} mm`]);
  }
  return { m, meta: { features: [{ name: 'Eixo do acoplador', o: [0, 0, 0], d: [0, 0, 1] }], engineering: { title: 'Acoplador', rows }, orientationNote: 'Imprima em pé.' }, warnings: [] };
}
