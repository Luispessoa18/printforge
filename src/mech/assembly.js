import * as THREE from 'three';
import { matrixOf, tFromMatrix } from '../geom.js';
import { JOINT_TYPES, boundedJoint } from '../shared/joints.js';

// Vínculos de montagem (mates). Cada peça pode ter `mate` apontando para uma peça-base:
//   concentric  eixo B (da peça) sobre o eixo A (da base); livres: deslocamento ao longo do eixo e giro
//               em torno dele (é também a articulação de rotação usada pela simulação)
//   fixed       transformação relativa rígida (agrupar / fixar uma peça em relação a outra)
// Eixos (features) vêm de result.meta.features, achados pelo nome; o `fa`/`fb` salvo é a cópia de reserva.
// Resolução em árvore: a base posiciona a peça; se o usuário move a peça (e não a base), o vínculo
// absorve o movimento (novo deslocamento/giro, ou nova posição relativa) e a peça volta para o eixo.

export const ORIGIN_FEATURE = { name: 'Origem (eixo Z da peça)', o: [0, 0, 0], d: [0, 0, 1] };

export function featuresOf(results, id) {
  return [...(results?.[id]?.meta?.features || []), ORIGIN_FEATURE];
}

const Z = new THREE.Vector3(0, 0, 1);

// matriz só com posição e rotação
function rigid(t) {
  const m = matrixOf({ ...t, scale: [1, 1, 1] });
  return m;
}

// referencial do eixo, levando em conta a escala da peça (origem escalada, direção normalizada)
function frame(f, scale = [1, 1, 1]) {
  const o = new THREE.Vector3(f.o[0] * scale[0], f.o[1] * scale[1], f.o[2] * scale[2]);
  const d = new THREE.Vector3(f.d[0] * scale[0], f.d[1] * scale[1], f.d[2] * scale[2]).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(Z, d);
  return new THREE.Matrix4().compose(o, q, new THREE.Vector3(1, 1, 1));
}

export function jointMatrix(input) {
  const mate = input.type === 'concentric' && input.angleMin === undefined ? input : boundedJoint(input);
  const fields = JOINT_TYPES[mate.type]?.fields || [];
  const rad = (key) => fields.includes(key) ? (mate[key] || 0) * Math.PI / 180 : 0;
  const j = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rad('tiltX'), rad('tiltY'), rad('angle'), 'ZYX'));
  const offset = mate.offset || 0;
  // No rasgo, o pino desliza no X do referencial da base e gira em Z.
  const translation = mate.type === 'sliding' ? new THREE.Matrix4().makeTranslation(offset, 0, 0) : new THREE.Matrix4().makeTranslation(0, 0, offset);
  j.premultiply(translation);
  if (mate.flip) j.multiply(new THREE.Matrix4().makeRotationX(Math.PI));
  return j;
}

function resolveFeature(results, id, saved) {
  if (!saved) return ORIGIN_FEATURE;
  return featuresOf(results, id).find((f) => f.name === saved.name) || saved;
}

const sameT = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const withScale = (t, scale) => ({ ...t, scale: [...scale] });

// pose da peça a partir da base
function forward(parent, child, mate, results) {
  if (mate.type === 'fixed') {
    const rel = new THREE.Matrix4().fromArray(mate.rel);
    return withScale(tFromMatrix(rigid(parent.t).multiply(rel)), child.t.scale);
  }
  const fa = frame(resolveFeature(results, parent.id, mate.fa), parent.t.scale);
  const fb = frame(resolveFeature(results, child.id, mate.fb), child.t.scale);
  const m = rigid(parent.t).multiply(fa).multiply(jointMatrix(mate)).multiply(fb.invert());
  return withScale(tFromMatrix(m), child.t.scale);
}

// a peça foi movida pelo usuário: atualiza o vínculo a partir da nova pose
function absorb(parent, child, mate, results) {
  if (mate.type === 'fixed') return { ...mate, rel: rigid(parent.t).invert().multiply(rigid(child.t)).toArray() };
  const fa = frame(resolveFeature(results, parent.id, mate.fa), parent.t.scale);
  const fb = frame(resolveFeature(results, child.id, mate.fb), child.t.scale);
  let x = fa.invert().multiply(rigid(parent.t).invert()).multiply(rigid(child.t)).multiply(fb);
  if (mate.flip) x = x.multiply(new THREE.Matrix4().makeRotationX(-Math.PI));
  const e = x.elements;
  const angle = (Math.atan2(e[1], e[0]) * 180) / Math.PI;
  // o deslocamento é medido ao longo do eixo já girado: tira o giro antes de ler Z
  const offset = mate.type === 'sliding' ? e[12] : e[14];
  if (mate.type === 'concentric' && mate.angleMin === undefined) return { ...mate, offset: +offset.toFixed(4), angle: +angle.toFixed(3) };
  const out = { ...mate };
  const fields = JOINT_TYPES[mate.type]?.fields || [];
  if (fields.includes('offset')) out.offset = +offset.toFixed(4);
  if (fields.includes('angle')) out.angle = +angle.toFixed(3);
  const angles = new THREE.Euler().setFromRotationMatrix(x, 'ZYX');
  if (fields.includes('tiltX')) out.tiltX = angles.x * 180 / Math.PI;
  if (fields.includes('tiltY')) out.tiltY = angles.y * 180 / Math.PI;
  return boundedJoint(out);
}

// Aplica os vínculos. prev = estado anterior (para saber quem o usuário moveu) ou null (só recalcula).
export function solveMates(prev, next, results) {
  if (!next.some((o) => o.mate)) return next;
  const byId = new Map(next.map((o) => [o.id, o]));
  const prevById = prev ? new Map(prev.map((o) => [o.id, o])) : null;
  const done = new Map(); // id -> objeto resolvido
  const moved = new Set(); // peças cuja pose mudou nesta passada (bases que arrastam as dependentes)
  const visiting = new Set();
  let changed = false;

  const solve = (o) => {
    if (done.has(o.id)) return done.get(o.id);
    if (!o.mate || !byId.has(o.mate.to) || visiting.has(o.id)) {
      if (prevById && !sameT(prevById.get(o.id)?.t, o.t)) moved.add(o.id);
      done.set(o.id, o);
      return o;
    }
    visiting.add(o.id);
    const parent = solve(byId.get(o.mate.to));
    visiting.delete(o.id);
    const before = prevById?.get(o.id);
    const childMoved = before && !sameT(before.t, o.t);
    const parentMoved = moved.has(parent.id);
    let mate = o.mate;
    if (childMoved && !parentMoved) mate = absorb(parent, o, mate, results);
    const t = forward(parent, o, mate, results);
    let out = o;
    if (mate !== o.mate || !sameT(t, o.t)) {
      out = { ...o, mate, t };
      changed = true;
    }
    if (!before || !sameT(before.t, out.t)) moved.add(o.id);
    done.set(o.id, out);
    return out;
  };
  const result = next.map(solve);
  return changed ? result : next;
}

// cria um vínculo de `child` com `parent` (objetos do estado atual)
export function makeMate(parent, child, type, results, fa = ORIGIN_FEATURE, fb = ORIGIN_FEATURE) {
  if (type === 'fixed') return { to: parent.id, type, rel: rigid(parent.t).invert().multiply(rigid(child.t)).toArray() };
  const base = { to: parent.id, type, fa: { ...fa }, fb: { ...fb }, offset: 0, angle: 0, tiltX: 0, tiltY: 0, flip: false };
  // Novas articulações têm limites explícitos; arquivos antigos mantêm o concêntrico livre.
  if (type !== 'concentric') Object.assign(base, { angleMin: -180, angleMax: 180, offsetMin: -50, offsetMax: 50 });
  // começa onde a peça já está (projetada no eixo), para não pular
  const mate = absorb(parent, child, base, results);
  if (!JOINT_TYPES[type]?.fields.includes('offset')) {
    const faFrame = frame(fa, parent.t.scale);
    const fbFrame = frame(fb, child.t.scale);
    const local = faFrame.invert().multiply(rigid(parent.t).invert()).multiply(rigid(child.t)).multiply(fbFrame);
    mate.offset = local.elements[14];
  }
  return mate;
}

export function jointWorldFrame(parent, mate, results) {
  return rigid(parent.t).multiply(frame(resolveFeature(results, parent.id, mate.fa), parent.t.scale));
}

export function dependentsOf(objects, id) {
  return objects.filter((o) => o.mate?.to === id);
}
