import { DEG, ccw as ccwT, clamp, clearanceOf, segmentsFor } from './util.js';
import { centerBore } from './mechanisms.js';
import { GT2_LOOPS, beltLength, beltPitchD, beltProfile, centerForBelt, wormGeometry } from '../shared/standards/drives.js';
import { metricRow } from '../shared/standards/metric.js';
import { makeProfile } from './threads.js';
import { buildGear, gearProfile } from './gears.js';

const cyl = (w, d, z0, z1, settings) => w.Manifold.cylinder(z1 - z0, d / 2, d / 2, segmentsFor(d, settings)).translate([0, 0, z0]);
const axis = (name) => [{ name, o: [0, 0, 0], d: [0, 0, 1] }];

// Polia GT2: sulcos semicirculares (perfil aproximado), abas opcionais e cubo com parafuso de aperto
export function buildGT2Pulley(w, p, settings) {
  const { CrossSection, Manifold } = w;
  const profile = beltProfile(p);
  const requestedD = Number(p.pitchDiameter) || 0;
  const z = Math.max(8, p.sizeMode === 'diameter' && requestedD > 0 ? Math.round(Math.PI * requestedD / profile.pitch) : Math.round(Number(p.teeth)));
  const pd = beltPitchD(z, profile);
  const od = pd - 2 * profile.pld;
  const ro = od / 2;
  const depth = Number(p.toothDepth) > 0 && p.overrideTooth ? Number(p.toothDepth) : profile.toothDepth;
  const width = Number(p.toothWidth) > 0 && p.overrideTooth ? Number(p.toothWidth) : profile.toothWidth;
  let cs = CrossSection.circle(ro, clamp(z * 6, 48, 360));
  const grooves = [];
  for (let i = 0; i < z; i++) {
    const a = (2 * Math.PI * i) / z;
    const gc = ro - depth / 2;
    let groove;
    if ((p.toothShape || profile.shape) === 'triangle') {
      groove = new CrossSection([[[-width / 2, depth / 2], [width / 2, depth / 2], [0, -depth / 2]]], 'Positive');
    } else if ((p.toothShape || profile.shape) === 'trapezoid') {
      groove = new CrossSection([[[-width / 2, depth / 2], [width / 2, depth / 2], [width * 0.28, -depth / 2], [-width * 0.28, -depth / 2]]], 'Positive');
    } else {
      groove = CrossSection.circle(Math.max(depth, width / 2), 20).scale([width / (2 * Math.max(depth, width / 2)), depth / Math.max(depth, width / 2)]);
    }
    grooves.push(groove.rotate(a / DEG - 90).translate([gc * Math.cos(a), gc * Math.sin(a)]));
  }
  cs = cs.subtract(CrossSection.union(grooves));
  const bw = Number(p.beltWidth) || 6;
  const fl = p.flanges !== false ? 1 : 0;
  const toothH = bw + 1;
  let m = cs.extrude(toothH).translate([0, 0, fl]);
  if (fl) {
    const fd = od + 3;
    m = m.add(cyl(w, fd, 0, fl + 0.01, settings)).add(cyl(w, fd, fl + toothH - 0.01, fl + toothH + fl, settings));
  }
  const top = fl * 2 + toothH;
  const hubD = Number(p.hubD) || 0, hubH = Number(p.hubH) || 0;
  if (hubD > 0 && hubH > 0) m = m.add(cyl(w, hubD, top - 0.01, top + hubH, settings));
  const total = top + (hubD > 0 ? hubH : 0);
  const bore = Number(p.bore) + clearanceOf(p, settings, 'slide');
  let boreTool = cyl(w, bore, -1, total + 1, settings);
  if (p.shaftFit === 'd') {
    const cut = Manifold.cube([bore * 2, bore, total + 2]).translate([-bore, Number(p.flatDepth) || 0.5, -1]);
    boreTool = boreTool.intersect(cut);
  } else if (p.shaftFit === 'doubleFlat') {
    const across = Number(p.acrossFlats) || 3;
    boreTool = boreTool.intersect(Manifold.cube([bore * 2, across + clearanceOf(p, settings, 'slide'), total + 2]).translate([-bore, -(across + clearanceOf(p, settings, 'slide')) / 2, -1]));
  }
  m = m.subtract(boreTool);
  if (p.shaftFit === 'gearSocket' || p.shaftFit === 'servo25') {
    const socketTeeth = p.shaftFit === 'servo25' ? 25 : Math.max(6, Math.round(Number(p.socketTeeth) || 10));
    const socketD = p.shaftFit === 'servo25' ? Number(p.servoD) || 5.9 : Number(p.socketD) || 8;
    const socketModule = socketD / (socketTeeth + 2);
    const socketDepth = Math.min(total, Number(p.socketDepth) || 3);
    const gp = gearProfile(socketModule, socketTeeth, 20, { thin: -(Number(p.socketClearance) || 0.15) });
    const socket = new CrossSection([gp.pts], 'Positive').extrude(socketDepth + 0.1).translate([0, 0, total - socketDepth]);
    m = m.subtract(socket);
    if (p.shaftFit === 'servo25') m = m.subtract(cyl(w, Number(p.servoScrew) || 2, -1, total + 1, settings));
  }
  const warnings = [];
  if (hubD > 0 && hubH > 0 && p.setScrew !== false) {
    // furo radial M3 para parafuso de aperto, no meio do cubo
    const r3 = metricRow('M3');
    const hole = Manifold.cylinder(hubD / 2 + 1, r3.tap / 2, r3.tap / 2, 16).rotate([0, 90, 0]).translate([0, 0, top + hubH / 2]);
    m = m.subtract(hole);
    if (hubH < r3.tap + 2) warnings.push('Cubo baixo para o parafuso de aperto M3.');
  }
  if (z < 16) warnings.push('Polias GT2 com menos de 16 dentes desgastam a correia.');
  if (bore >= od - 2 * depth - 1.5) warnings.push('Furo grande demais para esta polia.');
  return {
    m,
    meta: {
      pitchRadius: pd / 2, features: axis('Eixo da polia'),
      engineering: { title: 'Polia sincronizadora', standard: `${profile.label} · perfil imprimível aproximado`, rows: [['Dentes', z], ['Passo', profile.pitch], ['Ø primitivo', pd], ['Ø externo', od], ['Perfil', p.toothShape || profile.shape], ['Correia', `${bw} mm`], ['Furo', Number(p.bore), bore]] },
    },
    warnings,
  };
}

// Correia GT2 fechada entre duas polias (visual / conferência de comprimento)
export function buildGT2Belt(w, p, settings) {
  const { CrossSection, Manifold } = w;
  const profile = beltProfile(p);
  const z1 = Math.round(Number(p.z1)), z2 = Math.round(Number(p.z2));
  const d1 = beltPitchD(z1, profile), d2 = beltPitchD(z2, profile);
  let C = Number(p.center);
  if (p.distanceMode === 'edges') C = (d1 + d2) / 2 + Number(p.edgeGap || 0);
  if (p.loop && p.loop !== 'free') C = centerForBelt(d1, d2, Number(p.loop));
  const L = beltLength(d1, d2, C);
  const segs = segmentsFor(Math.max(d1, d2) + 2, settings);
  const r1 = d1 / 2, r2 = d2 / 2;
  const ring = (off) => CrossSection.hull([CrossSection.circle(r1 + off, segs), CrossSection.circle(r2 + off, segs).translate([C, 0])]);
  const bw = Number(p.beltWidth) || 6;
  // Costas contínuas + dentes físicos no lado interno. O caminho é dividido em
  // reta superior, arco direito, reta inferior e arco esquerdo.
  let m = ring(profile.backT).subtract(ring(0)).extrude(bw);
  const approxL = 2 * C + Math.PI * (r1 + r2);
  const teeth = Math.max(8, Math.round(L / profile.pitch));
  const toothW = profile.toothWidth;
  const toothD = profile.toothDepth * 0.92;
  const toothSolids = [];
  const top = C, right = Math.PI * r2, bottom = C, left = Math.PI * r1;
  const pointAt = (s) => {
    s = ((s % approxL) + approxL) % approxL;
    if (s < top) {
      const t = s / Math.max(C, 1e-6);
      return { x: t * C, y: r1 + (r2 - r1) * t, nx: 0, ny: -1, a: 0 };
    }
    s -= top;
    if (s < right) {
      const a = Math.PI / 2 - s / r2;
      return { x: C + r2 * Math.cos(a), y: r2 * Math.sin(a), nx: -Math.cos(a), ny: -Math.sin(a), a: a - Math.PI / 2 };
    }
    s -= right;
    if (s < bottom) {
      const t = s / Math.max(C, 1e-6);
      return { x: C * (1 - t), y: -r2 + (r2 - r1) * t, nx: 0, ny: 1, a: Math.PI };
    }
    s -= bottom;
    const a = -Math.PI / 2 - s / r1;
    return { x: r1 * Math.cos(a), y: r1 * Math.sin(a), nx: -Math.cos(a), ny: -Math.sin(a), a: a - Math.PI / 2 };
  };
  for (let i = 0; i < teeth; i++) {
    const q = pointAt((i * approxL) / teeth);
    const cx = q.x + q.nx * toothD / 2, cy = q.y + q.ny * toothD / 2;
    let tooth;
    const shape = p.toothShape || profile.shape;
    if (shape === 'triangle') tooth = new CrossSection([[[-toothW / 2, toothD / 2], [toothW / 2, toothD / 2], [0, -toothD / 2]]], 'Positive').extrude(bw);
    else if (shape === 'trapezoid') tooth = new CrossSection([[[-toothW / 2, toothD / 2], [toothW / 2, toothD / 2], [toothW * 0.28, -toothD / 2], [-toothW * 0.28, -toothD / 2]]], 'Positive').extrude(bw);
    else tooth = Manifold.cylinder(bw, toothW / 2, toothW / 2, 16).scale([1, toothD / toothW * 2, 1]);
    toothSolids.push(tooth.rotate([0, 0, q.a / DEG]).translate([cx, cy, 0]));
  }
  if (toothSolids.length) m = m.add(Manifold.union(toothSolids));
  const warnings = [];
  const nearest = GT2_LOOPS.reduce((a, b) => (Math.abs(b - L) < Math.abs(a - L) ? b : a));
  if (p.loop === 'free') warnings.push(`Comprimento ${L.toFixed(1)} mm (${(L / 2).toFixed(1)} dentes). Correia fechada mais próxima: ${nearest} mm.`);
  return {
    m,
    meta: {
      engineering: { title: 'Correia sincronizadora', standard: `${profile.label} · dentes físicos exportáveis`, rows: [['Polias', `${z1} / ${z2} dentes`], ['Passo', profile.pitch], ['Perfil', p.toothShape || profile.shape], ['Distância entre centros', C], ['Vão entre primitivas', C - (d1 + d2) / 2], ['Comprimento', L], ['Dentes da correia', teeth], ['Relação', `${(z2 / z1).toFixed(3)} : 1`]] },
      beltCenter: C,
    },
    warnings,
  };
}

// Sem-fim: hélice de perfil trapezoidal (20°) com 1 ou mais entradas
export function buildWorm(w, p, settings) {
  const { CrossSection } = w;
  const m = Number(p.module), starts = Math.max(1, Math.round(Number(p.starts) || 1));
  const d = Math.max(4 * m, Number(p.diameter) || 10 * m);
  const L = Number(p.length);
  const { lead, gamma, axialPitch } = wormGeometry(m, starts, d);
  const c = clearanceOf(p, settings, 'slide');
  const R = d / 2 + m - c / 2;
  // o perfil repete `starts` vezes por volta; a torção completa uma volta a cada `lead`
  const prof = makeProfile({ R, P: axialPitch, depth: 2.25 * m, crest: 0.25, flankHalfAngleDeg: 20 });
  const N = clamp(Math.round(segmentsFor(d, settings) * 1.5), 64, 240);
  const pts = [];
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2;
    const r = prof((i / N) * starts);
    pts.push([r * Math.cos(th), r * Math.sin(th)]);
  }
  const twist = (360 * L) / lead * (p.hand === 'left' ? -1 : 1);
  let body = new CrossSection([pts], 'Positive').extrude(L, Math.max(8, Math.ceil(Math.abs(twist) / 8)), twist);
  const bore = Number(p.bore) + clearanceOf(p, settings, 'slide');
  if (Number(p.bore) > 0) body = body.subtract(cyl(w, bore, -1, L + 1, settings));
  const warnings = [];
  if (gamma < 5) warnings.push(`Ângulo de avanço ${gamma.toFixed(1)}°: tende a ser autotravante.`);
  if (d / 2 - 1.25 * m - bore / 2 < 1) warnings.push('Furo grande demais para o sem-fim.');
  return {
    m: body,
    meta: {
      threadAxes: [[0, 0, 1]], features: axis('Eixo do sem-fim'), worm: { module: m, starts, d, hand: p.hand || 'right', lead },
      engineering: { title: 'Sem-fim', standard: 'Módulo axial, perfil 20°', rows: [['Módulo', m], ['Entradas', starts], ['Ø primitivo', d], ['Passo axial', axialPitch], ['Avanço', lead], ['Ângulo de avanço', `${gamma.toFixed(2)}°`], ['Sentido', p.hand === 'left' ? 'Esquerda' : 'Direita']] },
    },
    warnings,
  };
}

// Coroa para sem-fim: engrenagem helicoidal com hélice igual ao ângulo de avanço (sem garganta)
export function buildWormWheel(w, p, settings) {
  const m = Number(p.module), starts = Math.max(1, Math.round(Number(p.starts) || 1));
  const dWorm = Math.max(4 * m, Number(p.wormD) || 10 * m);
  const { gamma } = wormGeometry(m, starts, dWorm);
  const helix = gamma * (p.hand === 'left' ? -1 : 1);
  const r = buildGear(w, { style: 'helical', module: m, teeth: p.teeth, pressureAngle: 20, helixAngle: helix, thickness: p.thickness, boreType: p.boreType || 'round', bore: p.bore, hubD: 0, hubH: 0, clearance: p.clearance }, settings);
  const a = (dWorm + m * p.teeth) / 2;
  r.meta.wormWheel = { module: m, starts, teeth: p.teeth, wormD: dWorm, hand: p.hand || 'right' };
  r.meta.features = axis('Eixo da coroa');
  r.meta.engineering = {
    title: 'Coroa', standard: 'Helicoidal com hélice = avanço do sem-fim (aproximação sem garganta)',
    rows: [['Dentes', p.teeth], ['Módulo', m], ['Ø primitivo', m * p.teeth], ['Hélice', `${helix.toFixed(2)}°`], ['Distância ao sem-fim', a], ['Relação', `${(p.teeth / starts).toFixed(2)} : 1`]],
  };
  r.warnings = [...(r.warnings || []).filter((x) => !x.includes('adelgaçamento')), 'Coroa sem garganta: contato em ponto, boa para cargas leves. Mantenha a distância ao sem-fim exata.'];
  return r;
}

// Guia linear em rabo de andorinha: trilho ou carro (com folga de deslize)
export function buildLinearGuide(w, p, settings) {
  const { CrossSection } = w;
  const W = Number(p.width), H = Number(p.height), L = Number(p.length);
  const ang = clamp(Number(p.angle) || 60, 45, 80) * DEG;
  const base = Math.max(1, Number(p.baseT) || 3);
  const dx = H / Math.tan(ang);
  const c = clearanceOf(p, settings, 'slide');
  // trapézio largo em cima (rabo de andorinha)
  const dove = (wTop, h) => new CrossSection([[[-wTop / 2 + h / Math.tan(ang), 0], [wTop / 2 - h / Math.tan(ang), 0], [wTop / 2, h], [-wTop / 2, h]]], 'Positive');
  if (p.part === 'carriage') {
    const cw = W + 2 * Math.max(3, Number(p.wall) || 4);
    const cl = Number(p.carriageL) || 30;
    const ch = H + base;
    // o carro é um bloco com a cavidade do trilho (+ folga) aberta embaixo
    const outer = CrossSection.square([cw, ch]).translate([-cw / 2, 0]);
    const cavity = dove(W + 2 * c, H + c).translate([0, -0.01]);
    const cs = outer.subtract(cavity);
    // extrusão ao longo de Y (o trilho corre em Y)
    const m = cs.extrude(cl).rotate([90, 0, 0]).translate([0, cl / 2, 0]);
    return { m, meta: { features: [{ name: 'Eixo de deslize', o: [0, 0, 0], d: [0, 1, 0] }], engineering: { title: 'Carro da guia', rows: [['Largura do trilho', W, W + 2 * c], ['Comprimento do carro', cl], ['Folga de deslize', c]] } }, warnings: ['Carro: imprima como está (abertura na mesa); os flancos do rabo de andorinha ficam dentro do limite de overhang.'] };
  }
  const rail = CrossSection.square([W + 2 * dx + 6, base]).translate([-(W + 2 * dx + 6) / 2, -base]).add(dove(W, H));
  const m = rail.extrude(L).rotate([90, 0, 0]).translate([0, L / 2, base]);
  return { m, meta: { features: [{ name: 'Eixo de deslize', o: [0, 0, base], d: [0, 1, 0] }], engineering: { title: 'Trilho da guia', rows: [['Largura (topo)', W], ['Altura', H], ['Ângulo', `${(ang / DEG).toFixed(0)}°`], ['Comprimento', L]] } }, warnings: [] };
}

// ---------- polia lisa e tambor de cabo ----------
// Cubo + furo central (redondo, D, sextavado) + parafuso de aperto, comum às polias lisas e ao tambor
function hubBore(w, m, p, settings, top, outerR, warnings) {
  const { Manifold } = w;
  const hubD = Number(p.hubD) || 0, hubH = Number(p.hubH) || 0;
  if (hubD > 0 && hubH > 0) m = m.add(cyl(w, hubD, top - 0.01, top + hubH, settings));
  const total = top + (hubD > 0 ? hubH : 0);
  const hole = centerBore(w, p, settings, clearanceOf(p, settings, 'slide'));
  m = m.subtract(hole.cut ? hole.cut(total) : cyl(w, Number(p.bore) + clearanceOf(p, settings, 'slide'), -1, total + 1, settings));
  if (hubD > 0 && hubH > 0 && p.setScrew !== false) {
    const r3 = metricRow('M3');
    m = m.subtract(Manifold.cylinder(hubD / 2 + 1, r3.tap / 2, r3.tap / 2, 16).rotate([0, 90, 0]).translate([0, 0, top + hubH / 2]));
    if (hubH < r3.tap + 2) warnings.push('Cubo baixo para o parafuso de aperto M3.');
  }
  if (hole.Rmax > outerR - 1.5) warnings.push('Furo grande demais para esta polia.');
  return { m, total, hole };
}

// Polia lisa: canal em V (correia trapezoidal), redondo (correia de PU / O-ring) ou plano abaulado (correia plana)
export function buildPulley(w, p, settings) {
  const { CrossSection } = w;
  const Rp = Number(p.pitchD) / 2, bw = Math.max(0.5, Number(p.beltW));
  const groove = p.groove || 'v';
  const W = Math.max(Number(p.width), groove === 'flat' ? bw + 4 : bw + 2);
  const warnings = [];
  let cs, Rout, rIn;
  if (groove === 'round') {
    const rg = bw / 2 + 0.15;
    Rout = Rp + bw * 0.3;
    rIn = Rp - rg;
    cs = CrossSection.square([Rout, W]).subtract(CrossSection.circle(rg, 32).translate([Rp, W / 2]))
      // boca chanfrada para a correia entrar sem cortar
      .subtract(new w.CrossSection([ccwT([[Rout - 0.6, W / 2 - rg], [Rout + 1, W / 2 - rg - 1.6], [Rout + 1, W / 2 + rg + 1.6], [Rout - 0.6, W / 2 + rg]])], 'Positive'));
  } else if (groove === 'v') {
    const half = (Number(p.grooveAngle) || 40) / 2 * DEG;
    const gd = bw * 0.85;
    Rout = Rp + gd * 0.35;
    const rb = Rout - gd;
    rIn = rb;
    const hwTop = bw / 2 + 1 * Math.tan(half), hwB = Math.max(0.3, bw / 2 - gd * Math.tan(half));
    cs = CrossSection.square([Rout, W]).subtract(new w.CrossSection([ccwT([[rb, W / 2 - hwB], [Rout + 1, W / 2 - hwTop], [Rout + 1, W / 2 + hwTop], [rb, W / 2 + hwB]])], 'Positive'));
    if (bw / 2 - gd * Math.tan(half) < 0.3) warnings.push('Canal em V muito fechado para esta correia.');
  } else {
    // plana abaulada (a correia centraliza sozinha) com abas opcionais
    const crown = Math.max(0, Number(p.crown) || 0.5), fl = p.flanges !== false ? 1.5 : 0;
    Rout = Rp + crown;
    rIn = Rp;
    const N = 16, Wb = W - 2 * fl, Rf = Rp + crown + 1.2;
    const crownPts = Array.from({ length: N + 1 }, (_, k) => [Rp + crown * Math.sin((Math.PI * k) / N), fl + (Wb * k) / N]);
    const pts = fl
      ? [[0, 0], [Rf, 0], [Rf, fl], ...crownPts, [Rf, W - fl], [Rf, W], [0, W]]
      : [[0, 0], ...crownPts, [0, W]];
    cs = new w.CrossSection([ccwT(pts)], 'Positive');
    if (fl) Rout = Rf;
  }
  let m = cs.revolve(Math.max(64, segmentsFor(2 * Rout, settings)));
  const hb = hubBore(w, m, p, settings, W, rIn, warnings);
  return {
    m: hb.m,
    meta: {
      pitchRadius: Rp, features: axis('Eixo da polia'),
      engineering: { title: 'Polia lisa', rows: [['Canal', { v: `V ${Number(p.grooveAngle) || 40}°`, round: 'Redondo', flat: 'Plano abaulado' }[groove]], ['Ø primitivo', 2 * Rp], ['Ø externo', +(2 * Rout).toFixed(2)], ['Correia', groove === 'round' ? `Ø ${bw}` : `${bw} mm`], ['Centro', hb.hole.label]] },
    },
    warnings,
  };
}

// Tambor de cabo (capstan): canal helicoidal onde o cabo dá várias voltas, com furos de amarração nas abas
export function buildCapstan(w, p, settings) {
  const { CrossSection, Manifold } = w;
  const cd = Math.max(0.3, Number(p.cordD)), Rp = Math.max(cd * 2, Number(p.drumD) / 2);
  const P = Number(p.pitch) > 0 ? Number(p.pitch) : cd + 0.4;
  const turns = Math.max(1, Number(p.turns));
  const rg = cd / 2 + 0.1, Rout = Rp + cd * 0.2;
  const Lg = turns * P + P; // meia volta de sobra em cada ponta
  const N = clamp(Math.round(segmentsFor(2 * Rout, settings) * 1.2), 72, 160);
  const prof = (u) => {
    const dz = (u - Math.floor(u) - 0.5) * P;
    return Math.abs(dz) < rg ? Math.min(Rout, Rp - Math.sqrt(rg * rg - dz * dz)) : Rout;
  };
  const pts = [];
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2;
    const r = prof(i / N);
    pts.push([r * Math.cos(th), r * Math.sin(th)]);
  }
  const sgn = p.hand === 'left' ? -1 : 1;
  const twist = 360 * (Lg / P) * sgn;
  const fl = p.flanges !== false ? 1.6 : 0;
  let m = new CrossSection([pts], 'Positive').extrude(Lg, Math.max(8, Math.ceil(Math.abs(twist) / 12)), twist).translate([0, 0, fl]);
  const warnings = [];
  if (fl) {
    const fd = 2 * (Rout + cd + 1);
    m = m.add(cyl(w, fd, 0, fl + 0.01, settings)).add(cyl(w, fd, fl + Lg - 0.01, 2 * fl + Lg, settings));
    // furos de amarração: onde o canal encontra cada aba
    const hd = cd + 0.5;
    const at = (deg, z0, z1) => cyl(w, hd, z0, z1, settings).translate([Rp * Math.cos(deg * DEG), Rp * Math.sin(deg * DEG), 0]);
    const endDeg = 180 + 360 * (Lg / P) * sgn;
    m = m.subtract(at(180, -1, fl + 0.5)).subtract(at(endDeg, fl + Lg - 0.5, 2 * fl + Lg + 1));
  }
  const top = 2 * fl + Lg;
  const hb = hubBore(w, m, p, settings, top, Rp - rg, warnings);
  if (P < cd + 0.2) warnings.push('Passo menor que o cabo: as voltas se sobrepõem.');
  if (Rp - rg - hb.hole.Rmax < 1.2) warnings.push('Parede fina entre o canal e o furo central.');
  return {
    m: hb.m,
    meta: {
      pitchRadius: Rp, features: axis('Eixo do tambor'),
      engineering: { title: 'Tambor de cabo (capstan)', rows: [['Ø no centro do cabo', 2 * Rp], ['Cabo', `Ø ${cd}`], ['Voltas', turns], ['Passo do canal', +P.toFixed(2)], ['Curso por volta', +(Math.PI * 2 * Rp).toFixed(2)], ['Cabo enrolado', +(turns * Math.PI * 2 * Rp).toFixed(1)], ['Centro', hb.hole.label]] },
    },
    warnings,
  };
}
