// Tabela métrica ISO (mm), compartilhada entre UI e kernel.
// Fontes: ISO 261 (passos), ISO 273 (furo passante fino/médio/grosso), ISO 4032 (porca sextavada),
// DIN 934 (altura de porca usada pelas versões antigas do PrintForge), ISO 4762 (cabeça cilíndrica Allen),
// ISO 4017 (cabeça sextavada), ISO 10642 (cabeça escareada 90°), ISO 7089 (arruela).
// Campos listados em `typical` não existem na norma para aquele tamanho: são valores típicos de catálogo.

const COLS = ['d', 'P', 'Pf', 'tap', 'cF', 'cM', 'cC', 's', 'm', 'mDin', 'dk', 'k', 'sa', 'kHex', 'dkCsk', 'saCsk', 'dw'];
const HEADS_TYP = 'dk k sa kHex dkCsk saCsk dw';
const CSK_TYP = 'dkCsk saCsk';

//          d    P     Pf    tap   cF    cM    cC    s     m     mDin  dk   k    sa   kHex dkCsk  saCsk dw
const ROWS = {
  M1:    [[1,   0.25, 0.2,  0.75, 1.1,  1.2,  1.3,  2.5,  0.8,  0.8,  2,   1,   0.9, 0.7, 2,     0.9,  2.5], HEADS_TYP],
  M1_2:  [[1.2, 0.25, 0.2,  0.95, 1.3,  1.4,  1.5,  3,    1,    1,    2.3, 1.2, 1,   0.8, 2.4,   1,    3], HEADS_TYP],
  M1_4:  [[1.4, 0.3,  0.2,  1.1,  1.5,  1.6,  1.8,  3,    1.2,  1.2,  2.6, 1.4, 1.3, 1,   2.8,   1.3,  3], HEADS_TYP],
  M1_6:  [[1.6, 0.35, 0.2,  1.25, 1.7,  1.8,  2,    3.2,  1.3,  1.3,  3,   1.6, 1.5, 1.1, 3.2,   1.3,  4], CSK_TYP],
  M2:    [[2,   0.4,  0.25, 1.6,  2.2,  2.4,  2.6,  4,    1.6,  1.6,  3.8, 2,   1.5, 1.4, 4,     1.3,  5], CSK_TYP],
  M2_5:  [[2.5, 0.45, 0.35, 2.05, 2.7,  2.9,  3.1,  5,    2,    2,    4.5, 2.5, 2,   1.7, 5,     1.5,  6], CSK_TYP],
  M3:    [[3,   0.5,  0.35, 2.5,  3.2,  3.4,  3.6,  5.5,  2.4,  2.4,  5.5, 3,   2.5, 2,   6.72,  2,    7]],
  M4:    [[4,   0.7,  0.5,  3.3,  4.3,  4.5,  4.8,  7,    3.2,  3.2,  7,   4,   3,   2.8, 8.96,  2.5,  9]],
  M5:    [[5,   0.8,  0.5,  4.2,  5.3,  5.5,  5.8,  8,    4.7,  4,    8.5, 5,   4,   3.5, 11.2,  3,    10]],
  M6:    [[6,   1,    0.75, 5,    6.4,  6.6,  7,    10,   5.2,  5,    10,  6,   5,   4,   13.44, 4,    12]],
  M8:    [[8,   1.25, 1,    6.8,  8.4,  9,    10,   13,   6.8,  6.5,  13,  8,   6,   5.3, 17.92, 5,    16]],
  M10:   [[10,  1.5,  1.25, 8.5,  10.5, 11,   12,   16,   8.4,  8,    16,  10,  8,   6.4, 22.4,  6,    20]],
  M12:   [[12,  1.75, 1.5,  10.2, 13,   13.5, 14.5, 18,   10.8, 10,   18,  12,  10,  7.5, 26.88, 8,    24]],
  M14:   [[14,  2,    1.5,  12,   15,   15.5, 16.5, 21,   12.8, 11,   21,  14,  12,  8.8, 30.8,  10,   28]],
  M16:   [[16,  2,    1.5,  14,   17,   17.5, 18.5, 24,   14.8, 13,   24,  16,  14,  10,  33.6,  10,   30]],
  M20:   [[20,  2.5,  1.5,  17.5, 21,   22,   24,   30,   18,   16,   30,  20,  17,  12.5, 40.32, 12,  37]],
};

export const ISO_METRIC = Object.fromEntries(
  Object.entries(ROWS).map(([key, [vals, typ]]) => {
    const row = Object.fromEntries(COLS.map((c, i) => [c, vals[i]]));
    return [key, { key, label: key.replace('_', '.'), ...row, typical: new Set((typ || '').split(' ').filter(Boolean)) }];
  }),
);

export const metricRow = (key) => ISO_METRIC[key] || null;
export const metricKeys = Object.keys(ISO_METRIC);

// Geometria básica ISO 68-1 (perfil de 60°)
export function isoThreadDims(d, P) {
  return { H: 0.866025 * P, d2: d - 0.649519 * P, d1: d - 1.082532 * P, d3: d - 1.226869 * P };
}

// Desvios aproximados da ISO 965 para tolerância 6g (externa) / 6H (interna), no diâmetro primitivo (mm).
// Retorna o deslocamento do diâmetro até o meio da zona de tolerância (negativo = menos material na externa).
export function iso965Offset(d, P, internal) {
  const Td2 = (90 * P ** 0.4 * d ** 0.1) / 1000; // grau 6, externa
  if (internal) return (1.32 * Td2) / 2; // 6H: EI = 0
  const es = -(15 + 11 * P) / 1000; // posição g
  return es - Td2 / 2;
}

// Furo passante ISO 273
export const CLEARANCE_FIT = { fine: 'cF', medium: 'cM', coarse: 'cC' };

// Insertos de latão (heat-set): [furo Ø, profundidade]
export const HEATSET = {
  M2: [3.2, 4], M2_5: [3.6, 5], M3: [4.0, 5.7], M4: [5.6, 8.1], M5: [6.4, 9.5], M6: [8.0, 12.7], M8: [9.7, 12.7],
};

// Formato antigo [passo, chave sextavada, chave Allen, altura da porca DIN 934]
export const METRIC = Object.fromEntries(Object.values(ISO_METRIC).map((r) => [r.key, [r.P, r.s, r.sa, r.mDin]]));
