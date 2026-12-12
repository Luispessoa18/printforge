// Orquestra a avaliação das peças no worker sempre que a árvore muda.
import { call } from './kernel/client.js';
import { useStore } from './store.js';
import { nodeAtPath, settingsKey } from './geom.js';
import { autoPlace, dropToBed, scheduleCollisions } from './ops.js';

const inflight = new Map(); // id -> key
let framedOnce = false;

export function geomKey(obj, settings) {
  return settingsKey(settings) + JSON.stringify(obj.node);
}

export function analysisKey(obj, settings, results) {
  const s = settings;
  return [results[obj.id]?.key, obj.t.rotation, obj.t.scale, s.overhangAngle, s.maxBridge, s.lineWidth, s.layerHeight, s.perimeters, s.infill,
    s.supportDensity, s.speedPerimeter, s.speedInfill, s.speedSupport, s.layerOverhead, obj.important?.tris?.length || 0].join('|');
}

async function evaluateObject(obj, key, settings) {
  inflight.set(obj.id, key);
  const st = useStore.getState();
  st.setResult(obj.id, { ...(st.results[obj.id] || {}), pending: true });
  try {
    const r = await call('evaluate', { node: obj.node, settings });
    if (inflight.get(obj.id) !== key || !useStore.getState().objects.some((o) => o.id === obj.id)) return;
    useStore.getState().setResult(obj.id, { ...r, key, pending: false, error: null });
    if (useStore.getState().objects.some((o) => o.mate)) useStore.getState().resolveMates();
    const cur = useStore.getState().objects.find((o) => o.id === obj.id);
    if (cur?.autoplace) autoPlace(obj.id);
    if (!framedOnce) {
      framedOnce = true;
      setTimeout(() => window.dispatchEvent(new Event('pf:frame')), 50);
    }
    else if (cur && useStore.getState().ui.keepOnBed && !cur.tool && !cur.noDrop && !r.meta?.tool) dropToBed(obj.id, { commit: false });
  } catch (e) {
    if (inflight.get(obj.id) !== key || !useStore.getState().objects.some((o) => o.id === obj.id)) return;
    const prev = useStore.getState().results[obj.id] || {};
    useStore.getState().setResult(obj.id, { ...prev, key, pending: false, error: e.message });
  } finally {
    if (inflight.get(obj.id) === key) inflight.delete(obj.id);
  }
}

function syncAll() {
  const { objects, settings, results } = useStore.getState();
  const ids = new Set(objects.map((o) => o.id));
  for (const id of Object.keys(results)) {
    if (!ids.has(id)) {
      const { [id]: _, ...rest } = useStore.getState().results;
      useStore.setState({ results: rest });
    }
  }
  for (const obj of objects) {
    const key = geomKey(obj, settings);
    if (results[obj.id]?.key === key && !results[obj.id]?.pending) continue;
    if (inflight.get(obj.id) === key) continue;
    evaluateObject(obj, key, settings);
  }
}

let analysisTimer = null;
let analysisToken = 0;
function scheduleAnalysis() {
  clearTimeout(analysisTimer);
  analysisTimer = setTimeout(runAnalysis, 250);
}

export async function runAnalysis(force = false) {
  const st = useStore.getState();
  const { ui, selection, objects, settings, results, analysis } = st;
  const wants = ui.heatmap || ui.supportPreview || ui.sections?.print;
  if (!wants && !force) return;
  const obj = objects.find((o) => o.id === selection[selection.length - 1]);
  if (!obj) return;
  const res = results[obj.id];
  if (!res || res.pending || res.error || !res.positions) return;
  const key = analysisKey(obj, settings, results);
  if (analysis[obj.id]?.key === key) return;
  const token = ++analysisToken;
  useStore.getState().setAnalysis(obj.id, { ...(analysis[obj.id] || {}), pending: true });
  try {
    const important = obj.important && obj.important.key === res.key ? impMask(obj.important.tris, res.indices.length / 3) : null;
    const a = await call('analyze', { node: obj.node, t: obj.t, settings, important });
    if (token !== analysisToken) return;
    useStore.getState().setAnalysis(obj.id, { ...a, key, pending: false });
  } catch (e) {
    useStore.getState().setAnalysis(obj.id, { key, pending: false, error: e.message });
  }
}

export function impMask(tris, n) {
  const m = new Uint8Array(n);
  for (const t of tris) if (t < n) m[t] = 1;
  return Array.from(m);
}

let ghostToken = 0;
async function syncGhost() {
  const { childPath, objects, settings } = useStore.getState();
  const token = ++ghostToken;
  if (!childPath) {
    useStore.setState({ ghost: null });
    return;
  }
  const obj = objects.find((o) => o.id === childPath[0]);
  if (!obj) return useStore.setState({ ghost: null });
  const at = nodeAtPath(obj.node, childPath.slice(1));
  if (!at) return useStore.setState({ ghost: null });
  const node = at.node; // geometria crua: o viewport a coloca dentro da cadeia de xforms
  try {
    const r = await call('evaluate', { node, settings });
    if (token !== ghostToken) return;
    useStore.setState({ ghost: { objId: obj.id, positions: r.positions, indices: r.indices } });
  } catch {
    if (token === ghostToken) useStore.setState({ ghost: null });
  }
}

export function startEngine() {
  let timer = null;
  useStore.subscribe((s, prev) => {
    if (s.objects !== prev.objects || s.results !== prev.results || s.settings !== prev.settings) {
      scheduleCollisions();
      if (s.sim.playing) s.setSim({ playing: false });
    }
    if (s.objects !== prev.objects || s.settings !== prev.settings) {
      clearTimeout(timer);
      timer = setTimeout(syncAll, 60);
    }
    if (s.childPath !== prev.childPath || (s.childPath && s.objects !== prev.objects)) syncGhost();
    if (
      s.results !== prev.results || s.selection !== prev.selection || s.ui.heatmap !== prev.ui.heatmap ||
      s.ui.supportPreview !== prev.ui.supportPreview || s.ui.sections !== prev.ui.sections || s.settings !== prev.settings || s.objects !== prev.objects
    ) scheduleAnalysis();
  });
  syncAll();
}
