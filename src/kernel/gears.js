import { DEG, ccw, circlePoly, clearanceOf, segmentsFor } from './util.js';

const inv = (a) => Math.tan(a) - a;

// Perfil 2D evolvente de uma engrenagem externa (contorno CCW).
// thin: redução da espessura do dente medida no círculo primitivo (mm), para criar backlash.
export function gearProfile(m, z, paDeg, { addendum = 1, dedendum = 1.25, flankSteps = 10, thin = 0 } = {}) {
  const pa = paDeg * DEG;
  const rp = (m * z) / 2;
  const rb = rp * Math.cos(pa);
  const ra = rp + addendum * m;
  const rf = Math.max(0.1, rp - dedendum * m);
  const half = Math.PI / (2 * z) + inv(pa) - thin / (2 * rp);
  const phi = (r) => {
    if (r <= rb) return half;
    return half - inv(Math.acos(rb / r));
  };
  const rStart = Math.max(rb, rf);
  const pts = [];
  const pol = (r, a) => pts.push([r * Math.cos(a), r * Math.sin(a)]);
  for (let i = 0; i < z; i++) {
    const c = (2 * Math.PI * i) / z;
    // flanco esquerdo (ângulo menor), subindo
    if (rf < rb) pol(rf, c - phi(rb));
    for (let k = 0; k <= flankSteps; k++) {
      const r = rStart + ((ra - rStart) * k) / flankSteps;
      const p = Math.max(0, phi(r));
      pol(r, c - p);
    }
    // ponta
    const pt = Math.max(0, phi(ra));
    for (let k = 1; k < 4; k++) pol(ra, c - pt + (2 * pt * k) / 4);
    // flanco direito, descendo
    for (let k = flankSteps; k >= 0; k--) {
      const r = rStart + ((ra - rStart) * k) / flankSteps;
      const p = Math.max(0, phi(r));
      pol(r, c + p);
    }
    if (rf < rb) pol(rf, c + phi(rb));
    // arco do pé até o próximo dente
    const a0 = c + phi(rStart);
    const a1 = c + (2 * Math.PI) / z - phi(rStart);
    const steps = 4;
    for (let k = 1; k < steps; k++) pol(rf, a0 + ((a1 - a0) * k) / steps);
  }
  return { pts: ccw(pts), rp, ra, rf, rb };
}

function boreSection(w, type, d, clearance, settings) {
  const { CrossSection } = w;
  if (type === 'none') return null;
  const r = d / 2 + clearance / 2;
  const n = segmentsFor(d, settings);
  let c = CrossSection.circle(r, n);
  if (type === 'd') {
    const flat = r * 0.8;
    c = c.intersect(CrossSection.square([flat + r, 2 * r + 2]).translate([-r - 1, -r - 1]));
  } else if (type === 'doubleFlat') {
    const across = Math.max(0.5, d * 0.6) + clearance;
    c = c.intersect(CrossSection.square([2 * r + 2, across]).translate([-r - 1, -across / 2]));
  } else if (type === 'key') {
    const kw = Math.max(1, d / 4);
    c = c.add(CrossSection.square([kw + clearance, d / 8 + r]).translate([-(kw + clearance) / 2, 0]));
  } else if (type === 'hex') {
    // `d` é a medida entre faces; o raio circunscrito é d / sqrt(3).
    c = CrossSection.circle((d + clearance) / Math.sqrt(3), 6).rotate(30);
  }
  return c;
}

export function buildGear(w, p, settings) {
  const { CrossSection, Manifold } = w;
  const c = clearanceOf(p, settings, 'slide');
  const backlash = Math.max(0, Number(p.backlash) || 0);
  // cada engrenagem do par afina metade do backlash
  const { pts, rp, ra, rf, rb } = gearProfile(p.module, p.teeth, p.pressureAngle, { thin: backlash / 2 });
  let cs = new CrossSection([pts], 'Positive');
  if (c > 0) cs = cs.offset(-c / 4, 'Round', 2, 8);
  const h = p.thickness;
  let body;
  if (p.style === 'spur') {
    body = cs.extrude(h);
  } else {
    const twist = ((h * Math.tan(p.helixAngle * DEG)) / rp) / DEG; // graus ao longo da espessura
    if (p.style === 'helical' || p.style === 'crossed') {
      body = cs.extrude(h, Math.max(1, Math.ceil(Math.abs(twist) / 2)), twist);
    } else {
      const half = twist / 2;
      const nd = Math.max(1, Math.ceil(Math.abs(half) / 2));
      const a = cs.extrude(h / 2, nd, half);
      const b = cs.extrude(h / 2, nd, -half).rotate([0, 0, half]).translate([0, 0, h / 2]);
      body = a.add(b);
    }
  }
  if (p.hubD > 0 && p.hubH > 0) {
    body = body.add(Manifold.cylinder(p.hubH + 0.01, p.hubD / 2, p.hubD / 2, segmentsFor(p.hubD, settings)).translate([0, 0, h - 0.01]));
  }
  const bore = boreSection(w, p.boreType, p.bore, c, settings);
  if (bore) {
    const total = h + (p.hubD > 0 ? p.hubH : 0);
    body = body.subtract(bore.extrude(total + 2).translate([0, 0, -1]));
  }
  if (p.socketType === 'gear' || p.socketType === 'servo25') {
    const total = h + (p.hubD > 0 ? p.hubH : 0);
    const teeth = p.socketType === 'servo25' ? 25 : Math.max(6, Math.round(Number(p.socketTeeth) || 10));
    const d = p.socketType === 'servo25' ? Number(p.servoD) || 5.9 : Number(p.socketD) || 8;
    const depth = Math.min(total, Math.max(0.5, Number(p.socketDepth) || 3));
    const gp = gearProfile(d / (teeth + 2), teeth, 20, { thin: -(Number(p.socketClearance) || 0.15) });
    body = body.subtract(new CrossSection([gp.pts], 'Positive').extrude(depth + 0.1).translate([0, 0, total - depth]));
    if (p.socketType === 'servo25') body = body.subtract(Manifold.cylinder(total + 2, (Number(p.servoScrew) || 2) / 2, (Number(p.servoScrew) || 2) / 2, 20).translate([0, 0, -1]));
  }
  const warnings = [];
  const nHoles = Math.round(Number(p.holesN) || 0);
  if (nHoles > 0) {
    // furos de fixação axiais num círculo (PCD 0 = entre o furo do eixo e o pé dos dentes)
    const hd = Number(p.holesD) + clearanceOf(p, settings, 'hole');
    const inner = Math.max(p.boreType !== 'none' ? p.bore / 2 : 0, p.hubD > 0 ? p.hubD / 2 : 0);
    const pcd = Number(p.holesPCD) > 0 ? Number(p.holesPCD) : inner + rf;
    const total = h + (p.hubD > 0 ? p.hubH : 0);
    const holes = [];
    for (let i = 0; i < nHoles; i++) {
      const a = (2 * Math.PI * i) / nHoles;
      holes.push(Manifold.cylinder(total + 2, hd / 2, hd / 2, segmentsFor(hd, settings)).translate([(pcd / 2) * Math.cos(a), (pcd / 2) * Math.sin(a), -1]));
    }
    body = body.subtract(Manifold.union(holes));
    if (pcd / 2 + hd / 2 > rf - 0.8) warnings.push('Os furos de fixação invadem o pé dos dentes.');
    if (pcd / 2 - hd / 2 < inner + 0.8) warnings.push('Os furos de fixação encostam no furo do eixo ou no cubo.');
  }
  if (p.boreType !== 'none' && p.bore / 2 > rp - 1.25 * p.module - 1) warnings.push('O furo do eixo é grande demais para esta engrenagem.');
  if (p.hubD > 0 && p.hubD / 2 >= rp - 1.25 * p.module) warnings.push('O cubo é maior que o pé dos dentes.');
  const zMin = 2 / Math.sin(p.pressureAngle * DEG) ** 2;
  if (p.teeth < zMin) warnings.push(`Com ${p.teeth} dentes a ${p.pressureAngle}° há risco de adelgaçamento (mínimo teórico ≈ ${Math.ceil(zMin)} dentes): a raiz do dente fica fraca e o perfil gerado é aproximado.`);
  const engineering = {
    title: 'Engrenagem', standard: 'Perfil evolvente · ISO 53 (cremalheira de referência)',
    rows: [
      ['Módulo', p.module], ['Nº de dentes', p.teeth], ['Ângulo de pressão', p.pressureAngle + '°'],
      ['Ø primitivo', 2 * rp], ['Ø externo', 2 * ra], ['Ø do pé', 2 * rf], ['Ø de base', 2 * rb],
      ['Passo circular', Math.PI * p.module], ['Espessura do dente (primitivo)', (Math.PI * p.module) / 2, (Math.PI * p.module) / 2 - backlash / 2],
      ['Backlash do par', backlash],
    ],
  };
  return { m: body, meta: { pitchRadius: rp, outerRadius: ra, engineering }, warnings };
}

export function buildInternalGear(w, p, settings) {
  const { CrossSection } = w;
  const c = clearanceOf(p, settings, 'slide');
  // a cavidade é o perfil de uma engrenagem externa com adendo/dedendo invertidos
  const { pts, rp } = gearProfile(p.module, p.teeth, p.pressureAngle, { addendum: 1.25, dedendum: 1 });
  let cavity = new CrossSection([pts], 'Positive');
  if (c > 0) cavity = cavity.offset(c / 4, 'Round', 2, 8);
  const ro = rp + 1.25 * p.module + p.rim;
  const ring = CrossSection.circle(ro, segmentsFor(ro * 2, settings)).subtract(cavity);
  return { m: ring.extrude(p.thickness), meta: { pitchRadius: rp }, warnings: [] };
}

export function buildRack(w, p, settings) {
  const { CrossSection } = w;
  const c = clearanceOf(p, settings, 'slide');
  const m = p.module;
  const pitch = Math.PI * m;
  const t = Math.tan(p.pressureAngle * DEG);
  const yRoot = -1.25 * m;
  const pts = [[-pitch / 2, yRoot - p.base], [-pitch / 2, yRoot]];
  for (let k = 0; k < p.teeth; k++) {
    const x = k * pitch;
    pts.push([x - (pitch / 4 + 1.25 * m * t), yRoot]);
    pts.push([x - (pitch / 4 - m * t), m]);
    pts.push([x + (pitch / 4 - m * t), m]);
    pts.push([x + (pitch / 4 + 1.25 * m * t), yRoot]);
  }
  const xe = (p.teeth - 1) * pitch + pitch / 2;
  pts.push([xe, yRoot], [xe, yRoot - p.base]);
  let cs = new CrossSection([ccw(pts)], 'Positive');
  if (c > 0) cs = cs.offset(-c / 4, 'Miter');
  // centraliza em X e apoia a base no y=0 do perfil
  const total = xe + pitch / 2;
  cs = cs.translate([-total / 2 + pitch / 2, -(yRoot - p.base)]);
  return { m: cs.extrude(p.thickness), meta: { pitchLineY: -(yRoot - p.base) }, warnings: [] };
}

// Para o botão "gerar par": distância entre centros e rotação do segundo pinhão
export function pairPlacement(m, z1, z2) {
  const d = (m * (z1 + z2)) / 2;
  const rot = z2 % 2 === 0 ? 180 / z2 : 0;
  return { distance: d, rotation: rot };
}

export { circlePoly };

// ---------- engrenagem cônica (reta ou espiral) ----------
// Perfil de Tredgold: o dente é o de uma engrenagem reta virtual (zv = z / cos δ) desenhada no cone das costas,
// projetado a partir do ápice no plano da ponta grande (o ângulo do ponto é preservado).
function bevelProfile(m, z, delta, paDeg, thin, flankSteps = 10, addendum = 1) {
  const pa = paDeg * DEG, cd = Math.cos(delta);
  const zv = z / cd, rp = (m * z) / 2, rpv = (m * zv) / 2;
  const rb = rpv * Math.cos(pa), ra = rpv + addendum * m, rf = Math.max(0.1, rpv - 1.25 * m);
  const half = Math.PI / (2 * zv) + inv(pa) - thin / (2 * rpv);
  const phi = (r) => (r <= rb ? half : half - inv(Math.acos(rb / r)));
  const rStart = Math.max(rb, rf);
  const tooth = []; // [ρ, ψ] no referencial virtual, um período a partir do flanco esquerdo
  if (rf < rb) tooth.push([rf, -phi(rb)]);
  for (let k = 0; k <= flankSteps; k++) { const r = rStart + ((ra - rStart) * k) / flankSteps; tooth.push([r, -Math.max(0, phi(r))]); }
  const pt = Math.max(0, phi(ra));
  for (let k = 1; k < 4; k++) tooth.push([ra, -pt + (2 * pt * k) / 4]);
  for (let k = flankSteps; k >= 0; k--) { const r = rStart + ((ra - rStart) * k) / flankSteps; tooth.push([r, Math.max(0, phi(r))]); }
  if (rf < rb) tooth.push([rf, phi(rb)]);
  const a0 = phi(rStart), a1 = (2 * Math.PI) / zv - phi(rStart);
  for (let k = 1; k < 4; k++) tooth.push([rf, a0 + ((a1 - a0) * k) / 4]);
  // ponto do cone das costas: raio rp + u·cos δ, altura u·sen δ; projeção central a partir do ápice (Za) no plano z = 0
  const Za = rp / Math.tan(delta), sd = Math.sin(delta);
  const rOf = (rho) => { const u = rho - rpv; return ((rp + u * cd) * Za) / (Za - u * sd); };
  const map = ([rho, psi]) => [rOf(rho), (rho * psi) / (rp + (rho - rpv) * cd)];
  const pts = [];
  for (let i = 0; i < z; i++) {
    const c = (2 * Math.PI * i) / z;
    for (const q of tooth) { const [r, th] = map(q); pts.push([r * Math.cos(c + th), r * Math.sin(c + th)]); }
  }
  return { pts: ccw(pts), rp, ra: rOf(ra), rf: rOf(rf) };
}

// Geometria do par: ângulo do cone primitivo δ e distância do cone R (na ponta grande).
export function bevelGeometry(m, z1, z2, shaftDeg = 90) {
  const S = shaftDeg * DEG;
  const d1 = Math.atan2(Math.sin(S), z2 / z1 + Math.cos(S));
  const rp = (m * z1) / 2;
  return { delta: d1, rp, R: rp / Math.sin(d1) };
}

export function buildBevelGear(w, p, settings) {
  const { CrossSection, Manifold } = w;
  const c = clearanceOf(p, settings, 'slide');
  const m = Number(p.module), z = Math.max(6, Math.round(p.teeth)), z2 = Math.max(6, Math.round(p.mateTeeth));
  const { delta, rp, R } = bevelGeometry(m, z, z2, Number(p.shaftAngle) || 90);
  const warnings = [];
  const F = Math.min(Number(p.faceWidth), R * 0.45);
  if (Number(p.faceWidth) > R / 3) warnings.push(`Largura do dente acima de 1/3 da distância do cone (${(R / 3).toFixed(1)} mm): os dentes ficam finos na ponta.`);
  const backlash = Math.max(0, Number(p.backlash) || 0);
  // perfil de Tredgold simplificado: evolvente na ponta grande, encolhendo em direção ao ápice
  // espiral: o contato sai do plano dos eixos e a aproximação de Tredgold raspa; compensa com alívio de ponta e folga
  const spiralDeg = Math.min(30, Math.abs(Number(p.spiralAngle) || 0));
  const k = Math.min(1, spiralDeg / 15);
  const prof = bevelProfile(m, z, delta, p.pressureAngle || 20, backlash / 2 + 0.15 * k, 10, 1 - 0.2 * k);
  let cs = new CrossSection([prof.pts], 'Positive');
  const relief = c / 4 + 0.15 * k + (spiralDeg > 15 ? 0.02 * (spiralDeg - 15) : 0);
  if (relief > 0) cs = cs.offset(-relief, 'Round', 2, 8);
  if (spiralDeg > 0) warnings.push(spiralDeg > 20 ? 'Espiral acima de 20°: a geometria aproximada pode raspar. Confira a interferência em "Montagem e simulação".' : 'Cônica espiral: geometria aproximada, com alívio de ponta e folga extra já aplicados.');
  const H = F * Math.cos(delta);
  const scale = 1 - F / R;
  const rm = rp * (1 - F / (2 * R));
  const beta = spiralDeg * DEG;
  const twist = beta ? ((F * Math.tan(beta)) / rm / DEG) * (p.hand === 'left' ? -1 : 1) : 0;
  const nDiv = Math.max(1, Math.ceil(Math.abs(twist) / 2), beta ? 8 : 1);
  let body = cs.extrude(H, nDiv, twist, [scale, scale]);
  // costas: disco abaixo da ponta grande até o pé dos dentes, e cubo opcional atrás
  const back = Math.max(0, Number(p.backT) || 0);
  if (back > 0) body = body.translate([0, 0, back]).add(Manifold.cylinder(back + 0.01, prof.rf, prof.rf, segmentsFor(2 * prof.rf, settings)));
  const hubD = Number(p.hubD) || 0, hubH = hubD > 0 ? Number(p.hubH) || 0 : 0;
  if (hubH > 0) body = body.translate([0, 0, hubH]).add(Manifold.cylinder(hubH + 0.01, hubD / 2, hubD / 2, segmentsFor(hubD, settings)));
  const total = hubH + back + H;
  const bore = boreSection(w, p.boreType || 'round', Number(p.bore), c, settings);
  if (bore) body = body.subtract(bore.extrude(total + 2).translate([0, 0, -1]));
  if (p.boreType !== 'none' && Number(p.bore) / 2 > prof.rf * scale - 1) warnings.push('Furo grande demais para a ponta pequena da engrenagem.');
  const apexZ = hubH + back + R * Math.cos(delta);
  const engineering = {
    title: beta ? 'Engrenagem cônica espiral' : 'Engrenagem cônica', standard: 'Perfil de Tredgold simplificado (aproximado, para impressão)',
    rows: [['Módulo (ponta grande)', m], ['Dentes / par', `${z} / ${z2}`], ['Ângulo entre eixos', `${Number(p.shaftAngle) || 90}°`], ['Ângulo do cone primitivo', `${(delta / DEG).toFixed(2)}°`],
      ['Ø primitivo (ponta grande)', 2 * rp], ['Distância do cone', +R.toFixed(2)], ['Largura do dente', +F.toFixed(2)], ['Ápice acima da base', +apexZ.toFixed(2)],
      ...(beta ? [['Ângulo de espiral', `${Number(p.spiralAngle)}° (${p.hand === 'left' ? 'esquerda' : 'direita'})`]] : [])],
  };
  return { m: body, meta: { pitchRadius: rp, bevel: { apexZ, delta, R, z, z2 }, features: [{ name: 'Eixo da engrenagem', o: [0, 0, 0], d: [0, 0, 1] }], engineering }, warnings };
}

// Par cônico no referencial da engrenagem 1 (ápice em z = apex1): rotação Euler XYZ (graus) e posição da engrenagem 2
export function bevelPairPlacement(p1, apex1, apex2) {
  const z2 = Math.max(6, Math.round(p1.mateTeeth));
  const phase = z2 % 2 === 0 ? 180 / z2 : 0;
  const S = (Number(p1.shaftAngle) || 90);
  // gira o eixo +Z da engrenagem 2 para apontar ao ápice comum, no plano XZ
  return { rotation: [0, -S, 0], phase, position: [apex2 * Math.sin(S * DEG), 0, apex1 - apex2 * Math.cos(S * DEG)] };
}

// Helicoidal cruzada (eixos a 90°, mesma mão): módulo e hélice da segunda e a fase do dente
export function crossedPairPlacement(p1, z2) {
  const b = Math.abs(Number(p1.helixAngle) || 45) * DEG;
  const t = Math.tan(b);
  const m2 = Number(p1.module) / t; // mesmo passo normal
  const rp1 = (Number(p1.module) * p1.teeth) / 2, rp2 = (m2 * z2) / 2;
  const helix2 = Math.sign(Number(p1.helixAngle) || 45) * (90 - b / DEG);
  const pT = Math.PI * Number(p1.module), p2 = pT / t;
  const h1 = Number(p1.thickness), h2 = h1;
  const sg = Math.sign(Number(p1.helixAngle) || 45);
  // posição do dente da 2ª (arco a partir de 180°) que cai no vão da 1ª no ponto de contato (meio da espessura)
  const c2 = h1 / 2 + (sg * (pT / 2 - h2 / 2)) / t;
  const base = z2 % 2 === 0 ? 180 / z2 : 0; // já deixa um vão em 180°
  const phase = base + ((c2 - p2 / 2) / rp2) / DEG;
  return { module: m2, helixAngle: +helix2.toFixed(4), distance: rp1 + rp2, phase, h1, h2 };
}
