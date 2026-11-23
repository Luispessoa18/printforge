import { useEffect, useState } from 'react';
import { useStore } from '../store.js';
import { call } from '../kernel/client.js';
import { applyChamfer, applyUp, bboxOf, convertTeardrops, cutObject, teardropCandidates } from '../ops.js';
import { impMask, runAnalysis } from '../engine.js';
import { NumInput } from './fields.jsx';
import { Icon } from './icons.jsx';

const fmtTime = (s) => {
  if (!isFinite(s)) return '—';
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}` : `${m} min`;
};
const g = (v) => (v < 10 ? v.toFixed(2) : v.toFixed(1)) + ' g';
const upLabel = (u) => {
  const ax = [['X', 0], ['Y', 1], ['Z', 2]];
  for (const [n, i] of ax) {
    if (Math.abs(u[i]) > 0.995) return `${u[i] > 0 ? '+' : '−'}${n} para cima`;
  }
  return `(${u.map((x) => x.toFixed(2)).join(', ')}) para cima`;
};

function Metric({ label, value, sub, tone }) {
  return (
    <div className={'metric ' + (tone || '')}>
      <span>{label}</span>
      <b>{value}</b>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export default function PrintPanel() {
  const sel = useStore((s) => s.selection);
  const obj = useStore((s) => s.objects.find((o) => o.id === s.selection[s.selection.length - 1]));
  const res = useStore((s) => (obj ? s.results[obj.id] : null));
  const an = useStore((s) => (obj ? s.analysis[obj.id] : null));
  const ui = useStore((s) => s.ui);
  const setUi = useStore((s) => s.setUi);
  const settings = useStore((s) => s.settings);
  const updateObject = useStore((s) => s.updateObject);
  const toast = useStore((s) => s.toast);
  const [weights, setWeights] = useState({ time: 1, support: 1, quality: 1 });
  const [opt, setOpt] = useState(null);
  const [busy, setBusy] = useState('');
  const [cuts, setCuts] = useState(null);
  const [chamfer, setChamfer] = useState(4);

  useEffect(() => {
    setOpt(null);
    setCuts(null);
  }, [obj?.id]);
  useEffect(() => {
    runAnalysis();
  }, [obj?.id]);

  if (!obj || sel.length !== 1) return <div className="inspector empty"><h4>Selecione uma peça</h4><p className="hint">A análise de impressão funciona em uma peça por vez.</p></div>;

  const m = an?.metrics;
  const tears = teardropCandidates(obj);
  const pendingTears = tears.filter((t) => !t.done);
  const impCount = obj.important && res && obj.important.key === res.key ? obj.important.tris.length : 0;

  const optimize = async () => {
    setBusy('opt');
    try {
      const important = impCount ? impMask(obj.important.tris, res.indices.length / 3) : null;
      const r = await call('optimize', { node: obj.node, t: obj.t, settings, weights, important });
      setOpt(r);
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy('');
  };
  const suggestCuts = async () => {
    setBusy('cut');
    try {
      setCuts(await call('cutSuggest', { node: obj.node, t: obj.t, settings }));
    } catch (e) {
      toast(e.message, 'error');
    }
    setBusy('');
  };

  return (
    <div className="inspector print">
      <div className="block">
        <h5>Análise <span className="objname">{obj.name}</span></h5>
        <div className="toggles">
          <label className="toggle"><input type="checkbox" checked={ui.heatmap} onChange={(e) => setUi({ heatmap: e.target.checked })} /> Mapa de overhang</label>
          <label className="toggle"><input type="checkbox" checked={ui.supportPreview} onChange={(e) => setUi({ supportPreview: e.target.checked })} /> Prévia do suporte</label>
          <label className="toggle"><input type="checkbox" checked={ui.paintImportant} onChange={(e) => setUi({ paintImportant: e.target.checked })} /> Marcar faces importantes</label>
        </div>
        {ui.paintImportant && (
          <p className="hint paint">Clique nas faces que precisam de bom acabamento (Shift+clique remove). O otimizador evita suporte nelas. {impCount > 0 && <button className="link" onClick={() => updateObject(obj.id, { important: null })}>limpar ({impCount})</button>}</p>
        )}
        {an?.pending && !m && <p className="hint"><span className="spin" /> Analisando…</p>}
        {an?.error && <div className="msg error">{an.error}</div>}
        {m && (
          <div className={'metrics' + (an.pending ? ' stale' : '')}>
            <Metric label="Tempo estimado" value={fmtTime(m.seconds)} sub={`${m.layers} camadas`} />
            <Metric label="Filamento" value={g(m.grams)} sub={`${(m.height).toFixed(1)} mm de altura`} />
            <Metric label="Suporte" value={g(m.supportGrams)} sub={`${(m.supportArea / 100).toFixed(1)} cm² apoiados`} tone={m.supportGrams > 0.05 ? 'bad' : 'good'} />
            <Metric label="Pontes OK" value={`${(m.bridgeArea / 100).toFixed(1)} cm²`} sub={`vão máx. ${settings.maxBridge} mm`} tone="bridge" />
            <Metric label="Contato com a mesa" value={`${(m.bedArea / 100).toFixed(1)} cm²`} tone={m.bedArea < 25 ? 'warnc' : ''} />
            <Metric label="Suporte sobre a peça" value={`${(m.onModelArea / 100).toFixed(1)} cm²`} tone={m.onModelArea > 1 ? 'warnc' : ''} />
          </div>
        )}
        <p className="hint small">Estimativa relativa para comparar orientações; calibre velocidades em Config. O fatiador dá o tempo final.</p>
      </div>

      <div className="block">
        <h5>Orientação ideal</h5>
        {an?.locked ? (
          <div className="msg info">{an.orientationNote || 'Esta peça tem orientação fixa.'}</div>
        ) : (
          <>
            <div className="weights">
              {[['time', 'Tempo'], ['support', 'Suporte'], ['quality', 'Acabamento']].map(([k, l]) => (
                <label key={k}>
                  <span>{l}</span>
                  <input type="range" min="0" max="2" step="0.1" value={weights[k]} onChange={(e) => setWeights({ ...weights, [k]: +e.target.value })} />
                  <em>{weights[k].toFixed(1)}</em>
                </label>
              ))}
            </div>
            <button className="primary wide" disabled={busy === 'opt'} onClick={optimize}>
              {busy === 'opt' ? <><span className="spin" /> Testando orientações…</> : 'Otimizar orientação'}
            </button>
            {opt && (
              <div className="options">
                <p className="hint small">{opt.evaluated} orientações testadas; as melhores com raycast de suporte e pontes.</p>
                {opt.current && (
                  <div className="opt current">
                    <div className="opt-h">Atual</div>
                    <div className="opt-m"><span>{fmtTime(opt.current.metrics.seconds)}</span><span>{g(opt.current.metrics.supportGrams)} suporte</span></div>
                  </div>
                )}
                {opt.options.map((o, i) => {
                  const dt = opt.current ? o.metrics.seconds - opt.current.metrics.seconds : 0;
                  return (
                    <div key={i} className={'opt' + (o.current ? ' iscur' : '')}>
                      <div className="opt-h">
                        <b>Opção {String.fromCharCode(65 + i)}</b> <small>{upLabel(o.u)}</small>
                      </div>
                      <div className="opt-m">
                        <span>{fmtTime(o.metrics.seconds)} {opt.current && Math.abs(dt) > 30 && <em className={dt < 0 ? 'good' : 'bad'}>{dt < 0 ? '−' : '+'}{fmtTime(Math.abs(dt))}</em>}</span>
                        <span>{o.metrics.supportGrams < 0.01 ? 'sem suporte' : g(o.metrics.supportGrams) + ' suporte'}</span>
                        <span>{o.metrics.height.toFixed(0)} mm alt.</span>
                      </div>
                      {o.flags.length > 0 && <div className="opt-f">{o.flags.join(' · ')}</div>}
                      <button disabled={o.current} onClick={() => { applyUp(obj.id, o.u); setOpt(null); }}>{o.current ? 'Já está assim' : 'Aplicar'}</button>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      <div className="block">
        <h5>Reduzir suporte</h5>
        <div className="reducer">
          <div className="r-h"><b>Furos em gota</b> <small>furos horizontais imprimem sem suporte</small></div>
          {tears.length === 0 ? (
            <p className="hint small">Nenhum furo cilíndrico horizontal nesta peça (vale para furos criados com Cilindro + Subtrair).</p>
          ) : (
            <>
              <p className="hint small">{tears.length} furo(s) horizontal(is): {tears.map((t) => `Ø${t.d}${t.done ? ' ✓' : ''}`).join(', ')}</p>
              <button disabled={!pendingTears.length} onClick={() => { convertTeardrops(obj.id, pendingTears); toast(`${pendingTears.length} furo(s) convertidos em gota.`, 'ok'); }}>
                {pendingTears.length ? `Converter ${pendingTears.length} em gota` : 'Todos já são gota'}
              </button>
            </>
          )}
        </div>
        <div className="reducer">
          <div className="r-h"><b>Chanfro 45° automático</b> <small>preenche beirais curtos</small></div>
          <div className="btnrow">
            <label className="field inline"><span>Até</span><NumInput value={chamfer} min={0.5} max={30} onChange={setChamfer} unit="mm" /></label>
            <button disabled={!res?.solid} onClick={() => applyChamfer(obj.id, chamfer)}>Aplicar</button>
          </div>
          <p className="hint small">Use depois de escolher a orientação. Beirais maiores ganham uma rampa parcial a 45°.</p>
        </div>
        <div className="reducer">
          <div className="r-h"><b>Sugestão de corte</b> <small>partes que imprimem sem suporte</small></div>
          <button disabled={busy === 'cut' || !res?.solid} onClick={suggestCuts}>{busy === 'cut' ? <><span className="spin" /> Testando cortes…</> : 'Procurar cortes'}</button>
          {cuts && (
            <div className="options">
              <p className="hint small">Suporte estimado (volume): atual {cuts.current.toFixed(0)} mm³ · melhor orientação inteira {cuts.bestWhole.toFixed(0)} mm³</p>
              {!cuts.suggestions.length && <p className="hint">Nenhum corte reduz o suporte em mais de 30%.</p>}
              {cuts.suggestions.map((c, i) => (
                <div key={i} className="opt"
                  onMouseEnter={() => {
                    const b = bboxOf(obj);
                    const center = b ? [(b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2] : null;
                    const size = b ? Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) * 1.4 + 10 : null;
                    setUi({ cutPreview: { axis: c.axis, offset: c.offset + obj.t.position[{ x: 0, y: 1, z: 2 }[c.axis]], center, size } });
                  }}
                  onMouseLeave={() => setUi({ cutPreview: null })}>
                  <div className="opt-h"><b>Cortar em {c.axis.toUpperCase()}</b> <small>{(c.partsVolume[0] / (c.partsVolume[0] + c.partsVolume[1]) * 100).toFixed(0)}% / {(c.partsVolume[1] / (c.partsVolume[0] + c.partsVolume[1]) * 100).toFixed(0)}%</small></div>
                  <div className="opt-m"><span>suporte {c.support.toFixed(0)} mm³</span><span className="good">−{Math.round((1 - c.support / Math.max(1, cuts.bestWhole)) * 100)}%</span></div>
                  <button onClick={() => {
                    setUi({ cutPreview: null });
                    const k = { x: 0, y: 1, z: 2 }[c.axis];
                    cutObject(obj.id, { axis: c.axis, offset: c.offset + obj.t.position[k], pins: true, ups: [c.upAbove, c.upBelow] });
                  }}><Icon name="cut" /> Cortar com pinos</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
