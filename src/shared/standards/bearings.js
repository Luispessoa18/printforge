// Rolamentos comuns em impressão 3D e robótica (mm): d = furo, D = externo, B = largura
export const BEARINGS = {
  '608': { d: 8, D: 22, B: 7, label: '608 (skate)' },
  '688': { d: 8, D: 16, B: 5, label: '688' },
  '625': { d: 5, D: 16, B: 5, label: '625' },
  '605': { d: 5, D: 14, B: 5, label: '605' },
  '623': { d: 3, D: 10, B: 4, label: '623' },
  '626': { d: 6, D: 19, B: 6, label: '626' },
  '684': { d: 4, D: 9, B: 4, label: '684' },
  MR105: { d: 5, D: 10, B: 4, label: 'MR105' },
  '6000': { d: 10, D: 26, B: 8, label: '6000' },
  '6001': { d: 12, D: 28, B: 8, label: '6001' },
  '6200': { d: 10, D: 30, B: 9, label: '6200' },
  '61800': { d: 10, D: 19, B: 5, label: '61800' },
  LM8UU: { d: 8, D: 15, B: 24, label: 'LM8UU (linear)' },
};
export const bearingOptions = Object.entries(BEARINGS).map(([k, b]) => ({ value: k, label: `${b.label} · ${b.d}×${b.D}×${b.B}` }));
