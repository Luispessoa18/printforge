import { useEffect, useState } from 'react';
import { useStore } from '../store.js';
import ArtworkInput from './ArtworkInput.jsx';

// Converte "1in", '0.5"', "2,5cm", "90°", "1.2rad" para a unidade do campo (mm ou graus)
const LENGTH = { mm: 1, cm: 10, m: 1000, in: 25.4, '"': 25.4, pol: 25.4, ft: 304.8 };
export function parseMeasure(raw, unit) {
  const s = String(raw).trim().replace(',', '.').toLowerCase();
  const m = s.match(/^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)\s*(mm|cm|m|in|"|pol|ft|°|deg|rad)?$/);
  if (!m) return NaN;
  const n = parseFloat(m[1]);
  const u = m[2];
  if (!u) return n;
  if (u === 'rad') return unit === '°' ? (n * 180) / Math.PI : NaN;
  if (u === '°' || u === 'deg') return unit === '°' ? n : NaN;
  return unit === 'mm' ? n * LENGTH[u] : NaN;
}

export function NumInput({ value, onChange, step = 0.5, min, max, unit, disabled, allowEmpty = false, placeholder }) {
  const [v, setV] = useState(value ?? '');
  useEffect(() => setV(value ?? ''), [value]);
  const commit = (raw) => {
    if (allowEmpty && (raw === '' || raw === null)) return onChange('');
    let n = parseMeasure(raw, unit);
    if (Number.isNaN(n)) return setV(value ?? '');
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    if (n !== value) onChange(n);
    else setV(n);
  };
  return (
    <span className="num">
      <input
        type="text"
        inputMode="decimal"
        title={unit === 'mm' ? 'Aceita mm, cm, in ou " (convertido para mm)' : unit === '°' ? 'Aceita ° ou rad' : undefined}
        value={v}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => commit(v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.target.blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const base = parseFloat(v) || 0;
            const k = (e.shiftKey ? 10 : 1) * step * (e.key === 'ArrowUp' ? 1 : -1);
            commit(+(base + k).toFixed(4));
          }
        }}
      />
      {unit && <em>{unit}</em>}
    </span>
  );
}

const FALLBACK_FONTS = ['Roboto', 'Open Sans', 'Montserrat', 'Lato', 'Poppins', 'Oswald', 'Raleway', 'Inter', 'Nunito', 'Ubuntu', 'Rubik',
  'Bebas Neue', 'Anton', 'Archivo Black', 'Black Ops One', 'Bungee', 'Comfortaa', 'Pacifico', 'Lobster', 'Righteous', 'Russo One', 'Fredoka',
  'Permanent Marker', 'Press Start 2P', 'Orbitron', 'Exo 2', 'Kanit', 'Titillium Web', 'Noto Sans', 'Source Sans 3', 'Dancing Script', 'Great Vibes'];
let fontList = null;
async function loadFontList() {
  if (fontList) return fontList;
  try {
    const r = await fetch('https://api.fontsource.org/v1/fonts?type=google');
    const j = await r.json();
    fontList = j.map((f) => f.family).sort();
  } catch {
    fontList = FALLBACK_FONTS;
  }
  return fontList;
}

export function FontPicker({ value, onChange }) {
  const [list, setList] = useState(FALLBACK_FONTS);
  const uploaded = useStore((s) => s.uploadedFonts);
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  useEffect(() => {
    loadFontList().then(setList);
  }, []);
  return (
    <span className="fontpick">
      <input list="pf-fonts" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v && v !== value && onChange(v)} onKeyDown={(e) => e.key === 'Enter' && e.target.blur()} />
      <datalist id="pf-fonts">
        {uploaded.map((f) => <option key={'u' + f} value={f}>Arquivo enviado</option>)}
        {list.map((f) => <option key={f} value={f} />)}
      </datalist>
      <small>{list.length} fontes do Google · arraste um .ttf para usar uma sua</small>
    </span>
  );
}

export function ParamForm({ schema, params, onChange, settings, onArtworkBusy }) {
  return (
    <div className="form">
      {schema.map((d) => {
        if (d.showIf && !d.showIf(params)) return null;
        const options = typeof d.options === 'function' ? d.options(params) : d.options;
        const val = params[d.key];
        const set = (v) => onChange({ [d.key]: v });
        let input;
        switch (d.type) {
          case 'num':
            input = <NumInput value={val} onChange={set} min={d.min} max={d.max} step={d.step ?? (d.unit === '°' ? 5 : 0.5)} unit={d.unit} />;
            break;
          case 'int':
            input = <NumInput value={val} onChange={(v) => set(Math.round(v))} min={d.min} max={d.max} step={1} />;
            break;
          case 'optnum':
            input = <NumInput value={val} onChange={set} step={d.step || 0.05} unit={d.unit} allowEmpty placeholder={`${settings?.clearance ?? 0.2}`} min={0} />;
            break;
          case 'bool':
            input = <input type="checkbox" checked={!!val} onChange={(e) => set(e.target.checked)} />;
            break;
          case 'select':
            input = (
              <select value={options.some((o) => o.value === val) ? val : options[0]?.value} onChange={(e) => set(typeof d.default === 'number' ? Number(e.target.value) : e.target.value)}>
                {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            );
            break;
          case 'text':
            input = <TextArea value={val} onChange={set} />;
            break;
          case 'font':
            input = <FontPicker value={val} onChange={set} />;
            break;
          case 'artwork':
            return (
              <div key={d.key} className="field wide">
                <span>{d.label}</span>
                <ArtworkInput label={d.label} value={val} onChange={set} onBusy={onArtworkBusy} />
              </div>
            );
          default:
            input = null;
        }
        return (
          <label key={d.key} className={'field' + (d.type === 'bool' ? ' inline' : '') + (d.type === 'text' || d.type === 'font' ? ' wide' : '')}>
            <span>{d.label}</span>
            {input}
          </label>
        );
      })}
    </div>
  );
}

function TextArea({ value, onChange }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <textarea rows={2} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onChange(v)} />;
}

export function Vec3Input({ label, value, onChange, step, unit }) {
  return (
    <div className="vec3">
      <span className="vlabel">{label}</span>
      {['X', 'Y', 'Z'].map((ax, i) => (
        <label key={ax} className={'ax ax' + ax}>
          <b>{ax}</b>
          <NumInput value={value[i]} step={step} unit={unit} onChange={(v) => { const n = [...value]; n[i] = v; onChange(n); }} />
        </label>
      ))}
    </div>
  );
}
