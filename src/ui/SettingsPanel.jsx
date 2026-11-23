import { useStore } from '../store.js';
import { DEFAULT_SETTINGS } from '../shared/catalog.js';
import { NumInput } from './fields.jsx';
import { DEFAULT_TOLERANCE_PROFILES, TOLERANCE_KINDS } from '../shared/standards/tolerances.js';

const SECTIONS = [
  ['Impressora', [
    ['bedX', 'Mesa X', 'mm', 10], ['bedY', 'Mesa Y', 'mm', 10], ['bedZ', 'Altura máx.', 'mm', 10], ['nozzle', 'Bico', 'mm', 0.1],
  ]],
  ['Fatiamento (para estimativas)', [
    ['layerHeight', 'Altura de camada', 'mm', 0.04], ['lineWidth', 'Largura de linha', 'mm', 0.05], ['perimeters', 'Perímetros', '', 1],
    ['infill', 'Preenchimento (0–1)', '', 0.05], ['supportDensity', 'Densidade do suporte (0–1)', '', 0.05],
  ]],
  ['Limites de suporte', [
    ['overhangAngle', 'Overhang máx. sem suporte', '°', 5], ['maxBridge', 'Ponte máx.', 'mm', 1],
  ]],
  ['Velocidades', [
    ['speedPerimeter', 'Perímetros', 'mm/s', 5], ['speedInfill', 'Preenchimento', 'mm/s', 5], ['speedSupport', 'Suporte', 'mm/s', 5],
    ['speedTravel', 'Deslocamento', 'mm/s', 10], ['layerOverhead', 'Tempo extra por camada', 's', 0.5],
  ]],
  ['Peças geradas', [
    ['clearance', 'Folga de impressão global', 'mm', 0.05], ['resolution', 'Resolução de curvas', 'mm', 0.1], ['filamentDensity', 'Densidade do filamento', 'g/cm³', 0.01],
  ]],
];

function ToleranceProfiles({ settings, setSettings }) {
  const profiles = settings.toleranceProfiles?.length ? settings.toleranceProfiles : DEFAULT_TOLERANCE_PROFILES;
  const active = profiles.find((p) => p.id === settings.activeTolerance);
  const patch = (fields) => setSettings({ toleranceProfiles: profiles.map((p) => (p.id === active.id ? { ...p, ...fields } : p)) });
  const duplicate = () => {
    const base = active || profiles[0];
    const copy = { ...base, id: 'custom-' + Math.random().toString(36).slice(2, 8), name: base.name + ' (cópia)' };
    setSettings({ toleranceProfiles: [...profiles, copy], activeTolerance: copy.id });
  };
  const remove = () => setSettings({ toleranceProfiles: profiles.filter((p) => p.id !== active.id), activeTolerance: '' });
  return (
    <div className="block">
      <h5>Tolerâncias de fabricação</h5>
      <p className="hint small">
        Folgas por impressora, material e processo, usadas por furos, roscas e encaixes. A folga digitada numa peça sempre vence.
        São pontos de partida: imprima uma peça de teste e ajuste.
      </p>
      <label className="field">
        <span>Perfil ativo</span>
        <select value={settings.activeTolerance || ''} onChange={(e) => setSettings({ activeTolerance: e.target.value, toleranceProfiles: profiles })}>
          <option value="">Nenhum (folga global para tudo)</option>
          {profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {active && (
        <div className="form tolprof active">
          {[['name', 'Nome'], ['printer', 'Impressora'], ['material', 'Material'], ['process', 'Processo']].map(([k, label]) => (
            <label key={k} className="field">
              <span>{label}</span>
              <input type="text" value={active[k] || ''} onChange={(e) => patch({ [k]: e.target.value })} />
            </label>
          ))}
          {TOLERANCE_KINDS.map(([k, label]) => (
            <label key={k} className="field">
              <span>{label}</span>
              <NumInput value={active[k]} step={0.05} unit="mm" min={0} onChange={(v) => patch({ [k]: v })} />
            </label>
          ))}
        </div>
      )}
      <div className="btnrow">
        <button onClick={duplicate}>{active ? 'Duplicar perfil' : 'Novo perfil'}</button>
        {active && profiles.length > 1 && <button className="danger" onClick={remove}>Excluir perfil</button>}
      </div>
    </div>
  );
}

export default function SettingsPanel() {
  const settings = useStore((s) => s.settings);
  const setSettings = useStore((s) => s.setSettings);
  return (
    <div className="inspector settings">
      <ToleranceProfiles settings={settings} setSettings={setSettings} />
      {SECTIONS.map(([title, fields]) => (
        <div key={title} className="block">
          <h5>{title}</h5>
          <div className="form">
            {fields.map(([k, label, unit, step]) => (
              <label key={k} className="field">
                <span>{label}</span>
                <NumInput value={settings[k]} step={step} unit={unit} min={0} onChange={(v) => setSettings({ [k]: v })} />
              </label>
            ))}
          </div>
        </div>
      ))}
      <div className="block">
        <h5>Google Fonts</h5>
        <p className="hint small">As fontes vêm do catálogo do Google via Fontsource (sem chave). Se quiser usar a API oficial, cole a chave aqui.</p>
        <label className="field wide">
          <span>Chave da API (opcional)</span>
          <input type="text" value={settings.googleFontsKey} onChange={(e) => setSettings({ googleFontsKey: e.target.value.trim() })} placeholder="AIza…" />
        </label>
      </div>
      <button className="wide" onClick={() => setSettings({ ...DEFAULT_SETTINGS })}>Restaurar padrões</button>
    </div>
  );
}
