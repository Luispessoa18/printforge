// Registro de malhas importadas (STL/3MF): solda vértices e tenta virar Manifold.

export function weld(positions, indices, tol = 1e-4) {
  const inv = 1 / tol;
  const map = new Map();
  const out = [];
  const remap = new Uint32Array(positions.length / 3);
  for (let i = 0; i < positions.length / 3; i++) {
    const x = positions[3 * i], y = positions[3 * i + 1], z = positions[3 * i + 2];
    const k = `${Math.round(x * inv)},${Math.round(y * inv)},${Math.round(z * inv)}`;
    let id = map.get(k);
    if (id === undefined) {
      id = out.length / 3;
      map.set(k, id);
      out.push(x, y, z);
    }
    remap[i] = id;
  }
  const src = indices || Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
  const tris = [];
  for (let t = 0; t < src.length; t += 3) {
    const a = remap[src[t]], b = remap[src[t + 1]], c = remap[src[t + 2]];
    if (a === b || b === c || a === c) continue; // triângulo degenerado
    tris.push(a, b, c);
  }
  return { positions: new Float32Array(out), indices: new Uint32Array(tris) };
}

export function createMeshRegistry(w) {
  const reg = new Map();
  return {
    register(id, positions, indices) {
      const welded = weld(positions, indices);
      let manifold = null;
      let error = null;
      try {
        const mesh = new w.Mesh({ numProp: 3, vertProperties: welded.positions, triVerts: welded.indices });
        mesh.merge();
        manifold = new w.Manifold(mesh);
        if (manifold.isEmpty()) {
          manifold = null;
          error = 'vazia';
        }
      } catch (e) {
        error = String(e?.message || e);
      }
      const entry = { raw: welded, manifold, error };
      const old = reg.get(id);
      if (old?.manifold) old.manifold.delete();
      reg.set(id, entry);
      return { manifold: !!manifold, error, triangles: welded.indices.length / 3 };
    },
    get: (id) => reg.get(id),
  };
}
