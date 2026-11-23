import { validateProfile } from '../shared/sketch.js';

export function buildSketch(w, p) {
  const points = validateProfile(JSON.parse(p.points));
  if (!Number.isFinite(p.height) || p.height <= 0) throw new Error('A extrusão deve ser maior que zero.');
  return { m: new w.CrossSection([points], 'Positive').extrude(p.height), meta: {}, warnings: [] };
}
