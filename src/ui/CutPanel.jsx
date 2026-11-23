import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store.js';
import { bboxOf, cutObject } from '../ops.js';
import { NumInput } from './fields.jsx';
import { Icon } from './icons.jsx';

export default function CutPanel() {
  const obj = useStore((s) => (s.selection.length === 1 ? s.objects.find((o) => o.id === s.selection[0]) : null));
  const res = useStore((s) => (obj ? s.results[obj.id] : null));
  const setUi = useStore((s) => s.setUi);
  const [axis, setAxis] = useState('z');
  const [frac, setFrac] = useState(0.5);
  const [pins, setPins] = useState(true);
  const [pinD, setPinD] = useState(4);
  const [pinDepth, setPinDepth] = useState(5);
  const [layFlat, setLayFlat] = useState(true);

  const box = useMemo(() => (obj && res?.positions ? bboxOf(obj) : null), [obj, res]);
  const k = { x: 0, y: 1, z: 2 }[axis];
  const lo = box ? box.min.getComponent(k) : 0;
  const hi = box ? box.max.getComponent(k) : 0;
  const offset = lo + (hi - lo) * frac;

  useEffect(() => {
    if (box) {
      const c = box.getCenter(box.min.clone());
      const sz = box.getSize(box.min.clone());
      setUi({ cutPreview: { axis, offset, center: [c.x, c.y, c.z], size: Math.max(sz.x, sz.y, sz.z) * 1.4 + 10 } });
    }
    return () => setUi({ cutPreview: null });
  }, [axis, offset, !!box]);

  if (!obj) return <div className="inspector empty"><h4>Selecione uma peça para cortar</h4><p className="hint">O corte divide a peça por um plano, adiciona furos para pinos de encaixe e deita as partes pela face cortada.</p></div>;
  if (!res?.solid) return <div className="inspector empty"><h4>{obj.name}</h4><p className="hint">O corte precisa de um sólido fechado (manifold).</p></div>;

  return (
    <div className="inspector">
      <div className="block">
        <div className="seg axes">
          {['x', 'y', 'z'].map((a) => (
            <button key={a} className={axis === a ? 'on' : ''} onClick={() => setAxis(a)}>Plano {a.toUpperCase()}</button>
          ))}
        </div>
        <label className="field wide">
          <span>Posição: <b>{offset.toFixed(2)} mm</b></span>
          <input type="range" min="0.01" max="0.99" step="0.005" value={frac} onChange={(e) => setFrac(+e.target.value)} />
        </label>
        <label className="field">
          <span>Valor exato</span>
          <NumInput value={+offset.toFixed(2)} step={0.5} unit="mm" onChange={(v) => setFrac(Math.min(0.999, Math.max(0.001, (v - lo) / (hi - lo || 1))))} />
        </label>
      </div>
      <div className="block">
        <label className="field inline"><span>Pinos de encaixe automáticos</span><input type="checkbox" checked={pins} onChange={(e) => setPins(e.target.checked)} /></label>
        {pins && (
          <>
            <label className="field"><span>Ø do pino</span><NumInput value={pinD} min={1.5} onChange={setPinD} unit="mm" /></label>
            <label className="field"><span>Profundidade em cada lado</span><NumInput value={pinDepth} min={1} onChange={setPinDepth} unit="mm" /></label>
          </>
        )}
        <label className="field inline"><span>Deitar as partes pela face cortada</span><input type="checkbox" checked={layFlat} onChange={(e) => setLayFlat(e.target.checked)} /></label>
      </div>
      <button className="primary wide" onClick={() => cutObject(obj.id, { axis, offset, pins, pinD, pinDepth, layFlat })}>
        Cortar {obj.name}
      </button>
      <p className="hint small">Os pinos usam a folga global de Config. e saem como peças separadas para imprimir em pé.</p>
    </div>
  );
}
