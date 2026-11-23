// Vedações e borrachas: anel de vedação (O-ring) e pneu de TPU para rolamentos.
import { DEG, ccw, clearanceOf, segmentsFor } from './util.js';
import { BEARINGS } from '../shared/standards/bearings.js';

// Anel de vedação: toro (seção circular) ou o canal de alojamento como ferramenta de subtração.
export function buildORing(w, p, settings) {
  const { Manifold, CrossSection } = w;
  const id = Math.max(1, Number(p.id)), cs = Math.max(0.5, Number(p.cs));
  const R = id / 2 + cs / 2;
  const segs = Math.max(48, segmentsFor(2 * R, settings));
  const sec = Math.max(16, segmentsFor(cs, settings));
  const warnings = [];
  if (p.part === 'groove') {
    // canal de face (estático): ~25 % de compressão e ~30 % de folga lateral para o anel expandir
    const squeeze = Math.min(0.4, Math.max(0.1, (Number(p.squeeze) || 25) / 100));
    const depth = cs * (1 - squeeze), width = cs * 1.3 + clearanceOf(p, settings, 'hole');
    const ri = id / 2 - 0.05, ro = ri + width;
    const tool = new CrossSection([ccw([[ri, 0], [ro, 0], [ro, depth + 1], [ri, depth + 1]])], 'Positive').revolve(segs);
    return {
      m: tool, meta: { tool: true, engineering: { title: 'Canal p/ anel de vedação', standard: 'Canal de face estático (aprox. Parker)', rows: [['Anel', `${id} × ${cs}`], ['Profundidade', +depth.toFixed(2)], ['Largura', +width.toFixed(2)], ['Compressão', `${Math.round(squeeze * 100)} %`]] } },
      warnings: ['Ferramenta: a boca do canal fica em Z = profundidade. Posicione e use "Subtrair".'],
    };
  }
  const ring = CrossSection.circle(cs / 2, sec).translate([R, cs / 2]).revolve(segs);
  if (cs < 1.5) warnings.push('Seção fina: imprima em TPU com bico 0,4 e camada ≤ 0,12 mm.');
  return {
    m: ring,
    meta: { lockedOrientation: true, orientationNote: 'Imprima deitado, em TPU/TPE.', features: [{ name: 'Eixo do anel', o: [0, 0, 0], d: [0, 0, 1] }], engineering: { title: 'Anel de vedação (O-ring)', rows: [['Ø interno', id], ['Seção', cs], ['Ø externo', id + 2 * cs]] } },
    warnings,
  };
}

// Pneu de TPU para rolamento (rodinha): encaixe com interferência, perfil redondo, em V ou plano abaulado.
export function buildBearingTire(w, p, settings) {
  const { CrossSection } = w;
  const std = p.bearing && p.bearing !== 'custom' ? BEARINGS[p.bearing] : null;
  const D = std ? std.D : Number(p.D), B = std ? std.B : Number(p.B);
  const Ri = D / 2 + (Number(p.stretch) || 0) / 2; // stretch negativo = aperta no rolamento
  const wall = Math.max(0.8, Number(p.wall));
  const R0 = Ri + wall;
  const lip = p.lips ? 0.8 : 0;
  const N = 24;
  const z0 = -lip, z1 = B + lip, Wt = z1 - z0, zc = (z0 + z1) / 2;
  const outer = [];
  for (let k = 0; k <= N; k++) {
    const z = z0 + (Wt * k) / N, u = (z - zc) / (Wt / 2); // -1..1
    let r;
    if (p.profile === 'v') r = R0 + Math.max(0.4, (Wt / 2) * Math.tan(45 * DEG)) * (1 - Math.abs(u)) * 0.9;
    else if (p.profile === 'flat') r = R0 + 0.4 * Math.cos((u * Math.PI) / 2);
    else r = R0 + (Wt / 2) * Math.sqrt(Math.max(0, 1 - u * u)) * 0.85;
    outer.push([r, z]);
  }
  // contorno: base interna -> perfil externo -> topo interno (com abas que abraçam as faces do rolamento)
  const poly = lip
    ? [[Ri - lip, z0], ...outer, [Ri - lip, z1], [Ri - lip, B], [Ri, B], [Ri, 0], [Ri - lip, 0]]
    : [[Ri, z0], ...outer, [Ri, z1]];
  const m = new CrossSection([ccw(poly)], 'Positive').revolve(Math.max(64, segmentsFor(2 * R0, settings))).translate([0, 0, lip]);
  const warnings = [];
  if (Number(p.stretch) > 0) warnings.push('Folga positiva: o pneu fica solto no rolamento.');
  return {
    m,
    meta: { lockedOrientation: true, orientationNote: 'Imprima deitado em TPU (95A). Estique sobre o rolamento.', features: [{ name: 'Eixo da roda', o: [0, 0, 0], d: [0, 0, 1] }], engineering: { title: 'Borracha de rolamento', rows: [['Rolamento', std ? std.label : `Ø ${D} × ${B}`], ['Ø interno', +(2 * Ri).toFixed(2)], ['Ø externo máx.', +(2 * Math.max(...outer.map(([r]) => r))).toFixed(2)], ['Perfil', { round: 'Redondo', v: 'Em V', flat: 'Plano abaulado' }[p.profile] || p.profile], ['Abas laterais', lip ? 'sim' : 'não']] } },
    warnings,
  };
}

// Roda V para perfil V-slot: corpo de plástico prensado sobre 1 ou 2 rolamentos (padrão: 2 × 625, Ø24 × 10,2).
// Perfil externo: trapézio (topo plano), V com ponta ou redondo; flancos no ângulo escolhido.
export function buildVWheel(w, p, settings) {
  const { CrossSection } = w;
  const std = p.bearing && p.bearing !== 'custom' ? BEARINGS[p.bearing] : null;
  const bD = std ? std.D : Number(p.bearingD), bB = std ? std.B : Number(p.bearingB);
  const n = Math.max(1, Math.round(Number(p.bearings) || 1));
  const lipT = p.spacer ? Math.max(0.4, Number(p.spacerT) || 1) : 0;
  const H = Number(p.height) > 0 ? Number(p.height) : n * bB + (n - 1) * lipT + 0.2;
  const Rb = bD / 2 + (Number(p.boreAdj) || 0) / 2;
  const Ro = Number(p.od) / 2;
  const a = Math.max(10, Math.min(80, Number(p.flankAngle) || 45)) * DEG; // ângulo do flanco com o eixo radial (45° = V-slot)
  const warnings = [];
  const profile = p.profile || 'trap';
  const land = profile === 'trap' ? Math.min(Math.max(0, Number(p.land)), H - 0.8) : profile === 'v' ? Math.min(0.6, H / 4) : 0;
  const zc = H / 2;
  // parede mínima sobre o rolamento nas faces: se o flanco chegar mais perto, a borda vira um trecho reto
  const rFace = Rb + Math.max(0.8, Number(p.wall) || 1.2);
  let outer = [];
  let rEdge;
  if (profile === 'round') {
    const N = 24, rr = H / 2;
    rEdge = Ro - rr;
    for (let k = 0; k <= N; k++) { const t = -Math.PI / 2 + (Math.PI * k) / N; outer.push([rEdge + rr * Math.cos(t), zc + rr * Math.sin(t)]); }
    outer = outer.map(([r, z]) => [Math.max(r, rFace), z]);
  } else {
    const flankH = (H - land) / 2; // altura axial de cada flanco
    rEdge = Ro - flankH / Math.tan(a);
    if (rEdge >= rFace) outer.push([rEdge, 0], [Ro, flankH], [Ro, H - flankH], [rEdge, H]);
    else {
      const zs = (rFace - rEdge) * Math.tan(a); // onde o flanco cruza a parede mínima
      outer.push([rFace, 0], [rFace, zs], [Ro, flankH], [Ro, H - flankH], [rFace, H - zs], [rFace, H]);
    }
  }
  const straight = rEdge < rFace;
  if (Ro < rFace + 0.4) warnings.push('Ø externo pequeno demais para este rolamento.');
  else if (straight) warnings.push(`Bordas retas de ${(Math.max(0, rFace - rEdge) * Math.tan(profile === 'round' ? Math.PI / 4 : a)).toFixed(2)} mm nas faces para manter ${(rFace - Rb).toFixed(1)} mm de parede sobre o rolamento.`);
  // furo dos rolamentos com ressalto central opcional entre eles
  let inner;
  if (lipT && n >= 2) {
    const lipR = Rb - Math.max(0.6, Number(p.spacerDepth) || 1.2);
    const zl0 = (H - lipT) / 2, zl1 = (H + lipT) / 2;
    inner = [[Rb, H], [Rb, zl1], [lipR, zl1], [lipR, zl0], [Rb, zl0], [Rb, 0]];
  } else inner = [[Rb, H], [Rb, 0]];
  // contorno: base (Rb,0) → perfil externo → topo → descendo pelo furo
  const contour = [[Rb, 0], ...outer, ...inner.slice(0, -1)];
  let m = new CrossSection([ccw(contour)], 'Positive').revolve(Math.max(72, segmentsFor(2 * Ro, settings)));
  // chanfro de entrada nas bocas do furo (ajuda a prensar o rolamento)
  const ch = Math.max(0, Number(p.boreChamfer) || 0);
  if (ch > 0) {
    const cone = (z0, up) => w.Manifold.cylinder(ch + 0.01, up ? Rb + ch : Rb, up ? Rb : Rb + ch, Math.max(72, segmentsFor(2 * Rb, settings))).translate([0, 0, z0]);
    m = m.subtract(cone(-0.01, true)).subtract(cone(H - ch, false));
  }
  if (n * bB + (n - 1) * lipT > H + 1e-6) warnings.push(`Altura menor que o pacote de rolamentos (${(n * bB + (n - 1) * lipT).toFixed(2)} mm).`);
  return {
    m,
    meta: {
      lockedOrientation: true, orientationNote: 'Imprima deitada (eixo vertical). Prense os rolamentos depois; em PETG/TPU 95A fica mais silenciosa.',
      features: [{ name: 'Eixo da roda', o: [0, 0, 0], d: [0, 0, 1] }],
      engineering: { title: 'Roda V', standard: 'Perfil V-slot 20 mm (flancos 45°)', rows: [
        ['Rolamentos', `${n} × ${std ? std.label : `Ø${bD}×${bB}`}`], ['Ø do furo', +(2 * Rb).toFixed(2)], ['Ø externo', 2 * Ro], ['Altura', +H.toFixed(2)],
        ['Perfil', { trap: `Trapézio, topo ${land} mm`, v: 'V com ponta', round: 'Redondo' }[profile]], ['Ângulo do flanco', `${(a / DEG).toFixed(0)}°`], ['Ø na face', +(2 * Math.max(rEdge, straight ? rFace : rEdge)).toFixed(2)],
        ...(lipT && n >= 2 ? [['Ressalto entre rolamentos', `${lipT} mm`]] : [])] },
    },
    warnings,
  };
}
