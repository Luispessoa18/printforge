import { useEffect, useState } from 'react';
import { useStore } from './store.js';
import Viewport from './viewport/Viewport.jsx';
import TopBar from './ui/TopBar.jsx';
import CreatePanel from './ui/CreatePanel.jsx';
import { SimpleCreatePanel, SimpleInspector } from './ui/SimpleProjects.jsx';
import ObjectTree from './ui/ObjectTree.jsx';
import Inspector from './ui/Inspector.jsx';
import SettingsPanel from './ui/SettingsPanel.jsx';
import MechPanel from './ui/MechPanel.jsx';
import SvgImportModal from './ui/SvgImportModal.jsx';
import GeneratorModal from './ui/GeneratorModal.jsx';
import Toasts from './ui/Toasts.jsx';
import StatusBar from './ui/StatusBar.jsx';
import Legend from './ui/Legend.jsx';
import ErrorBoundary from './ui/ErrorBoundary.jsx';
import { dropToBed, duplicateSelected, removeSelected } from './ops.js';

export default function App() {
  const modal = useStore((s) => s.ui.modal);
  const simple = useStore((s) => s.workspace === 'simple');
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const st = useStore.getState();
      if (st.ui.drawing.tool && ['Enter', 'Escape', 'Backspace', 'Delete'].includes(e.key)) return;
      if (st.sim.active && !['f', 'escape'].includes(e.key.toLowerCase())) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? st.redo() : st.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); st.redo(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'd') { e.preventDefault(); duplicateSelected(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const views = { '1': 'iso', '2': 'top', '3': 'front', '4': 'right' };
      if (views[k]) { e.preventDefault(); window.dispatchEvent(new CustomEvent('pf:view', { detail: views[k] })); return; }
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', '+', '=', '-'].includes(k)) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('pf:nudgeView', { detail: { key: k, pan: e.shiftKey } }));
        return;
      }
      if (k === 'w') st.setUi({ gizmo: 'translate' });
      else if (k === 'e') st.setUi({ gizmo: 'rotate' });
      else if (k === 'r') st.setUi({ gizmo: 'scale' });
      else if (k === 'f') window.dispatchEvent(new Event('pf:frame'));
      else if (k === 'b') st.selection.forEach((id) => dropToBed(id));
      else if (k === 'delete' || k === 'backspace') removeSelected();
      else if (k === 'escape') { st.setUi({ paintImportant: false }); st.select(null); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onDrop = async (e) => {
    e.preventDefault();
    setDragOver(false);
    const files = [...e.dataTransfer.files];
    window.dispatchEvent(new CustomEvent('pf:files', { detail: files }));
  };

  return (
    <div className="app" onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDrop}>
      <TopBar />
      <aside className="left">
        <ErrorBoundary>
          {simple ? <SimpleCreatePanel /> : <CreatePanel />}
          <ObjectTree />
        </ErrorBoundary>
      </aside>
      <main className="center">
        <Viewport />
        <Legend />
        {dragOver && <div className="dropzone">Solte STL, 3MF, SVG ou projeto .pfproj</div>}
      </main>
      <aside className="right">
        <div className="tabbody">
          <ErrorBoundary>
            {simple ? <SimpleInspector /> : <Inspector />}
          </ErrorBoundary>
          {!simple && <ErrorBoundary><MechPanel /></ErrorBoundary>}
        </div>
      </aside>
      <StatusBar />
      <Toasts />
      {modal?.type === 'svg' && (
        <ErrorBoundary>
          <SvgImportModal data={modal} />
        </ErrorBoundary>
      )}
      {modal?.type === 'settings' && (
        <div className="modal-bg" onClick={() => useStore.getState().setUi({ modal: null })}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <header><h3>Configurações</h3><button className="x" onClick={() => useStore.getState().setUi({ modal: null })}>×</button></header>
            <div className="modal-body"><ErrorBoundary><SettingsPanel /></ErrorBoundary></div>
          </div>
        </div>
      )}
      {modal?.type === 'generator' && (
        <ErrorBoundary>
          <GeneratorModal data={modal} />
        </ErrorBoundary>
      )}
    </div>
  );
}
