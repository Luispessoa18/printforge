import { create } from 'zustand';
import { DEFAULT_SETTINGS, PALETTE } from './shared/catalog.js';
import { solveMates } from './mech/assembly.js';

export const uid = () => Math.random().toString(36).slice(2, 10);
export const IDENTITY = () => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });

function loadSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('pf.settings') || '{}') };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let colorIdx = 0;
export const nextColor = () => PALETTE[colorIdx++ % PALETTE.length];

// malhas importadas ficam fora do estado reativo (são grandes)
export const meshStore = new Map();
const workspaceDocuments = new Map();

export const useStore = create((set, get) => ({
  objects: [],
  workspace: 'mechanical',
  selection: [],
  childPath: null, // [objId, i, j, ...] caminho até um filho dentro de booleanas
  settings: loadSettings(),
  results: {},
  ghost: null,
  analysis: {},
  ui: {
    gizmo: 'translate',
    heatmap: false,
    supportPreview: false,
    paintImportant: false,
    // seções recolhíveis do painel direito (aberta = true)
    sections: { geral: true, params: true, calc: false, print: false, cut: false, mech: false, keepCut: false },
    keepOnBed: true,
    snap: true,
    cutPreview: null,
    modal: null,
    quadView: true,
    drawing: { tool: null, plane: 'top', points: [], cursor: null, height: 5, elevation: 0, operation: 'new' },
    faceEdit: null,
  },
  history: { past: [], future: [] },
  collisions: { pending: false, hits: [], skipped: [], error: null },
  // simulação mecânica (só visual: não muda as posições salvas)
  sim: { active: false, playing: false, rpm: 60, dir: 1, speed: 1, driverId: null, showJoints: true, bounce: false, t: 0, resetAt: 0 },
  toasts: [],
  uploadedFonts: [],

  // ---------- objetos ----------
  setObjects(fn, { commit = true } = {}) {
    const prev = get().objects;
    let next = typeof fn === 'function' ? fn(prev) : fn;
    if (next === prev) return;
    next = solveMates(prev, next, get().results); // peças vinculadas acompanham a base
    if (commit) {
      const past = [...get().history.past, prev].slice(-100);
      set({ objects: next, history: { past, future: [] } });
    } else set({ objects: next });
  },
  // recalcula os vínculos (ex.: a geometria de uma base mudou e o eixo dela andou)
  resolveMates() {
    const prev = get().objects;
    const next = solveMates(null, prev, get().results);
    if (next !== prev) set({ objects: next });
  },
  commitFrom(prev) {
    // registra no histórico uma mudança feita com commit:false (ex.: arrasto do gizmo)
    const past = [...get().history.past, prev].slice(-100);
    set({ history: { past, future: [] } });
  },
  undo() {
    const { past, future } = get().history;
    if (!past.length) return;
    const prev = past[past.length - 1];
    set({ objects: prev, history: { past: past.slice(0, -1), future: [get().objects, ...future] }, childPath: null });
    get().pruneSelection();
  },
  redo() {
    const { past, future } = get().history;
    if (!future.length) return;
    set({ objects: future[0], history: { past: [...past, get().objects], future: future.slice(1) }, childPath: null });
    get().pruneSelection();
  },
  pruneSelection() {
    const ids = new Set(get().objects.map((o) => o.id));
    set({ selection: get().selection.filter((id) => ids.has(id)) });
  },
  updateObject(id, patch, opts) {
    get().setObjects((objs) => objs.map((o) => (o.id === id ? { ...o, ...(typeof patch === 'function' ? patch(o) : patch) } : o)), opts);
  },

  // ---------- seleção ----------
  select(id, additive = false) {
    if (id == null) return set({ selection: [], childPath: null });
    const sel = get().selection;
    if (additive) set({ selection: sel.includes(id) ? sel.filter((s) => s !== id) : [...sel, id], childPath: null });
    else set({ selection: [id], childPath: null });
  },
  setChildPath(path) {
    set({ childPath: path, selection: path ? [path[0]] : get().selection });
  },

  // ---------- configurações / ui ----------
  switchWorkspace(workspace) {
    const st = get();
    if (workspace === st.workspace) return;
    const { objects, history, selection } = st;
    workspaceDocuments.set(st.workspace, { objects, history, selection });
    const doc = workspaceDocuments.get(workspace) || { objects: [], history: { past: [], future: [] }, selection: [] };
    set({
      ...doc,
      workspace,
      childPath: null,
      results: {},
      analysis: {},
      ghost: null,
      sim: { ...st.sim, active: false, playing: false, driverId: null },
      ui: {
        ...st.ui, modal: null, faceEdit: null, cutPreview: null, paintImportant: false,
        heatmap: false, supportPreview: false, drawing: { ...st.ui.drawing, tool: null, points: [], cursor: null },
      },
    });
  },
  setSettings(patch) {
    const s = { ...get().settings, ...patch };
    localStorage.setItem('pf.settings', JSON.stringify(s));
    set({ settings: s });
  },
  setSim(patch) {
    set({ sim: { ...get().sim, ...patch } });
  },
  setUi(patch) {
    set({ ui: { ...get().ui, ...patch } });
  },
  setResult(id, r) {
    set({ results: { ...get().results, [id]: r } });
  },
  setAnalysis(id, a) {
    set({ analysis: { ...get().analysis, [id]: a } });
  },

  toast(text, kind = 'info', ms = 4500) {
    const id = uid();
    set({ toasts: [...get().toasts, { id, text, kind }] });
    if (ms) setTimeout(() => set({ toasts: get().toasts.filter((t) => t.id !== id) }), ms);
    return id;
  },
  dismiss(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
}));

export const selectedObject = (s) => s.objects.find((o) => o.id === s.selection[s.selection.length - 1]) || null;
