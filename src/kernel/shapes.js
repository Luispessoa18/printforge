import { clamp, segmentsFor } from './util.js';

// Retângulo centrado com cantos 'none' | 'round' (raio) | 'chamfer' (perna do chanfro)
export function cornerRect(w, W, H, style, size, settings) {
  const { CrossSection } = w;
  const s = clamp(Number(size) || 0, 0, Math.min(W, H) / 2 - 1e-3);
  if (style === 'round' && s > 0) {
    return CrossSection.square([W - 2 * s, H - 2 * s], true).offset(s, 'Round', 2, segmentsFor(2 * s, settings));
  }
  if (style === 'chamfer' && s > 0) {
    const x = W / 2, y = H / 2;
    return new CrossSection([[[-x + s, -y], [x - s, -y], [x, -y + s], [x, y - s], [x - s, y], [-x + s, y], [-x, y - s], [-x, -y + s]]], 'Positive');
  }
  return CrossSection.square([W, H], true);
}

// Caixa centrada em XY, de Z = 0 a Z = Hz, com arestas trabalhadas.
// edges: 'vertical' (só as 4 verticais) | 'top' (verticais + borda de cima) | 'all' (todas as 12)
export function edgedBox(w, X, Y, Z, style, size, edges, settings) {
  const { Manifold } = w;
  const plain = () => Manifold.cube([X, Y, Z]).translate([-X / 2, -Y / 2, 0]);
  if (!style || style === 'none' || !(size > 0)) return { m: plain(), size: 0 };
  const lim = edges === 'vertical' ? Math.min(X, Y) / 2 : edges === 'top' ? Math.min(X / 2, Y / 2, Z) : Math.min(X, Y, Z) / 2;
  const s = clamp(Number(size), 0, lim - 1e-3);
  if (s <= 0) return { m: plain(), size: 0 };
  if (edges === 'vertical') return { m: cornerRect(w, X, Y, style, s, settings).extrude(Z), size: s };
  if (style === 'round') {
    const segs = segmentsFor(2 * s, settings);
    const ball = (x, y, z) => Manifold.sphere(s, segs).translate([x, y, z]);
    const px = X / 2 - s, py = Y / 2 - s;
    const corners = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      corners.push(ball(sx * px, sy * py, Z - s));
      if (edges === 'all') corners.push(ball(sx * px, sy * py, s));
    }
    if (edges === 'top') corners.push(cornerRect(w, X, Y, 'round', s, settings).extrude(Z - s));
    return { m: Manifold.hull(corners), size: s };
  }
  // chanfro
  if (edges === 'all') {
    const box = (a, b, c) => Manifold.cube([a, b, c]).translate([-a / 2, -b / 2, (Z - c) / 2]);
    return { m: Manifold.hull([box(X, Y - 2 * s, Z - 2 * s), box(X - 2 * s, Y, Z - 2 * s), box(X - 2 * s, Y - 2 * s, Z)]), size: s };
  }
  const base = cornerRect(w, X, Y, 'chamfer', s, settings).extrude(Z - s);
  const top = cornerRect(w, X - 2 * s, Y - 2 * s, 'chamfer', Math.max(0, s * (1 - Math.SQRT1_2)), settings).extrude(1e-3).translate([0, 0, Z - 1e-3]);
  return { m: Manifold.hull([base, top]), size: s };
}
