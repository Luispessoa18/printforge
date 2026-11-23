import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';

const UNIT_MM = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 25.4 / 96 };

function lengthMM(attr) {
  if (!attr) return null;
  const m = /^\s*([\d.]+)\s*([a-z%]*)\s*$/i.exec(attr);
  if (!m || m[2] === '%') return null;
  return parseFloat(m[1]) * (UNIT_MM[m[2].toLowerCase()] ?? UNIT_MM.px);
}

function layerLabel(node) {
  let n = node?.parentNode;
  while (n && n.nodeName !== 'svg') {
    if (n.nodeName === 'g') {
      const l = n.getAttribute('inkscape:label') || n.getAttribute('id');
      if (l) return l;
    }
    n = n.parentNode;
  }
  return null;
}

const toArr = (pts) => pts.map((p) => [p.x, p.y]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// junta polilinhas abertas cujas pontas se tocam (SVG "quebrado")
function chain(polys, tol) {
  const pool = polys.map((p) => p.slice());
  const closed = [];
  const open = [];
  while (pool.length) {
    let cur = pool.pop();
    let grew = true;
    while (grew) {
      grew = false;
      if (dist(cur[0], cur[cur.length - 1]) <= tol && cur.length > 2) break;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        const end = cur[cur.length - 1], start = cur[0];
        if (dist(end, p[0]) <= tol) cur = cur.concat(p.slice(1));
        else if (dist(end, p[p.length - 1]) <= tol) cur = cur.concat(p.slice(0, -1).reverse());
        else if (dist(start, p[p.length - 1]) <= tol) cur = p.slice(0, -1).concat(cur);
        else if (dist(start, p[0]) <= tol) cur = p.slice(1).reverse().concat(cur);
        else continue;
        pool.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (cur.length > 2 && dist(cur[0], cur[cur.length - 1]) <= tol) closed.push(cur.slice(0, -1));
    else open.push(cur);
  }
  return { closed, open };
}

export function parseSVG(text, { groupBy = 'color', repairTolMM = 0.3, divisions = 12 } = {}) {
  const loader = new SVGLoader();
  const data = loader.parse(text);
  const root = data.xml;
  // escala unidades do SVG -> mm
  let scale = UNIT_MM.px;
  const vb = root?.getAttribute?.('viewBox')?.split(/[\s,]+/).map(Number);
  const wmm = lengthMM(root?.getAttribute?.('width'));
  if (vb && vb.length === 4 && wmm) scale = wmm / vb[2];
  else if (wmm && root?.getAttribute('width')?.match(/mm|cm|in|pt/)) scale = 1; // já em unidades físicas
  const tol = repairTolMM / scale;

  const layers = new Map();
  const getLayer = (key, color, label) => {
    if (!layers.has(key)) layers.set(key, { key, color, name: label || color, shapes: [], strokes: [], openPaths: [] });
    return layers.get(key);
  };
  for (const path of data.paths) {
    const st = path.userData?.style || {};
    const node = path.userData?.node;
    const label = layerLabel(node);
    const hasFill = st.fill && st.fill !== 'none' && st.fillOpacity !== 0;
    const hasStroke = st.stroke && st.stroke !== 'none' && (st.strokeWidth ?? 1) > 0;
    const color = '#' + path.color.getHexString();
    const strokeColor = hasStroke ? st.stroke : null;
    const key = groupBy === 'layer' && label ? `L:${label}` : hasFill ? color : strokeColor || color;
    const layer = getLayer(key, hasFill ? color : strokeColor || color, groupBy === 'layer' ? label : null);
    if (hasFill) {
      // contornos crus + regra de preenchimento do próprio SVG (o Manifold/Clipper resolve furos e sobreposições)
      const contours = path.subPaths.map((sp) => toArr(sp.getPoints(divisions))).filter((c) => c.length > 2);
      if (contours.length) layer.shapes.push({ c: contours, r: st.fillRule === 'evenodd' ? 'EvenOdd' : 'NonZero' });
    } else {
      for (const sp of path.subPaths) {
        const pts = toArr(sp.getPoints(divisions));
        if (pts.length < 2) continue;
        const closed = sp.autoClose || (pts.length > 2 && dist(pts[0], pts[pts.length - 1]) <= tol);
        if (hasStroke) layer.strokes.push({ pts, width: st.strokeWidth || 1, closed });
        layer.openPaths.push(pts);
      }
    }
  }
  // bbox geral para centralizar
  let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
  const grow = (pts) => { for (const [x, y] of pts) { mnx = Math.min(mnx, x); mny = Math.min(mny, y); mxx = Math.max(mxx, x); mxy = Math.max(mxy, y); } };
  for (const l of layers.values()) {
    l.shapes.forEach((s) => s.c.forEach(grow));
    l.strokes.forEach((s) => grow(s.pts));
  }
  const cx = (mnx + mxx) / 2, cy = (mny + mxy) / 2;
  const list = [...layers.values()].filter((l) => l.shapes.length || l.strokes.length || l.openPaths.length);
  return {
    layers: list,
    scale,
    size: [(mxx - mnx) * scale, (mxy - mny) * scale],
    center: [cx, cy],
    tol,
    repair(layer) {
      // fecha/junta caminhos abertos e transforma em preenchimento
      return chain(layer.openPaths, tol);
    },
  };
}

// Converte uma camada em nó 'svg' em mm (Y invertido, centralizado).
// openMode: 'fill' = junta e fecha caminhos abertos e preenche; 'outline' = vira contorno com a largura do traço; 'ignore'
export function layerToNode(parsed, layer, { height = 2, targetScale = 1, openMode = 'fill', minStroke = 0.8 } = {}) {
  const s = parsed.scale * targetScale;
  const [cx, cy] = parsed.center;
  const tf = ([x, y]) => [+((x - cx) * s).toFixed(4), +(-(y - cy) * s).toFixed(4)];
  const shapes = layer.shapes.map((sh) => ({ c: sh.c.map((c) => c.map(tf)), r: sh.r }));
  const strokeW = Math.max(minStroke, (layer.strokes[0]?.width || 1) * s);
  let strokes = [];
  let repaired = 0;
  if (openMode === 'fill' && layer.openPaths.length) {
    const { closed, open } = parsed.repair(layer);
    if (closed.length) shapes.push({ c: closed.map((c) => c.map(tf)), r: 'EvenOdd' });
    repaired = closed.length;
    strokes = open.map((pts) => ({ pts: pts.map(tf), width: strokeW, closed: false }));
  } else if (openMode === 'outline') {
    strokes = layer.strokes.length
      ? layer.strokes.map((st) => ({ pts: st.pts.map(tf), width: Math.max(minStroke / 2, st.width * s), closed: st.closed }))
      : layer.openPaths.map((pts) => ({ pts: pts.map(tf), width: strokeW, closed: false }));
  }
  return { node: { type: 'svg', shapes, strokes, height, offset: 0 }, repaired };
}
