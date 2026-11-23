import { useState } from 'react';
import { useStore } from '../store.js';
import { featuresOf } from '../mech/assembly.js';
import { mateSelected, releaseDependents, removeMate, updateMate } from '../ops.js';
import { NumInput } from './fields.jsx';
import { JOINT_TYPES, JOINT_FIELDS } from '../shared/joints.js';
import { openSection } from './Section.jsx';

// Montagem com várias peças selecionadas: a primeira é a base
export function MateCreate() {
  const selection = useStore((s) => s.selection);
  const objects = useStore((s) => s.objects);
  const results = useStore((s) => s.results);
  const [fa, setFa] = useState(0);
  const [fb, setFb] = useState(0);
  const [type, setType] = useState('hinge');
  const base = objects.find((o) => o.id === selection[0]);
  const other = objects.find((o) => o.id === selection[1]);
  if (!base || !other) return null;
  const fA = featuresOf(results, base.id);
  const fB = featuresOf(results, other.id);
  const a = fA[Math.min(fa, fA.length - 1)], b = fB[Math.min(fb, fB.length - 1)];
  return (
    <div className="block">
      <h5>Montagem</h5>
      <p className="hint small">A base é <b>{base.name}</b>. As outras peças passam a acompanhá-la quando ela se move.</p>
      {selection.length === 2 && (
        <div className="form">
          <label className="field"><span>Eixo da base</span>
            <select value={fa} onChange={(e) => setFa(Number(e.target.value))}>{fA.map((f, i) => <option key={i} value={i}>{f.name}</option>)}</select>
          </label>
          <label className="field"><span>Eixo de {other.name}</span>
            <select value={fb} onChange={(e) => setFb(Number(e.target.value))}>{fB.map((f, i) => <option key={i} value={i}>{f.name}</option>)}</select>
          </label>
        </div>
      )}
      <div className="btnrow col">
        {selection.length === 2 && <>
          <label className="field"><span>Articulação</span><select value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(JOINT_TYPES).filter(([k]) => k !== 'fixed').map(([k, d]) => <option key={k} value={k}>{d.label} · {d.dof}</option>)}</select></label>
          <button onClick={() => mateSelected(type, a, b)}>Criar articulação</button>
          <p className="hint small">R = rotação; T = translação. O eixo escolhido define o Z local. No rasgo, o curso segue o X local.</p>
        </>}
        <button onClick={() => mateSelected('fixed')}>{selection.length > 2 ? `Agrupar: fixar ${selection.length - 1} peças na base` : 'Fixar na base (move junto)'}</button>
      </div>
    </div>
  );
}

// Vínculo da peça selecionada
export function MateInfo({ obj }) {
  const objects = useStore((s) => s.objects);
  const select = useStore((s) => s.select);
  const deps = objects.filter((o) => o.mate?.to === obj.id);
  const m = obj.mate;
  const base = m && objects.find((o) => o.id === m.to);
  if (!m && !deps.length) return null;
  return (
    <div className="block">
      <h5>Montagem</h5>
      {m && base && (
        <>
          <p className="hint">{JOINT_TYPES[m.type]?.label || m.type} · <button className="link" onClick={() => select(base.id)}>{base.name}</button>
            {m.type === 'concentric' && <> · {m.fb?.name} sobre {m.fa?.name}</>}
          </p>
          {m.type !== 'fixed' && (
            <div className="form">
              <p className="hint small">{JOINT_TYPES[m.type]?.dof} · limites no referencial da articulação</p>
              {(JOINT_TYPES[m.type]?.fields || []).map((key) => {
                const f = JOINT_FIELDS[key];
                return <div key={key} className="joint-field">
                  <label className="field"><span>{f.label}</span><NumInput value={m[key] || 0} unit={f.unit} min={m[f.min] ?? f.lo} max={m[f.max] ?? f.hi} onChange={(v) => updateMate(obj.id, { [key]: v })} /></label>
                  <div className="btnrow"><span className="hint small">Limites</span><NumInput value={m[f.min] ?? f.lo} unit={f.unit} max={m[f.max] ?? f.hi} onChange={(v) => updateMate(obj.id, { [f.min]: v, [key]: Math.max(v, m[key] || 0) })} /><NumInput value={m[f.max] ?? f.hi} unit={f.unit} min={m[f.min] ?? f.lo} onChange={(v) => updateMate(obj.id, { [f.max]: v, [key]: Math.min(v, m[key] || 0) })} /></div>
                </div>;
              })}
              <label className="field inline"><span>Inverter sentido</span><input type="checkbox" checked={!!m.flip} onChange={(e) => updateMate(obj.id, { flip: e.target.checked })} /></label>
            </div>
          )}
          {m.type !== 'fixed' && <button onClick={() => { useStore.getState().setSim({ driverId: obj.id, jointAxis: JOINT_TYPES[m.type].fields[0], active: false, playing: false, resetAt: Date.now(), t: 0 }); openSection('mech'); }}>Simular esta articulação</button>}
          {m.type === 'fixed' && <p className="hint small">Arrastar esta peça muda a posição relativa; arrastar a base leva as duas juntas.</p>}
          <button onClick={() => removeMate(obj.id)}>Remover vínculo</button>
        </>
      )}
      {!m && !base && m && <p className="hint">A peça-base foi removida.</p>}
      {deps.length > 0 && (
        <>
          <p className="hint small">{deps.length} peça(s) vinculada(s) a esta: {deps.map((d) => d.name).join(', ')}</p>
          <button onClick={() => releaseDependents(obj.id)}>Soltar as peças vinculadas</button>
        </>
      )}
    </div>
  );
}
