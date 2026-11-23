// Cálculos de transmissão (mm, graus, rpm, N·m). Sem geometria: usado pela UI, pelos geradores e pelos testes.
// Uma transmissão troca velocidade por torque. Sem fonte externa de energia, a potência de saída é
// no máximo a de entrada (P = T·ω), descontadas as perdas.

const DEG = Math.PI / 180;

// ---------- engrenagens cilíndricas (perfil evolvente, sem correção) ----------
export function spurGeometry(m, z, paDeg = 20) {
  const rp = (m * z) / 2;
  return { rp, ra: rp + m, rf: rp - 1.25 * m, rb: rp * Math.cos(paDeg * DEG), pitch: Math.PI * m };
}

export const zMinUndercut = (paDeg = 20) => 2 / Math.sin(paDeg * DEG) ** 2;

// grau de recobrimento (contact ratio) de um par externo
export function contactRatio(m, z1, z2, paDeg = 20) {
  const g1 = spurGeometry(m, z1, paDeg), g2 = spurGeometry(m, z2, paDeg);
  const a = (m * (z1 + z2)) / 2;
  const pa = paDeg * DEG;
  return (Math.sqrt(g1.ra ** 2 - g1.rb ** 2) + Math.sqrt(g2.ra ** 2 - g2.rb ** 2) - a * Math.sin(pa)) / (Math.PI * m * Math.cos(pa));
}

// ---------- correias sincronizadoras ----------
// Dimensões de referência para modelagem/impressão. Perfis industriais patenteados
// não são reproduzidos metrologicamente: as famílias curvas usam uma aproximação
// por arco, enquanto T usa trapézio. `pld` é a diferença radial entre linha
// primitiva e topo da polia.
export const BELT_PROFILES = {
  gt2_2m: { label: 'GT2 / 2M curvilíneo', pitch: 2, pld: 0.254, toothDepth: 0.75, toothWidth: 1.05, backT: 0.63, shape: 'round' },
  gt3_3m: { label: 'GT3 / 3M curvilíneo', pitch: 3, pld: 0.38, toothDepth: 1.14, toothWidth: 1.70, backT: 1.00, shape: 'round' },
  gt3_5m: { label: 'GT3 / 5M curvilíneo', pitch: 5, pld: 0.57, toothDepth: 1.90, toothWidth: 2.90, backT: 1.50, shape: 'round' },
  htd3m: { label: 'HTD 3M semicircular', pitch: 3, pld: 0.38, toothDepth: 1.17, toothWidth: 1.80, backT: 1.00, shape: 'round' },
  htd5m: { label: 'HTD 5M semicircular', pitch: 5, pld: 0.57, toothDepth: 2.06, toothWidth: 3.05, backT: 1.50, shape: 'round' },
  t2_5: { label: 'T2.5 trapezoidal', pitch: 2.5, pld: 0.25, toothDepth: 0.70, toothWidth: 1.30, backT: 0.60, shape: 'trapezoid' },
  t5: { label: 'T5 trapezoidal', pitch: 5, pld: 0.50, toothDepth: 1.20, toothWidth: 2.60, backT: 1.00, shape: 'trapezoid' },
  custom: { label: 'Personalizado', pitch: 2, pld: 0.254, toothDepth: 0.75, toothWidth: 1.05, backT: 0.63, shape: 'round' },
};
export const beltProfile = (p = {}) => {
  const base = BELT_PROFILES[p.profile] || BELT_PROFILES.gt2_2m;
  if (p.profile !== 'custom') return base;
  return { ...base, pitch: Number(p.pitch) || 2, toothDepth: Number(p.toothDepth) || 0.75, toothWidth: Number(p.toothWidth) || 1.05, backT: Number(p.backT) || 0.63, shape: p.toothShape || 'round' };
};
export const GT2 = BELT_PROFILES.gt2_2m;
export const beltPitchD = (z, profile = GT2) => (z * profile.pitch) / Math.PI;
export const gt2PitchD = (z) => beltPitchD(z, GT2);
// correias fechadas comuns (comprimento em mm = 2 × dentes)
export const GT2_LOOPS = [110, 122, 158, 200, 232, 280, 300, 310, 400, 500, 610, 752, 852, 988, 1164];

export function beltLength(d1, d2, C) {
  return 2 * C + (Math.PI * (d1 + d2)) / 2 + (d2 - d1) ** 2 / (4 * C);
}
// distância entre centros para um comprimento de correia (solução exata da fórmula aproximada)
export function centerForBelt(d1, d2, L) {
  const b = L - (Math.PI * (d1 + d2)) / 2;
  return (b + Math.sqrt(Math.max(0, b * b - 2 * (d2 - d1) ** 2))) / 4;
}
// ângulo de abraçamento na polia menor (graus)
export const wrapAngle = (d1, d2, C) => 180 - (2 * Math.asin(Math.min(1, Math.abs(d2 - d1) / (2 * C))) * 180) / Math.PI;

// ---------- sem-fim ----------
export function wormGeometry(m, starts, dWorm) {
  const lead = Math.PI * m * starts;
  const gamma = Math.atan(lead / (Math.PI * dWorm)) / DEG; // ângulo de avanço
  return { lead, gamma, axialPitch: Math.PI * m };
}

// ---------- calculadora ----------
// opts: { rpm, torque, ratio, mode: 'reduce'|'multiply', stages, kind: 'spur'|'belt'|'worm', module, pa, zMin, zMax,
//         maxCenter, maxDiameter, efficiency (por estágio), wormStarts }
export function solveTransmission(opts) {
  const kind = opts.kind || 'spur';
  const target = Math.max(1, Number(opts.ratio) || 1);
  const n = Math.max(1, Math.min(5, Math.round(Number(opts.stages) || 1)));
  const m = Number(opts.module) || 1;
  const pa = Number(opts.pa) || 20;
  const eta = Math.min(1, Math.max(0.05, Number(opts.efficiency) || (kind === 'worm' ? 0.5 : kind === 'belt' ? 0.95 : 0.97)));
  const toothSize = kind === 'belt' ? GT2.pitch / Math.PI : m;
  const zMin = Math.max(kind === 'belt' ? 10 : 6, Math.round(Number(opts.zMin) || (kind === 'belt' ? 16 : Math.ceil(zMinUndercut(pa)))));
  const maxD = Number(opts.maxDiameter) > 0 ? Number(opts.maxDiameter) : Infinity;
  const zMaxSpace = Number.isFinite(maxD) ? Math.floor(maxD / toothSize) - 2 : 400;
  const zMax = Math.max(zMin + 1, Math.min(Number(opts.zMax) || 400, zMaxSpace));
  const warnings = [];
  const stages = [];
  let product = 1;

  if (kind === 'worm') {
    const starts = Math.max(1, Math.round(Number(opts.wormStarts) || 1));
    const zWheel = Math.max(zMin, Math.round(target * starts));
    stages.push({ z1: starts, z2: zWheel, ratio: zWheel / starts, kind: 'worm' });
    product = zWheel / starts;
    if (n > 1) warnings.push('Sem-fim: calculado em 1 estágio (a relação já é alta).');
  } else {
    for (let k = 0; k < n; k++) {
      const left = n - k;
      const r = Math.pow(target / product, 1 / left); // relação que falta, dividida igualmente
      let best = null;
      for (let z1 = zMin; z1 <= Math.min(zMin + 40, zMax); z1++) {
        const z2 = Math.round(z1 * r);
        if (z2 > zMax || z2 < z1) continue;
        const err = Math.abs(z2 / z1 - r) / r;
        const score = err * 100 + (z1 + z2) * 0.002; // erro primeiro, tamanho depois
        if (!best || score < best.score) best = { z1, z2, score };
      }
      if (!best) { best = { z1: zMin, z2: Math.min(zMax, Math.max(zMin, Math.round(zMin * r))) }; warnings.push(`Estágio ${k + 1}: o espaço disponível não comporta a relação ${r.toFixed(2)}:1.`); }
      stages.push({ z1: best.z1, z2: best.z2, ratio: best.z2 / best.z1, kind });
      product *= best.z2 / best.z1;
    }
  }

  // geometria por estágio
  for (const s of stages) {
    if (s.kind === 'spur') {
      s.d1 = m * s.z1; s.d2 = m * s.z2; s.da2 = m * (s.z2 + 2);
      s.center = (m * (s.z1 + s.z2)) / 2;
      s.contact = contactRatio(m, s.z1, s.z2, pa);
      if (s.z1 < zMinUndercut(pa)) warnings.push(`Pinhão com ${s.z1} dentes: adelgaçamento (mínimo ≈ ${Math.ceil(zMinUndercut(pa))} a ${pa}°).`);
      if (s.contact < 1.2) warnings.push(`Recobrimento baixo (${s.contact.toFixed(2)}): engrenamento ruidoso ou com folga.`);
    } else if (s.kind === 'belt') {
      s.d1 = gt2PitchD(s.z1); s.d2 = gt2PitchD(s.z2);
      const Cwish = Number(opts.maxCenter) > 0 ? Number(opts.maxCenter) : Math.max(s.d2, 3 * s.d1);
      const Lwish = beltLength(s.d1, s.d2, Cwish);
      const loop = GT2_LOOPS.filter((L) => L <= Lwish + 1e-6 && centerForBelt(s.d1, s.d2, L) > (s.d1 + s.d2) / 2 + 2).pop();
      s.belt = loop || Math.ceil(Lwish / 2) * 2;
      s.center = centerForBelt(s.d1, s.d2, s.belt);
      s.beltTeeth = s.belt / 2;
      s.wrap = wrapAngle(s.d1, s.d2, s.center);
      s.da2 = s.d2;
      if (!loop) warnings.push(`Correia de ${s.belt} mm não é de tamanho comum: use correia aberta emendada ou ajuste o espaço.`);
      if (s.wrap < 120) warnings.push(`Abraçamento de ${s.wrap.toFixed(0)}° na polia menor: pode pular dentes (ideal ≥ 120°).`);
      if (s.z1 < 16) warnings.push(`Polia GT2 com ${s.z1} dentes: abaixo de 16 a correia sofre.`);
    } else {
      const dWorm = Math.max(4 * m, Number(opts.wormD) || 10 * m);
      const g = wormGeometry(m, s.z1, dWorm);
      s.d1 = dWorm; s.d2 = m * s.z2; s.da2 = m * (s.z2 + 2);
      s.center = (dWorm + s.d2) / 2;
      s.gamma = g.gamma;
      if (g.gamma < 5) s.selfLocking = true;
    }
    if (Number(opts.maxCenter) > 0 && s.kind !== 'belt' && s.center > Number(opts.maxCenter)) warnings.push(`Distância entre centros ${s.center.toFixed(1)} mm passa do espaço (${opts.maxCenter} mm).`);
    if (s.da2 > maxD) warnings.push(`Ø ${s.da2.toFixed(1)} mm passa do diâmetro máximo (${maxD} mm).`);
    if (s.ratio > 7 && s.kind === 'spur') warnings.push(`Estágio de ${s.ratio.toFixed(1)}:1 é alto para engrenagens retas: divida em mais estágios.`);
  }

  const multiply = opts.mode === 'multiply';
  const iEff = product;
  const rpmIn = Number(opts.rpm) || 0;
  const tIn = Number(opts.torque) || 0;
  const etaTotal = Math.pow(eta, stages.length);
  const rpmOut = multiply ? rpmIn * iEff : rpmIn / iEff;
  const torqueIdeal = multiply ? tIn / iEff : tIn * iEff;
  const torqueOut = torqueIdeal * etaTotal;
  const pIn = (tIn * rpmIn * 2 * Math.PI) / 60;
  const pOut = (torqueOut * rpmOut * 2 * Math.PI) / 60;
  // sentido: cada par externo de engrenagens inverte; correia mantém; sem-fim depende da mão (eixo a 90°)
  const flips = stages.filter((s) => s.kind === 'spur').length;
  const direction = stages.some((s) => s.kind === 'worm') ? 'Eixo de saída a 90°: o sentido depende da mão da rosca do sem-fim'
    : flips % 2 ? 'Oposto ao da entrada' : 'Igual ao da entrada';
  if (multiply) warnings.push('Multiplicadora: a saída gira mais rápido e o torque cai na mesma proporção (mais as perdas).');
  if (stages.some((s) => s.selfLocking)) warnings.push('Sem-fim com ângulo de avanço < 5°: tende a ser autotravante (a coroa não gira o sem-fim).');
  const errPct = ((iEff - target) / target) * 100;
  return { stages, iEff, errPct, rpmIn, rpmOut, tIn, torqueIdeal, torqueOut, eta, etaTotal, pIn, pOut, direction, warnings, multiply, kind, module: m, pa };
}
