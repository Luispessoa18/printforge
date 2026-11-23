import { useMemo, useState } from 'react';
import { useStore, uid, IDENTITY } from '../store.js';
import { layerToNode, parseSVG } from '../io/svg.js';
import { addObjects } from '../ops.js';
import { NumInput } from './fields.jsx';

export default function SvgImportModal({ data }) {
  const setUi = useStore((s) => s.setUi);
  const toast = useStore((s) => s.toast);
  const [groupBy, setGroupBy] = useState('color');
  const parsed = useMemo(() => (groupBy === 'color' ? data.parsed : parseSVG(data.text, { groupBy })), [groupBy, data]);
  const [width, setWidth] = useState(() => Math.round(Math.min(120, Math.max(10, data.parsed.size[0]))));
  const [openMode, setOpenMode] = useState('fill');
  const [merge, setMerge] = useState(false);
  const [layerCfg, setLayerCfg] = useState({});
  const cfg = (l, i) => ({ on: true, height: 2, z0: 0, ...(layerCfg[l.key] || {}) });
  const setCfg = (l, patch) => setLayerCfg({ ...layerCfg, [l.key]: { ...cfg(l), ...patch } });
  const targetScale = parsed.size[0] > 0 ? width / parsed.size[0] : 1;
  const preview = useMemo(() => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data.text), [data.text]);

  const stack = () => {
    let z = 0;
    const next = {};
    parsed.layers.forEach((l, i) => {
      const c = cfg(l, i);
      if (!c.on) return;
      next[l.key] = { ...c, z0: z };
      z += c.height;
    });
    setLayerCfg(next);
  };

  const doImport = () => {
    const objs = [];
    let repaired = 0;
    const layers = parsed.layers.filter((l, i) => cfg(l, i).on);
    for (const l of layers) {
      const c = cfg(l);
      const { node, repaired: r } = layerToNode(parsed, l, { height: c.height, targetScale, openMode });
      repaired += r;
      if (!node.shapes.length && !node.strokes.length) continue;
      objs.push({
        id: uid(), name: `${data.name} · ${l.name}`, color: /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : '#4f8cff', visible: true,
        t: { ...IDENTITY(), position: [0, 0, c.z0] }, node, noDrop: c.z0 > 0,
      });
    }
    if (!objs.length) return toast('Nenhuma camada com forma para extrudar.', 'warn');
    let final = objs;
    if (merge && objs.length > 1) {
      final = [{
        id: uid(), name: data.name, color: objs[0].color, visible: true, t: IDENTITY(),
        node: { type: 'boolean', op: 'union', children: objs.map((o) => ({ type: 'xform', t: o.t, child: o.node, name: o.name })) },
      }];
    }
    addObjects(final);
    setUi({ modal: null });
    toast(`${final.length} peça(s) criada(s) do SVG${repaired ? `, ${repaired} caminho(s) aberto(s) consertado(s)` : ''}.`, 'ok');
  };

  const h = parsed.size[1] * targetScale;
  return (
    <div className="modal-bg" onClick={() => setUi({ modal: null })}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>Importar SVG — {data.name}</h3>
          <button className="x" onClick={() => setUi({ modal: null })}>×</button>
        </header>
        <div className="modal-body svgimp">
          <div className="preview"><img src={preview} alt="" /></div>
          <div className="opts">
            <div className="form">
              <label className="field"><span>Largura final</span><NumInput value={width} min={1} onChange={setWidth} unit="mm" /></label>
              <p className="hint small">Altura proporcional: {h.toFixed(1)} mm (original {parsed.size[0].toFixed(1)} × {parsed.size[1].toFixed(1)} mm)</p>
              <label className="field"><span>Separar por</span>
                <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
                  <option value="color">Cor de preenchimento</option>
                  <option value="layer">Camada / grupo do arquivo</option>
                </select>
              </label>
              <label className="field"><span>Caminhos sem preenchimento</span>
                <select value={openMode} onChange={(e) => setOpenMode(e.target.value)}>
                  <option value="fill">Juntar, fechar e preencher (conserta SVG quebrado)</option>
                  <option value="outline">Virar contorno com a espessura do traço</option>
                  <option value="ignore">Ignorar</option>
                </select>
              </label>
              <label className="field inline"><span>Unir tudo em uma peça só</span><input type="checkbox" checked={merge} onChange={(e) => setMerge(e.target.checked)} /></label>
            </div>
          </div>
        </div>
        <div className="layers">
          <div className="lrow head"><span /><span>Camada</span><span>Altura</span><span>Z inicial</span></div>
          {parsed.layers.map((l, i) => {
            const c = cfg(l, i);
            return (
              <div key={l.key} className={'lrow' + (c.on ? '' : ' off')}>
                <input type="checkbox" checked={c.on} onChange={(e) => setCfg(l, { on: e.target.checked })} />
                <span className="lname"><i style={{ background: l.color }} />{l.name} <small>{l.shapes.length} forma(s){l.openPaths.length ? ` · ${l.openPaths.length} aberto(s)` : ''}</small></span>
                <NumInput value={c.height} min={0.2} onChange={(v) => setCfg(l, { height: v })} unit="mm" />
                <NumInput value={c.z0} min={0} onChange={(v) => setCfg(l, { z0: v })} unit="mm" />
              </div>
            );
          })}
          <button className="link" onClick={stack}>Empilhar camadas (cada uma começa no topo da anterior)</button>
        </div>
        <footer>
          <button onClick={() => setUi({ modal: null })}>Cancelar</button>
          <button className="primary" onClick={doImport}>Criar peças</button>
        </footer>
      </div>
    </div>
  );
}
