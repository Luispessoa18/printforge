// Biblioteca de motores (mm). O padrão NEMA define a flange; comprimento do corpo, eixo e furação
// variam por fabricante, então cada modelo traz variantes e os valores mais comuns de mercado.
// Motores DC e servos não têm norma: medidas típicas de catálogo.
// Convenção local: face de montagem em Z = comprimento do corpo, eixo saindo para +Z
// (servos: corpo em pé, abas de fixação no plano Z = tabs.z, eixo para +Z).

const nema = (label, flange, corner, spacing, thread, d, depth, pilot, shaft, lengths, def) => ({
  label, kind: 'nema', group: 'Passo', flange, corner,
  holes: { spacing, d, thread, depth },
  pilot, shaft,
  variants: Object.fromEntries(lengths.map((L) => [String(L), { L }])),
  defaultVariant: String(def),
});

export const MOTORS = {
  nema8: nema('NEMA 8', 20.3, 2, 16, 'M2', 2, 2.5, { d: 15, h: 1.5 }, { d: 4, L: 10, flat: 0.5, flatL: 8 }, [30, 38], 30),
  nema11: nema('NEMA 11', 28.2, 2.5, 23, 'M2_5', 2.5, 3, { d: 22, h: 2 }, { d: 5, L: 20, flat: 0.5, flatL: 15 }, [32, 45, 51], 32),
  nema14: nema('NEMA 14', 35.2, 3, 26, 'M3', 3, 3.5, { d: 22, h: 2 }, { d: 5, L: 20, flat: 0.5, flatL: 15 }, [28, 34, 52], 34),
  nema17: nema('NEMA 17', 42.3, 4, 31, 'M3', 3, 4.5, { d: 22, h: 2 }, { d: 5, L: 24, flat: 0.5, flatL: 15 }, [34, 40, 48, 60], 40),
  nema23: nema('NEMA 23', 56.4, 5, 47.14, 'M5', 5.1, 5, { d: 38.1, h: 1.6 }, { d: 6.35, L: 21, flat: 0.5, flatL: 15 }, [41, 56, 76], 56),
  byj48: {
    label: '28BYJ-48', kind: 'byj', group: 'Passo',
    body: { d: 28, h: 19 },
    ears: { spacing: 35, hole: 4.2, width: 7, t: 0.8 },
    shaftOffset: 8, // eixo deslocado do centro do corpo (+Y)
    boss: { d: 9, h: 1.5 },
    shaft: { d: 5, L: 10, flats: 3, flatL: 6 },
    wireBox: { w: 14.6, depth: 17, h: 16.5 }, // caixa azul dos fios (lado -Y)
    variants: { std: { label: 'Padrão (5 V / 12 V)' } },
    defaultVariant: 'std',
  },
  dc130: {
    label: 'DC 130', kind: 'dc', group: 'DC',
    body: { d: 20, flat: 15, L: 25 }, rear: { d: 10, h: 2 },
    boss: { d: 6.15, h: 1.6 }, shaft: { d: 2, L: 8 },
    holes: { spacing: 12, thread: 'M2', d: 2.2, depth: 3 },
    variants: { std: { label: 'Padrão' } }, defaultVariant: 'std',
  },
  dc370: {
    label: 'DC 370', kind: 'dc', group: 'DC',
    body: { d: 24.4, flat: 0, L: 30.5 }, rear: { d: 12, h: 2 },
    boss: { d: 10, h: 2.3 }, shaft: { d: 2.3, L: 11 },
    holes: { spacing: 17, thread: 'M2_5', d: 2.5, depth: 3 },
    variants: { std: { label: 'Padrão' } }, defaultVariant: 'std',
  },
  dc775: {
    label: 'DC 775', kind: 'dc', group: 'DC',
    body: { d: 42, flat: 0, L: 66.7 }, rear: { d: 18, h: 4 },
    boss: { d: 17.5, h: 4.5 }, shaft: { d: 5, L: 17, flat: 0.5, flatL: 12 },
    holes: { spacing: 29, thread: 'M4', d: 4, depth: 5 },
    variants: { std: { label: 'Padrão' } }, defaultVariant: 'std',
  },
  sg90: {
    label: 'Micro servo SG90', kind: 'servo', group: 'Servo',
    body: { w: 22.5, d: 12.2, h: 22.7 },
    tabs: { span: 32.2, t: 2.5, z: 15.9, holes: [[-13.9, 0], [13.9, 0]], hole: 2, thread: 'M2' },
    top: { d: 11.8, h: 4 }, output: { x: 5.35, d: 4.8, L: 3.2 },
    variants: { std: { label: 'Padrão' } }, defaultVariant: 'std',
  },
  mg90s: {
    label: 'Servo MG90S', kind: 'servo', group: 'Servo',
    body: { w: 22.8, d: 12.2, h: 22.5 },
    tabs: { span: 32.5, t: 2.5, z: 15.9, holes: [[-14, 0], [14, 0]], hole: 2, thread: 'M2' },
    top: { d: 11.8, h: 4.5 }, output: { x: 5.5, d: 4.8, L: 3.5 },
    variants: { std: { label: 'Padrão' } }, defaultVariant: 'std',
  },
  mg996r: {
    label: 'Servo MG996R', kind: 'servo', group: 'Servo',
    body: { w: 40.7, d: 19.7, h: 37 },
    tabs: { span: 54.5, t: 2.5, z: 26.6, holes: [[-24.75, -5], [-24.75, 5], [24.75, -5], [24.75, 5]], hole: 4.2, thread: 'M4' },
    top: { d: 20, h: 5.9 }, output: { x: 10.2, d: 5.9, L: 4 },
    variants: { std: { label: 'Padrão' } }, defaultVariant: 'std',
  },
};

export const motorOptions = Object.entries(MOTORS).map(([k, m]) => ({ value: k, label: m.label }));
export const variantOptions = (model) =>
  Object.entries(MOTORS[model]?.variants || {}).map(([k, v]) => ({ value: k, label: v.label || `${k} mm` }));
