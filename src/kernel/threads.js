import { DEG, ccw, clamp, clearanceOf, segmentsFor } from './util.js';
import { isoThreadDims, iso965Offset, metricRow } from '../shared/standards/metric.js';
import { LEADSCREWS } from '../shared/standards/leadscrews.js';

// Perfil radial de rosca: retorna r(u), u ∈ [0,1) = fração do passo.
export function makeProfile({ R, P, depth, crest, flankHalfAngleDeg }) {
  const wf = clamp((depth * Math.tan(flankHalfAngleDeg * DEG)) / P, 0.02, 0.45);
  const wc = clamp(crest, 0.02, 1 - 2 * wf - 0.02);
  const wr = 1 - wc - 2 * wf;
  const r0 = R - depth;
  return (u) => {
    u = ((u % 1) + 1) % 1;
    // centra a crista em u=0
    let x = u + wc / 2;
    if (x >= 1) x -= 1;
    if (x < wc) return R;
    x -= wc;
    if (x < wf) return R - (depth * x) / wf;
    x -= wf;
    if (x < wr) return r0;
    x -= wr;
    return r0 + (depth * x) / wf;
  };
}

// Medidas nominais da rosca (sem folgas)
export function threadSpec(p) {
  const screw = metricRow(p.size) ? null : LEADSCREWS[p.size]; // M5…M12 continuam pela tabela ISO
  if (screw) return { D: screw.d, P: screw.pitch, trap: screw.profile !== 'iso', acme: screw.profile === 'acme', starts: screw.starts, row: null, screw };
  const row = p.size === 'custom' ? null : metricRow(p.size);
  const D = row ? row.d : Number(p.diameter);
  const P = row ? (p.pitchType === 'fine' && row.Pf ? row.Pf : row.P) : Number(p.pitch);
  return { D, P, trap: p.profile === 'trap', row };
}

// Deslocamento do Ø de fabricação em relação ao nominal (+ = maior). Externa perde material, interna ganha.
export function threadOffset(p, settings, { D, P, trap }, internal) {
  const sign = internal ? 1 : -1;
  const tol = p.tolerance || 'print';
  if (tol === 'custom') return sign * (Number(p.tolOffset) || 0);
  const iso = tol === 'iso6' && !trap ? iso965Offset(D, P, internal) : 0;
  return iso + sign * clearanceOf(p, settings, 'thread');
}

const TOL_LABEL = { print: 'Folga de impressão', iso6: 'ISO 965 6g/6H + folga de impressão', custom: 'Ajuste manual' };

// Barra roscada (rosca externa se internal=false; cavidade se internal=true).
// offset: variação do Ø de fabricação; hand: 'right' | 'left'; mode: 'helical' | 'visual'
export function threadedRod(w, { D, P, trap, length, offset = 0, internal = false, hand = 'right', mode = 'helical', settings, starts = 1, acme = false }) {
  const { CrossSection, Manifold } = w;
  let depth, crest, half;
  if (trap) {
    depth = 0.5 * P;
    crest = 0.366;
    half = acme ? 14.5 : 15;
  } else {
    half = 30;
    crest = 0.125;
    depth = internal ? 0.5413 * P : 0.6134 * P;
    if (!internal && D <= 5) {
      // rosca pequena: perfil "engordado" (núcleo mais grosso, imprime melhor)
      depth = 0.5 * P;
    }
  }
  const R = D / 2 + offset / 2;
  const prof = makeProfile({ R, P, depth, crest, flankHalfAngleDeg: half });
  if (mode === 'visual') {
    // sulcos anulares (sem hélice): leve, para montagem e visualização
    const pts = [[0, 0]];
    const n = Math.max(2, Math.ceil((length / P) * 16));
    for (let i = 0; i <= n; i++) {
      const z = (length * i) / n;
      pts.push([prof(z / P), z]);
    }
    pts.push([0, length]);
    const rod = Manifold.revolve(new CrossSection([ccw(pts)], 'Positive'), clamp(segmentsFor(D, settings), 24, 96));
    return { rod, R, rMinor: R - depth };
  }
  const N = clamp(Math.round(segmentsFor(D, settings) * 1.2), 48, 128);
  const pts = [];
  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2;
    const r = prof((i / N) * starts); // várias entradas: o perfil se repete `starts` vezes por volta
    pts.push([r * Math.cos(th), r * Math.sin(th)]);
  }
  const cs = new CrossSection([pts], 'Positive');
  const twist = 360 * (length / (P * starts)) * (hand === 'left' ? -1 : 1);
  const nDiv = Math.max(4, Math.ceil(Math.abs(twist) / 12));
  const rod = cs.extrude(length, nDiv, twist);
  return { rod, R, rMinor: R - depth };
}

// Metadados de engenharia: nominal × fabricado
function threadEngineering(p, { D, P, trap, acme, starts = 1, screw }, { R, rMinor }, internal) {
  const iso = isoThreadDims(D, P);
  const d2 = trap ? D - 0.5 * P : iso.d2;
  const minor = trap ? D - P : internal ? iso.d1 : iso.d3;
  const off = 2 * R - D;
  return {
    title: internal ? 'Rosca interna' : 'Rosca externa',
    standard: (screw ? screw.label + ' · ' : '') + (acme ? 'ACME 29°' : trap ? 'Trapezoidal 30° (DIN 103)' : screw ? 'Perfil 60° (UNC / ISO)' : 'Métrica ISO 68-1 / ISO 261'),
    rows: [
      ['Ø nominal', +D.toFixed(3), 2 * R],
      ['Passo', +P.toFixed(4), +P.toFixed(4)],
      ...(starts > 1 ? [['Entradas', starts], ['Avanço por volta', +(P * starts).toFixed(4)]] : []),
      ['Ø primitivo', d2, d2 + off],
      [internal ? 'Ø menor (D1)' : 'Ø do núcleo (d3)', minor, 2 * rMinor],
      ['Sentido', p.hand === 'left' ? 'Esquerda' : 'Direita'],
      ['Tolerância', TOL_LABEL[p.tolerance || 'print']],
      ['Geometria', p.mode === 'visual' ? 'Visual simplificada' : 'Helicoidal real'],
    ],
  };
}

function threadWarnings(p, D, trap) {
  const out = [];
  if (p.mode === 'visual') out.push('Rosca visual (sulcos sem hélice): use para montagem e visualização. Para imprimir uma rosca funcional, escolha "Helicoidal".');
  else if (D <= 5 && !trap) out.push('Rosca pequena: imprima em pé, com camada ≤ 0,12 mm.');
  return out;
}

function chamferCone(w, rBig, rSmall, h, segs) {
  return w.Manifold.cylinder(h, rSmall, rBig, segs);
}

const hexR = (s) => s / 2 / Math.cos(30 * DEG);

export function buildBolt(w, p, settings) {
  const { Manifold } = w;
  const spec = threadSpec(p);
  const { D, P, trap, row } = spec;
  const std = p.standardDims === true && !!row;
  const L = Number(p.length);
  const shankL = Math.max(0, Number(p.shank) || 0);
  const segs = segmentsFor(D * 2, settings);
  const offset = threadOffset(p, settings, spec, false);
  const thr = threadedRod(w, { D, P, trap, starts: spec.starts, acme: spec.acme, length: L, offset, hand: p.hand, mode: p.mode, settings });
  const { rod, R, rMinor } = thr;
  let shaft = rod;
  if (p.leadIn) {
    const ch = Math.min(P, L / 4);
    // ponta superior chanfrada
    const keep = Manifold.cylinder(L - ch, R + 1, R + 1, segs).add(
      chamferCone(w, R + 0.01, rMinor - 0.1, ch, segs).rotate([180, 0, 0]).translate([0, 0, L]),
    );
    shaft = shaft.intersect(keep);
    if (p.head === 'none') {
      const keep2 = Manifold.cylinder(L - ch, R + 1, R + 1, segs).translate([0, 0, ch]).add(chamferCone(w, R + 0.01, rMinor - 0.1, ch, segs));
      shaft = shaft.intersect(keep2);
    }
  }
  const s = row ? row.s : D * 1.6;
  let head = null;
  let hh = 0;
  const recess = (depth, sa) => Manifold.cylinder(depth + 0.01, hexR(sa), hexR(sa), 6).translate([0, 0, -0.01]);
  if (p.head === 'hex') {
    hh = std ? row.kHex : 0.7 * D;
    head = Manifold.cylinder(hh, hexR(s), hexR(s), 6);
  } else if (p.head === 'socket') {
    hh = std ? row.k : D;
    const dk = std ? row.dk : 1.5 * D + 1;
    const sa = row ? row.sa : D * 0.5;
    head = Manifold.cylinder(hh, dk / 2, dk / 2, segs).subtract(recess(0.5 * D, sa));
  } else if (p.head === 'pan') {
    hh = 0.6 * D;
    const dk = 2 * D;
    const ch = hh * 0.5;
    const sa = row ? row.sa : D * 0.5;
    head = Manifold.cylinder(hh - ch, dk / 2, dk / 2, segs)
      .add(Manifold.cylinder(ch, dk / 2, dk / 2 - ch, segs).translate([0, 0, hh - ch]))
      .subtract(recess(0.4 * D, sa));
  } else if (p.head === 'countersunk') {
    // cabeça escareada 90°: face plana em Z=0, cone até o Ø nominal
    const dk = row ? row.dkCsk : 2 * D;
    hh = (dk - D) / 2;
    const sa = row ? row.saCsk : D * 0.4;
    head = Manifold.cylinder(hh, dk / 2, R, segs).subtract(recess(Math.min(0.6 * D, hh * 0.9), sa));
  }
  let body = shaft.translate([0, 0, hh + shankL - (head || shankL ? 0.01 : 0)]);
  if (shankL > 0) body = body.add(Manifold.cylinder(shankL + 0.01, R, R, segs).translate([0, 0, hh - (head ? 0.01 : 0)]));
  if (head) body = head.add(body);
  const eng = threadEngineering(p, spec, thr, false);
  eng.title = 'Parafuso';
  eng.rows.push(['Comprimento roscado', L, L], ['Haste lisa', shankL, shankL], ['Altura da cabeça', hh, hh]);
  if (row && row.typical.size && std) eng.note = 'Algumas medidas deste tamanho são típicas de catálogo, não da norma.';
  return { m: body, meta: { threadAxes: [[0, 0, 1]], engineering: eng }, warnings: threadWarnings(p, D, trap) };
}

// Negativo exato do parafuso para abrir uma passagem roscada na posição dele.
// A margem é radial: 0,05 mm aumenta todos os raios da rosca em 0,05 mm.
export function buildBoltHole(w, p, settings) {
  const { Manifold } = w;
  const spec = threadSpec(p);
  const { D, P, trap, row } = spec;
  const std = p.standardDims === true && !!row;
  const margin = Math.max(0, Number(p.margin) || 0);
  const threadL = Math.max(0.01, Number(p.length));
  const shankL = Math.max(0, Number(p.shank) || 0);
  const segs = segmentsFor(D + 2 * margin, settings);
  const offset = threadOffset(p, settings, spec, false) + 2 * margin;
  const thr = threadedRod(w, { D, P, trap, starts: spec.starts, acme: spec.acme, length: threadL, offset, hand: p.hand, mode: p.mode, settings });
  const s = row ? row.s : D * 1.6;
  let hh = 0;
  let head = null;
  if (p.head === 'hex') {
    hh = std ? row.kHex : 0.7 * D;
    head = Manifold.cylinder(hh + 2 * margin, hexR(s) + margin, hexR(s) + margin, 6).translate([0, 0, -margin]);
  } else if (p.head === 'socket') {
    hh = std ? row.k : D;
    const dk = std ? row.dk : 1.5 * D + 1;
    head = Manifold.cylinder(hh + 2 * margin, dk / 2 + margin, dk / 2 + margin, segmentsFor(dk + 2 * margin, settings)).translate([0, 0, -margin]);
  } else if (p.head === 'pan') {
    hh = 0.6 * D;
    const dk = 2 * D;
    head = Manifold.cylinder(hh + 2 * margin, dk / 2 + margin, dk / 2 + margin, segmentsFor(dk + 2 * margin, settings)).translate([0, 0, -margin]);
  } else if (p.head === 'countersunk') {
    const dk = row ? row.dkCsk : 2 * D;
    hh = (dk - D) / 2;
    head = Manifold.cylinder(hh + 2 * margin, dk / 2 + margin, D / 2 + margin, segmentsFor(dk + 2 * margin, settings)).translate([0, 0, -margin]);
  }
  let shaft = thr.rod.translate([0, 0, hh + shankL - (head || shankL ? 0.01 : 0)]);
  if (shankL > 0) shaft = shaft.add(Manifold.cylinder(shankL + 0.01, thr.R, thr.R, segs).translate([0, 0, hh - (head ? 0.01 : 0)]));
  const m = p.includeHead && head ? head.add(shaft) : shaft;
  return {
    m,
    meta: { tool: true, threadAxes: [[0, 0, 1]], engineering: { title: 'Furo roscado gerado pelo parafuso', rows: [['Ø nominal', D], ['Passo', P], ['Margem radial', margin], ['Ø maior do molde', 2 * thr.R]] } },
    warnings: threadWarnings(p, D, trap),
  };
}

export function buildNut(w, p, settings) {
  const { Manifold } = w;
  const spec = threadSpec(p);
  const { D, P, trap, row } = spec;
  const lsNut = spec.screw?.nut?.type === 'hex' ? spec.screw.nut : null;
  const s = row ? row.s : lsNut ? lsNut.s : D * 1.6;
  const stdH = row ? (p.standardDims === true ? row.m : row.mDin) : lsNut ? lsNut.m : 0.8 * D;
  const H = Number(p.height) > 0 ? Number(p.height) : stdH;
  const segs = segmentsFor(D * 2, settings);
  let nut = Manifold.cylinder(H, hexR(s), hexR(s), 6);
  const offset = threadOffset(p, settings, spec, true);
  const thr = threadedRod(w, { D, P, trap, starts: spec.starts, acme: spec.acme, length: H + 2, offset, internal: true, hand: p.hand, mode: p.mode, settings });
  const { rod, R } = thr;
  nut = nut.subtract(rod.translate([0, 0, -1]));
  // escareado nas duas faces para a rosca entrar fácil
  const cs = Math.min(P * 0.6, H / 4);
  nut = nut.subtract(chamferCone(w, R + cs, R - 0.01, cs + 0.01, segs).rotate([180, 0, 0]).translate([0, 0, cs]));
  nut = nut.subtract(chamferCone(w, R + cs, R - 0.01, cs + 0.01, segs).translate([0, 0, H - cs]));
  const eng = threadEngineering(p, spec, thr, true);
  eng.title = 'Porca sextavada';
  eng.standard += p.standardDims === true ? ' · ISO 4032' : ' · DIN 934';
  eng.rows.push(['Chave (s)', s, s], ['Altura', stdH, H]);
  return { m: nut, meta: { threadAxes: [[0, 0, 1]], engineering: eng }, warnings: threadWarnings(p, D, trap) };
}

export function buildThreadedHole(w, p, settings) {
  const spec = threadSpec(p);
  const { D, P } = spec;
  const depth = Number(p.depth);
  const segs = segmentsFor(D * 2, settings);
  const offset = threadOffset(p, settings, spec, true);
  const thr = threadedRod(w, { D, P, trap: spec.trap, starts: spec.starts, acme: spec.acme, length: depth + 1, offset, internal: true, hand: p.hand, mode: p.mode, settings });
  const cs = Math.min(P * 0.6, depth / 4);
  const hole = thr.rod.add(chamferCone(w, thr.R + cs, thr.R - 0.01, cs + 1, segs).translate([0, 0, depth - cs]));
  return {
    m: hole,
    meta: { threadAxes: [[0, 0, 1]], tool: true, engineering: threadEngineering(p, spec, thr, true) },
    warnings: ['Ferramenta: a boca do furo fica em Z = profundidade. Posicione e use "Subtrair".'],
  };
}

// Rosca avulsa: barra roscada (externa) ou bucha roscada (interna)
export function buildThread(w, p, settings) {
  const { Manifold } = w;
  if (p.kind !== 'internal') {
    const r = buildBolt(w, { ...p, head: 'none', shank: 0 }, settings);
    r.meta.engineering.title = 'Rosca externa';
    return r;
  }
  const spec = threadSpec(p);
  const { D, P, trap } = spec;
  const L = Number(p.length);
  const od = Number(p.outerD) > 0 ? Number(p.outerD) : D * 1.6 + 2;
  const segs = segmentsFor(od, settings);
  const offset = threadOffset(p, settings, spec, true);
  const thr = threadedRod(w, { D, P, trap, starts: spec.starts, acme: spec.acme, length: L + 2, offset, internal: true, hand: p.hand, mode: p.mode, settings });
  let m = Manifold.cylinder(L, od / 2, od / 2, segs).subtract(thr.rod.translate([0, 0, -1]));
  const cs = Math.min(P * 0.6, L / 4);
  const ss = segmentsFor(D * 2, settings);
  m = m.subtract(chamferCone(w, thr.R + cs, thr.R - 0.01, cs + 0.01, ss).rotate([180, 0, 0]).translate([0, 0, cs]));
  m = m.subtract(chamferCone(w, thr.R + cs, thr.R - 0.01, cs + 0.01, ss).translate([0, 0, L - cs]));
  const warnings = threadWarnings(p, D, trap);
  if (od / 2 - thr.R < 1) warnings.push('Parede da bucha muito fina (< 1 mm).');
  const eng = threadEngineering(p, spec, thr, true);
  eng.rows.push(['Comprimento roscado', L, L], ['Ø externo da bucha', od, od]);
  return { m, meta: { threadAxes: [[0, 0, 1]], engineering: eng }, warnings };
}
