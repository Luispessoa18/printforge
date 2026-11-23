import * as THREE from 'three';
import { matrixOf, tFromMatrix } from '../geom.js';
import { poseAt } from './kinematics.js';

// Caixas filtram candidatos; apenas volume sólido compartilhado é interferência.
export async function scanCollisions({ objects, results, settings, intersect, model = null, samples = 48, duration = 2, threshold = 0.05, onProgress, cancelled = () => false, pairFilter = () => true }) {
  const eligible = objects.filter((o) => o.visible !== false && !o.tool && !results[o.id]?.meta?.tool);
  const skipped = eligible.filter((o) => !results[o.id]?.solid || results[o.id]?.pending || results[o.id]?.error);
  const live = eligible.filter((o) => !skipped.includes(o) && results[o.id]?.bbox);
  const count = model ? Math.max(2, Math.round(samples)) : 1;
  const span = model && Number.isFinite(model.tMax) ? Math.min(duration, model.tMax) : duration;
  const hits = new Map();
  for (let k = 0; k < count; k++) {
    if (cancelled()) return null;
    const t = count === 1 ? 0 : span * k / (count - 1);
    const poses = model ? poseAt(model, t).poses : new Map();
    const placed = live.map((o) => {
      const m = matrixOf(o.t);
      if (poses.has(o.id)) m.premultiply(poses.get(o.id));
      const bb = results[o.id].bbox;
      return { o, t: tFromMatrix(m), box: new THREE.Box3(new THREE.Vector3(...bb[0]), new THREE.Vector3(...bb[1])).applyMatrix4(m) };
    });
    for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
      if (cancelled()) return null;
      const a = placed[i], b = placed[j];
      // Peças de uma mesma transmissão sincronizadora se interpenetram de forma
      // intencional no modelo aproximado dos dentes (correia/polia/estriado).
      if (a.o.transmissionGroup && a.o.transmissionGroup === b.o.transmissionGroup) continue;
      if (!pairFilter(a.o, b.o)) continue;
      if (k > 0 && !poses.has(a.o.id) && !poses.has(b.o.id)) continue;
      if (!a.box.intersectsBox(b.box)) continue;
      const { volume } = await intersect({ a: { node: a.o.node, t: a.t }, b: { node: b.o.node, t: b.t }, settings });
      if (!Number.isFinite(volume)) throw new Error('Não foi possível medir a interseção dos sólidos.');
      if (volume <= threshold) continue;
      const key = a.o.id + '|' + b.o.id;
      const prev = hits.get(key);
      hits.set(key, { aId: a.o.id, bId: b.o.id, a: a.o.name, b: b.o.name, volume: Math.max(volume, prev?.volume || 0), t: prev?.t ?? t });
    }
    onProgress?.((k + 1) / count);
  }
  return { hits: [...hits.values()].sort((a, b) => a.t - b.t || b.volume - a.volume), skipped: skipped.map((o) => o.name), samples: count, duration: model ? span : 0 };
}
