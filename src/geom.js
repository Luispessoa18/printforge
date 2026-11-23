import { activeToleranceProfile } from './shared/standards/tolerances.js';
import * as THREE from 'three';

export const D2R = Math.PI / 180;
export const R2D = 180 / Math.PI;

export function eulerOf(rot) {
  return new THREE.Euler(rot[0] * D2R, rot[1] * D2R, rot[2] * D2R, 'ZYX');
}

export function matrixOf(t) {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(...t.position), new THREE.Quaternion().setFromEuler(eulerOf(t.rotation)), new THREE.Vector3(...t.scale));
  return m;
}

const round = (v, d = 1e4) => Math.round(v * d) / d;

export function tFromMatrix(m) {
  const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  m.decompose(p, q, s);
  const e = new THREE.Euler().setFromQuaternion(q, 'ZYX');
  return {
    position: [round(p.x), round(p.y), round(p.z)],
    rotation: [round(e.x * R2D, 1e3), round(e.y * R2D, 1e3), round(e.z * R2D, 1e3)],
    scale: [round(s.x), round(s.y), round(s.z)],
  };
}

export function rotationFromQuaternion(q) {
  const e = new THREE.Euler().setFromQuaternion(q, 'ZYX');
  return [round(e.x * R2D, 1e3), round(e.y * R2D, 1e3), round(e.z * R2D, 1e3)];
}

export function worldBBox(positions, t) {
  const m = matrixOf(t);
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  for (let i = 0; i < positions.length; i += 3) {
    v.set(positions[i], positions[i + 1], positions[i + 2]).applyMatrix4(m);
    box.expandByPoint(v);
  }
  return box;
}

// navegação na árvore: path = [i, j, ...] índices de filhos (booleana.children[i].child …)
export function childList(node) {
  if (node.type === 'boolean') return node.children;
  if (node.type === 'cut' || node.type === 'chamfer45') return [node.child];
  return [];
}

export function nodeAtPath(node, path) {
  let n = node;
  const mats = [];
  for (const i of path) {
    const c = childList(n)[i];
    if (!c) return null;
    if (c.type === 'xform') {
      mats.push(c.t);
      n = c.child;
    } else n = c;
  }
  return { node: n, xforms: mats };
}

export function replaceAtPath(node, path, fn) {
  if (!path.length) return fn(node);
  const [i, ...rest] = path;
  if (node.type === 'boolean') {
    const children = node.children.map((c, k) => {
      if (k !== i) return c;
      if (c.type === 'xform') return { ...c, child: replaceAtPath(c.child, rest, fn) };
      return replaceAtPath(c, rest, fn);
    });
    return { ...node, children };
  }
  if (node.type === 'cut' || node.type === 'chamfer45') {
    const c = node.child;
    return { ...node, child: c.type === 'xform' ? { ...c, child: replaceAtPath(c.child, rest, fn) } : replaceAtPath(c, rest, fn) };
  }
  return node;
}

// substitui o xform do filho em `path` (para editar a posição de um filho dentro da booleana)
export function replaceXformAtPath(node, path, fnT) {
  const parentPath = path.slice(0, -1);
  const idx = path[path.length - 1];
  return replaceAtPath(node, parentPath, (parent) => {
    if (parent.type !== 'boolean') return parent;
    return { ...parent, children: parent.children.map((c, k) => (k === idx && c.type === 'xform' ? { ...c, t: fnT(c.t) } : c)) };
  });
}

export function xformAtPath(node, path) {
  const parent = nodeAtPath(node, path.slice(0, -1));
  if (!parent || parent.node.type !== 'boolean') return null;
  const c = parent.node.children[path[path.length - 1]];
  return c?.type === 'xform' ? c : null;
}

export function settingsKey(s) {
  return `${s.clearance}|${s.resolution}|${s.layerHeight}|${s.googleFontsKey ? 1 : 0}|${JSON.stringify(activeToleranceProfile(s))}`;
}

export function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}
