export function profilePoints(tool, points) {
  if (tool === 'polygon') return points;
  if (points.length < 2) return [];
  const [[x, y], [u, v]] = points;
  if (tool === 'rectangle') return [[x, y], [u, y], [u, v], [x, v]];
  const r = Math.hypot(u - x, v - y);
  return Array.from({ length: 64 }, (_, i) => [x + r * Math.cos(i * Math.PI / 32), y + r * Math.sin(i * Math.PI / 32)]);
}

export function validateProfile(points) {
  if (!Array.isArray(points) || points.length < 3 || points.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))) throw new Error('Desenhe um perfil com pelo menos três pontos válidos.');
  let area = 0;
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const on = (a, b, p) => Math.abs(cross(a, b, p)) < 1e-8 && p[0] >= Math.min(a[0], b[0]) - 1e-8 && p[0] <= Math.max(a[0], b[0]) + 1e-8 && p[1] >= Math.min(a[1], b[1]) - 1e-8 && p[1] <= Math.max(a[1], b[1]) + 1e-8;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) throw new Error('O perfil contém pontos repetidos.');
    area += a[0] * b[1] - a[1] * b[0];
    for (let j = i + 2; j < points.length; j++) {
      if ((j + 1) % points.length === i) continue;
      const c = points[j], d = points[(j + 1) % points.length];
      if ((cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) || on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b)) throw new Error('O perfil cruza a si mesmo.');
    }
  }
  if (Math.abs(area) < 1e-6) throw new Error('O perfil precisa ter área.');
  return area < 0 ? [...points].reverse() : points;
}

export const SKETCH_PLANES = {
  top: { label: 'Topo · XY', rotation: [0, 0, 0], normal: [0, 0, 1], world: ([u, v], h) => [u, v, h] },
  front: { label: 'Frente · XZ', rotation: [90, 0, 0], normal: [0, -1, 0], world: ([u, v], h) => [u, -h, v] },
  right: { label: 'Lado · YZ', rotation: [90, 0, 90], normal: [1, 0, 0], world: ([u, v], h) => [h, u, v] },
};
