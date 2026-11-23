import { useState } from 'react';
import { CATALOG, PRESETS } from '../shared/catalog.js';
import { useStore } from '../store.js';
import { pickFiles } from './files.js';
import { GEN_ICON, Icon } from './icons.jsx';

const MECH = 'Mecânica e Eletrônica';
// grupos do menu; os de MECH aparecem como subcategorias
const MENU = [
  { name: 'Primitivas' },
  { name: MECH, sub: ['Fixadores e roscas', 'Engrenagens e transmissões', 'Eixo linear', 'Rolamentos e vedações', 'Motores', 'Componentes eletrônicos', 'Suportes e estruturas', 'Encaixes'] },
  { name: 'Dobradiças' },
  { name: 'Extras' },
];

function itemsOf(group) {
  const configure = (gen, params, name) => useStore.getState().setUi({ modal: { type: 'generator', gen, params, name } });
  const gens = Object.entries(CATALOG)
    .filter(([, d]) => d.group === group && !d.hidden)
    .map(([k, d]) => ({ key: k, label: d.label, icon: GEN_ICON[k], tool: d.tool, add: () => configure(k, null, d.label) }));
  const presets = Object.entries(PRESETS)
    .filter(([, p]) => p.group === group)
    .map(([k, p]) => ({ key: 'preset-' + k, label: p.label, icon: GEN_ICON[k] || GEN_ICON[p.gen], add: () => configure(p.gen, p.params, p.label) }));
  return [...gens, ...presets];
}

function Grid({ group }) {
  return (
    <div className="cgrid">
      {itemsOf(group).map((it) => (
        <button key={it.key} className={'cbtn' + (it.tool ? ' tool' : '')} onClick={it.add} title={it.label}>
          <Icon name={it.icon} size={18} />
          <span>{it.label.replace(' (ferramenta)', '')}</span>
        </button>
      ))}
      {group === 'Primitivas' && (
        <button className="cbtn" onClick={() => pickFiles('.svg', false)} title="Importar SVG com camadas">
          <Icon name="svg" size={18} />
          <span>SVG</span>
        </button>
      )}
    </div>
  );
}

export default function CreatePanel() {
  const [open, setOpen] = useState({ Primitivas: true, [MECH]: true, 'Fixadores e roscas': true, 'Engrenagens e transmissões': true, 'Rolamentos e vedações': true, 'Eixo linear': true, Motores: true, 'Componentes eletrônicos': false, 'Suportes e estruturas': true, Encaixes: false, Dobradiças: false, Extras: false });
  const toggle = (g) => setOpen({ ...open, [g]: !open[g] });
  const header = (g, sub) => (
    <button className={'cgroup-h' + (sub ? ' sub' : '')} onClick={() => toggle(g)}>
      <Icon name={open[g] ? 'down' : 'chevron'} size={12} /> {g}
    </button>
  );
  return (
    <section className="panel create">
      <h3>Criar</h3>
      {MENU.map(({ name, sub }) => (
        <div key={name} className="cgroup">
          {header(name)}
          {open[name] && !sub && <Grid group={name} />}
          {open[name] && sub && sub.map((s) => (
            <div key={s} className="cgroup">
              {header(s, true)}
              {open[s] && <Grid group={s} />}
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}
