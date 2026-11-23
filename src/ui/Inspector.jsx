import { useState } from 'react';
import { useStore } from '../store.js';
import { CATALOG } from '../shared/catalog.js';

const MOUNT_TYPE_OPTIONS = CATALOG.motorMount.params.find((d) => d.key === 'type').options;
const PART_TYPE_OPTIONS = (part) => CATALOG.partMount.params.find((d) => d.key === 'type').options({ part }).filter((o) => o.value !== 'lid');
import { nodeAtPath, replaceAtPath, replaceXformAtPath, worldBBox, xformAtPath } from '../geom.js';
import { bevelPair, mergeIntoCarriage, booleanOp, dropToBed, duplicateSelected, gearPair, generatePulleysForBelt, mirror, motorCutoutFor, partMountFor, pushPullFace, rackPinion, removeSelected, resizeObject, subtractBoltKeep, subtractKeep, ungroup, updateParams } from '../ops.js';
import { NumInput, ParamForm, Vec3Input } from './fields.jsx';
import { Icon } from './icons.jsx';
import { MateCreate, MateInfo } from './MatePanel.jsx';
import { Calculator } from './MechPanel.jsx';
import PrintPanel from './PrintPanel.jsx';
import CutPanel from './CutPanel.jsx';
import Section from './Section.jsx';

function Messages({ res }) {
  if (!res) return null;
  return (
    <>
      {res.error && <div className="msg error"><Icon name="warn" size={14} /> {res.error}</div>}
      {(res.warnings || []).map((w, i) => <div key={i} className="msg warn">{w}</div>)}
      {res.meta?.orientationNote && <div className="msg info">{res.meta.orientationNote}</div>}
    </>
  );
}

const fmt = (v) => (typeof v === 'number' ? +v.toFixed(3) + '' : v ?? '');

// Medidas nominais × de fabricação (meta.engineering do gerador)
function Engineering({ eng }) {
  if (!eng?.rows?.length) return null;
  const hasMade = eng.rows.some((r) => r.length > 2);
  return (
    <div className="block">
      <h5>Dados técnicos · {eng.title}</h5>
      {eng.standard && <p className="hint small">{eng.standard}</p>}
      <table className="eng">
        {hasMade && <thead><tr><th /><th>Nominal</th><th>Fabricação</th></tr></thead>}
        <tbody>
          {eng.rows.map(([label, nom, made], i) => (
            <tr key={i}>
              <td>{label}</td>
              <td colSpan={hasMade && made === undefined ? 2 : 1}>{fmt(nom)}</td>
              {hasMade && made !== undefined && <td className={fmt(made) !== fmt(nom) ? 'diff' : ''}>{fmt(made)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {eng.note && <p className="hint small">{eng.note}</p>}
    </div>
  );
}

function NodeParams({ obj, path, node }) {
  const settings = useStore((s) => s.settings);
  const updateObject = useStore((s) => s.updateObject);
  const setNode = (patch) => updateObject(obj.id, (o) => ({ node: replaceAtPath(o.node, path, (n) => ({ ...n, ...patch })) }));
  if (node.type === 'gen') {
    const def = CATALOG[node.gen];
    return <ParamForm schema={def.params} params={node.params} settings={settings} onChange={(p) => updateParams(obj.id, path, p)} />;
  }
  if (node.type === 'svg') {
    return (
      <div className="form">
        <label className="field"><span>Altura (extrusão)</span><NumInput value={node.height} min={0.1} onChange={(v) => setNode({ height: v })} unit="mm" /></label>
        <label className="field"><span>Engrossar / afinar contorno</span><NumInput value={node.offset || 0} step={0.1} onChange={(v) => setNode({ offset: v })} unit="mm" /></label>
        <p className="hint">{node.shapes.length} forma(s), {node.strokes.length} traço(s) convertidos em contorno.</p>
      </div>
    );
  }
  if (node.type === 'chamfer45') {
    return (
      <div className="form">
        <label className="field"><span>Tamanho máx. do chanfro</span><NumInput value={node.size} min={0.4} onChange={(v) => setNode({ size: v })} unit="mm" /></label>
        <p className="hint">Preenche beirais com rampas de 45°. Depende da orientação em que foi aplicado.</p>
      </div>
    );
  }
  if (node.type === 'pin') {
    return (
      <div className="form">
        <label className="field"><span>Ø do pino</span><NumInput value={node.d} min={1} onChange={(v) => setNode({ d: v })} unit="mm" /></label>
        <label className="field"><span>Profundidade em cada lado</span><NumInput value={node.depth} min={1} onChange={(v) => setNode({ depth: v })} unit="mm" /></label>
      </div>
    );
  }
  if (node.type === 'clearance') {
    return <div className="form"><label className="field"><span>Vão ao redor do molde</span><NumInput value={node.margin || 0} min={0} step={0.05} unit="mm" onChange={(v) => setNode({ margin: v })} /></label></div>;
  }
  if (node.type === 'boolean') return <p className="hint">Booleana ({{ union: 'união', subtract: 'subtração', intersect: 'interseção' }[node.op] || node.op}) de {node.children?.length || 0} peças. Clique num filho na árvore para editá-lo.</p>;
  if (node.type === 'mesh') return <p className="hint">Malha importada. Use as ferramentas de orientação, corte e booleanas.</p>;
  if (node.type === 'cut') return <p className="hint">Parte de um corte em {node.axis.toUpperCase()} = {node.offset.toFixed(2)} mm{node.pins?.length ? `, ${node.pins.length} furo(s) de pino` : ''}.</p>;
  return null;
}

const ANCHORS = [
  ['min', 'Puxar para + (fixa esquerda/frente/base)'],
  ['center', 'Espelhado (fixa o centro)'],
  ['max', 'Puxar para − (fixa direita/trás/topo)'],
];

function Dims({ obj, res }) {
  const [anchor, setAnchor] = useState('min');
  if (!res?.positions) return null;
  const b = worldBBox(res.positions, obj.t);
  const s = { x: b.max.x - b.min.x, y: b.max.y - b.min.y, z: b.max.z - b.min.z };
  return (
    <div className="dims">
      <div className="sizeedit" title="Tamanho no mundo. Muda a escala mantendo fixo o lado escolhido. No gizmo de escala (R), Shift ou Alt escala espelhado.">
        {['x', 'y', 'z'].map((k) => (
          <label key={k} className={'ax ax' + k.toUpperCase()}>
            <b>{k.toUpperCase()}</b>
            <NumInput value={+s[k].toFixed(2)} min={0.01} step={1} unit="mm" onChange={(v) => resizeObject(obj.id, k, v, anchor)} />
          </label>
        ))}
        <select value={anchor} onChange={(e) => setAnchor(e.target.value)} title="Qual lado fica parado ao mudar o tamanho">
          {ANCHORS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      {res.volume != null && <span>{(res.volume / 1000).toFixed(2)} cm³</span>}
      <span>{(res.indices.length / 3).toLocaleString('pt-BR')} triângulos</span>
    </div>
  );
}

function ChildEditor() {
  const childPath = useStore((s) => s.childPath);
  const obj = useStore((s) => s.objects.find((o) => o.id === childPath[0]));
  const updateObject = useStore((s) => s.updateObject);
  const setChildPath = useStore((s) => s.setChildPath);
  if (!obj) return null;
  const path = childPath.slice(1);
  const at = nodeAtPath(obj.node, path);
  const xf = xformAtPath(obj.node, path);
  if (!at) return null;
  const setT = (patch) => updateObject(obj.id, (o) => ({ node: replaceXformAtPath(o.node, path, (t) => ({ ...t, ...patch })) }));
  return (
    <div className="inspector">
      <button className="link" onClick={() => setChildPath(null)}>← {obj.name}</button>
      <h4>{xf?.name || (at.node.type === 'gen' ? CATALOG[at.node.gen]?.label : 'Filho')}</h4>
      <p className="hint">Editando uma peça dentro da booleana. O contorno azul mostra onde ela está; o gizmo move só este filho.</p>
      {xf && (
        <div className="block">
          <Vec3Input label="Posição" value={xf.t.position} step={1} unit="mm" onChange={(v) => setT({ position: v })} />
          <Vec3Input label="Rotação" value={xf.t.rotation} step={15} unit="°" onChange={(v) => setT({ rotation: v })} />
          <Vec3Input label="Escala" value={xf.t.scale} step={0.1} onChange={(v) => setT({ scale: v })} />
        </div>
      )}
      <div className="block">
        <NodeParams obj={obj} path={path} node={at.node} />
      </div>
    </div>
  );
}

// Geradores que entram na calculadora de transmissão
const DRIVE_GENS = new Set(['axisCarriage', 'axisEnd', 'coupler', 'motor', 'gear', 'bevelGear', 'internalGear', 'rack', 'gt2Pulley', 'gt2Belt', 'pulley', 'capstan', 'worm', 'wormWheel']);
const NODE_LABEL = { svg: 'SVG extrudado', mesh: 'Malha importada', boolean: 'Booleana', cut: 'Parte cortada', chamfer45: 'Chanfro 45°', pin: 'Pino de encaixe', clearance: 'Molde com folga' };

function FacePush({ obj }) {
  const [faceAmount, setFaceAmount] = useState(1);
  const faceEdit = useStore((s) => s.ui.faceEdit);
  const setUi = useStore((s) => s.setUi);
  if (faceEdit?.objId === obj.id && !faceEdit.picking) {
    return <>
      <p className="hint small">Face {['X', 'Y', 'Z'][faceEdit.axis]} {faceEdit.side === 'max' ? '+' : '−'} selecionada.</p>
      <div className="btnrow">
        <NumInput value={faceAmount} step={1} unit="mm" onChange={setFaceAmount} />
        <button className="primary" onClick={() => pushPullFace(obj.id, faceEdit.axis, faceEdit.side, faceAmount)}>Aplicar</button>
        <button onClick={() => setUi({ faceEdit: null })}>Cancelar</button>
      </div>
    </>;
  }
  return <button className="wide" title="Move o lado clicado e mantém a face oposta fixa" onClick={() => setUi({ faceEdit: { picking: true, objId: obj.id } })}>{faceEdit?.objId === obj.id ? 'Clique numa face na vista…' : 'Empurrar / puxar face'}</button>;
}

// Ações próprias de cada gerador paramétrico
function GenActions({ obj }) {
  const [pairTeeth, setPairTeeth] = useState(30);
  const [mountType, setMountType] = useState('L');
  const [partType, setPartType] = useState('base');
  const [mountT, setMountT] = useState(4);
  if (obj.node.type !== 'gen') return null;
  const gen = obj.node.gen;
  if (gen === 'gt2Belt') return (
    <div className="subblock">
      <button className="wide primary" onClick={() => generatePulleysForBelt(obj, { bore: 5 })}>Gerar polias nos centros da correia</button>
      <p className="hint small">Usa perfil, dentes, largura, distância e orientação desta correia. A correia atual é mantida.</p>
    </div>
  );
  if (gen === 'rack') return (
    <div className="subblock">
      <div className="btnrow">
        <label className="field inline"><span>Dentes do pinhão</span><NumInput value={pairTeeth} min={8} step={1} onChange={(v) => setPairTeeth(Math.round(v))} /></label>
        <button onClick={() => rackPinion(obj.id, pairTeeth)}>Criar pinhão</button>
      </div>
      <p className="hint small">O pinhão nasce sobre a linha primitiva, no meio da cremalheira, com o dente na fase certa.</p>
    </div>
  );
  if (gen === 'gear') {
    const crossed = obj.node.params.style === 'crossed';
    return (
      <div className="subblock">
        <div className="btnrow">
          <label className="field inline"><span>Dentes do par</span><NumInput value={pairTeeth} min={6} step={1} onChange={(v) => setPairTeeth(Math.round(v))} /></label>
          <button onClick={() => gearPair(obj.id, pairTeeth)}>{crossed ? 'Criar par cruzado' : 'Criar par engrenado'}</button>
        </div>
        <p className="hint small">Relação {(pairTeeth / obj.node.params.teeth).toFixed(2)}:1 · {crossed
          ? 'eixo do par a 90°, mesma mão da hélice (hélices somam 90°; o melhor é 45° + 45°).'
          : `centros ${((obj.node.params.module * (obj.node.params.teeth + pairTeeth)) / 2).toFixed(2)} mm. Hélice invertida automaticamente.`}</p>
      </div>
    );
  }
  if (gen === 'bevelGear') {
    const p = obj.node.params;
    return (
      <div className="subblock">
        <button className="wide primary" onClick={() => bevelPair(obj.id)}>Criar par cônico ({p.mateTeeth} dentes)</button>
        <p className="hint small">Relação {(p.mateTeeth / p.teeth).toFixed(2)}:1 · eixos a {Number(p.shaftAngle) || 90}° com o ápice comum{Number(p.spiralAngle) > 0 ? ' · espiral de mão oposta' : ''}. Gira junto na simulação.</p>
      </div>
    );
  }
  if (gen === 'eComponent') {
    const opts = PART_TYPE_OPTIONS(obj.node.params.part);
    return (
      <div className="subblock">
        <div className="btnrow">
          <select value={partType} onChange={(e) => setPartType(e.target.value)}>
            {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <button className="primary" onClick={() => partMountFor(obj.id, opts.some((o) => o.value === partType) ? partType : opts[0].value)}>Gerar montagem</button>
        </div>
        <p className="hint small">A placa fica presa à montagem (vínculo fixo) e assenta nos espaçadores. "Caixa" cria a caixa e a tampa.</p>
      </div>
    );
  }
  if (gen === 'motor') return (
    <div className="subblock">
      <div className="btnrow">
        <select value={mountType} onChange={(e) => setMountType(e.target.value)} title="Tipo de suporte">
          {MOUNT_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <label className="field inline"><span>Espessura</span><NumInput value={mountT} min={1} step={0.5} unit="mm" onChange={setMountT} /></label>
      </div>
      <button className="wide primary" onClick={() => motorCutoutFor(obj.id, 'motorMount', { type: mountType, thickness: mountT })}>Criar suporte</button>
      <div className="btnrow">
        <button onClick={() => motorCutoutFor(obj.id, 'motorPlate')}>Placa de montagem</button>
        <button onClick={() => motorCutoutFor(obj.id)}>Só a furação</button>
      </div>
      <p className="hint small">A placa segue o contorno do motor e já sai furada; a furação é uma ferramenta para subtrair de outra peça.</p>
    </div>
  );
  return null;
}

export default function Inspector() {
  const childPath = useStore((s) => s.childPath);
  const selection = useStore((s) => s.selection);
  const objects = useStore((s) => s.objects);
  const results = useStore((s) => s.results);
  const updateObject = useStore((s) => s.updateObject);
  const [gap, setGap] = useState(0.05);

  if (childPath) return <ChildEditor />;
  if (selection.length > 1) {
    const objs = selection.map((id) => objects.find((o) => o.id === id)).filter(Boolean);
    const boltCount = objs.filter((o) => o.node.type === 'gen' && o.node.gen === 'bolt').length;
    return (
      <div className="inspector">
        <h4>{objs.length} peças selecionadas</h4>
        <p className="hint">Base da subtração: <b>{objs[0]?.name}</b> (a primeira que você selecionou).</p>
        <div className="btnrow col">
          <button onClick={() => booleanOp('union')}>Unir</button>
          <button onClick={() => booleanOp('subtract')}>Subtrair da base</button>
          <button onClick={() => booleanOp('intersect')}>Interseção</button>
          {boltCount === 1 && <button className="primary" onClick={subtractBoltKeep}>Furar com parafuso (mantê-lo)</button>}
        </div>
        {boltCount === 1 && <p className="hint small">Usa a margem configurada no parafuso, fura todas as outras peças selecionadas e mantém o parafuso na montagem.</p>}
        {objs.some((o) => o.node.type === 'gen' && o.node.gen === 'axisCarriage') && (
          <div className="block">
            <h5>Eixo linear</h5>
            <button className="wide primary" onClick={mergeIntoCarriage}>Transformar em carro</button>
            <p className="hint small">Une as peças selecionadas ao carro e abre a passagem do fuso, da porca e das guias através delas. O carro continua andando na simulação.</p>
          </div>
        )}
        <Section id="keepCut" title="Recorte preservando o molde">
          <label className="field inline"><span>Vão</span><NumInput value={gap} min={0} step={0.05} unit="mm" onChange={setGap} /></label>
          <button className="wide primary" onClick={() => subtractKeep(gap)}>Recortar com o último e manter ambos</button>
          <p className="hint small">Selecione primeiro as peças e por último o objeto que define o recorte.</p>
        </Section>
        <MateCreate />
        <div className="btnrow">
          <button onClick={duplicateSelected}><Icon name="copy" /> Duplicar</button>
          <button className="danger" onClick={removeSelected}><Icon name="trash" /> Excluir</button>
        </div>
      </div>
    );
  }
  const obj = objects.find((o) => o.id === selection[0]);
  if (!obj) {
    return (
      <div className="inspector empty">
        <h4>Nada selecionado</h4>
        <ul className="tips">
          <li>Clique numa peça para selecionar; <b>Shift+clique</b> para várias.</li>
          <li><b>W / E / R</b>: mover, girar, escala. <b>F</b>: enquadrar. <b>B</b>: assentar na mesa.</li>
          <li>Para furar: crie a ferramenta (ex.: <b>Furo</b>), posicione, selecione a peça e depois a ferramenta e clique em <b>Subtrair</b>.</li>
          <li>Com uma peça selecionada, a seção <b>Impressão</b> mostra overhangs, pontes, suporte e a melhor orientação.</li>
        </ul>
        <Section id="calc" title="Calculadora de transmissão"><Calculator /></Section>
      </div>
    );
  }
  const res = results[obj.id];
  const setT = (patch) => updateObject(obj.id, { t: { ...obj.t, ...patch } });
  const gen = obj.node.type === 'gen' ? obj.node.gen : null;
  const kind = gen ? CATALOG[gen]?.label || gen : NODE_LABEL[obj.node.type] || 'Peça';
  return (
    <div className="inspector">
      <div className="namerow">
        <input type="color" value={obj.color} onChange={(e) => updateObject(obj.id, { color: e.target.value })} title="Cor" />
        <input className="name" value={obj.name} onChange={(e) => updateObject(obj.id, { name: e.target.value }, { commit: false })} />
      </div>
      <p className="kind">{kind}{obj.tool ? ' · ferramenta de subtração' : obj.reference ? ' · referência' : ''}</p>
      <Messages res={res} />
      <Section id="geral" title="Geral">
        <Dims obj={obj} res={res} />
        <Vec3Input label="Posição" value={obj.t.position} step={1} unit="mm" onChange={(v) => setT({ position: v })} />
        <Vec3Input label="Rotação" value={obj.t.rotation} step={15} unit="°" onChange={(v) => setT({ rotation: v })} />
        <Vec3Input label="Escala" value={obj.t.scale} step={0.1} onChange={(v) => setT({ scale: v })} />
        <div className="btnrow tight">
          <button onClick={() => dropToBed(obj.id)} title="Assentar na mesa (B)"><Icon name="bed" /></button>
          <button onClick={() => setT({ rotation: [0, 0, 0] })} title="Zerar rotação">Rot. 0</button>
          <button onClick={() => setT({ scale: [1, 1, 1] })} title="Escala 1:1">1:1</button>
          <span className="lbl" title="Espelhar">Esp.</span>
          <button onClick={() => mirror(obj.id, 0)}>X</button>
          <button onClick={() => mirror(obj.id, 1)}>Y</button>
          <button onClick={() => mirror(obj.id, 2)}>Z</button>
        </div>
        <FacePush obj={obj} />
        <label className="field inline">
          <span>Ferramenta de subtração (não exporta)</span>
          <input type="checkbox" checked={!!obj.tool} onChange={(e) => updateObject(obj.id, { tool: e.target.checked })} />
        </label>
        {obj.reference && (
          <label className="field inline">
            <span>Referência: exportar mesmo assim</span>
            <input type="checkbox" checked={!!obj.exportRef} onChange={(e) => updateObject(obj.id, { exportRef: e.target.checked })} />
          </label>
        )}
      </Section>
      <Section id="params" title={kind}>
        <NodeParams obj={obj} path={[]} node={obj.node} />
        <GenActions obj={obj} />
        <Engineering eng={res?.meta?.engineering} />
      </Section>
      <MateInfo obj={obj} />
      {DRIVE_GENS.has(gen) && <Section id="calc" title="Calculadora de transmissão"><Calculator /></Section>}
      <Section id="print" title="Impressão"><PrintPanel /></Section>
      <Section id="cut" title="Corte"><CutPanel /></Section>
      <div className="btnrow">
        {obj.node.type === 'boolean' && <button onClick={() => ungroup(obj.id)}>Desfazer booleana</button>}
        <button onClick={duplicateSelected}><Icon name="copy" /> Duplicar</button>
        <button className="danger" onClick={removeSelected}><Icon name="trash" /> Excluir</button>
      </div>
    </div>
  );
}
