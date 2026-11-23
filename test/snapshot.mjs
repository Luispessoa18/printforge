// Gera/valida volumes de referência dos geradores antigos (regressão de compatibilidade).
import Module from 'manifold-3d';
import fs from 'fs';
import { createCore } from '../src/kernel/core.js';
import { DEFAULT_SETTINGS } from '../src/shared/catalog.js';

// params exatamente como eram salvos em projetos v1 (sem os campos novos)
export const LEGACY = [
  ['bolt', { size: 'M6', diameter: 6, pitch: 1, profile: 'iso', length: 20, head: 'hex', leadIn: true, clearance: '' }],
  ['bolt', { size: 'M3', diameter: 6, pitch: 1, profile: 'iso', length: 20, head: 'socket', leadIn: true, clearance: '' }],
  ['bolt', { size: 'M10', diameter: 6, pitch: 1, profile: 'iso', length: 20, head: 'pan', leadIn: true, clearance: '' }],
  ['bolt', { size: 'custom', diameter: 8, pitch: 2, profile: 'trap', length: 20, head: 'none', leadIn: true, clearance: '' }],
  ['nut', { size: 'M6', diameter: 6, pitch: 1, profile: 'iso', height: 0, clearance: '' }],
  ['nut', { size: 'M3', diameter: 6, pitch: 1, profile: 'iso', height: 0, clearance: '' }],
  ['threadedHole', { size: 'M6', diameter: 6, pitch: 1, profile: 'iso', depth: 12, clearance: '' }],
  ['heatSet', { size: 'M3', extraDepth: 1 }],
  ['gear', { style: 'spur', module: 1.5, teeth: 20, pressureAngle: 20, helixAngle: 20, thickness: 8, boreType: 'round', bore: 5, hubD: 0, hubH: 5, clearance: '' }],
  ['gear', { style: 'herringbone', module: 1.5, teeth: 20, pressureAngle: 20, helixAngle: 20, thickness: 8, boreType: 'd', bore: 5, hubD: 14, hubH: 5, clearance: '' }],
  ['internalGear', { module: 1.5, teeth: 40, pressureAngle: 20, thickness: 8, rim: 5, clearance: '' }],
  ['rack', { module: 1.5, teeth: 15, pressureAngle: 20, thickness: 8, base: 5, clearance: '' }],
  // antes dos furos/reforço/cantos das dobradiças e do rolo em barril
  ['hingePip', { length: 40, knuckles: 5, diameter: 8, leafWidth: 15, thickness: 3, clearance: '' }],
  ['hingePin', { length: 40, knuckles: 5, diameter: 8, pinD: 3, leafWidth: 15, thickness: 3, clearance: '' }],
  ['livingHinge', { width: 20, leafLength: 20, thickness: 3, hingeLength: 6, hingeThickness: 0.5 }],
  ['bearing', { bore: 8, od: 32, height: 10, clearance: '' }],
];

export async function legacyVolumes(handlers, settings) {
  const out = [];
  for (const [gen, params] of LEGACY) {
    const r = await handlers.evaluate({ node: { type: 'gen', gen, params }, settings });
    out.push(+r.volume.toFixed(3));
  }
  return out;
}

if (process.argv[2] === '--write') {
  const w = await Module(); w.setup();
  const { handlers } = createCore(w);
  const vols = await legacyVolumes(handlers, DEFAULT_SETTINGS);
  fs.writeFileSync('test/legacy-volumes.json', JSON.stringify(vols, null, 1));
  console.log(vols);
}
