// Cliente RPC do worker geométrico.
let worker = null;
let seq = 0;
const pending = new Map();
const busyListeners = new Set();

function ensure() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const { id, ok, result, error } = e.data;
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    notify();
    ok ? p.resolve(result) : p.reject(new Error(error));
  };
  worker.onerror = (e) => {
    console.error('worker', e);
    for (const [, p] of pending) p.reject(new Error('O worker geométrico falhou: ' + (e.message || 'erro')));
    pending.clear();
    notify();
  };
  return worker;
}

function notify() {
  const n = pending.size;
  for (const fn of busyListeners) fn(n);
}

export function onBusy(fn) {
  busyListeners.add(fn);
  return () => busyListeners.delete(fn);
}

export function call(type, payload, transfer = []) {
  const w = ensure();
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, type });
    notify();
    w.postMessage({ id, type, payload }, transfer);
  });
}
