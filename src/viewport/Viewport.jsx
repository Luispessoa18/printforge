import { useEffect, useRef } from 'react';
import { createViewport } from './scene.js';
import { useStore } from '../store.js';
import { finishSketch } from '../ops.js';
import { NumInput } from '../ui/fields.jsx';
import { openSection } from '../ui/Section.jsx';

function Pane({ view }) {
  const ref = useRef(null);
  useEffect(() => {
    const v = createViewport(ref.current, { view });
    return () => v.dispose();
  }, [view]);
  return <div className="view-pane"><div className="view-canvas" ref={ref} /><span className="view-label">{{ iso: 'Perspectiva 3D', top: 'Topo · XY', front: 'Frente · XZ', right: 'Lado · YZ' }[view]}</span></div>;
}

export default function Viewport() {
  const simple = useStore((s) => s.workspace === 'simple');
  const ui = useStore((s) => s.ui);
  const sim = useStore((s) => s.sim);
  const collisions = useStore((s) => s.collisions);
  const setUi = useStore((s) => s.setUi);
  const d = ui.drawing;
  const setDrawing = (patch) => setUi({ drawing: { ...d, ...patch } });
  useEffect(() => {
    const key = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      const st = useStore.getState(), drawing = st.ui.drawing;
      if (!drawing.tool) return;
      if (e.key === 'Enter') { e.preventDefault(); finishSketch(); }
      if (e.key === 'Escape') st.setUi({ drawing: { ...drawing, tool: null, points: [], cursor: null } });
      if (e.key === 'Backspace') { e.preventDefault(); st.setUi({ drawing: { ...drawing, points: drawing.points.slice(0, -1) } }); }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  const quad = !simple && ui.quadView;
  return <div className="cad-workspace">
    {!simple && <div className="cad-toolbar btnrow">
      <button className={ui.quadView ? 'on' : ''} onClick={() => setUi({ quadView: !ui.quadView })}>{ui.quadView ? '4 telas' : 'Vista única'}</button>
      {[['rectangle', 'Retângulo'], ['circle', 'Círculo'], ['polygon', 'Polígono']].map(([tool, label]) => <button key={tool} disabled={sim.active} className={d.tool === tool ? 'on' : ''} onClick={() => { setUi({ quadView: true, drawing: { ...d, tool: d.tool === tool ? null : tool, points: [], cursor: null } }); }}>{label}</button>)}
      <label>Extrusão <NumInput value={d.height} min={0.1} unit="mm" onChange={(height) => setDrawing({ height })} /></label>
      <label>Plano <NumInput value={d.elevation} unit="mm" onChange={(elevation) => setDrawing({ elevation })} /></label>
      <label>Resultado <select value={d.operation || 'new'} onChange={(e) => setDrawing({ operation: e.target.value })}><option value="new">Nova peça</option><option value="union">Somar à selecionada</option><option value="cut">Cortar a selecionada</option></select></label>
      {d.tool === 'polygon' && <button disabled={d.points.length < 3} onClick={finishSketch}>Fechar / Enter</button>}
      {d.tool && <button onClick={() => setDrawing({ tool: null, points: [], cursor: null })}>Cancelar</button>}
    </div>}
    <div className={'viewport-grid' + (quad ? ' quad' : '')}>
      {(quad ? ['top', 'iso', 'front', 'right'] : ['iso']).map((view) => <Pane key={view} view={view} />)}
    </div>
    {!simple && <div className="cad-feedback">
      {d.tool ? <span>Clique em uma vista ortogonal · {d.tool === 'polygon' ? 'vértices, Enter para fechar, Backspace desfaz ponto' : d.tool === 'circle' ? 'centro e raio' : 'dois cantos opostos'} · Snap {ui.snap ? '1 mm' : 'desligado'} · Esc cancela</span>
        : <button onClick={() => openSection('mech')}>{collisions.pending ? 'Verificando montagem…' : collisions.error ? 'Falha ao verificar colisões' : collisions.hits.length ? `${collisions.hits.length} interferência(s) na montagem` : collisions.skipped.length ? 'Verificação parcial da montagem' : 'Montagem sem interferências detectadas'}</button>}
    </div>}
  </div>;
}
