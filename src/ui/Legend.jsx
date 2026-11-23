import { useStore } from '../store.js';

export default function Legend() {
  const ui = useStore((s) => s.ui);
  const s = useStore((s) => s.settings);
  if (!ui.heatmap && !ui.supportPreview && !ui.paintImportant) return null;
  return (
    <div className="legend">
      {ui.heatmap && (
        <>
          <div><i style={{ background: '#e84d54' }} /> Precisa de suporte (&gt; {s.overhangAngle}°)</div>
          <div><i style={{ background: '#f5c740' }} /> Perto do limite</div>
          <div><i style={{ background: '#3d99ff' }} /> Ponte (vão ≤ {s.maxBridge} mm)</div>
          <div><i style={{ background: '#73d18c' }} /> Apoiado na mesa</div>
        </>
      )}
      {ui.supportPreview && <div><i style={{ background: '#ff5a64', opacity: 0.5 }} /> Volume de suporte estimado</div>}
      {(ui.paintImportant || ui.heatmap) && <div><i style={{ background: '#b873ff' }} /> Face importante</div>}
    </div>
  );
}
