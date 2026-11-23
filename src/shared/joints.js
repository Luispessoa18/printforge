export const JOINT_TYPES = {
  fixed: { label: 'Fixa', dof: '0R · 0T', fields: [] },
  hinge: { label: 'Dobradiça / revoluta', dof: '1R · 0T', fields: ['angle'] },
  prismatic: { label: 'Prismática (guia)', dof: '0R · 1T', fields: ['offset'] },
  concentric: { label: 'Cilíndrica / concêntrica', dof: '1R · 1T', fields: ['angle', 'offset'] },
  sliding: { label: 'Pino em rasgo', dof: '1R · 1T', fields: ['angle', 'offset'] },
  universal: { label: 'Universal (cardan)', dof: '2R · 0T', fields: ['tiltX', 'tiltY'] },
  ball: { label: 'Esférica (rótula)', dof: '3R · 0T', fields: ['tiltX', 'tiltY', 'angle'] },
};

export const JOINT_FIELDS = {
  angle: { label: 'Giro Z', unit: '°', min: 'angleMin', max: 'angleMax', lo: -180, hi: 180 },
  tiltX: { label: 'Inclinação X', unit: '°', min: 'tiltXMin', max: 'tiltXMax', lo: -90, hi: 90 },
  tiltY: { label: 'Inclinação Y', unit: '°', min: 'tiltYMin', max: 'tiltYMax', lo: -90, hi: 90 },
  offset: { label: 'Curso', unit: 'mm', min: 'offsetMin', max: 'offsetMax', lo: -50, hi: 50 },
};

export function boundedJoint(mate) {
  const out = { ...mate };
  for (const key of JOINT_TYPES[mate.type]?.fields || []) {
    const f = JOINT_FIELDS[key];
    const lo = Number.isFinite(mate[f.min]) ? mate[f.min] : f.lo;
    const hi = Number.isFinite(mate[f.max]) ? Math.max(lo, mate[f.max]) : Math.max(lo, f.hi);
    out[key] = Math.max(lo, Math.min(hi, Number.isFinite(mate[key]) ? mate[key] : 0));
  }
  return out;
}
