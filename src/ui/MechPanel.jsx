import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store.js';
import { solveTransmission } from '../shared/standards/drives.js';
import { buildModel } from '../mech/kinematics.js';
import { checkCollisions, generateTrain } from '../ops.js';
import { NumInput } from './fields.jsx';
import { Icon } from './icons.jsx';
import Section from './Section.jsx';
import { JOINT_TYPES, JOINT_FIELDS } from '../shared/joints.js';
import { BELT_PROFILES } from '../shared/standards/drives.js';
import { MOTORS, motorOptions } from '../shared/standards/motors.js';

const f2 = (v, d = 2) => (Number.isFinite(v) ? (+v.toFixed(d)).toLocaleString('pt-BR') : '—');

function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

const fitOptions = <><option value="round">Furo redondo</option><option value="d">Eixo D / meia-lua</option><option value="doubleFlat">Duas faces (28BYJ)</option><option value="hex">Furo hexagonal</option><option value="gearSocket">Engrenagem interna cega</option><option value="servo25">Servo 25T + parafuso</option><option value="solid">Liso / maciço para colar</option><option value="hexShaft">Eixo hexagonal externo</option></>;

const recommendedMotorFit = (model) => {
  const m = MOTORS[model];
  if (!m) return { inputFit: 'round', inputBore: 5 };
  if (m.kind === 'byj') return { inputFit: 'doubleFlat', inputBore: m.shaft.d, acrossFlats: m.shaft.flats };
  if (m.kind === 'servo') return { inputFit: 'servo25', inputBore: m.output.d };
  if (m.kind === 'nema' || m.shaft.flat) return { inputFit: 'd', inputBore: m.shaft.d, flatDepth: m.shaft.flat || 0.5 };
  return { inputFit: 'round', inputBore: m.shaft.d };
};

function TrainModal({ result, base, onClose, onGenerate }) {
  const [c, setC] = useState({ ...base, profile: 'gt2_2m', inputFit: 'round', outputFit: 'round', inputBore: base.bore, outputBore: base.bore,
    socketTeeth: 10, socketD: 8, socketDepth: 3, shaftLength: 15, addMotor: false, motorModel: 'nema17', addMount: false, mountType: 'L', mountDirection: 0, axialOffset: 3, assemblyAngle: 0 });
  const set = (k, v) => setC({ ...c, [k]: v });
  const fitFields = (side, fit) => <>
    {!['solid', 'hexShaft'].includes(fit) && <Field label={`Ø ${side === 'input' ? 'entrada' : 'saída'}`}><NumInput value={c[side + 'Bore']} min={1} step={0.1} unit="mm" onChange={(v) => set(side + 'Bore', v)} /></Field>}
    {fit === 'doubleFlat' && <Field label="Entre faces"><NumInput value={c.acrossFlats || 3} min={1} step={0.1} unit="mm" onChange={(v) => set('acrossFlats', v)} /></Field>}
    {fit === 'gearSocket' && <><Field label="Dentes do encaixe"><NumInput value={c.socketTeeth} min={6} step={1} onChange={(v) => set('socketTeeth', Math.round(v))} /></Field><Field label="Ø da engrenagem"><NumInput value={c.socketD} min={2} step={0.1} unit="mm" onChange={(v) => set('socketD', v)} /></Field><Field label="Profundidade cega"><NumInput value={c.socketDepth} min={0.5} step={0.5} unit="mm" onChange={(v) => set('socketDepth', v)} /></Field></>}
    {fit === 'hexShaft' && <><Field label="Hexágono entre faces"><NumInput value={c[side + 'Bore']} min={2} step={0.5} unit="mm" onChange={(v) => set(side + 'Bore', v)} /></Field><Field label="Comprimento do eixo"><NumInput value={c.shaftLength} min={1} step={1} unit="mm" onChange={(v) => set('shaftLength', v)} /></Field></>}
  </>;
  return <div className="modal-bg" onClick={onClose}><div className="modal" onClick={(e) => e.stopPropagation()}>
    <header><h3>Configurar conjunto paramétrico</h3><button className="x" onClick={onClose}>×</button></header>
    <div className="modal-body"><div className="form">
      <h5>Geometria do conjunto</h5>
      <Field label="Espessura"><NumInput value={c.thickness} min={1} step={1} unit="mm" onChange={(v) => set('thickness', v)} /></Field>
      <Field label="Ângulo do conjunto"><NumInput value={c.assemblyAngle} step={15} unit="°" onChange={(v) => set('assemblyAngle', v)} /></Field>
      {result.kind === 'belt' && <Field label="Perfil das polias"><select value={c.profile} onChange={(e) => set('profile', e.target.value)}>{Object.entries(BELT_PROFILES).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}</select></Field>}
      <h5>Entrada / motor</h5>
      <Field label="Encaixe da entrada"><select value={c.inputFit} onChange={(e) => set('inputFit', e.target.value)}>{fitOptions}</select></Field>
      {fitFields('input', c.inputFit)}
      <label className="field inline"><span>Adicionar motor de referência</span><input type="checkbox" checked={c.addMotor} onChange={(e) => setC({ ...c, addMotor: e.target.checked, ...(e.target.checked ? recommendedMotorFit(c.motorModel) : {}) })} /></label>
      {c.addMotor && <Field label="Motor"><select value={c.motorModel} onChange={(e) => { const motorModel = e.target.value; setC({ ...c, motorModel, ...recommendedMotorFit(motorModel) }); }}>{motorOptions.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}</select></Field>}
      {c.addMotor && <label className="field inline"><span>Gerar suporte do motor</span><input type="checkbox" checked={c.addMount} onChange={(e) => set('addMount', e.target.checked)} /></label>}
      {c.addMotor && c.addMount && <><Field label="Tipo de suporte"><select value={c.mountType} onChange={(e) => set('mountType', e.target.value)}><option value="flat">Base plana</option><option value="L">Em L</option><option value="vertical">Vertical</option><option value="adjustable">Ajustável</option><option value="U">Em U</option><option value="housing">Luva no motor</option></select></Field><Field label="Direção do suporte"><NumInput value={c.mountDirection} step={45} unit="°" onChange={(v) => set('mountDirection', v)} /></Field><Field label="Afastar polia da face"><NumInput value={c.axialOffset} min={0} step={0.5} unit="mm" onChange={(v) => set('axialOffset', v)} /></Field></>}
      <h5>Saída</h5>
      <Field label="Acabamento da saída"><select value={c.outputFit} onChange={(e) => set('outputFit', e.target.value)}>{fitOptions}</select></Field>
      {fitFields('output', c.outputFit)}
    </div></div>
    <footer><button onClick={onClose}>Cancelar</button><button className="primary" onClick={() => onGenerate(c)}>Gerar peças configuradas</button></footer>
  </div></div>;
}

// ---------- calculadora de transmissão ----------
export function Calculator() {
  const [generating, setGenerating] = useState(false);
  const [o, setO] = useState({ rpm: 300, torque: 0.4, ratio: 5, mode: 'reduce', stages: 1, kind: 'spur', module: 1, pa: 20, zMin: 0, maxCenter: 0, maxDiameter: 0, efficiency: 0, wormStarts: 1, wormD: 0 });
  const [gen, setGen] = useState({ thickness: 6, bore: 5 });
  const [configure, setConfigure] = useState(false);
  const set = (k) => (v) => setO({ ...o, [k]: v });
  const r = useMemo(() => solveTransmission(o), [o]);
  return (
    <div className="calc">
      <div className="form">
        <Field label="Tipo">
          <select value={o.kind} onChange={(e) => setO({ ...o, kind: e.target.value })}>
            <option value="spur">Engrenagens retas</option><option value="belt">Polias GT2 + correia</option><option value="worm">Coroa e sem-fim</option>
          </select>
        </Field>
        <Field label="Sentido da relação">
          <select value={o.mode} onChange={(e) => setO({ ...o, mode: e.target.value })}>
            <option value="reduce">Redutora (menos rpm, mais torque)</option><option value="multiply">Multiplicadora (mais rpm, menos torque)</option>
          </select>
        </Field>
        <Field label="Rotação de entrada"><NumInput value={o.rpm} min={0} step={10} unit="rpm" onChange={set('rpm')} /></Field>
        <Field label="Torque de entrada"><NumInput value={o.torque} min={0} step={0.05} unit="N·m" onChange={set('torque')} /></Field>
        <Field label="Relação desejada (X:1)"><NumInput value={o.ratio} min={1} step={0.5} onChange={set('ratio')} /></Field>
        {o.kind !== 'worm' && <Field label="Nº de estágios"><NumInput value={o.stages} min={1} max={5} step={1} onChange={(v) => set('stages')(Math.round(v))} /></Field>}
        {o.kind !== 'belt' && <Field label="Módulo"><NumInput value={o.module} min={0.3} step={0.25} unit="mm" onChange={set('module')} /></Field>}
        {o.kind === 'worm' && <Field label="Entradas do sem-fim"><NumInput value={o.wormStarts} min={1} max={6} step={1} onChange={(v) => set('wormStarts')(Math.round(v))} /></Field>}
        <Field label="Dentes mínimos (0 = auto)"><NumInput value={o.zMin} min={0} step={1} onChange={(v) => set('zMin')(Math.round(v))} /></Field>
        <Field label={o.kind === 'belt' ? 'Distância entre eixos desejada (0 = auto)' : 'Distância entre centros máx. (0 = livre)'}><NumInput value={o.maxCenter} min={0} step={5} unit="mm" onChange={set('maxCenter')} /></Field>
        <Field label="Ø máximo de engrenagem (0 = livre)"><NumInput value={o.maxDiameter} min={0} step={5} unit="mm" onChange={set('maxDiameter')} /></Field>
        <Field label="Eficiência por estágio (0 = típica)"><NumInput value={o.efficiency} min={0} max={1} step={0.01} onChange={set('efficiency')} /></Field>
      </div>
      <table className="eng">
        <thead><tr><th>Estágio</th><th>Dentes</th><th>Relação</th><th>Centros</th></tr></thead>
        <tbody>
          {r.stages.map((s, i) => (
            <tr key={i}>
              <td>{i + 1}{s.kind === 'belt' ? ` · correia ${s.belt}` : s.kind === 'worm' ? ' · sem-fim' : ''}</td>
              <td>{s.kind === 'worm' ? `${s.z1} entr. / ${s.z2}` : `${s.z1} / ${s.z2}`}</td>
              <td>{f2(s.ratio, 3)}:1</td>
              <td>{f2(s.center)} mm</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table className="eng">
        <tbody>
          <tr><td>Relação efetiva</td><td>{f2(r.iEff, 3)} : 1 {Math.abs(r.errPct) > 0.05 && <small>({r.errPct > 0 ? '+' : ''}{f2(r.errPct, 1)}%)</small>}</td></tr>
          <tr><td>Rotação de saída</td><td>{f2(r.rpmOut, 1)} rpm</td></tr>
          <tr><td>Torque de saída (sem perdas)</td><td>{f2(r.torqueIdeal, 3)} N·m</td></tr>
          <tr><td>Torque estimado (η {f2(r.etaTotal * 100, 1)}%)</td><td>{f2(r.torqueOut, 3)} N·m</td></tr>
          <tr><td>Potência entrada → saída</td><td>{f2(r.pIn, 2)} → {f2(r.pOut, 2)} W</td></tr>
          <tr><td>Sentido da saída</td><td>{r.direction}</td></tr>
          {r.stages[0]?.contact && <tr><td>Recobrimento (estágio 1)</td><td>{f2(r.stages[0].contact)}</td></tr>}
        </tbody>
      </table>
      {r.warnings.map((w, i) => <div key={i} className="msg warn">{w}</div>)}
      <p className="hint small">Uma transmissão troca velocidade por torque: a potência de saída nunca passa da de entrada. Ganhar rpm e torque ao mesmo tempo exige outra fonte de energia.</p>
      <div className="btnrow">
        <label className="field inline"><span>Espessura</span><NumInput value={gen.thickness} min={1} step={1} unit="mm" onChange={(v) => setGen({ ...gen, thickness: v })} /></label>
        <label className="field inline"><span>Ø eixo</span><NumInput value={gen.bore} min={1} step={0.5} unit="mm" onChange={(v) => setGen({ ...gen, bore: v })} /></label>
      </div>
      <button className="wide primary" disabled={generating} onClick={() => {
        const st = useStore.getState();
        const source = st.objects.find((x) => x.id === st.selection[st.selection.length - 1] && x.node.type === 'gen' && x.node.gen === 'gt2Belt');
        setGen({ ...gen, sourceBeltId: source?.id || null });
        setConfigure(true);
      }}>{generating ? 'Procurando espaço livre…' : 'Configurar e gerar conjunto'}</button>
      {configure && <TrainModal result={r} base={gen} onClose={() => setConfigure(false)} onGenerate={async (cfg) => { setConfigure(false); setGenerating(true); try { await generateTrain(r, cfg); } catch (e) { useStore.getState().toast(e.message, 'warn'); } finally { setGenerating(false); } }} />}
      <p className="hint small">Com um motor selecionado, procura espaço livre no eixo, com o primeiro pinhão concêntrico. Se não couber sem atravessar o motor ou o suporte, a criação é recusada.</p>
    </div>
  );
}

// ---------- simulação ----------
export function Simulation() {
  const sim = useStore((s) => s.sim);
  const setSim = useStore((s) => s.setSim);
  const objects = useStore((s) => s.objects);
  const results = useStore((s) => s.results);
  const settings = useStore((s) => s.settings);
  const assembly = useStore((s) => s.collisions);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(0);
  const generation = useRef(0);
  const drivers = objects.filter((o) => o.visible !== false && !o.tool && ((o.mate && o.mate.type !== 'fixed') || (o.node.type === 'gen' && ['motor', 'gear', 'bevelGear', 'gt2Pulley', 'worm', 'wormWheel'].includes(o.node.gen))));
  const driverId = drivers.some((d) => d.id === sim.driverId) ? sim.driverId : drivers.find((d) => d.node.gen === 'motor')?.id || drivers[0]?.id;
  const driver = objects.find((o) => o.id === driverId);
  const jointFields = driver?.mate ? JOINT_TYPES[driver.mate.type]?.fields || [] : [];
  const duration = sim.duration || 2;
  const samples = sim.samples || 48;
  const model = useMemo(() => buildModel({ objects, results, driverId, rpm: sim.rpm, dir: sim.dir, jointAxis: sim.jointAxis }), [objects, results, driverId, sim.rpm, sim.dir, sim.jointAxis]);
  useEffect(() => {
    generation.current++;
    setReport(null);
    setBusy(0);
    setSim({ playing: false, active: false, collisionHit: false, collisionAt: null, verifiedUntil: null, verifiedEnd: false, resetAt: Date.now(), t: 0 });
    return () => { generation.current++; };
  }, [objects, results, settings, driverId, sim.rpm, sim.dir, sim.jointAxis, duration, samples, setSim]);
  const verify = async (play = false) => {
    if (sim.playing) { setSim({ playing: false }); return; }
    const token = ++generation.current;
    setBusy(0.01);
    setSim({ playing: false });
    try {
      const report = await checkCollisions(model, { samples, duration, cancelled: () => token !== generation.current, onProgress: setBusy });
      if (!report || token !== generation.current) return;
      setReport(report);
      if (!play) return;
      if (report.skipped.length) return useStore.getState().toast('A verificação está incompleta. Resolva as peças não verificadas antes do Play.', 'warn');
      if (model.warnings.some((w) => w.startsWith('Travamento'))) return useStore.getState().toast('O mecanismo está travado pelas relações de movimento.', 'warn');
      const first = report.hits[0];
      if (first?.t === 0) return useStore.getState().toast('Há interferência na posição inicial. Corrija a montagem antes do Play.', 'warn');
      setSim({ active: true, playing: true, driverId, resetAt: Date.now(), t: 0, collisionHit: false, limitHit: false, verifiedEnd: false,
        collisionAt: first?.t ?? null, collisionIds: first ? [first.aId, first.bId] : [], verifiedUntil: report.duration });
    } catch (e) {
      if (token === generation.current) useStore.getState().toast('Falha na verificação: ' + e.message, 'error');
    } finally { if (token === generation.current) setBusy(0); }
  };
  const selectPair = (c) => useStore.setState({ selection: [c.aId, c.bId], childPath: null });
  const rows = (hits) => hits.map((c, i) => <button className="collision-row" key={i} onClick={() => selectPair(c)}>{c.a} × {c.b}: {f2(c.volume, 2)} mm³{c.t > 0 ? ' · t = ' + f2(c.t, 3) + ' s' : ' · posição inicial'}</button>);
  return <>
    <div className="block">
      <h5>Interferências da montagem</h5>
      <p className="hint small">Verificação automática entre todos os sólidos visíveis, incluindo motor e suporte. Peças em interferência ficam vermelhas. Clique num par para selecioná-lo.</p>
      {assembly.pending ? <p className="hint">Verificando…</p> : assembly.error ? <div className="msg error">{assembly.error}</div> : assembly.hits.length ? rows(assembly.hits) : <div className="msg info">Nenhuma interferência detectada entre os sólidos verificados.</div>}
      {assembly.skipped.length > 0 && <div className="msg warn">Não verificados: {assembly.skipped.join(', ')}. Malhas abertas precisam ser reparadas.</div>}
    </div>
    <div className="block">
      <h5>Simulação mecânica</h5>
      {!drivers.length ? <p className="hint">Adicione uma transmissão ou crie uma articulação entre duas peças no inspetor.</p> : <>
        <div className="form">
          <Field label="Entrada"><select value={driverId} onChange={(e) => setSim({ driverId: e.target.value })}>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
          {jointFields.length > 0 && <Field label="Movimento da articulação"><select value={jointFields.includes(sim.jointAxis) ? sim.jointAxis : jointFields[0]} onChange={(e) => setSim({ jointAxis: e.target.value })}>{jointFields.map((k) => <option key={k} value={k}>{JOINT_FIELDS[k].label}</option>)}</select></Field>}
          <Field label={jointFields.length ? 'Ciclos por minuto' : 'RPM da entrada'}><NumInput value={sim.rpm} min={0.1} step={10} onChange={(rpm) => setSim({ rpm })} /></Field>
          <Field label="Sentido"><select value={sim.dir} onChange={(e) => setSim({ dir: Number(e.target.value) })}><option value={1}>Positivo</option><option value={-1}>Negativo</option></select></Field>
          <Field label="Velocidade de reprodução"><NumInput value={sim.speed} min={0.01} max={10} step={0.1} unit="×" onChange={(speed) => setSim({ speed })} /></Field>
          <Field label="Duração verificada"><NumInput value={duration} min={0.1} max={120} unit="s" onChange={(duration) => setSim({ duration })} /></Field>
          <Field label="Posições amostradas"><NumInput value={samples} min={12} max={1000} step={12} onChange={(samples) => setSim({ samples: Math.round(samples) })} /></Field>
          <label className="field inline"><span>Mostrar eixos</span><input type="checkbox" checked={sim.showJoints} onChange={(e) => setSim({ showJoints: e.target.checked })} /></label>
        </div>
        <div className="btnrow">
          <button className="primary" disabled={!!busy || !model.outputs.length} onClick={() => verify(true)}>{busy ? 'Verificando… ' + Math.round(busy * 100) + '%' : sim.playing ? 'Pausar' : 'Verificar e Play'}</button>
          <button disabled={!!busy || !model.outputs.length} onClick={() => verify(false)}>Verificar movimento</button>
          <button onClick={() => { generation.current++; setBusy(0); setSim({ active: false, playing: false, resetAt: Date.now(), t: 0, collisionHit: false }); }}>Parar e editar</button>
        </div>
        {sim.active && <p className="hint">t = {f2(sim.t, 3)} s · posições salvas preservadas</p>}
        {sim.collisionHit && <div className="msg warn">Movimento interrompido na primeira posição amostrada com colisão.</div>}
        {sim.verifiedEnd && <div className="msg info">Fim do intervalo verificado. Aumente a duração para analisar mais tempo.</div>}
        {sim.limitHit && <div className="msg info">Fim de curso atingido.</div>}
        <table className="eng"><thead><tr><th>Peça</th><th>Velocidade</th></tr></thead><tbody>{model.outputs.map((o) => <tr key={o.id}><td>{o.name}</td><td>{f2(o.rpm ?? o.speed)} {o.rpm != null ? jointFields.length ? 'ciclos/min' : 'rpm' : 'mm/s'}</td></tr>)}</tbody></table>
        {model.warnings.map((w, i) => <div className="msg warn" key={i}>{w}</div>)}
        {report && <>{rows(report.hits)}{!report.hits.length && <div className="msg info">Nenhuma colisão em {report.samples} posições durante {f2(report.duration)} s.</div>}{report.skipped.length > 0 && <div className="msg warn">Verificação parcial: {report.skipped.join(', ')}.</div>}</>}
        <p className="hint small">Articulações oscilam entre os limites configurados. A interseção usa o volume real dos sólidos (limiar 0,05 mm³). A amostragem pode perder contatos entre posições; aumente a quantidade para movimentos rápidos. Simulação cinemática, sem resposta física, forças ou deformação.</p>
      </>}
    </div>
  </>;
}

// Seção global do painel: só aparece quando há montagem (2+ peças) ou algo que se move
export default function MechPanel() {
  const objects = useStore((s) => s.objects);
  const hits = useStore((s) => s.collisions.hits.length);
  const visible = objects.filter((o) => o.visible !== false && !o.tool);
  const movable = visible.some((o) => (o.mate && o.mate.type !== 'fixed') || (o.node.type === 'gen' && ['motor', 'gear', 'bevelGear', 'gt2Pulley', 'worm', 'wormWheel'].includes(o.node.gen)));
  if (visible.length < 2 && !movable) return null;
  return (
    <div className="inspector mech-global">
      <Section id="mech" title="Montagem e simulação" extra={hits ? `${hits} interferência(s)` : null}>
        <Simulation />
      </Section>
    </div>
  );
}
