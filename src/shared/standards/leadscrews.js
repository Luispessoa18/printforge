// Fusos e barras roscadas comuns em eixos lineares (mm).
// d = Ø nominal, pitch = passo entre filetes, starts = entradas (avanço = passo × entradas),
// profile: 'iso' (60°, métrica/UNC), 'trap' (30°, DIN 103) ou 'acme' (29°).
// nut: porca usada no carro — 'hex' (s = chave, m = altura), 'flange' (porca de latão com flange e 4 furos).
const IN = 25.4;

const T8_NUT = { type: 'flange', bodyD: 10.2, flangeD: 22, flangeT: 3.5, length: 15, holeD: 3.5, holePCD: 16, holes: 4 };
const TR10_NUT = { type: 'flange', bodyD: 15, flangeD: 30, flangeT: 5, length: 25, holeD: 4.5, holePCD: 22, holes: 4 };
const TR12_NUT = { type: 'flange', bodyD: 18, flangeD: 36, flangeT: 6, length: 30, holeD: 5.5, holePCD: 26, holes: 4 };
const hexNut = (s, m) => ({ type: 'hex', s, m });

export const LEADSCREWS = {
  T8_8: { label: 'T8 · avanço 8 (4 entradas)', d: 8, pitch: 2, starts: 4, profile: 'trap', nut: T8_NUT },
  T8_4: { label: 'T8 · avanço 4 (2 entradas)', d: 8, pitch: 2, starts: 2, profile: 'trap', nut: T8_NUT },
  T8_2: { label: 'T8 · avanço 2 (1 entrada)', d: 8, pitch: 2, starts: 1, profile: 'trap', nut: T8_NUT },
  T8_1: { label: 'T8 · avanço 1 (1 entrada)', d: 8, pitch: 1, starts: 1, profile: 'trap', nut: T8_NUT },
  TR10x2: { label: 'Tr10×2', d: 10, pitch: 2, starts: 1, profile: 'trap', nut: TR10_NUT },
  TR12x3: { label: 'Tr12×3', d: 12, pitch: 3, starts: 1, profile: 'trap', nut: TR12_NUT },
  TR16x4: { label: 'Tr16×4', d: 16, pitch: 4, starts: 1, profile: 'trap', nut: hexNut(24, 16) },
  M5: { label: 'Barra M5', d: 5, pitch: 0.8, starts: 1, profile: 'iso', nut: hexNut(8, 4) },
  M6: { label: 'Barra M6', d: 6, pitch: 1, starts: 1, profile: 'iso', nut: hexNut(10, 5) },
  M8: { label: 'Barra M8', d: 8, pitch: 1.25, starts: 1, profile: 'iso', nut: hexNut(13, 6.5) },
  M10: { label: 'Barra M10', d: 10, pitch: 1.5, starts: 1, profile: 'iso', nut: hexNut(16, 8) },
  M12: { label: 'Barra M12', d: 12, pitch: 1.75, starts: 1, profile: 'iso', nut: hexNut(18, 10) },
  UNC1_4: { label: '1/4"-20 UNC', d: 0.25 * IN, pitch: IN / 20, starts: 1, profile: 'iso', nut: hexNut((7 / 16) * IN, (7 / 32) * IN) },
  UNC5_16: { label: '5/16"-18 UNC', d: (5 / 16) * IN, pitch: IN / 18, starts: 1, profile: 'iso', nut: hexNut(0.5 * IN, (17 / 64) * IN) },
  UNC3_8: { label: '3/8"-16 UNC', d: 0.375 * IN, pitch: IN / 16, starts: 1, profile: 'iso', nut: hexNut((9 / 16) * IN, (21 / 64) * IN) },
  UNC1_2: { label: '1/2"-13 UNC', d: 0.5 * IN, pitch: IN / 13, starts: 1, profile: 'iso', nut: hexNut(0.75 * IN, (7 / 16) * IN) },
  ACME1_4_16: { label: '1/4"-16 ACME', d: 0.25 * IN, pitch: IN / 16, starts: 1, profile: 'acme', nut: hexNut((7 / 16) * IN, 0.375 * IN) },
  ACME3_8_8: { label: '3/8"-8 ACME (2 entradas)', d: 0.375 * IN, pitch: IN / 8, starts: 2, profile: 'acme', nut: hexNut((5 / 8) * IN, 0.5 * IN) },
  ACME3_8_12: { label: '3/8"-12 ACME', d: 0.375 * IN, pitch: IN / 12, starts: 1, profile: 'acme', nut: hexNut((9 / 16) * IN, (21 / 64) * IN) },
  ACME1_2_10: { label: '1/2"-10 ACME', d: 0.5 * IN, pitch: IN / 10, starts: 1, profile: 'acme', nut: hexNut(0.75 * IN, 0.5 * IN) },
};

export const leadOf = (k) => (LEADSCREWS[k] ? LEADSCREWS[k].pitch * LEADSCREWS[k].starts : 0);
export const leadscrewOptions = Object.entries(LEADSCREWS).map(([value, s]) => ({ value, label: `${s.label} · ${+(s.pitch * s.starts).toFixed(3)} mm/volta` }));

// rolamentos lineares LMxUU: Ø do eixo -> [Ø externo, comprimento]
export const LM_BEARINGS = { 6: [12, 19], 8: [15, 24], 10: [19, 29], 12: [21, 30], 16: [28, 37] };
