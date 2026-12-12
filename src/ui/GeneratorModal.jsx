import { useState } from 'react';
import { useStore } from '../store.js';
import { CATALOG, defaultParams } from '../shared/catalog.js';
import { addGen, createLinearAxis, linearAxisHeight } from '../ops.js';
import { createMmu } from '../mmuOps.js';
import { ParamForm } from './fields.jsx';

export default function GeneratorModal({ data }) {
  const setUi = useStore((s) => s.setUi);
  const settings = useStore((s) => s.settings);
  const def = CATALOG[data.gen];
  const [params, setParams] = useState(() => ({ ...defaultParams(data.gen), ...(data.params || {}) }));
  const [artworkBusy, setArtworkBusy] = useState(false);
  if (!def) return null;
  const close = () => setUi({ modal: null });
  const create = () => {
    if (def.assembly) createLinearAxis(params);
    else if (data.gen === 'mmu') createMmu(params);
    else addGen(data.gen, params, data.name);
    close();
  };
  return (
    <div className="modal-bg" onClick={close}>
      <div className="modal generator-modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>Configurar — {data.name || def.label}</h3>
          <button className="x" onClick={close}>×</button>
        </header>
        <div className="modal-body">
          {def.group !== 'Projetos simples' && <p className="hint small">A peça só será criada depois da confirmação. Os mesmos parâmetros continuam editáveis em Propriedades.</p>}
          {def.assembly && <p className="hint">Cria ponta do motor, mancal, motor, acoplador, fuso, guias e carro já alinhados e vinculados. Altura automática do fuso: <b>{linearAxisHeight(params)} mm</b>.</p>}
          <ParamForm schema={def.params} params={params} settings={settings} onArtworkBusy={setArtworkBusy} onChange={(patch) => setParams((p) => ({ ...p, ...patch }))} />
        </div>
        <footer>
          <button onClick={close}>Cancelar</button>
          <button className="primary" disabled={artworkBusy} onClick={create}>{def.group === 'Projetos simples' ? 'Gerar modelo' : def.assembly ? 'Criar eixo' : `Criar ${def.tool ? 'ferramenta' : 'peça'}`}</button>
        </footer>
      </div>
    </div>
  );
}
