import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

const NS = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';

export function write3MF(items, { offset = [0, 0, 0] } = {}) {
  // items: [{ name, color: '#rrggbb', positions, indices }]
  const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]);
  const parts = [];
  parts.push(`<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="pt-BR" xmlns="${NS}">\n`);
  parts.push(`<metadata name="Application">PrintForge</metadata>\n<resources>\n<basematerials id="1">\n`);
  items.forEach((it) => parts.push(`<base name="${esc(it.name)}" displaycolor="${(it.color || '#cccccc').toUpperCase()}FF"/>\n`));
  parts.push('</basematerials>\n');
  items.forEach((it, i) => {
    parts.push(`<object id="${i + 2}" type="model" name="${esc(it.name)}" pid="1" pindex="${i}"><mesh><vertices>\n`);
    const P = it.positions;
    const vs = [];
    for (let k = 0; k < P.length; k += 3) vs.push(`<vertex x="${+P[k].toFixed(5)}" y="${+P[k + 1].toFixed(5)}" z="${+P[k + 2].toFixed(5)}"/>`);
    parts.push(vs.join('\n'));
    parts.push('\n</vertices><triangles>\n');
    const I = it.indices;
    const ts = [];
    for (let k = 0; k < I.length; k += 3) ts.push(`<triangle v1="${I[k]}" v2="${I[k + 1]}" v3="${I[k + 2]}"/>`);
    parts.push(ts.join('\n'));
    parts.push('\n</triangles></mesh></object>\n');
  });
  parts.push('</resources>\n<build>\n');
  items.forEach((_, i) => parts.push(`<item objectid="${i + 2}" transform="1 0 0 0 1 0 0 0 1 ${offset[0]} ${offset[1]} ${offset[2]}"/>\n`));
  parts.push('</build>\n</model>\n');
  const files = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    ),
    '3D/3dmodel.model': strToU8(parts.join('')),
  };
  return zipSync(files, { level: 6 });
}

function parseTransform(s) {
  if (!s) return null;
  const v = s.trim().split(/\s+/).map(Number);
  return v.length === 12 ? v : null;
}
function compose(a, b) {
  // aplica a e depois b (convenção do 3MF: p' = p·M)
  if (!a) return b;
  if (!b) return a;
  const A = (r, c) => a[r * 3 + c];
  const B = (r, c) => b[r * 3 + c];
  const out = new Array(12);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 3; c++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += A(r, k) * B(k, c);
      if (r === 3) s += B(3, c);
      out[r * 3 + c] = s;
    }
  }
  return out;
}

export function read3MF(buffer) {
  const zip = unzipSync(new Uint8Array(buffer));
  const modelPath = Object.keys(zip).find((k) => /^3D\/.*\.model$/i.test(k)) || Object.keys(zip).find((k) => k.endsWith('.model'));
  if (!modelPath) throw new Error('3MF sem modelo 3D.');
  const doc = new DOMParser().parseFromString(strFromU8(zip[modelPath]), 'application/xml');
  const byTag = (el, tag) => [...el.getElementsByTagNameNS('*', tag)];
  const materials = new Map();
  for (const bm of byTag(doc, 'basematerials')) {
    materials.set(bm.getAttribute('id'), byTag(bm, 'base').map((b) => (b.getAttribute('displaycolor') || '#cccccc').slice(0, 7)));
  }
  const objects = new Map();
  for (const o of byTag(doc, 'object')) {
    const id = o.getAttribute('id');
    const meshEl = byTag(o, 'mesh')[0];
    let color = null;
    const pid = o.getAttribute('pid');
    if (pid && materials.has(pid)) color = materials.get(pid)[Number(o.getAttribute('pindex') || 0)];
    if (meshEl) {
      const verts = byTag(meshEl, 'vertex');
      const positions = new Float32Array(verts.length * 3);
      verts.forEach((v, i) => {
        positions[3 * i] = +v.getAttribute('x');
        positions[3 * i + 1] = +v.getAttribute('y');
        positions[3 * i + 2] = +v.getAttribute('z');
      });
      const tris = byTag(meshEl, 'triangle');
      const indices = new Uint32Array(tris.length * 3);
      tris.forEach((t, i) => {
        indices[3 * i] = +t.getAttribute('v1');
        indices[3 * i + 1] = +t.getAttribute('v2');
        indices[3 * i + 2] = +t.getAttribute('v3');
      });
      objects.set(id, { name: o.getAttribute('name'), mesh: { positions, indices }, color });
    } else {
      const comps = byTag(o, 'component').map((c) => ({ id: c.getAttribute('objectid'), t: parseTransform(c.getAttribute('transform')) }));
      objects.set(id, { name: o.getAttribute('name'), comps, color });
    }
  }
  const out = [];
  const emit = (id, t, name, color, depth = 0) => {
    const o = objects.get(id);
    if (!o || depth > 8) return;
    if (o.mesh) {
      const P = o.mesh.positions;
      const pos = new Float32Array(P.length);
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2];
        if (t) {
          pos[i] = x * t[0] + y * t[3] + z * t[6] + t[9];
          pos[i + 1] = x * t[1] + y * t[4] + z * t[7] + t[10];
          pos[i + 2] = x * t[2] + y * t[5] + z * t[8] + t[11];
        } else { pos[i] = x; pos[i + 1] = y; pos[i + 2] = z; }
      }
      out.push({ name: o.name || name || `Objeto ${id}`, color: o.color || color, positions: pos, indices: o.mesh.indices });
    } else for (const c of o.comps) emit(c.id, compose(c.t, t), o.name || name, o.color || color, depth + 1);
  };
  const items = byTag(doc, 'item');
  if (items.length) for (const it of items) emit(it.getAttribute('objectid'), parseTransform(it.getAttribute('transform')), null, null);
  else for (const id of objects.keys()) emit(id, null, null, null);
  return out;
}
