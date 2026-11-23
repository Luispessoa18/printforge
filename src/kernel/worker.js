import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { createCore } from './core.js';

let core = null;
const ready = (async () => {
  const w = await Module({ locateFile: () => wasmUrl });
  w.setup();
  core = createCore(w, { baseUrl: new URL(import.meta.env.BASE_URL, self.location.origin).href });
})();

self.onmessage = async (e) => {
  const { id, type, payload } = e.data;
  try {
    await ready;
    const fn = core.handlers[type];
    if (!fn) throw new Error(`Comando desconhecido: ${type}`);
    const result = await fn(payload);
    const transfer = result?.__transfer || [];
    if (result) delete result.__transfer;
    self.postMessage({ id, ok: true, result }, transfer);
  } catch (err) {
    console.error(err);
    self.postMessage({ id, ok: false, error: String(err?.message || err) });
  }
};
