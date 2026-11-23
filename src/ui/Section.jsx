import { useStore } from '../store.js';
import { Icon } from './icons.jsx';

// Seção recolhível do painel direito; o estado aberto/fechado fica em ui.sections
export function openSection(key) {
  const st = useStore.getState();
  st.setUi({ sections: { ...st.ui.sections, [key]: true } });
}

export default function Section({ id, title, extra, children }) {
  const open = useStore((s) => !!s.ui.sections[id]);
  const setUi = useStore((s) => s.setUi);
  const toggle = () => setUi({ sections: { ...useStore.getState().ui.sections, [id]: !open } });
  return (
    <section className={'psection' + (open ? ' open' : '')}>
      <button className="psection-h" onClick={toggle}>
        <Icon name={open ? 'down' : 'chevron'} size={12} />
        <span>{title}</span>
        {extra && <small>{extra}</small>}
      </button>
      {open && <div className="psection-b">{children}</div>}
    </section>
  );
}
