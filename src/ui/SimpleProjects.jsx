import { useState } from 'react';
import { CATALOG } from '../shared/catalog.js';
import { selectedObject, useStore } from '../store.js';
import { updateParams } from '../ops.js';
import { ParamForm } from './fields.jsx';
import { MMU_COLORS, MMU_ROLES, MMU_SHARED, mmuFirmware, mmuLayout, mmuState, mmuSummary } from '../shared/mmu.js';
import { animateMmu, exportMmuPackage, mmuParamsOf, updateMmu } from '../mmuOps.js';

function downloadText(text, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

const fmt = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

// Simulação: gira o eixo de cames até o canal escolhido e mostra o estado de cada braço.
function MmuSimulation({ group, params }) {
  const L = mmuLayout(params);
  const theta = useStore((s) => s.objects.find((o) => o.mmu?.group === group)?.mmu.theta ?? 0);
  const state = mmuState(params, theta, L);
  const target = (angle) => Math.abs(((((theta - angle) % 360) + 540) % 360) - 180) < 0.5;
  return (
    <div className="block mmu-sim">
      <h5>Simular troca de canal</h5>
      <div className="mmu-buttons">
        {params.neutral && <button className={target(0) ? 'on' : ''} onClick={() => animateMmu(group, 0)}>Neutro</button>}
        {L.select.map((angle, k) => (
          <button key={k} className={target(angle) ? 'on' : ''} style={{ '--chip': MMU_COLORS[k % MMU_COLORS.length] }} onClick={() => animateMmu(group, angle)}>T{k + 1}</button>
        ))}
      </div>
      <p className="hint small">Eixo de cames em {fmt(((theta % 360) + 360) % 360)}°</p>
      <table className="eng"><tbody>{state.map((s, k) => (
        <tr key={k}>
          <td><span className="mmu-dot" style={{ background: MMU_COLORS[k % MMU_COLORS.length] }} />T{k + 1}</td>
          <td className={s.pressing ? 'mmu-press' : ''}>{s.pressing ? `Apertando ${fmt(s.squeeze)} mm` : `Solto: came ${fmt(s.gap)} mm acima`}</td>
        </tr>
      ))}</tbody></table>
    </div>
  );
}

// Painel do conjunto: parâmetros compartilhados, simulação, compras, firmware e pacote para imprimir.
function MmuPanel({ object }) {
  const { group, role, channel } = object.mmu;
  const params = mmuParamsOf(object);
  const settings = useStore((s) => s.settings);
  const [busy, setBusy] = useState(false);
  const { rows, bom } = mmuSummary(params);
  const role0 = MMU_ROLES[role];
  const download = async () => {
    setBusy(true);
    try { await exportMmuPackage(group); } finally { setBusy(false); }
  };
  return (
    <>
      <p className="hint small">Peça selecionada: {role0.perChannel ? `${role0.label} T${channel + 1}` : role0.label}{role0.print ? '' : ' (só referência, não é impressa)'}. As medidas abaixo valem para o conjunto todo.</p>
      <MmuSimulation group={group} params={params} />
      <div className="block mmu-info">
        <button className="primary" disabled={busy} onClick={download}>{busy ? 'Gerando peças…' : 'Baixar peças para imprimir (.zip)'}</button>
        <p className="hint small">O pacote traz as peças já deitadas na posição de impressão, o firmware e a lista de compras.</p>
      </div>
      <ParamForm schema={MMU_SHARED} params={params} settings={settings} onChange={(patch) => updateMmu(group, patch)} />
      <div className="block mmu-info">
        <h5>Mecanismo</h5>
        <table className="eng"><tbody>{rows.map(([k, v]) => <tr key={k}><td>{k}</td><td>{v}</td></tr>)}</tbody></table>
        <h5>Peças compradas</h5>
        <table className="eng"><tbody>{bom.map(([k, n]) => <tr key={k}><td>{k}</td><td>{n}</td></tr>)}</tbody></table>
        <button onClick={() => downloadText(mmuFirmware(params), 'mmu_seletor.ino')}>Baixar só o firmware (.ino)</button>
      </div>
    </>
  );
}

export function SimpleCreatePanel() {
  const setUi = useStore((s) => s.setUi);
  return (
    <section className="panel simple-create">
      <h3>Projetos simples</h3>
      <button className="project-card" onClick={() => setUi({ modal: { type: 'generator', gen: 'bottle' } })}>
        <strong>Garrafa</strong>
        <span>Personalize o corpo, a imagem frontal e a tampa.</span>
      </button>
      <button className="project-card" onClick={() => setUi({ modal: { type: 'generator', gen: 'mmu' } })}>
        <strong>Seletor de filamentos (MMU)</strong>
        <span>Came excêntrico aperta o braço na MK10, altura do came ajustável, simulação T1–T4 e firmware.</span>
      </button>
    </section>
  );
}

export function SimpleInspector() {
  const object = useStore(selectedObject);
  const result = useStore((s) => s.results[object?.id]);
  if (!object) return <section className="panel"><h3>Personalizar</h3><p className="hint simple-hint">Crie ou selecione uma peça para editar.</p></section>;
  const { node } = object;
  const def = node.type === 'gen' && CATALOG[node.gen];
  return (
    <section className="panel simple-inspector">
      <h3>{object.name}</h3>
      {result?.pending && <div role="status" className="hint">Atualizando a peça…</div>}
      {result?.error && <div role="alert" className="msg error">{result.error}</div>}
      {result?.warnings?.map((warning) => <div className="msg warn" key={warning}>{warning}</div>)}
      {object.mmu ? <MmuPanel object={object} />
        : def && <ParamForm schema={def.params} params={node.params} onChange={(patch) => updateParams(object.id, [], patch)} />}
    </section>
  );
}
