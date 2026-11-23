import { activeToleranceProfile } from '../shared/standards/tolerances.js';

export const DEG = Math.PI / 180;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function segmentsFor(diameter, settings) {
  const res = settings?.resolution || 0.5;
  return clamp(Math.round((Math.PI * diameter) / res), 16, 180);
}

// kind: 'general' | 'hole' | 'thread' | 'slide' | 'press' | 'z' — usa o perfil de tolerância ativo, se houver.
// A folga digitada na própria peça sempre vence.
export function clearanceOf(params, settings, kind = 'general') {
  const v = params?.clearance;
  if (v === '' || v === null || v === undefined || Number.isNaN(Number(v))) {
    const prof = activeToleranceProfile(settings);
    if (prof && kind !== 'general' && Number.isFinite(Number(prof[kind]))) return Number(prof[kind]);
    return settings?.clearance ?? 0.2;
  }
  return Number(v);
}

export function signedArea(poly) {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % n];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}
export const ccw = (poly) => (signedArea(poly) < 0 ? poly.slice().reverse() : poly);

export function circlePoly(cx, cy, r, n = 48) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

// rotação no mesmo sentido do Manifold.rotate([rx,ry,rz]): X, depois Y, depois Z (graus)
export function rotVec(v, r) {
  let [x, y, z] = v;
  const [rx, ry, rz] = r.map((a) => a * DEG);
  let c = Math.cos(rx), s = Math.sin(rx);
  [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(ry); s = Math.sin(ry);
  [x, z] = [x * c + z * s, -x * s + z * c];
  c = Math.cos(rz); s = Math.sin(rz);
  [x, y] = [x * c - y * s, x * s + y * c];
  return [x, y, z];
}

export function applyTransform(m, t) {
  if (!t) return m;
  let r = m;
  const s = t.scale || [1, 1, 1];
  if (s[0] !== 1 || s[1] !== 1 || s[2] !== 1) r = r.scale(s);
  const rot = t.rotation || [0, 0, 0];
  if (rot[0] || rot[1] || rot[2]) r = r.rotate(rot);
  const p = t.position || [0, 0, 0];
  if (p[0] || p[1] || p[2]) r = r.translate(p);
  return r;
}

export const norm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function pointInPolys(x, y, polys) {
  // regra par-ímpar sobre todos os contornos
  let inside = false;
  for (const poly of polys) {
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i];
      const [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
