import { useState } from 'react';
import { useStore } from '../store.js';
import { CATALOG } from '../shared/catalog.js';
import { childList } from '../geom.js';
import { Icon } from './icons.jsx';

const OP = { union: 'União', subtract: 'Subtração', intersect: 'Interseção' };

function nodeLabel(node, fallback) {
  if (!node) return fallback;
  if (node.type === 'gen') return CATALOG[node.gen]?.label || node.gen;
  if (node.type === 'boolean') return OP[node.op];
  if (node.type === 'svg') return 'Forma SVG';
  if (node.type === 'mesh') return 'Malha importada';
  if (node.type === 'cut') return `Corte em ${node.axis.toUpperCase()}`;
  if (node.type === 'chamfer45') return 'Chanfro 45°';
  if (node.type === 'pin') return 'Pino';
  return fallback;
}

function Children({ obj, node, path, depth }) {
  const childPath = useStore((s) => s.childPath);
  const setChildPath = useStore((s) => s.setChildPath);
  const kids = childList(node);
  if (!kids.length) return null;
  return kids.map((c, i) => {
    const p = [...path, i];
    const inner = c.type === 'xform' ? c.child : c;
    const sel = childPath && childPath[0] === obj.id && childPath.slice(1).join() === p.join();
    const role = node.type === 'boolean' && node.op === 'subtract' ? (i === 0 ? 'base' : '−') : node.type === 'boolean' ? '+' : '';
    return (
      <div key={i}>
        <div className={'trow child' + (sel ? ' sel' : '')} style={{ paddingLeft: 14 + depth * 14 }} onClick={(e) => { e.stopPropagation(); setChildPath([obj.id, ...p]); }}>
          <span className="role">{role}</span>
          <span className="tname">{c.name || nodeLabel(inner, 'Peça')}</span>
        </div>
        <Children obj={obj} node={inner} path={p} depth={depth + 1} />
      </div>
    );
  });
}

export default function ObjectTree() {
  const objects = useStore((s) => s.objects);
  const selection = useStore((s) => s.selection);
  const childPath = useStore((s) => s.childPath);
  const select = useStore((s) => s.select);
  const updateObject = useStore((s) => s.updateObject);
  const results = useStore((s) => s.results);
  const [open, setOpen] = useState({});
  const [editing, setEditing] = useState(null);

  return (
    <section className="panel tree">
      <h3>Peças <span className="count">{objects.length}</span></h3>
      {!objects.length && <p className="empty">Crie uma peça acima ou arraste um STL, 3MF ou SVG para a área 3D.</p>}
      <div className="tlist">
        {objects.map((o) => {
          const hasKids = childList(o.node).length > 0;
          const sel = selection.includes(o.id) && !childPath;
          const r = results[o.id];
          return (
            <div key={o.id}>
              <div className={'trow' + (sel ? ' sel' : '') + (o.visible ? '' : ' hidden')} onClick={(e) => select(o.id, e.shiftKey || e.ctrlKey || e.metaKey)}>
                <button className="twisty" style={{ visibility: hasKids ? 'visible' : 'hidden' }} onClick={(e) => { e.stopPropagation(); setOpen({ ...open, [o.id]: !open[o.id] }); }}>
                  <Icon name={open[o.id] ? 'down' : 'chevron'} size={11} />
                </button>
                <span className="dot" style={{ background: o.color, opacity: o.tool ? 0.5 : 1 }} />
                {editing === o.id ? (
                  <input
                    autoFocus
                    className="rename"
                    defaultValue={o.name}
                    onClick={(e) => e.stopPropagation()}
                    onBlur={(e) => { updateObject(o.id, { name: e.target.value || o.name }); setEditing(null); }}
                    onKeyDown={(e) => e.key === 'Enter' && e.target.blur()}
                  />
                ) : (
                  <span className="tname" onDoubleClick={() => setEditing(o.id)} title="Duplo clique para renomear">{o.mate ? '🔗 ' : ''}{o.name}</span>
                )}
                {r?.pending && <span className="spin" />}
                {r?.error && <span className="err" title={r.error}><Icon name="warn" size={13} /></span>}
                <button className="eye" onClick={(e) => { e.stopPropagation(); updateObject(o.id, { visible: !o.visible }); }} title={o.visible ? 'Ocultar' : 'Mostrar'}>
                  <Icon name={o.visible ? 'eye' : 'eyeoff'} size={14} />
                </button>
              </div>
              {open[o.id] && <Children obj={o} node={o.node} path={[]} depth={1} />}
            </div>
          );
        })}
      </div>
    </section>
  );
}
