import { useState } from 'react';
import { readArtwork } from '../io/artwork.js';

export default function ArtworkInput({ label, value, onChange, onBusy }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upload = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    onBusy?.(true);
    setError('');
    try {
      onChange(await readArtwork(file));
    } catch (e) {
      setError(e.message || 'Não foi possível ler a imagem.');
    } finally {
      setBusy(false);
      onBusy?.(false);
    }
  };
  return (
    <div className="artwork-input">
      <input type="file" aria-label={label} accept=".svg,.png,.jpg,.jpeg,.webp" disabled={busy} onChange={upload} />
      {busy && <small role="status">Processando imagem…</small>}
      {error && <small role="alert">{error}</small>}
      {value && <div className="btnrow"><small>{value.name}</small><button type="button" disabled={busy} onClick={() => { setError(''); onChange(false); }}>Remover</button></div>}
      <small className="hint">Use SVG ou uma imagem com fundo transparente ou claro.</small>
    </div>
  );
}
