import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store.js';
import { alignObjects, arrangeAll, distributeObjects, export3MF, exportSTL, saveProject } from '../ops.js';
import { handleFiles, pickFiles } from './files.js';
import { Icon } from './icons.jsx';

export default function TopBar() {
  const ui = useStore((s) => s.ui);
  const simple = useStore((s) => s.workspace === 'simple');
  const switchWorkspace = useStore((s) => s.switchWorkspace);
  const setUi = useStore((s) => s.setUi);
  const canUndo = useStore((s) => s.history.past.length > 0);
  const canRedo = useStore((s) => s.history.future.length > 0);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const hasSel = useStore((s) => s.selection.length > 0);
  const [menu, setMenu] = useState(false);
  const [arrange, setArrange] = useState(false);
  const [ref, setRef] = useState('bed');
  const nSel = useStore((s) => s.selection.length);
  const arrangeRef = useRef(null);
  useEffect(() => {
    if (!arrange) return;
    const close = (e) => arrangeRef.current && !arrangeRef.current.contains(e.target) && setArrange(false);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [arrange]);

  useEffect(() => {
    const onFiles = (e) => handleFiles(e.detail);
    window.addEventListener('pf:files', onFiles);
    return () => window.removeEventListener('pf:files', onFiles);
  }, []);

  const run = (fn) => async () => {
    setMenu(false);
    try {
      await fn();
    } catch (e) {
      useStore.getState().toast(e.message, 'error');
    }
  };

  return (
    <header className="topbar">
      <div className="brand">
        <span className="logo">◆</span> PrintForge
      </div>
      <nav className="group seg" aria-label="Área de trabalho">
        <button className={!simple ? 'on' : ''} aria-pressed={!simple} onClick={() => switchWorkspace('mechanical')}>Mecânica</button>
        <button className={simple ? 'on' : ''} aria-pressed={simple} onClick={() => { setArrange(false); switchWorkspace('simple'); }}>Projetos simples</button>
      </nav>
      <div className="group">
        <button onClick={() => pickFiles('.stl,.3mf,.svg,.pfproj,.json,.ttf,.otf,.woff')} title="Importar STL, 3MF, SVG, fonte ou projeto">
          <Icon name="import" /> Importar
        </button>
        <div className="menuwrap">
          <button onClick={() => setMenu(!menu)}>
            <Icon name="export" /> Exportar ▾
          </button>
          {menu && (
            <div className="menu" onMouseLeave={() => setMenu(false)}>
              <button onClick={run(() => export3MF(false))}>3MF — todas as peças (cores separadas)</button>
              <button onClick={run(() => exportSTL(false))}>STL — todas as peças</button>
              <button disabled={!hasSel} onClick={run(() => export3MF(true))}>3MF — só a seleção</button>
              <button disabled={!hasSel} onClick={run(() => exportSTL(true))}>STL — só a seleção</button>
              <hr />
              <button onClick={run(saveProject)}>Salvar projeto (.pfproj)</button>
            </div>
          )}
        </div>
      </div>
      <div className="group">
        <button disabled={!canUndo} onClick={undo} title="Desfazer (Ctrl+Z)"><Icon name="undo" /></button>
        <button disabled={!canRedo} onClick={redo} title="Refazer (Ctrl+Y)"><Icon name="redo" /></button>
      </div>
      {!simple && <div className="group seg">
        {[
          ['translate', 'Mover (W)', 'move'],
          ['rotate', 'Girar (E)', 'rotate'],
          ['scale', 'Escala (R)', 'scale'],
        ].map(([m, t, ic]) => (
          <button key={m} className={ui.gizmo === m ? 'on' : ''} onClick={() => setUi({ gizmo: m })} title={t}>
            <Icon name={ic} />
          </button>
        ))}
      </div>}
      {!simple && <div className="group">
        <label className="toggle" title="Grade de 1 mm / 15°">
          <input type="checkbox" checked={ui.snap} onChange={(e) => setUi({ snap: e.target.checked })} /> Snap
        </label>
        <label className="toggle" title="Assenta as peças na mesa após mover/girar">
          <input type="checkbox" checked={ui.keepOnBed} onChange={(e) => setUi({ keepOnBed: e.target.checked })} /> Na mesa
        </label>
        <div className="menuwrap" ref={arrangeRef}>
          <button onClick={() => setArrange(!arrange)} title="Organizar, alinhar e distribuir"><Icon name="grid" /> Organizar ▾</button>
          {arrange && (
            <div className="menu align">
              <button onClick={run(arrangeAll)}>Organizar todas as peças na mesa (automático)</button>
              <hr />
              <div className="alignref">
                <span>Alinhar {nSel ? `${nSel} peça(s)` : 'todas as peças'} em relação a</span>
                <select value={ref} onChange={(e) => setRef(e.target.value)}>
                  <option value="bed">Mesa</option>
                  <option value="selection" disabled={nSel < 2}>Seleção (caixa de todas)</option>
                  <option value="first" disabled={nSel < 2}>Primeira selecionada (fica parada)</option>
                </select>
              </div>
              {[
                ['x', 'Largura (X)', ['Esquerda', 'Centro', 'Direita']],
                ['y', 'Profundidade (Y)', ['Frente', 'Centro', 'Trás']],
                ['z', 'Altura (Z)', ['Base', 'Centro', 'Topo']],
              ].map(([axis, label, names]) => (
                <div key={axis} className="alignrow">
                  <span>{label}</span>
                  {['min', 'center', 'max'].map((side, i) => (
                    <button key={side} onClick={() => alignObjects(axis, side, ref === 'bed' || nSel >= 2 ? ref : 'bed')}>{names[i]}</button>
                  ))}
                </div>
              ))}
              <div className="alignrow">
                <span>Centro da mesa</span>
                <button onClick={() => { alignObjects('x', 'center', 'bed'); alignObjects('y', 'center', 'bed'); }}>Centralizar em X e Y</button>
              </div>
              <hr />
              <div className="alignrow">
                <span>Distribuir (≥ 3)</span>
                <button disabled={nSel < 3} onClick={() => distributeObjects('x')}>Em X</button>
                <button disabled={nSel < 3} onClick={() => distributeObjects('y')}>Em Y</button>
                <button disabled={nSel < 3} onClick={() => distributeObjects('z')}>Em Z</button>
              </div>
            </div>
          )}
        </div>
      </div>}
      <div className="group">
        <button onClick={() => setUi({ modal: { type: 'settings' } })} title="Impressora, fatiamento, folgas e tolerâncias"><Icon name="gear" /> Config.</button>
      </div>
      <div className="group seg views">
        {[['iso', 'Iso'], ['top', 'Topo'], ['front', 'Frente'], ['right', 'Lado']].map(([v, l]) => (
          <button key={v} onClick={() => window.dispatchEvent(new CustomEvent('pf:view', { detail: v }))} title={{ iso: 'Vista isométrica (1)', top: 'Vista superior (2)', front: 'Vista frontal (3)', right: 'Vista lateral (4)' }[v]}>{l}</button>
        ))}
        <button onClick={() => window.dispatchEvent(new Event('pf:frame'))} title="Enquadrar (F)"><Icon name="frame" /></button>
      </div>
    </header>
  );
}
