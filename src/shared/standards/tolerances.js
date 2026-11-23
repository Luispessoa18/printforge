// Perfis de tolerância de fabricação. Os valores são pontos de partida: cada impressora/material
// precisa de calibração com uma peça de teste. Sem perfil ativo vale a folga global (settings.clearance).
//   hole   compensação somada ao Ø de furos (furo sai menor que o desenho em FDM)
//   thread folga diametral de roscas
//   slide  folga de encaixe deslizante (eixos, engrenagens, dobradiças)
//   press  folga de encaixe por pressão
//   z      folga vertical (primeira camada / topo de alojamentos)
export const TOLERANCE_KINDS = [
  ['hole', 'Compensação de furo'],
  ['thread', 'Folga de rosca (no Ø)'],
  ['slide', 'Encaixe deslizante'],
  ['press', 'Encaixe por pressão'],
  ['z', 'Folga vertical'],
];

export const DEFAULT_TOLERANCE_PROFILES = [
  { id: 'fdm-pla-04', name: 'FDM · PLA · bico 0,4', printer: 'Genérica', material: 'PLA', process: 'FDM', hole: 0.2, thread: 0.25, slide: 0.3, press: 0.05, z: 0.2 },
  { id: 'fdm-petg-04', name: 'FDM · PETG · bico 0,4', printer: 'Genérica', material: 'PETG', process: 'FDM', hole: 0.25, thread: 0.3, slide: 0.4, press: 0.1, z: 0.25 },
  { id: 'fdm-abs-04', name: 'FDM · ABS/ASA · bico 0,4', printer: 'Genérica', material: 'ABS', process: 'FDM', hole: 0.3, thread: 0.3, slide: 0.35, press: 0.1, z: 0.2 },
  { id: 'resin', name: 'Resina (MSLA)', printer: 'Genérica', material: 'Resina padrão', process: 'Resina', hole: 0.1, thread: 0.1, slide: 0.15, press: 0, z: 0.05 },
];

export function activeToleranceProfile(settings) {
  const id = settings?.activeTolerance;
  if (!id) return null;
  return (settings.toleranceProfiles || DEFAULT_TOLERANCE_PROFILES).find((p) => p.id === id) || null;
}
