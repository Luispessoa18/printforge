import { activeToleranceProfile } from '../shared/standards/tolerances.js';
import { useEffect, useState } from 'react';
import { onBusy } from '../kernel/client.js';
import { useStore } from '../store.js';

export default function StatusBar() {
  const [busy, setBusy] = useState(0);
  const n = useStore((s) => s.objects.length);
  const sel = useStore((s) => s.selection.length);
  const ui = useStore((s) => s.ui);
  const s = useStore((s) => s.settings);
  useEffect(() => onBusy(setBusy), []);
  const hint = ui.paintImportant
    ? 'Modo de marcação: clique em faces para marcar como importantes · Esc para sair'
    : 'Arrastar: girar câmera · Botão direito: mover câmera · Roda: zoom · W/E/R: gizmo · F: enquadrar · Del: excluir';
  return (
    <footer className="status">
      <span className={'dotbusy' + (busy ? ' on' : '')} /> {busy ? `Calculando geometria (${busy})…` : 'Pronto'}
      <span className="sep" />
      {n} peça(s){sel ? ` · ${sel} selecionada(s)` : ''}
      <span className="sep" />
      Mesa {s.bedX}×{s.bedY}×{s.bedZ} · camada {s.layerHeight} · folga {s.clearance} mm{activeToleranceProfile(s) ? ` · tolerâncias: ${activeToleranceProfile(s).name}` : ''}
      <span className="grow" />
      <span className="hintbar">{hint}</span>
    </footer>
  );
}
