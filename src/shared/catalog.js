// Catálogo de geradores paramétricos: schema dos parâmetros (para a UI) + padrões.
// O kernel (worker) usa o mesmo `gen` para escolher o construtor.
// Campos do schema: `default` vale para peças novas; `legacy` (opcional) é o valor assumido quando um
// projeto antigo não tem o parâmetro, para a peça continuar idêntica. `hidden` tira o gerador do menu.
import { HEATSET, METRIC } from './standards/metric.js';
import { DEFAULT_TOLERANCE_PROFILES } from './standards/tolerances.js';
import { MOTORS, motorOptions, variantOptions } from './standards/motors.js';
import { bearingOptions } from './standards/bearings.js';
import { BELT_PROFILES, GT2_LOOPS } from './standards/drives.js';
import { ELECTRONICS, electronicsOptions } from './standards/electronics.js';
import { LEADSCREWS, leadscrewOptions } from './standards/leadscrews.js';
import { bottleDefinition } from './bottle.js';
import { mmuDefinition } from './mmu.js';

export { METRIC, HEATSET };
export const metricDiameter = (k) => parseFloat(k.slice(1).replace('_', '.'));

const sizeOptions = [...Object.keys(METRIC).map((k) => ({ value: k, label: k.replace('_', '.') })), { value: 'custom', label: 'Customizada' }];
const clearanceParam = { key: 'clearance', label: 'Folga (vazio = perfil/global)', type: 'optnum', unit: 'mm', step: 0.05 };
const isMetric = (p) => p.size !== 'custom';
const edgeStyleParam = { key: 'edgeStyle', label: 'Arestas', type: 'select', default: 'none', options: [
  { value: 'none', label: 'Vivas' }, { value: 'round', label: 'Arredondadas' }, { value: 'chamfer', label: 'Chanfradas (retas)' }] };
const edgeSizeParam = { key: 'edgeSize', label: 'Raio / tamanho do chanfro', type: 'num', unit: 'mm', min: 0, step: 0.5, default: 2 };
const edgesParam = { key: 'edges', label: 'Quais arestas', type: 'select', default: 'vertical', options: [
  { value: 'vertical', label: 'Só as verticais (cantos)' }, { value: 'top', label: 'Verticais + borda de cima' }, { value: 'all', label: 'Todas' }] };
const pitchTypeParam = { key: 'pitchType', label: 'Passo', type: 'select', default: 'coarse', options: [{ value: 'coarse', label: 'Grosso (ISO 261)' }, { value: 'fine', label: 'Fino' }], showIf: (p) => isMetric(p) && p.profile !== 'trap' && !LEADSCREWS[p.size] };
const screwSizeOptions = [...sizeOptions.filter((o) => o.value !== 'custom'), ...leadscrewOptions.filter((o) => !/^M\d/.test(o.value)).map((o) => ({ ...o, label: 'Fuso/barra ' + o.label })), { value: 'custom', label: 'Customizada' }];
const isScrew = (p) => !!LEADSCREWS[p.size];
const sizeParams = [
  { key: 'size', label: 'Rosca', type: 'select', default: 'M6', options: sizeOptions },
  pitchTypeParam,
  { key: 'diameter', label: 'Ø nominal', type: 'num', unit: 'mm', default: 6, showIf: (p) => p.size === 'custom' },
  { key: 'pitch', label: 'Passo', type: 'num', unit: 'mm', default: 1, showIf: (p) => p.size === 'custom' },
];
const profileParam = { key: 'profile', label: 'Perfil', type: 'select', default: 'iso', options: [{ value: 'iso', label: 'Métrico ISO (60°)' }, { value: 'trap', label: 'Trapezoidal (30°)' }] };
const handParam = { key: 'hand', label: 'Sentido', type: 'select', default: 'right', options: [{ value: 'right', label: 'Direita' }, { value: 'left', label: 'Esquerda' }] };
const toleranceParam = { key: 'tolerance', label: 'Tolerância', type: 'select', default: 'print', options: [
  { value: 'print', label: 'Folga de impressão' }, { value: 'iso6', label: 'ISO 6g/6H + folga' }, { value: 'custom', label: 'Ajuste manual no Ø' }] };
const tolOffsetParam = { key: 'tolOffset', label: 'Ajuste no Ø', type: 'num', unit: 'mm', step: 0.05, default: 0.2, showIf: (p) => p.tolerance === 'custom' };
const threadParams = [
  handParam,
  toleranceParam,
  tolOffsetParam,
  { key: 'mode', label: 'Geometria', type: 'select', default: 'helical', options: [{ value: 'helical', label: 'Helicoidal real' }, { value: 'visual', label: 'Visual simplificada' }] },
];
const motorPick = [
  { key: 'model', label: 'Motor', type: 'select', default: 'nema17', options: motorOptions },
  { key: 'variant', label: 'Variante', type: 'select', default: MOTORS.nema17.defaultVariant, options: (p) => variantOptions(p.model) },
];
const innerG = (p) => ['inner', 'both'].includes(p.gussetMode);
const MOUNT_TYPES = {
  flat: 'Base plana', L: 'Em L', vertical: 'Vertical (L elevado + reforços)', adjustable: 'Ajustável (oblongos)', U: 'Em U (eixo para cima)',
  housing: 'Alojamento (luva no corpo)', adapter: 'Adaptador entre motores', gearbox: 'Com redução por engrenagens',
};
const mountIs = (...t) => (p) => t.includes(p.type);
const notCut = (p) => p.type !== 'cutout';
const isBox = (p) => p.type === 'enclosure' || p.type === 'lid';
// tipos de montagem possíveis para cada componente
function partMountTypes(key) {
  const e = ELECTRONICS[key];
  if (!e || e.kind !== 'board') return [{ value: 'cutout', label: 'Recorte na parede (ferramenta)' }];
  const t = e.holes.length
    ? [['base', 'Base perfurada com espaçadores'], ['standoffs', 'Só os espaçadores']]
    : [['holder', 'Base com cantoneiras (placa sem furos)']];
  return [...t, ['enclosure', 'Caixa'], ['lid', 'Tampa da caixa']].map(([value, label]) => ({ value, label }));
}
const fitParam = { key: 'fit', label: 'Ajuste do furo passante', type: 'select', default: 'medium', options: [
  { value: 'fine', label: 'Fino (ISO 273)' }, { value: 'medium', label: 'Médio (ISO 273)' }, { value: 'coarse', label: 'Grosso (ISO 273)' }] };
const cutoutParams = [
  { key: 'holes', label: 'Furos dos parafusos', type: 'bool', default: true },
  { ...fitParam, showIf: (p) => p.holes },
  { key: 'slot', label: 'Furo oblongo p/ ajuste', type: 'select', default: 'none', options: [
    { value: 'none', label: 'Não (redondo)' }, { value: 'horizontal', label: 'Horizontal (X)' }, { value: 'vertical', label: 'Vertical (Y)' }] },
  { key: 'slotLength', label: 'Curso de ajuste', type: 'num', unit: 'mm', min: 0, default: 6, showIf: (p) => p.slot !== 'none' },
  { key: 'center', label: 'Cavidade central (eixo/engrenagem)', type: 'bool', default: true },
  { key: 'centerD', label: 'Ø da cavidade (0 = ressalto + 1 mm)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: (p) => p.center },
  { key: 'compensate', label: 'Compensar furos para impressão', type: 'bool', default: true },
  clearanceParam,
];
// ---------- extras das dobradiças ----------
const HINGE_HOLE_TYPES = [
  ['countersink', 'Escareado (cabeça cônica)'], ['through', 'Passante'], ['counterbore', 'Rebaixo (cabeça cilíndrica)'],
  ['heatset', 'Inserto de latão (derrete)'], ['tapped', 'Roscado (rosca impressa)'], ['nutTrap', 'Alojamento p/ porca'],
];
const hasHoles = (p) => Number(p.holes) > 0;
const hingeLeafParams = [
  { key: 'corner', label: 'Cantos das abas', type: 'select', default: 'round', legacy: 'none', options: [{ value: 'none', label: 'Vivos' }, { value: 'round', label: 'Arredondados' }, { value: 'chamfer', label: 'Chanfrados' }] },
  { key: 'cornerR', label: 'Raio / chanfro dos cantos', type: 'num', unit: 'mm', min: 0, step: 0.5, default: 3, showIf: (p) => p.corner && p.corner !== 'none' },
  { key: 'holes', label: 'Furos por aba (0 = sem)', type: 'int', min: 0, max: 8, default: 2, legacy: 0 },
  { key: 'holeRows', label: 'Fileiras de furos', type: 'select', default: 1, options: [{ value: 1, label: '1 fileira' }, { value: 2, label: '2 fileiras' }], showIf: hasHoles },
  { key: 'holeType', label: 'Tipo de furo', type: 'select', default: 'countersink', options: HINGE_HOLE_TYPES.map(([value, label]) => ({ value, label })), showIf: hasHoles },
  { key: 'holeSize', label: 'Parafuso', type: 'select', default: 'M3', options: ['M2', 'M2_5', 'M3', 'M4', 'M5'].map((k) => ({ value: k, label: k.replace('_', '.') })), showIf: hasHoles },
];
const hingeAxisParams = [
  { key: 'bossH', label: 'Reforço sobre os furos (altura)', type: 'num', unit: 'mm', min: 0, step: 0.5, default: 0, showIf: hasHoles },
  { key: 'bossD', label: 'Ø do reforço (0 = auto)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: (p) => hasHoles(p) && Number(p.bossH) > 0 },
  { key: 'axisH', label: 'Altura do eixo (0 = automática p/ fechar)', type: 'num', unit: 'mm', min: -1, step: 0.5, default: 0, legacy: -1 },
];

// ---------- furo central de peças giratórias (rolamento, polias, borracha) ----------
const isCustomStd = (p) => !p.standard || p.standard === 'custom';
const NUT_SIZES = ['M2', 'M2_5', 'M3', 'M4', 'M5', 'M6', 'M8', 'M10', 'M12'];
const centerBoreParams = ({ bore = 5, showRound = () => true } = {}) => [
  { key: 'boreMode', label: 'Centro', type: 'select', default: 'round', options: [{ value: 'round', label: 'Redondo (por Ø)' }, { value: 'nut', label: 'Sextavado p/ porca' }, { value: 'hex', label: 'Sextavado (entre faces)' }] },
  { key: 'bore', label: 'Ø do furo', type: 'num', unit: 'mm', min: 0.5, default: bore, showIf: (p) => (p.boreMode || 'round') === 'round' && showRound(p) },
  { key: 'nutSize', label: 'Porca', type: 'select', default: 'M3', options: NUT_SIZES.map((k) => ({ value: k, label: `${k.replace('_', '.')} (${METRIC[k][1]} mm)` })), showIf: (p) => p.boreMode === 'nut' },
  { key: 'hexAF', label: 'Medida entre faces', type: 'num', unit: 'mm', min: 1, default: 5.5, showIf: (p) => p.boreMode === 'hex' },
];

const shaftBoreParams = [
  { key: 'boreMode', label: 'Furo do eixo', type: 'select', default: 'round', options: [{ value: 'round', label: 'Redondo' }, { value: 'd', label: 'Em D (motor)' }, { value: 'nut', label: 'Sextavado p/ porca' }, { value: 'hex', label: 'Sextavado (entre faces)' }] },
  { key: 'bore', label: 'Ø do eixo', type: 'num', unit: 'mm', min: 0.5, default: 5, showIf: (p) => ['round', 'd', undefined].includes(p.boreMode) },
  { key: 'flatDepth', label: 'Profundidade da face plana', type: 'num', unit: 'mm', min: 0.1, default: 0.5, showIf: (p) => p.boreMode === 'd' },
  { key: 'nutSize', label: 'Porca', type: 'select', default: 'M3', options: NUT_SIZES.map((k) => ({ value: k, label: `${k.replace('_', '.')} (${METRIC[k][1]} mm)` })), showIf: (p) => p.boreMode === 'nut' },
  { key: 'hexAF', label: 'Medida entre faces', type: 'num', unit: 'mm', min: 1, default: 5.5, showIf: (p) => p.boreMode === 'hex' },
];

// ---------- eixo linear: parâmetros comuns a carro, pontas e assistente ----------
const guideIs = (...g) => (p) => g.includes(p.guide || 'rod2');
const axisParams = [
  { key: 'screw', label: 'Fuso / barra roscada', type: 'select', default: 'T8_8', options: leadscrewOptions },
  { key: 'axisH', label: 'Altura do fuso sobre a base', type: 'num', unit: 'mm', min: 5, default: 30 },
  { key: 'guide', label: 'Guia', type: 'select', default: 'rod2', options: [{ value: 'rod2', label: '2 barras lisas' }, { value: 'rod1', label: '1 barra lisa' }, { value: 'vslot', label: 'Perfil V-slot + rodas' }, { value: 'dovetail', label: 'Rabo de andorinha impresso' }, { value: 'none', label: 'Só o fuso (patim)' }] },
  { key: 'rodD', label: 'Ø das barras', type: 'select', default: 8, options: [6, 8, 10, 12, 16].map((v) => ({ value: v, label: `${v} mm` })), showIf: guideIs('rod1', 'rod2') },
  { key: 'rodSpacing', label: 'Distância entre as barras', type: 'num', unit: 'mm', min: 20, default: 60, showIf: guideIs('rod2') },
  { key: 'rodOffset', label: 'Barra ao lado do fuso (Y)', type: 'num', unit: 'mm', default: 30, showIf: guideIs('rod1') },
  { key: 'rodDz', label: 'Altura das barras em relação ao fuso', type: 'num', unit: 'mm', default: 0, showIf: guideIs('rod1', 'rod2') },
  { key: 'profileSize', label: 'Perfil', type: 'select', default: '2020', options: ['2020', '2040', '3030', '4040'].map((v) => ({ value: v, label: v })), showIf: guideIs('vslot') },
  { key: 'profileOffset', label: 'Perfil ao lado do fuso (Y)', type: 'num', unit: 'mm', default: 40, showIf: guideIs('vslot') },
  { key: 'railOffset', label: 'Trilho ao lado do fuso (Y)', type: 'num', unit: 'mm', default: 0, showIf: guideIs('dovetail') },
  { key: 'railW', label: 'Largura do trilho', type: 'num', unit: 'mm', min: 4, default: 12, showIf: guideIs('dovetail') },
  { key: 'railH', label: 'Altura do rabo de andorinha', type: 'num', unit: 'mm', min: 2, default: 5, showIf: guideIs('dovetail') },
  { key: 'railAngle', label: 'Ângulo dos flancos', type: 'num', unit: '°', min: 45, max: 80, default: 60, showIf: guideIs('dovetail') },
  { key: 'railBase', label: 'Base do trilho', type: 'num', unit: 'mm', min: 1, default: 3, showIf: guideIs('dovetail') },
];
const gussetParams = (prefix = 'gusset') => [
  { key: prefix + 'Count', label: 'Escoras (quantidade)', type: 'int', min: 0, max: 6, default: 2 },
  { key: prefix + 'Angle', label: 'Ângulo das escoras (com o pé)', type: 'num', unit: '°', min: 15, max: 75, default: 45, showIf: (p) => Number(p[prefix + 'Count']) > 0 },
  { key: prefix + 'Shape', label: 'Formato das escoras', type: 'select', default: 'solid', options: [{ value: 'solid', label: 'Triângulo cheio' }, { value: 'strut', label: 'Escora vazada' }], showIf: (p) => Number(p[prefix + 'Count']) > 0 },
  { key: 'strutW', label: 'Largura da barra da escora', type: 'num', unit: 'mm', min: 1.2, default: 4, showIf: (p) => Number(p[prefix + 'Count']) > 0 && p[prefix + 'Shape'] === 'strut' },
  { key: prefix + 'T', label: 'Espessura das escoras (0 = da chapa)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: (p) => Number(p[prefix + 'Count']) > 0 },
  { key: prefix + 'Size', label: 'Tamanho ao longo do pé (0 = máximo)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: (p) => Number(p[prefix + 'Count']) > 0 },
];

const HOLE_TYPES = [
  ['through', 'Passante'], ['blind', 'Cego'], ['tapped', 'Roscado'], ['counterbore', 'Rebaixo p/ cabeça'], ['countersink', 'Escareado 90°'],
  ['nutTrap', 'Alojamento p/ porca'], ['heatset', 'Inserto de latão'], ['slot', 'Oblongo (ajuste)'],
];
const holeIs = (...t) => (p) => t.includes(p.type);
const helicalTap = (p) => p.type === 'tapped' && p.threadMode !== 'tapDrill';

export const CATALOG = {
  bottle: bottleDefinition,
  mmu: mmuDefinition,
  // ---------- primitivas ----------
  cube: {
    label: 'Cubo', group: 'Primitivas',
    params: [
      { key: 'x', label: 'Largura X', type: 'num', unit: 'mm', min: 0.1, default: 20 },
      { key: 'y', label: 'Profund. Y', type: 'num', unit: 'mm', min: 0.1, default: 20 },
      { key: 'z', label: 'Altura Z', type: 'num', unit: 'mm', min: 0.1, default: 20 },
      edgeStyleParam,
      { ...edgeSizeParam, showIf: (p) => p.edgeStyle !== 'none' },
      { ...edgesParam, showIf: (p) => p.edgeStyle !== 'none' },
    ],
  },
  cylinder: {
    label: 'Cilindro', group: 'Primitivas',
    params: [
      { key: 'd', label: 'Diâmetro', type: 'num', unit: 'mm', min: 0.1, default: 20 },
      { key: 'h', label: 'Altura', type: 'num', unit: 'mm', min: 0.1, default: 20 },
      { key: 'teardrop', label: 'Perfil em gota', type: 'bool', default: false },
      { key: 'tdAngle', label: 'Ângulo da ponta da gota', type: 'num', unit: '°', default: 90, showIf: (p) => p.teardrop },
    ],
  },
  sphere: {
    label: 'Esfera', group: 'Primitivas',
    params: [{ key: 'd', label: 'Diâmetro', type: 'num', unit: 'mm', min: 0.1, default: 20 }],
  },
  cone: {
    label: 'Cone', group: 'Primitivas',
    params: [
      { key: 'd1', label: 'Diâmetro base', type: 'num', unit: 'mm', min: 0, default: 20 },
      { key: 'd2', label: 'Diâmetro topo', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'h', label: 'Altura', type: 'num', unit: 'mm', min: 0.1, default: 20 },
    ],
  },
  tube: {
    label: 'Tubo', group: 'Primitivas',
    params: [
      { key: 'od', label: 'Ø externo', type: 'num', unit: 'mm', min: 0.2, default: 20 },
      { key: 'id', label: 'Ø interno', type: 'num', unit: 'mm', min: 0.1, default: 14 },
      { key: 'h', label: 'Altura', type: 'num', unit: 'mm', min: 0.1, default: 20 },
    ],
  },
  prism: {
    label: 'Prisma', group: 'Primitivas',
    params: [
      { key: 'sides', label: 'Lados', type: 'int', min: 3, max: 64, default: 6 },
      { key: 'd', label: 'Ø circunscrito', type: 'num', unit: 'mm', min: 0.1, default: 20 },
      { key: 'h', label: 'Altura', type: 'num', unit: 'mm', min: 0.1, default: 20 },
    ],
  },
  text: {
    label: 'Texto 3D', group: 'Primitivas',
    params: [
      { key: 'text', label: 'Texto', type: 'text', default: 'Olá' },
      { key: 'font', label: 'Fonte (Google Fonts)', type: 'font', default: 'Roboto' },
      { key: 'weight', label: 'Peso', type: 'select', default: 700, options: [100, 200, 300, 400, 500, 600, 700, 800, 900].map((v) => ({ value: v, label: String(v) })) },
      { key: 'italic', label: 'Itálico', type: 'bool', default: false },
      { key: 'size', label: 'Tamanho', type: 'num', unit: 'mm', min: 1, default: 10 },
      { key: 'height', label: 'Altura (extrusão)', type: 'num', unit: 'mm', min: 0.1, default: 3 },
      { key: 'spacing', label: 'Espaçamento extra', type: 'num', unit: 'mm', default: 0 },
      { key: 'align', label: 'Alinhamento', type: 'select', default: 'center', options: [{ value: 'left', label: 'Esquerda' }, { value: 'center', label: 'Centro' }, { value: 'right', label: 'Direita' }] },
    ],
  },

  // ---------- engrenagens ----------
  gear: {
    label: 'Engrenagem', group: 'Engrenagens e transmissões',
    params: [
      { key: 'style', label: 'Tipo', type: 'select', default: 'spur', options: [
        { value: 'spur', label: 'Reta (evolvente)' }, { value: 'helical', label: 'Helicoidal (dentes na diagonal)' }, { value: 'herringbone', label: 'Espinha de peixe (dentes em V)' }, { value: 'crossed', label: 'Helicoidal cruzada (eixos a 90°)' }] },
      { key: 'module', label: 'Módulo', type: 'num', unit: 'mm', min: 0.2, step: 0.25, default: 1.5 },
      { key: 'teeth', label: 'Nº de dentes', type: 'int', min: 6, max: 300, default: 20 },
      { key: 'pressureAngle', label: 'Ângulo de pressão', type: 'num', unit: '°', min: 14.5, max: 30, default: 20 },
      { key: 'helixAngle', label: 'Ângulo de hélice', type: 'num', unit: '°', min: -45, max: 45, default: 20, showIf: (p) => p.style !== 'spur' },
      { key: 'thickness', label: 'Espessura', type: 'num', unit: 'mm', min: 0.5, default: 8 },
      { key: 'boreType', label: 'Furo do eixo', type: 'select', default: 'round', options: [
        { value: 'none', label: 'Sem furo' }, { value: 'round', label: 'Redondo' }, { value: 'd', label: 'Em D' }, { value: 'key', label: 'Com chaveta' }] },
      { key: 'bore', label: 'Ø do eixo', type: 'num', unit: 'mm', min: 0.5, default: 5, showIf: (p) => p.boreType !== 'none' },
      { key: 'hubD', label: 'Ø do cubo (0 = sem)', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'hubH', label: 'Altura do cubo', type: 'num', unit: 'mm', min: 0, default: 5, showIf: (p) => p.hubD > 0 },
      { key: 'backlash', label: 'Folga entre dentes (backlash do par)', type: 'num', unit: 'mm', min: 0, step: 0.05, default: 0 },
      { key: 'holesN', label: 'Furos de fixação', type: 'int', min: 0, max: 24, default: 0 },
      { key: 'holesD', label: 'Ø dos furos de fixação', type: 'num', unit: 'mm', min: 0.5, default: 3.2, showIf: (p) => p.holesN > 0 },
      { key: 'holesPCD', label: 'Ø do círculo dos furos (0 = auto)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: (p) => p.holesN > 0 },
      clearanceParam,
    ],
  },
  bevelGear: {
    label: 'Engrenagem cônica', group: 'Engrenagens e transmissões',
    params: [
      { key: 'module', label: 'Módulo (ponta grande)', type: 'num', unit: 'mm', min: 0.3, step: 0.25, default: 1.5 },
      { key: 'teeth', label: 'Nº de dentes', type: 'int', min: 6, max: 200, default: 15 },
      { key: 'mateTeeth', label: 'Dentes da engrenagem par', type: 'int', min: 6, max: 200, default: 30 },
      { key: 'shaftAngle', label: 'Ângulo entre os eixos', type: 'num', unit: '°', min: 30, max: 150, default: 90 },
      { key: 'pressureAngle', label: 'Ângulo de pressão', type: 'num', unit: '°', min: 14.5, max: 30, default: 20 },
      { key: 'faceWidth', label: 'Largura do dente', type: 'num', unit: 'mm', min: 1, default: 8 },
      { key: 'spiralAngle', label: 'Ângulo de espiral (0 = retos, ideal ≤ 20°)', type: 'num', unit: '°', min: 0, max: 30, default: 0 },
      { key: 'hand', label: 'Sentido da espiral', type: 'select', default: 'right', options: [{ value: 'right', label: 'Direita' }, { value: 'left', label: 'Esquerda' }], showIf: (p) => Number(p.spiralAngle) > 0 },
      { key: 'backT', label: 'Espessura das costas', type: 'num', unit: 'mm', min: 0, default: 2 },
      { key: 'boreType', label: 'Furo do eixo', type: 'select', default: 'round', options: [{ value: 'none', label: 'Sem furo' }, { value: 'round', label: 'Redondo' }, { value: 'd', label: 'Em D' }, { value: 'key', label: 'Com chaveta' }, { value: 'hex', label: 'Sextavado' }] },
      { key: 'bore', label: 'Ø do eixo (ou entre faces)', type: 'num', unit: 'mm', min: 0.5, default: 5, showIf: (p) => p.boreType !== 'none' },
      { key: 'hubD', label: 'Ø do cubo (0 = sem)', type: 'num', unit: 'mm', min: 0, default: 12 },
      { key: 'hubH', label: 'Altura do cubo', type: 'num', unit: 'mm', min: 0, default: 5, showIf: (p) => p.hubD > 0 },
      { key: 'backlash', label: 'Folga entre dentes (backlash)', type: 'num', unit: 'mm', min: 0, step: 0.05, default: 0.1 },
      clearanceParam,
    ],
  },
  internalGear: {
    label: 'Engrenagem interna', group: 'Engrenagens e transmissões',
    params: [
      { key: 'module', label: 'Módulo', type: 'num', unit: 'mm', min: 0.2, step: 0.25, default: 1.5 },
      { key: 'teeth', label: 'Nº de dentes', type: 'int', min: 12, max: 300, default: 40 },
      { key: 'pressureAngle', label: 'Ângulo de pressão', type: 'num', unit: '°', default: 20 },
      { key: 'thickness', label: 'Espessura', type: 'num', unit: 'mm', min: 0.5, default: 8 },
      { key: 'rim', label: 'Largura do aro', type: 'num', unit: 'mm', min: 1, default: 5 },
      clearanceParam,
    ],
  },
  rack: {
    label: 'Cremalheira', group: 'Engrenagens e transmissões',
    params: [
      { key: 'module', label: 'Módulo', type: 'num', unit: 'mm', min: 0.2, step: 0.25, default: 1.5 },
      { key: 'teeth', label: 'Nº de dentes', type: 'int', min: 2, max: 500, default: 15 },
      { key: 'pressureAngle', label: 'Ângulo de pressão', type: 'num', unit: '°', default: 20 },
      { key: 'thickness', label: 'Largura (face)', type: 'num', unit: 'mm', min: 0.5, default: 8 },
      { key: 'base', label: 'Altura da base', type: 'num', unit: 'mm', min: 0.5, default: 5 },
      clearanceParam,
    ],
  },

  gt2Pulley: {
    label: 'Polia sincronizadora', group: 'Engrenagens e transmissões',
    params: [
      { key: 'profile', label: 'Família / passo', type: 'select', default: 'gt2_2m', legacy: 'gt2_2m', options: Object.entries(BELT_PROFILES).map(([value, x]) => ({ value, label: x.label })) },
      { key: 'sizeMode', label: 'Dimensionar por', type: 'select', default: 'teeth', options: [{ value: 'teeth', label: 'Número de dentes' }, { value: 'diameter', label: 'Diâmetro primitivo' }] },
      { key: 'teeth', label: 'Nº de dentes', type: 'int', min: 8, max: 300, default: 20, showIf: (p) => p.sizeMode !== 'diameter' },
      { key: 'pitchDiameter', label: 'Ø primitivo desejado', type: 'num', unit: 'mm', min: 4, default: 20, showIf: (p) => p.sizeMode === 'diameter' },
      { key: 'toothShape', label: 'Formato dos dentes', type: 'select', default: '', options: [{ value: '', label: 'Do perfil escolhido' }, { value: 'round', label: 'Curvo / redondo' }, { value: 'triangle', label: 'Triangular' }, { value: 'trapezoid', label: 'Trapezoidal' }] },
      { key: 'overrideTooth', label: 'Ajustar tamanho do dente', type: 'bool', default: false },
      { key: 'toothWidth', label: 'Largura tangencial do dente', type: 'num', unit: 'mm', min: 0.2, default: 1.05, showIf: (p) => p.overrideTooth || p.profile === 'custom' },
      { key: 'toothDepth', label: 'Altura / profundidade do dente', type: 'num', unit: 'mm', min: 0.1, default: 0.75, showIf: (p) => p.overrideTooth || p.profile === 'custom' },
      { key: 'pitch', label: 'Distância entre centros (passo)', type: 'num', unit: 'mm', min: 0.5, default: 2, showIf: (p) => p.profile === 'custom' },
      { key: 'backT', label: 'Espessura das costas', type: 'num', unit: 'mm', min: 0.2, default: 0.63, showIf: (p) => p.profile === 'custom' },
      { key: 'beltWidth', label: 'Largura da correia', type: 'select', default: 6, options: [{ value: 6, label: '6 mm' }, { value: 9, label: '9 mm' }, { value: 10, label: '10 mm' }] },
      { key: 'bore', label: 'Ø do eixo', type: 'num', unit: 'mm', min: 1, default: 5 },
      { key: 'shaftFit', label: 'Encaixe do motor / eixo', type: 'select', default: 'round', options: [{ value: 'round', label: 'Redondo' }, { value: 'd', label: 'Eixo D / meia-lua (NEMA)' }, { value: 'doubleFlat', label: 'Duas faces planas (28BYJ-48)' }, { value: 'gearSocket', label: 'Engrenagem existente (cego)' }, { value: 'servo25', label: 'Servo 25T + parafuso' }] },
      { key: 'flatDepth', label: 'Profundidade da face plana', type: 'num', unit: 'mm', min: 0.1, default: 0.5, showIf: (p) => p.shaftFit === 'd' },
      { key: 'acrossFlats', label: 'Distância entre faces', type: 'num', unit: 'mm', min: 1, default: 3, showIf: (p) => p.shaftFit === 'doubleFlat' },
      { key: 'socketTeeth', label: 'Dentes da engrenagem no motor', type: 'int', min: 6, default: 10, showIf: (p) => p.shaftFit === 'gearSocket' },
      { key: 'socketD', label: 'Ø externo da engrenagem', type: 'num', unit: 'mm', min: 2, default: 8, showIf: (p) => p.shaftFit === 'gearSocket' },
      { key: 'socketDepth', label: 'Profundidade do encaixe cego', type: 'num', unit: 'mm', min: 0.5, default: 3, showIf: (p) => ['gearSocket', 'servo25'].includes(p.shaftFit) },
      { key: 'socketClearance', label: 'Folga do estriado', type: 'num', unit: 'mm', min: 0, step: 0.05, default: 0.15, showIf: (p) => ['gearSocket', 'servo25'].includes(p.shaftFit) },
      { key: 'servoD', label: 'Ø do estriado 25T', type: 'num', unit: 'mm', min: 3, default: 5.9, showIf: (p) => p.shaftFit === 'servo25' },
      { key: 'servoScrew', label: 'Ø do parafuso central', type: 'num', unit: 'mm', min: 1, default: 2, showIf: (p) => p.shaftFit === 'servo25' },
      { key: 'flanges', label: 'Abas laterais', type: 'bool', default: true },
      { key: 'hubD', label: 'Ø do cubo (0 = sem)', type: 'num', unit: 'mm', min: 0, default: 16 },
      { key: 'hubH', label: 'Altura do cubo', type: 'num', unit: 'mm', min: 0, default: 7, showIf: (p) => p.hubD > 0 },
      { key: 'setScrew', label: 'Furo p/ parafuso de aperto M3', type: 'bool', default: true, showIf: (p) => p.hubD > 0 },
      clearanceParam,
    ],
  },
  gt2Belt: {
    label: 'Correia sincronizadora', group: 'Engrenagens e transmissões',
    params: [
      { key: 'profile', label: 'Família / passo', type: 'select', default: 'gt2_2m', legacy: 'gt2_2m', options: Object.entries(BELT_PROFILES).map(([value, x]) => ({ value, label: x.label })) },
      { key: 'toothShape', label: 'Formato dos dentes', type: 'select', default: '', options: [{ value: '', label: 'Do perfil escolhido' }, { value: 'round', label: 'Curvo / redondo' }, { value: 'triangle', label: 'Triangular' }, { value: 'trapezoid', label: 'Trapezoidal' }] },
      { key: 'pitch', label: 'Distância entre centros (passo)', type: 'num', unit: 'mm', min: 0.5, default: 2, showIf: (p) => p.profile === 'custom' },
      { key: 'toothWidth', label: 'Largura do dente', type: 'num', unit: 'mm', min: 0.2, default: 1.05, showIf: (p) => p.profile === 'custom' },
      { key: 'toothDepth', label: 'Altura do dente', type: 'num', unit: 'mm', min: 0.1, default: 0.75, showIf: (p) => p.profile === 'custom' },
      { key: 'backT', label: 'Espessura das costas', type: 'num', unit: 'mm', min: 0.2, default: 0.63, showIf: (p) => p.profile === 'custom' },
      { key: 'z1', label: 'Dentes da polia 1', type: 'int', min: 10, default: 20 },
      { key: 'z2', label: 'Dentes da polia 2', type: 'int', min: 10, default: 40 },
      { key: 'loop', label: 'Correia', type: 'select', default: 'free', options: [{ value: 'free', label: 'Livre (pela distância)' }, ...GT2_LOOPS.map((L) => ({ value: String(L), label: `Fechada ${L} mm (${L / 2} dentes)` }))] },
      { key: 'distanceMode', label: 'Medir distância por', type: 'select', default: 'centers', options: [{ value: 'centers', label: 'Centro a centro' }, { value: 'edges', label: 'Vão entre bordas primitivas' }], showIf: (p) => p.loop === 'free' },
      { key: 'center', label: 'Distância entre centros', type: 'num', unit: 'mm', min: 5, default: 60, showIf: (p) => p.loop === 'free' && p.distanceMode !== 'edges' },
      { key: 'edgeGap', label: 'Vão entre as polias', type: 'num', unit: 'mm', min: 0, default: 30, showIf: (p) => p.loop === 'free' && p.distanceMode === 'edges' },
      { key: 'beltWidth', label: 'Largura', type: 'select', default: 6, options: [{ value: 6, label: '6 mm' }, { value: 9, label: '9 mm' }, { value: 10, label: '10 mm' }] },
    ],
  },
  worm: {
    label: 'Sem-fim', group: 'Engrenagens e transmissões',
    params: [
      { key: 'module', label: 'Módulo', type: 'num', unit: 'mm', min: 0.3, step: 0.25, default: 1.5 },
      { key: 'starts', label: 'Entradas', type: 'int', min: 1, max: 6, default: 1 },
      { key: 'diameter', label: 'Ø primitivo', type: 'num', unit: 'mm', min: 2, default: 15 },
      { key: 'length', label: 'Comprimento', type: 'num', unit: 'mm', min: 2, default: 25 },
      { key: 'hand', label: 'Sentido da hélice', type: 'select', default: 'right', options: [{ value: 'right', label: 'Direita' }, { value: 'left', label: 'Esquerda' }] },
      { key: 'bore', label: 'Ø do eixo (0 = maciço)', type: 'num', unit: 'mm', min: 0, default: 5 },
      clearanceParam,
    ],
  },
  wormWheel: {
    label: 'Coroa (sem-fim)', group: 'Engrenagens e transmissões',
    params: [
      { key: 'module', label: 'Módulo', type: 'num', unit: 'mm', min: 0.3, step: 0.25, default: 1.5 },
      { key: 'teeth', label: 'Nº de dentes', type: 'int', min: 10, max: 200, default: 30 },
      { key: 'starts', label: 'Entradas do sem-fim', type: 'int', min: 1, max: 6, default: 1 },
      { key: 'wormD', label: 'Ø primitivo do sem-fim', type: 'num', unit: 'mm', min: 2, default: 15 },
      { key: 'hand', label: 'Sentido da hélice', type: 'select', default: 'right', options: [{ value: 'right', label: 'Direita' }, { value: 'left', label: 'Esquerda' }] },
      { key: 'thickness', label: 'Espessura', type: 'num', unit: 'mm', min: 1, default: 8 },
      { key: 'bore', label: 'Ø do eixo', type: 'num', unit: 'mm', min: 0.5, default: 5 },
      clearanceParam,
    ],
  },

  pulley: {
    label: 'Polia lisa (V / redonda / plana)', group: 'Engrenagens e transmissões',
    params: [
      { key: 'groove', label: 'Canal', type: 'select', default: 'v', options: [{ value: 'v', label: 'Em V (correia trapezoidal)' }, { value: 'round', label: 'Redondo (correia de PU / O-ring)' }, { value: 'flat', label: 'Plano abaulado (correia plana)' }] },
      { key: 'pitchD', label: 'Ø primitivo (onde a correia passa)', type: 'num', unit: 'mm', min: 5, default: 30 },
      { key: 'beltW', label: 'Largura / Ø da correia', type: 'num', unit: 'mm', min: 0.5, default: 6 },
      { key: 'grooveAngle', label: 'Ângulo do V', type: 'num', unit: '°', min: 20, max: 60, default: 40, showIf: (p) => p.groove === 'v' },
      { key: 'crown', label: 'Abaulamento', type: 'num', unit: 'mm', min: 0, step: 0.1, default: 0.5, showIf: (p) => p.groove === 'flat' },
      { key: 'flanges', label: 'Abas laterais', type: 'bool', default: true, showIf: (p) => p.groove === 'flat' },
      { key: 'width', label: 'Largura da polia', type: 'num', unit: 'mm', min: 2, default: 10 },
      { key: 'hubD', label: 'Ø do cubo (0 = sem)', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'hubH', label: 'Altura do cubo', type: 'num', unit: 'mm', min: 0, default: 6, showIf: (p) => p.hubD > 0 },
      { key: 'setScrew', label: 'Furo p/ parafuso de aperto M3', type: 'bool', default: true, showIf: (p) => p.hubD > 0 },
      ...shaftBoreParams,
      clearanceParam,
    ],
  },
  capstan: {
    label: 'Tambor de cabo (voltas)', group: 'Engrenagens e transmissões',
    params: [
      { key: 'drumD', label: 'Ø do tambor (centro do cabo)', type: 'num', unit: 'mm', min: 4, default: 20 },
      { key: 'cordD', label: 'Ø do cabo / fio', type: 'num', unit: 'mm', min: 0.2, step: 0.1, default: 1 },
      { key: 'turns', label: 'Voltas', type: 'num', min: 1, step: 1, default: 6 },
      { key: 'pitch', label: 'Passo do canal (0 = cabo + 0,4)', type: 'num', unit: 'mm', min: 0, step: 0.1, default: 0 },
      { key: 'hand', label: 'Sentido da espiral', type: 'select', default: 'right', options: [{ value: 'right', label: 'Direita' }, { value: 'left', label: 'Esquerda' }] },
      { key: 'flanges', label: 'Abas com furos de amarração', type: 'bool', default: true },
      { key: 'hubD', label: 'Ø do cubo (0 = sem)', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'hubH', label: 'Altura do cubo', type: 'num', unit: 'mm', min: 0, default: 6, showIf: (p) => p.hubD > 0 },
      { key: 'setScrew', label: 'Furo p/ parafuso de aperto M3', type: 'bool', default: true, showIf: (p) => p.hubD > 0 },
      ...shaftBoreParams,
      clearanceParam,
    ],
  },

  // ---------- fixadores ----------
  bolt: {
    label: 'Parafuso', group: 'Fixadores e roscas',
    params: [
      ...sizeParams,
      profileParam,
      { key: 'length', label: 'Comprimento roscado', type: 'num', unit: 'mm', min: 1, default: 20 },
      { key: 'shank', label: 'Haste lisa (sem rosca)', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'head', label: 'Cabeça', type: 'select', default: 'hex', options: [
        { value: 'hex', label: 'Sextavada (ISO 4017)' }, { value: 'socket', label: 'Allen cilíndrica (ISO 4762)' }, { value: 'countersunk', label: 'Escareada 90° (ISO 10642)' },
        { value: 'pan', label: 'Panela' }, { value: 'none', label: 'Sem cabeça (barra roscada)' }] },
      { key: 'standardDims', label: 'Cabeça com medidas da norma', type: 'bool', default: true, legacy: false, showIf: isMetric },
      ...threadParams,
      { key: 'leadIn', label: 'Chanfro de entrada', type: 'bool', default: true },
      { key: 'holeMargin', label: 'Margem radial ao gerar furo', type: 'num', unit: 'mm', min: 0, step: 0.05, default: 0.05 },
      { key: 'holeHead', label: 'Incluir alojamento da cabeça no furo', type: 'bool', default: false },
      clearanceParam,
    ],
  },
  boltHole: {
    label: 'Furo do parafuso (ferramenta)', group: 'Fixadores e roscas', tool: true, hidden: true,
    params: [
      ...sizeParams,
      profileParam,
      { key: 'length', label: 'Comprimento roscado', type: 'num', unit: 'mm', min: 1, default: 20 },
      { key: 'shank', label: 'Haste lisa', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'head', label: 'Cabeça', type: 'select', default: 'hex', options: [
        { value: 'hex', label: 'Sextavada' }, { value: 'socket', label: 'Allen cilíndrica' },
        { value: 'countersunk', label: 'Escareada 90°' }, { value: 'pan', label: 'Panela' }, { value: 'none', label: 'Sem cabeça' }] },
      { key: 'standardDims', label: 'Medidas da norma', type: 'bool', default: true, showIf: isMetric },
      ...threadParams,
      { key: 'leadIn', label: 'Chanfro de entrada', type: 'bool', default: true },
      { key: 'margin', label: 'Margem radial', type: 'num', unit: 'mm', min: 0, step: 0.05, default: 0.05 },
      { key: 'includeHead', label: 'Incluir alojamento da cabeça', type: 'bool', default: false },
    ],
  },
  nut: {
    label: 'Porca', group: 'Fixadores e roscas',
    params: [
      { ...sizeParams[0], options: screwSizeOptions },
      ...sizeParams.slice(1),
      { ...profileParam, showIf: (p) => !isScrew(p) },
      { key: 'height', label: 'Altura (0 = padrão)', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'standardDims', label: 'Altura ISO 4032 (desligado = DIN 934)', type: 'bool', default: true, legacy: false, showIf: isMetric },
      ...threadParams,
      clearanceParam,
    ],
  },
  thread: {
    label: 'Rosca', group: 'Fixadores e roscas',
    params: [
      { key: 'kind', label: 'Tipo', type: 'select', default: 'external', options: [{ value: 'external', label: 'Externa (barra)' }, { value: 'internal', label: 'Interna (bucha)' }] },
      { ...sizeParams[0], options: screwSizeOptions },
      ...sizeParams.slice(1),
      { ...profileParam, showIf: (p) => !isScrew(p) },
      { key: 'length', label: 'Comprimento roscado', type: 'num', unit: 'mm', min: 1, default: 15 },
      { key: 'outerD', label: 'Ø externo da bucha (0 = auto)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: (p) => p.kind === 'internal' },
      ...threadParams,
      { key: 'leadIn', label: 'Chanfro de entrada', type: 'bool', default: true, showIf: (p) => p.kind !== 'internal' },
      clearanceParam,
    ],
  },
  hole: {
    label: 'Furo (ferramenta)', group: 'Fixadores e roscas', tool: true,
    params: [
      { key: 'type', label: 'Tipo de furo', type: 'select', default: 'through', options: HOLE_TYPES.map(([value, label]) => ({ value, label })) },
      { key: 'size', label: 'Tamanho', type: 'select', default: 'M3', options: sizeOptions },
      { key: 'diameter', label: 'Ø nominal', type: 'num', unit: 'mm', default: 3, showIf: (p) => p.size === 'custom' },
      { key: 'pitch', label: 'Passo', type: 'num', unit: 'mm', default: 0.5, showIf: (p) => p.size === 'custom' && helicalTap(p) },
      { key: 'depth', label: 'Profundidade / espessura da peça', type: 'num', unit: 'mm', min: 0.5, default: 10 },
      { ...fitParam, showIf: holeIs('through', 'blind', 'counterbore', 'countersink', 'nutTrap', 'slot') },
      { key: 'threadMode', label: 'Rosca', type: 'select', default: 'helical', options: [{ value: 'helical', label: 'Rosca impressa (helicoidal)' }, { value: 'tapDrill', label: 'Só furo p/ macho ou autoatarraxante' }], showIf: holeIs('tapped') },
      { key: 'through', label: 'Atravessa a peça', type: 'bool', default: false, showIf: holeIs('tapped') },
      { ...pitchTypeParam, showIf: (p) => helicalTap(p) && isMetric(p) },
      { ...handParam, showIf: helicalTap },
      { ...toleranceParam, showIf: helicalTap },
      { ...tolOffsetParam, showIf: (p) => helicalTap(p) && p.tolerance === 'custom' },
      { key: 'head', label: 'Cabeça', type: 'select', default: 'socket', options: [{ value: 'socket', label: 'Allen cilíndrica' }, { value: 'hex', label: 'Sextavada' }], showIf: holeIs('counterbore') },
      { key: 'cbDepth', label: 'Profundidade do rebaixo (0 = auto)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: holeIs('counterbore') },
      { key: 'bridge', label: 'Camada de sacrifício (imprimir de cabeça p/ baixo)', type: 'bool', default: false, showIf: holeIs('counterbore') },
      { key: 'nutSide', label: 'Entrada da porca', type: 'select', default: 'axial', options: [{ value: 'axial', label: 'Pela boca do furo' }, { value: 'lateral', label: 'Lateral (rasgo em +X)' }], showIf: holeIs('nutTrap') },
      { key: 'nutDepth', label: 'Profundidade do alojamento (0 = altura da porca)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: (p) => p.type === 'nutTrap' && p.nutSide !== 'lateral' },
      { key: 'nutPos', label: 'Centro da porca abaixo da boca', type: 'num', unit: 'mm', min: 0, default: 5, showIf: (p) => p.type === 'nutTrap' && p.nutSide === 'lateral' },
      { key: 'slotLength', label: 'Comprimento do rasgo / oblongo', type: 'num', unit: 'mm', min: 0, default: 8, showIf: (p) => p.type === 'slot' || (p.type === 'nutTrap' && p.nutSide === 'lateral') },
      { key: 'extraDepth', label: 'Profundidade extra', type: 'num', unit: 'mm', min: 0, default: 1, showIf: holeIs('heatset') },
      { key: 'compensate', label: 'Compensar furo para impressão', type: 'bool', default: true },
      { key: 'teardrop', label: 'Perfil em gota (furo na horizontal)', type: 'bool', default: false, showIf: holeIs('through', 'blind', 'counterbore', 'countersink', 'nutTrap') },
      clearanceParam,
    ],
  },
  threadedHole: {
    label: 'Furo roscado (ferramenta)', group: 'Fixadores e roscas', tool: true, hidden: true,
    params: [
      ...sizeParams,
      profileParam,
      { key: 'depth', label: 'Profundidade', type: 'num', unit: 'mm', min: 1, default: 12 },
      ...threadParams,
      clearanceParam,
    ],
  },

  // ---------- motores ----------
  motor: {
    label: 'Motor (biblioteca)', group: 'Motores', reference: true,
    params: [
      { key: 'model', label: 'Modelo', type: 'select', default: 'nema17', options: motorOptions },
      { key: 'variant', label: 'Variante', type: 'select', default: MOTORS.nema17.defaultVariant, options: (p) => variantOptions(p.model) },
    ],
  },
  motorCutout: {
    label: 'Furação de motor (ferramenta)', group: 'Motores', tool: true,
    params: [
      ...motorPick,
      { key: 'thickness', label: 'Espessura da chapa', type: 'num', unit: 'mm', min: 0.5, default: 5 },
      ...cutoutParams,
    ],
  },
  motorMount: {
    label: 'Suporte de motor', group: 'Suportes e estruturas',
    params: [
      ...motorPick,
      { key: 'type', label: 'Tipo de suporte', type: 'select', default: 'L', options: Object.entries(MOUNT_TYPES).map(([value, label]) => ({ value, label })) },
      { key: 'thickness', label: 'Espessura', type: 'num', unit: 'mm', min: 1, default: 4 },
      { key: 'margin', label: 'Margem além do contorno do motor', type: 'num', unit: 'mm', min: 0, default: 2 },
      { key: 'raise', label: 'Elevação do motor sobre a base', type: 'num', unit: 'mm', min: 0, default: 0, showIf: mountIs('L', 'vertical', 'adjustable', 'housing') },
      { key: 'footL', label: 'Comprimento do pé', type: 'num', unit: 'mm', min: 5, default: 25, showIf: mountIs('L', 'vertical', 'adjustable', 'housing') },
      { key: 'footSide', label: 'Lado do pé', type: 'select', default: 'body', options: [{ value: 'body', label: 'Embaixo do corpo' }, { value: 'front', label: 'Para a frente (lado do eixo)' }], showIf: mountIs('L', 'vertical', 'adjustable') },
      { key: 'gussets', label: 'Reforços laterais', type: 'bool', default: false, showIf: () => false },
      { key: 'gussetMode', label: 'Escoras', type: 'select', default: 'none', legacy: '', options: [{ value: 'none', label: 'Sem' }, { value: 'sides', label: 'Laterais (por fora)' }, { value: 'inner', label: 'Internas (no canto)' }, { value: 'both', label: 'Laterais + internas' }], showIf: mountIs('L', 'adjustable', 'vertical') },
      { key: 'innerCount', label: 'Quantidade de escoras internas', type: 'int', min: 1, max: 6, default: 2, showIf: innerG },
      { key: 'innerAngle', label: 'Ângulo da escora (com o pé)', type: 'num', unit: '°', min: 15, max: 75, default: 45, showIf: innerG },
      { key: 'innerShape', label: 'Formato', type: 'select', default: 'solid', options: [{ value: 'solid', label: 'Triângulo cheio' }, { value: 'strut', label: 'Escora vazada (barra diagonal)' }], showIf: innerG },
      { key: 'strutW', label: 'Largura da barra', type: 'num', unit: 'mm', min: 1.2, default: 4, showIf: (p) => innerG(p) && p.innerShape === 'strut' },
      { key: 'innerT', label: 'Espessura das escoras (0 = da chapa)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: innerG },
      { key: 'innerSize', label: 'Tamanho ao longo do pé (0 = máximo)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: innerG },
      { key: 'rim', label: 'Borda reforçada (engrossar as bordas)', type: 'bool', default: false, showIf: mountIs('L', 'adjustable', 'vertical') },
      { key: 'rimW', label: 'Largura da borda', type: 'num', unit: 'mm', min: 1, default: 3, showIf: (p) => p.rim },
      { key: 'rimH', label: 'Altura da borda', type: 'num', unit: 'mm', min: 0.6, default: 3, showIf: (p) => p.rim },
      { key: 'shaftClearD', label: 'Zona livre do acoplador: Ø', type: 'num', unit: 'mm', min: 0, default: 22, showIf: (p) => innerG(p) || p.rim },
      { key: 'shaftClearL', label: 'Zona livre do acoplador: comprimento', type: 'num', unit: 'mm', min: 0, default: 30, showIf: (p) => innerG(p) || p.rim },
      { key: 'legL', label: 'Altura das pernas (0 = corpo + 2 mm)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: mountIs('U') },
      { key: 'flangeW', label: 'Largura das abas', type: 'num', unit: 'mm', min: 4, default: 10, showIf: mountIs('U') },
      { key: 'wall', label: 'Parede da luva', type: 'num', unit: 'mm', min: 0.8, default: 2, showIf: mountIs('housing') },
      { key: 'sleeveL', label: 'Comprimento da luva (0 = 80% do corpo)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: mountIs('housing') },
      { key: 'model2', label: 'O suporte existente é para', type: 'select', default: 'nema14', options: motorOptions, showIf: mountIs('adapter') },
      { key: 'variant2', label: 'Variante', type: 'select', default: MOTORS.nema14.defaultVariant, options: (p) => variantOptions(p.model2), showIf: mountIs('adapter') },
      { key: 'angle2', label: 'Girar o padrão de furos do suporte existente', type: 'num', unit: '°', default: 45, showIf: mountIs('adapter') },
      { key: 'module', label: 'Módulo das engrenagens', type: 'num', unit: 'mm', min: 0.3, step: 0.25, default: 1, showIf: mountIs('gearbox') },
      { key: 'z1', label: 'Dentes do pinhão (motor)', type: 'int', min: 6, default: 17, showIf: mountIs('gearbox') },
      { key: 'z2', label: 'Dentes da coroa (saída)', type: 'int', min: 6, default: 51, showIf: mountIs('gearbox') },
      { key: 'angle', label: 'Direção do eixo de saída', type: 'num', unit: '°', default: 0, showIf: mountIs('gearbox') },
      { key: 'seat', label: 'Eixo de saída', type: 'select', default: 'bearing', options: [{ value: 'bearing', label: 'Assento de rolamento' }, { value: 'shaft', label: 'Furo para eixo' }], showIf: mountIs('gearbox') },
      { key: 'bearing', label: 'Rolamento', type: 'select', default: '608', options: bearingOptions, showIf: (p) => p.type === 'gearbox' && p.seat !== 'shaft' },
      { key: 'shaftD2', label: 'Ø do eixo de saída', type: 'num', unit: 'mm', min: 1, default: 5, showIf: (p) => p.type === 'gearbox' && p.seat === 'shaft' },
      { key: 'fixSize', label: 'Parafusos de fixação da base', type: 'select', default: 'M3', options: sizeOptions.filter((o) => o.value !== 'custom'), showIf: mountIs('flat', 'L', 'vertical', 'adjustable', 'U', 'housing') },
      { key: 'cornerStyle', label: 'Cantos', type: 'select', default: 'auto', options: [
        { value: 'auto', label: 'Iguais aos do motor' }, { value: 'chamfer', label: 'Chanfrados (retos)' }, { value: 'round', label: 'Arredondados' }, { value: 'none', label: 'Vivos' }] },
      { key: 'cornerSize', label: 'Tamanho dos cantos (0 = continuar o motor)', type: 'num', unit: 'mm', min: 0, step: 0.5, default: 0, showIf: (p) => p.cornerStyle !== 'none' },
      ...cutoutParams,
    ],
  },
  // ---------- eletrônica ----------
  eComponent: {
    label: 'Componente eletrônico', group: 'Componentes eletrônicos', reference: true,
    params: [{ key: 'part', label: 'Componente', type: 'select', default: 'uno', options: electronicsOptions() }],
  },
  partMount: {
    label: 'Base / caixa para componente', group: 'Componentes eletrônicos',
    params: [
      { key: 'part', label: 'Componente', type: 'select', default: 'uno', options: electronicsOptions() },
      { key: 'type', label: 'Gerar', type: 'select', default: 'base', options: (p) => partMountTypes(p.part) },
      { key: 'shield', label: 'Shield empilhado', type: 'select', default: 'none', options: [
        { value: 'none', label: 'Nenhum' }, { value: 'l293d', label: 'Motor Shield L293D' },
        { value: 'cnc', label: 'CNC Shield V3' }, { value: 'tft24', label: 'TFT 2,4″ Shield' }],
        showIf: (p) => ['uno', 'mega'].includes(p.part) && isBox(p) },
      { key: 'standoffH', label: 'Altura dos espaçadores (0 = auto)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: notCut },
      { key: 'screw', label: 'Parafuso da placa', type: 'select', default: 'tap', options: [
        { value: 'tap', label: 'Autoatarraxante no plástico' }, { value: 'insert', label: 'Inserto térmico de latão' },
        { value: 'through', label: 'Passante com porca hexagonal' }, { value: 'pin', label: 'Pino de encaixe sem parafuso' }], showIf: (p) => notCut(p) && p.type !== 'lid' },
      { key: 'baseT', label: 'Espessura da base', type: 'num', unit: 'mm', min: 0.8, default: 2, showIf: (p) => ['base', 'holder'].includes(p.type) },
      { key: 'margin', label: 'Margem da base', type: 'num', unit: 'mm', min: 0, default: 3, showIf: (p) => ['base', 'holder'].includes(p.type) },
      { key: 'fixHoles', label: 'Furos para fixar a base', type: 'bool', default: true, showIf: (p) => ['base', 'holder'].includes(p.type) },
      { key: 'fixSize', label: 'Parafusos da base', type: 'select', default: 'M3', options: sizeOptions.filter((o) => o.value !== 'custom'), showIf: (p) => ['base', 'holder'].includes(p.type) && p.fixHoles },
      { key: 'wall', label: 'Parede', type: 'num', unit: 'mm', min: 0.8, default: 2, showIf: isBox },
      { key: 'floor', label: 'Fundo', type: 'num', unit: 'mm', min: 0.8, default: 2, showIf: isBox },
      { key: 'gap', label: 'Folga entre placa e parede', type: 'num', unit: 'mm', min: 0.3, default: 1, showIf: isBox },
      { key: 'headroom', label: 'Espaço acima dos componentes', type: 'num', unit: 'mm', min: 0, default: 3, showIf: isBox },
      { key: 'lidT', label: 'Espessura da tampa', type: 'num', unit: 'mm', min: 1, default: 2, showIf: isBox },
      { key: 'lidScrews', label: 'Tampa parafusada (colunas M3 nos cantos)', type: 'bool', default: true, showIf: isBox },
      { key: 'connCut', label: 'Recortes dos conectores', type: 'bool', default: true, showIf: (p) => p.type === 'enclosure' },
      { key: 'connClear', label: 'Folga dos recortes', type: 'num', unit: 'mm', min: 0, default: 1, showIf: (p) => p.type === 'enclosure' && p.connCut },
      { key: 'cableSide', label: 'Passagem de cabos', type: 'select', default: 'none', options: [
        { value: 'none', label: 'Nenhuma' }, { value: '-x', label: 'Lado −X' }, { value: '+x', label: 'Lado +X' }, { value: '-y', label: 'Lado −Y' }, { value: '+y', label: 'Lado +Y' }], showIf: (p) => p.type === 'enclosure' },
      { key: 'cableD', label: 'Ø da passagem', type: 'num', unit: 'mm', min: 2, default: 6, showIf: (p) => p.type === 'enclosure' && p.cableSide !== 'none' },
      { key: 'vents', label: 'Rasgos de ventilação', type: 'bool', default: false, showIf: (p) => p.type === 'enclosure' },
      { key: 'floorHoneycomb', label: 'Honeycomb no fundo', type: 'bool', default: false, showIf: (p) => p.type === 'enclosure' },
      { key: 'lidHoneycomb', label: 'Honeycomb na tampa', type: 'bool', default: false, showIf: (p) => p.type === 'lid' },
      { key: 'honeySize', label: 'Célula do honeycomb', type: 'num', unit: 'mm', min: 3, default: 7, showIf: (p) => isBox(p) && (p.floorHoneycomb || p.lidHoneycomb || String(p.fanStyle).includes('honey')) },
      { key: 'fanStyle', label: 'Ventoinha na tampa', type: 'select', default: 'none', options: [
        { value: 'none', label: 'Sem ventoinha' }, { value: 'round', label: 'Furo redondo aberto' },
        { value: 'honeyInside', label: 'Honeycomb dentro da ventoinha' }, { value: 'roundHoneyAround', label: 'Furo redondo + honeycomb em volta' }], showIf: (p) => p.type === 'lid' },
      { key: 'fanSize', label: 'Tamanho da ventoinha', type: 'select', default: '40', options: [
        { value: '30', label: '30 mm' }, { value: '40', label: '40 mm' }, { value: '60', label: '60 mm' }, { value: '80', label: '80 mm' }], showIf: (p) => p.type === 'lid' && p.fanStyle !== 'none' },
      { key: 'corner', label: 'Raio dos cantos', type: 'num', unit: 'mm', min: 0, default: 3, showIf: notCut },
      { key: 'wallT', label: 'Espessura da parede a recortar', type: 'num', unit: 'mm', min: 0.5, default: 2, showIf: (p) => p.type === 'cutout' },
      clearanceParam,
    ],
  },

  // ---------- estruturas e apoio ----------
  spacer: {
    label: 'Espaçador', group: 'Suportes e estruturas',
    params: [
      { key: 'size', label: 'Furo para', type: 'select', default: 'M3', options: sizeOptions },
      { key: 'id', label: 'Ø do furo', type: 'num', unit: 'mm', min: 0.5, default: 3.2, showIf: (p) => p.size === 'custom' },
      { key: 'od', label: 'Ø externo', type: 'num', unit: 'mm', min: 1, default: 7 },
      { key: 'height', label: 'Altura', type: 'num', unit: 'mm', min: 0.4, default: 10 },
      { key: 'hex', label: 'Externo sextavado', type: 'bool', default: false },
      clearanceParam,
    ],
  },
  bushing: {
    label: 'Bucha', group: 'Suportes e estruturas',
    params: [
      { key: 'shaftD', label: 'Ø do eixo', type: 'num', unit: 'mm', min: 0.5, default: 8 },
      { key: 'fitKind', label: 'Ajuste no eixo', type: 'select', default: 'slide', options: [{ value: 'slide', label: 'Deslizante (gira)' }, { value: 'press', label: 'Prensado (fixo)' }] },
      { key: 'od', label: 'Ø externo', type: 'num', unit: 'mm', min: 1, default: 12 },
      { key: 'length', label: 'Comprimento', type: 'num', unit: 'mm', min: 1, default: 10 },
      { key: 'flangeD', label: 'Ø da aba (0 = sem)', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'flangeT', label: 'Espessura da aba', type: 'num', unit: 'mm', min: 0, default: 1.5, showIf: (p) => p.flangeD > 0 },
      clearanceParam,
    ],
  },
  bearingHousing: {
    label: 'Mancal de rolamento', group: 'Suportes e estruturas',
    params: [
      { key: 'bearing', label: 'Rolamento', type: 'select', default: '608', options: bearingOptions },
      { key: 'style', label: 'Formato', type: 'select', default: 'block', options: [{ value: 'block', label: 'Bloco com 2 furos' }, { value: 'flange', label: 'Flange redonda com 3 furos' }] },
      { key: 'wall', label: 'Parede em volta do rolamento', type: 'num', unit: 'mm', min: 1.2, default: 3 },
      { key: 'baseT', label: 'Espessura da base', type: 'num', unit: 'mm', min: 2, default: 4 },
      { key: 'fixSize', label: 'Parafusos', type: 'select', default: 'M3', options: sizeOptions.filter((o) => o.value !== 'custom') },
      clearanceParam,
    ],
  },
  shaftSupport: {
    label: 'Suporte de eixo (SK)', group: 'Suportes e estruturas',
    params: [
      { key: 'shaftD', label: 'Ø do eixo', type: 'num', unit: 'mm', min: 2, default: 8 },
      { key: 'axisH', label: 'Altura do eixo', type: 'num', unit: 'mm', min: 3, default: 20 },
      { key: 'thick', label: 'Espessura (ao longo do eixo)', type: 'num', unit: 'mm', min: 6, default: 14 },
      { key: 'fixSize', label: 'Parafusos da base', type: 'select', default: 'M4', options: sizeOptions.filter((o) => o.value !== 'custom') },
      clearanceParam,
    ],
  },
  extrusion: {
    label: 'Perfil estrutural (2020, 2040…)', group: 'Suportes e estruturas',
    params: [
      { key: 'size', label: 'Seção', type: 'select', default: '2020', options: [...['1515', '1530', '2020', '2040', '2060', '2080', '4040', '4080', '3030', '3060'].map((v) => ({ value: v, label: v })), { value: 'custom', label: 'Personalizada' }] },
      { key: 'module', label: 'Módulo (lado de cada célula)', type: 'num', unit: 'mm', min: 8, default: 20, showIf: (p) => p.size === 'custom' },
      { key: 'nx', label: 'Células em X', type: 'int', min: 1, max: 8, default: 1, showIf: (p) => p.size === 'custom' },
      { key: 'ny', label: 'Células em Y', type: 'int', min: 1, max: 8, default: 2, showIf: (p) => p.size === 'custom' },
      { key: 'slot', label: 'Canal (vinco)', type: 'select', default: 'vslot', options: [{ value: 'vslot', label: 'V-slot' }, { value: 'tslot', label: 'T-slot' }, { value: 'dovetail', label: 'Rabo de andorinha' }, { value: 'rect', label: 'Retangular' }, { value: 'none', label: 'Liso (sem canal)' }] },
      { key: 'slotW', label: 'Abertura do canal (0 = proporcional)', type: 'num', unit: 'mm', min: 0, step: 0.1, default: 0, showIf: (p) => p.slot !== 'none' },
      { key: 'lipT', label: 'Espessura da aba (0 = proporcional)', type: 'num', unit: 'mm', min: 0, step: 0.1, default: 0, showIf: (p) => ['vslot', 'tslot'].includes(p.slot) },
      { key: 'slotDepth', label: 'Profundidade do canal (0 = até o núcleo)', type: 'num', unit: 'mm', min: 0, step: 0.5, default: 0, showIf: (p) => p.slot !== 'none' },
      { key: 'centerHole', label: 'Furo central (0 = sem; 4,2 = macho M5)', type: 'num', unit: 'mm', min: 0, step: 0.1, default: 4.2 },
      { key: 'cornerHoles', label: 'Furos nos cantos (0 = sem)', type: 'num', unit: 'mm', min: 0, step: 0.1, default: 2.2 },
      { key: 'coreSize', label: 'Quadrado central (0 = proporcional)', type: 'num', unit: 'mm', min: 0, step: 0.5, default: 0 },
      { key: 'webT', label: 'Espessura das escoras diagonais (0 = proporcional)', type: 'num', unit: 'mm', min: 0, step: 0.1, default: 0 },
      { key: 'coreGroove', label: 'Vinco em V no fundo dos canais', type: 'bool', default: true, showIf: (p) => p.slot !== 'none' },
      { key: 'cornerR', label: 'Raio das quinas', type: 'num', unit: 'mm', min: 0, step: 0.5, default: 1.5 },
      { key: 'length', label: 'Comprimento total', type: 'num', unit: 'mm', min: 5, default: 200 },
      { key: 'segments', label: 'Dividir em partes', type: 'int', min: 1, max: 20, default: 1 },
      { key: 'joint', label: 'Encaixe entre as partes', type: 'select', default: 'pins', options: [{ value: 'pins', label: 'Pinos (lego)' }, { value: 'keys', label: 'Chavetas no canal' }, { value: 'none', label: 'Sem encaixe (colar)' }], showIf: (p) => Number(p.segments) > 1 },
      { key: 'pinL', label: 'Comprimento dos pinos', type: 'num', unit: 'mm', min: 2, default: 8, showIf: (p) => Number(p.segments) > 1 && p.joint === 'pins' },
      { key: 'keyL', label: 'Comprimento das chavetas', type: 'num', unit: 'mm', min: 4, default: 20, showIf: (p) => Number(p.segments) > 1 && p.joint === 'keys' },
      { key: 'layout', label: 'Mostrar', type: 'select', default: 'assembled', options: [{ value: 'assembled', label: 'Montado' }, { value: 'pieces', label: 'Peças para imprimir (em pé)' }] },
      clearanceParam,
    ],
  },
  linearAxis: {
    label: 'Eixo linear completo (assistente)', group: 'Eixo linear', assembly: true,
    params: [
      ...motorPick,
      { key: 'travel', label: 'Curso útil', type: 'num', unit: 'mm', min: 10, default: 200 },
      ...axisParams.map((d) => (d.key === 'axisH' ? { ...d, label: 'Altura do fuso (0 = automática)', default: 0, min: 0 } : d)),
      { key: 'carriageL', label: 'Comprimento do carro', type: 'num', unit: 'mm', min: 10, default: 40 },
      { key: 'nut', label: 'Porca do carro', type: 'select', default: 'auto', options: [{ value: 'auto', label: 'A do fuso' }, { value: 'flange', label: 'Flange' }, { value: 'hex', label: 'Sextavada embutida' }, { value: 'printed', label: 'Rosca impressa' }] },
      { key: 'nutCount', label: 'Quantidade de porcas', type: 'select', default: 1, options: [{ value: 1, label: '1' }, { value: 2, label: '2 (anti-folga)' }], showIf: (p) => p.nut !== 'printed' },
      { key: 'bushing', label: 'Buchas das barras', type: 'select', default: 'lm', options: [{ value: 'lm', label: 'LMxUU' }, { value: 'printed', label: 'Impressa' }], showIf: guideIs('rod1', 'rod2') },
      { key: 'profileSegments', label: 'Dividir o perfil em partes', type: 'int', min: 1, max: 10, default: 1, showIf: guideIs('vslot') },
      { key: 'top', label: 'Topo do carro', type: 'select', default: 'grid', options: [{ value: 'grid', label: 'Grade universal de furos' }, { value: 'corners', label: '4 furos nos cantos' }, { value: 'flat', label: 'Liso' }] },
      { key: 'gridSize', label: 'Parafusos do topo', type: 'select', default: 'M3', options: ['M3', 'M4', 'M5'].map((v) => ({ value: v, label: v })), showIf: (p) => p.top !== 'flat' },
      { key: 'gridHole', label: 'Furos do topo', type: 'select', default: 'heatset', options: [{ value: 'heatset', label: 'Inserto de latão' }, { value: 'tap', label: 'Rosquear' }, { value: 'through', label: 'Passante' }], showIf: (p) => p.top !== 'flat' },
      { key: 'thickness', label: 'Espessura das pontas', type: 'num', unit: 'mm', min: 2, default: 5 },
      { key: 'footL', label: 'Comprimento do pé das pontas', type: 'num', unit: 'mm', min: 8, default: 30 },
      { key: 'margin', label: 'Margem das pontas', type: 'num', unit: 'mm', min: 0, default: 4 },
      { key: 'sideExtra', label: 'Largura extra nas laterais (escoras ao lado do motor)', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'rodMount', label: 'Fixação das barras', type: 'select', default: 'press', options: [{ value: 'press', label: 'Prensada' }, { value: 'clamp', label: 'Abraçadeira M3' }], showIf: guideIs('rod1', 'rod2') },
      { key: 'rodBossL', label: 'Apoio das barras', type: 'num', unit: 'mm', min: 4, default: 12, showIf: guideIs('rod1', 'rod2') },
      ...gussetParams('gusset').filter((d) => !['gussetT', 'gussetSize'].includes(d.key)),
      { key: 'rim', label: 'Borda reforçada nas pontas', type: 'bool', default: false },
      { key: 'fixSize', label: 'Parafusos dos pés', type: 'select', default: 'M4', options: ['M3', 'M4', 'M5', 'M6'].map((v) => ({ value: v, label: v })) },
      { key: 'couplerStyle', label: 'Acoplador', type: 'select', default: 'rigid', options: [{ value: 'rigid', label: 'Rígido' }, { value: 'flex', label: 'Flexível' }] },
      { key: 'screwPrint', label: 'Imprimir o fuso também (rosca real)', type: 'bool', default: false },
      clearanceParam,
    ],
  },
  axisCarriage: {
    label: 'Carro do eixo linear', group: 'Eixo linear',
    params: [
      ...axisParams,
      { key: 'length', label: 'Comprimento do carro', type: 'num', unit: 'mm', min: 10, default: 40 },
      { key: 'wall', label: 'Parede mínima', type: 'num', unit: 'mm', min: 1.6, default: 3 },
      { key: 'nut', label: 'Porca', type: 'select', default: 'auto', options: [{ value: 'auto', label: 'A do fuso (flange ou sextavada)' }, { value: 'flange', label: 'Flange (T8 / Tr)' }, { value: 'hex', label: 'Sextavada embutida' }, { value: 'printed', label: 'Rosca impressa no carro' }] },
      { key: 'nutCount', label: 'Quantidade de porcas', type: 'select', default: 1, options: [{ value: 1, label: '1' }, { value: 2, label: '2 (anti-folga)' }], showIf: (p) => p.nut !== 'printed' },
      { key: 'nutEntry', label: 'Porca sextavada entra', type: 'select', default: 'axial', options: [{ value: 'axial', label: 'Pelas faces (axial)' }, { value: 'side', label: 'Por cima (rasgo)' }], showIf: (p) => p.nut === 'hex' || (p.nut === 'auto' && !['T8_8', 'T8_4', 'T8_2', 'T8_1', 'TR10x2', 'TR12x3'].includes(p.screw)) },
      { key: 'nutScrew', label: 'Parafusos da flange', type: 'select', default: 'tap', options: [{ value: 'tap', label: 'Furo p/ rosquear' }, { value: 'heatset', label: 'Inserto de latão' }, { value: 'through', label: 'Passante' }], showIf: (p) => p.nut === 'flange' || (p.nut === 'auto' && ['T8_8', 'T8_4', 'T8_2', 'T8_1', 'TR10x2', 'TR12x3'].includes(p.screw)) },
      { key: 'threadMode', label: 'Rosca impressa', type: 'select', default: 'helical', options: [{ value: 'helical', label: 'Helicoidal real' }, { value: 'visual', label: 'Visual' }], showIf: (p) => p.nut === 'printed' },
      { key: 'bushing', label: 'Buchas das barras', type: 'select', default: 'lm', options: [{ value: 'lm', label: 'Rolamento linear LMxUU' }, { value: 'printed', label: 'Bucha impressa' }], showIf: guideIs('rod1', 'rod2') },
      { key: 'wheelOD', label: 'Ø das rodas V', type: 'num', unit: 'mm', min: 10, default: 24, showIf: guideIs('vslot') },
      { key: 'wheelW', label: 'Largura das rodas', type: 'num', unit: 'mm', min: 4, default: 10.2, showIf: guideIs('vslot') },
      { key: 'wheelSpacer', label: 'Espaçador roda ↔ placa', type: 'num', unit: 'mm', min: 0, default: 6, showIf: guideIs('vslot') },
      { key: 'wheelPitch', label: 'Distância entre rodas (0 = auto)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: guideIs('vslot') },
      { key: 'eccentric', label: 'Rodas de baixo com bucha excêntrica', type: 'bool', default: true, showIf: guideIs('vslot') },
      { key: 'plateT', label: 'Espessura da placa das rodas', type: 'num', unit: 'mm', min: 3, default: 5, showIf: guideIs('vslot') },
      { key: 'top', label: 'Topo', type: 'select', default: 'grid', options: [{ value: 'grid', label: 'Grade universal de furos' }, { value: 'corners', label: '4 furos nos cantos' }, { value: 'flat', label: 'Liso' }, { value: 'none', label: 'Sem placa (só o bloco)' }] },
      { key: 'gridSize', label: 'Parafusos do topo', type: 'select', default: 'M3', options: ['M3', 'M4', 'M5'].map((v) => ({ value: v, label: v })), showIf: (p) => ['grid', 'corners'].includes(p.top) },
      { key: 'gridHole', label: 'Furos do topo', type: 'select', default: 'heatset', options: [{ value: 'heatset', label: 'Inserto de latão' }, { value: 'tap', label: 'Rosquear direto' }, { value: 'through', label: 'Passante' }], showIf: (p) => ['grid', 'corners'].includes(p.top) },
      { key: 'gridPitch', label: 'Passo da grade', type: 'select', default: 10, options: [{ value: 10, label: '10 mm' }, { value: 20, label: '20 mm' }], showIf: (p) => p.top === 'grid' },
      { key: 'topT', label: 'Espessura da placa do topo', type: 'num', unit: 'mm', min: 2, default: 4, showIf: (p) => p.top !== 'none' },
      { key: 'topExtra', label: 'Altura extra do topo', type: 'num', unit: 'mm', min: 0, default: 0 },
      clearanceParam,
    ],
  },
  axisEnd: {
    label: 'Ponta do eixo linear (motor / mancal)', group: 'Eixo linear',
    params: [
      { key: 'end', label: 'Ponta', type: 'select', default: 'motor', options: [{ value: 'motor', label: 'Do motor' }, { value: 'idler', label: 'Mancal (outra ponta)' }] },
      ...motorPick.map((d) => ({ ...d, showIf: (p) => p.end !== 'idler' })),
      ...axisParams,
      { key: 'endBearing', label: 'Rolamento do fuso', type: 'select', default: 'auto', options: [{ value: 'auto', label: 'Automático (pelo Ø do fuso)' }, { value: 'none', label: 'Sem (ponta solta)' }, ...bearingOptions.filter((o) => o.value !== 'LM8UU')], showIf: (p) => p.end === 'idler' },
      { key: 'thickness', label: 'Espessura da chapa', type: 'num', unit: 'mm', min: 2, default: 5 },
      { key: 'footL', label: 'Comprimento do pé', type: 'num', unit: 'mm', min: 8, default: 30 },
      { key: 'margin', label: 'Margem em volta', type: 'num', unit: 'mm', min: 0, default: 4 },
      { key: 'sideExtra', label: 'Largura extra nas laterais', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'rodMount', label: 'Fixação das barras', type: 'select', default: 'press', options: [{ value: 'press', label: 'Prensada' }, { value: 'clamp', label: 'Abraçadeira com parafuso M3' }], showIf: guideIs('rod1', 'rod2') },
      { key: 'rodBossL', label: 'Comprimento do apoio das barras', type: 'num', unit: 'mm', min: 4, default: 12, showIf: guideIs('rod1', 'rod2') },
      { key: 'wall', label: 'Parede mínima', type: 'num', unit: 'mm', min: 1.6, default: 3 },
      ...gussetParams('gusset'),
      { key: 'rim', label: 'Borda reforçada (engrossar as bordas)', type: 'bool', default: false },
      { key: 'rimW', label: 'Largura da borda', type: 'num', unit: 'mm', min: 1, default: 3, showIf: (p) => p.rim },
      { key: 'rimH', label: 'Altura da borda', type: 'num', unit: 'mm', min: 0.6, default: 3, showIf: (p) => p.rim },
      { key: 'fixSize', label: 'Parafusos do pé', type: 'select', default: 'M4', options: ['M3', 'M4', 'M5', 'M6'].map((v) => ({ value: v, label: v })) },
      clearanceParam,
    ],
  },
  coupler: {
    label: 'Acoplador motor → fuso', group: 'Eixo linear',
    params: [
      { key: 'd1', label: 'Ø do eixo do motor', type: 'num', unit: 'mm', min: 1, default: 5 },
      { key: 'dFlat', label: 'Eixo do motor com face plana (D)', type: 'bool', default: true },
      { key: 'screw', label: 'Fuso', type: 'select', default: 'T8_8', options: [...leadscrewOptions, { value: 'custom', label: 'Outro Ø' }] },
      { key: 'd2', label: 'Ø do fuso', type: 'num', unit: 'mm', min: 1, default: 8, showIf: (p) => p.screw === 'custom' },
      { key: 'length', label: 'Comprimento', type: 'num', unit: 'mm', min: 10, default: 25 },
      { key: 'od', label: 'Ø externo', type: 'num', unit: 'mm', min: 8, default: 20 },
      { key: 'style', label: 'Tipo', type: 'select', default: 'rigid', options: [{ value: 'rigid', label: 'Rígido (parafusos de aperto)' }, { value: 'flex', label: 'Flexível (rasgo helicoidal)' }] },
      { key: 'flexTurns', label: 'Voltas do rasgo', type: 'num', min: 0.5, step: 0.5, default: 2, showIf: (p) => p.style === 'flex' },
      { key: 'flexL', label: 'Comprimento do rasgo', type: 'num', unit: 'mm', min: 2, default: 8, showIf: (p) => p.style === 'flex' },
      clearanceParam,
    ],
  },
  axisClearance: {
    label: 'Passagem do eixo (ferramenta)', group: 'Eixo linear', tool: true, hidden: true,
    params: [...axisParams, clearanceParam],
  },
  box: {
    label: 'Caixa com tampa', group: 'Suportes e estruturas',
    params: [
      { key: 'part', label: 'Peça', type: 'select', default: 'box', options: [{ value: 'box', label: 'Caixa' }, { value: 'lid', label: 'Tampa' }] },
      { key: 'x', label: 'Largura interna', type: 'num', unit: 'mm', min: 2, default: 60 },
      { key: 'y', label: 'Profundidade interna', type: 'num', unit: 'mm', min: 2, default: 40 },
      { key: 'z', label: 'Altura interna', type: 'num', unit: 'mm', min: 2, default: 25 },
      { key: 'wall', label: 'Parede', type: 'num', unit: 'mm', min: 0.8, default: 2 },
      { key: 'floor', label: 'Fundo', type: 'num', unit: 'mm', min: 0.8, default: 2, showIf: (p) => p.part === 'box' },
      { key: 'lidT', label: 'Espessura da tampa', type: 'num', unit: 'mm', min: 1, default: 2, showIf: (p) => p.part === 'lid' },
      { key: 'corner', label: 'Raio dos cantos', type: 'num', unit: 'mm', min: 0, default: 3 },
      clearanceParam,
    ],
  },
  linearGuide: {
    label: 'Guia linear (rabo de andorinha)', group: 'Encaixes',
    params: [
      { key: 'part', label: 'Peça', type: 'select', default: 'rail', options: [{ value: 'rail', label: 'Trilho' }, { value: 'carriage', label: 'Carro' }] },
      { key: 'width', label: 'Largura do topo do trilho', type: 'num', unit: 'mm', min: 3, default: 12 },
      { key: 'height', label: 'Altura do rabo de andorinha', type: 'num', unit: 'mm', min: 1, default: 5 },
      { key: 'angle', label: 'Ângulo dos flancos', type: 'num', unit: '°', min: 45, max: 80, default: 60 },
      { key: 'length', label: 'Comprimento do trilho', type: 'num', unit: 'mm', min: 5, default: 100, showIf: (p) => p.part === 'rail' },
      { key: 'baseT', label: 'Base / teto', type: 'num', unit: 'mm', min: 1, default: 3 },
      { key: 'carriageL', label: 'Comprimento do carro', type: 'num', unit: 'mm', min: 5, default: 30, showIf: (p) => p.part === 'carriage' },
      { key: 'wall', label: 'Parede lateral do carro', type: 'num', unit: 'mm', min: 2, default: 4, showIf: (p) => p.part === 'carriage' },
      clearanceParam,
    ],
  },
  pegJoint: {
    label: 'Encaixe macho-fêmea', group: 'Encaixes',
    params: [
      { key: 'part', label: 'Peça', type: 'select', default: 'male', options: [{ value: 'male', label: 'Macho (pino)' }, { value: 'female', label: 'Fêmea (alojamento, ferramenta)' }] },
      { key: 'shape', label: 'Formato', type: 'select', default: 'round', options: [{ value: 'round', label: 'Redondo' }, { value: 'square', label: 'Quadrado (não gira)' }] },
      { key: 'size', label: 'Tamanho nominal', type: 'num', unit: 'mm', min: 1, default: 5 },
      { key: 'length', label: 'Comprimento do encaixe', type: 'num', unit: 'mm', min: 1, default: 6 },
      { key: 'fitKind', label: 'Ajuste', type: 'select', default: 'slide', options: [{ value: 'slide', label: 'Deslizante' }, { value: 'press', label: 'Pressão' }] },
      { key: 'base', label: 'Base do pino (0 = sem)', type: 'num', unit: 'mm', min: 0, default: 0, showIf: (p) => p.part === 'male' },
      clearanceParam,
    ],
  },
  motorPlate: {
    label: 'Placa de montagem de motor', group: 'Motores',
    params: [
      ...motorPick,
      { key: 'thickness', label: 'Espessura da placa', type: 'num', unit: 'mm', min: 0.5, default: 4 },
      { key: 'margin', label: 'Margem além do contorno do motor', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'extraX', label: 'Aumentar em X', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'extraY', label: 'Aumentar em Y', type: 'num', unit: 'mm', min: 0, default: 0 },
      { key: 'cornerStyle', label: 'Cantos', type: 'select', default: 'auto', options: [
        { value: 'auto', label: 'Iguais aos do motor' }, { value: 'chamfer', label: 'Chanfrados (retos)' }, { value: 'round', label: 'Arredondados' }, { value: 'none', label: 'Vivos' }] },
      { key: 'cornerSize', label: 'Tamanho dos cantos (0 = continuar o motor)', type: 'num', unit: 'mm', min: 0, step: 0.5, default: 0, showIf: (p) => p.cornerStyle !== 'none' },
      { ...edgesParam, showIf: (p) => p.cornerStyle !== 'none' },
      ...cutoutParams,
    ],
  },


  // ---------- dobradiças ----------
  sketch: {
    label: 'Perfil desenhado', hidden: true, group: 'Primitivas',
    params: [
      { key: 'height', label: 'Extrusão', type: 'num', unit: 'mm', min: 0.1, default: 5 },
      { key: 'points', label: 'Vértices do perfil (mm)', type: 'text', default: '[[0,0],[20,0],[20,20],[0,20]]' },
    ],
  },
  hingePip: {
    label: 'Dobradiça print-in-place', group: 'Dobradiças',
    params: [
      { key: 'length', label: 'Comprimento', type: 'num', unit: 'mm', min: 10, default: 40 },
      { key: 'knuckles', label: 'Nº de dedos (ímpar)', type: 'int', min: 3, max: 15, default: 5 },
      { key: 'diameter', label: 'Ø dos dedos', type: 'num', unit: 'mm', min: 3, default: 8 },
      { key: 'leafWidth', label: 'Largura de cada aba', type: 'num', unit: 'mm', min: 3, default: 15 },
      { key: 'thickness', label: 'Espessura das abas (altura)', type: 'num', unit: 'mm', min: 0.8, default: 3 },
      ...hingeLeafParams,
      ...hingeAxisParams,
      clearanceParam,
    ],
    orientation: 'locked',
  },
  hingePin: {
    label: 'Dobradiça com pino', group: 'Dobradiças',
    params: [
      { key: 'length', label: 'Comprimento', type: 'num', unit: 'mm', min: 10, default: 40 },
      { key: 'knuckles', label: 'Nº de dedos', type: 'int', min: 2, max: 15, default: 5 },
      { key: 'diameter', label: 'Ø dos dedos', type: 'num', unit: 'mm', min: 3, default: 8 },
      { key: 'pinD', label: 'Ø do pino', type: 'num', unit: 'mm', min: 1, default: 3 },
      { key: 'leafWidth', label: 'Largura de cada aba', type: 'num', unit: 'mm', min: 3, default: 15 },
      { key: 'thickness', label: 'Espessura das abas (altura)', type: 'num', unit: 'mm', min: 0.8, default: 3 },
      ...hingeLeafParams,
      ...hingeAxisParams,
      clearanceParam,
    ],
  },
  livingHinge: {
    label: 'Dobradiça flexível (living hinge)', group: 'Dobradiças',
    params: [
      { key: 'width', label: 'Largura', type: 'num', unit: 'mm', min: 2, default: 20 },
      { key: 'leafLength', label: 'Comprimento de cada aba', type: 'num', unit: 'mm', min: 2, default: 20 },
      { key: 'thickness', label: 'Espessura das abas', type: 'num', unit: 'mm', min: 0.6, default: 3 },
      { key: 'hingeLength', label: 'Comprimento da articulação', type: 'num', unit: 'mm', min: 1, default: 6 },
      { key: 'hingeThickness', label: 'Espessura da articulação', type: 'num', unit: 'mm', min: 0.2, step: 0.05, default: 0.5 },
      ...hingeLeafParams.map((d) => (d.key === 'holes' ? { ...d, label: 'Furos por fileira (0 = sem)' } : d)),
      clearanceParam,
    ],
    orientation: 'locked',
  },
  hiddenHinge: {
    label: 'Dobradiça invisível rototranslante', group: 'Dobradiças',
    params: [
      { key: 'part', label: 'Peça', type: 'select', default: 'set', options: [{ value: 'set', label: 'Conjunto completo' }, { value: 'fixed', label: 'Suporte fixo' }, { value: 'moving', label: 'Suporte móvel' }, { value: 'link', label: 'Braço articulado' }] },
      { key: 'baseSpacing', label: 'Distância entre pinos do suporte', type: 'num', unit: 'mm', min: 15, default: 50 },
      { key: 'movingSpacing', label: 'Distância entre pinos da porta', type: 'num', unit: 'mm', min: 15, default: 50 },
      { key: 'linkLength', label: 'Comprimento entre pinos do braço', type: 'num', unit: 'mm', min: 40, default: 130 },
      { key: 'linkT', label: 'Espessura do braço', type: 'num', unit: 'mm', min: 3, default: 10 },
      { key: 'slotClearance', label: 'Folga da fenda', type: 'num', unit: 'mm', min: 0.1, default: 0.8 },
      { key: 'flangeT', label: 'Espessura das abas', type: 'num', unit: 'mm', min: 2, default: 6.5 },
      { key: 'slotDepth', label: 'Profundidade da fenda', type: 'num', unit: 'mm', min: 8, default: 22 },
      { key: 'pinD', label: 'Ø dos pinos', type: 'num', unit: 'mm', min: 2, default: 4.3 },
      { key: 'mountD', label: 'Ø dos parafusos de montagem', type: 'num', unit: 'mm', min: 2, default: 4.5 },
      { key: 'plateT', label: 'Espessura da placa de montagem', type: 'num', unit: 'mm', min: 2, default: 6 },
      { key: 'plateH', label: 'Altura da placa', type: 'num', unit: 'mm', min: 25, default: 55 },
    ],
  },
  flexureSpring: {
    label: 'Mola flexível multiformato', group: 'Dobradiças',
    params: [
      { key: 'shape', label: 'Formato externo', type: 'select', default: 'xenopod', options: [{ value: 'xenopod', label: 'Octogonal' }, { value: 'hexcore', label: 'Hexagonal' }, { value: 'quadplate', label: 'Quadrado' }, { value: 'pentaform', label: 'Pentagonal' }, { value: 'smoothshell', label: 'Redondo suave' }, { value: 'dodecalith', label: 'Dodecagonal' }, { value: 'starburst', label: 'Estrela 5 pontas' }, { value: 'hexastar', label: 'Estrela 6 pontas' }] },
      { key: 'spacing', label: 'Vão entre lâminas', type: 'num', unit: 'mm', min: 0.4, default: 2 },
      { key: 'strength', label: 'Espessura das lâminas', type: 'num', unit: 'mm', min: 0.4, default: 1 },
      { key: 'diameter', label: 'Diâmetro / largura', type: 'num', unit: 'mm', min: 5, default: 15 },
      { key: 'layers', label: 'Número de lâminas', type: 'int', min: 3, max: 30, default: 7 },
      { key: 'depth', label: 'Profundidade', type: 'num', unit: 'mm', min: 2, default: 12 },
      { key: 'bore', label: 'Ø do furo axial (0 = sem)', type: 'num', unit: 'mm', min: 0, default: 2 },
    ], orientation: 'locked',
  },

  // ---------- extras ----------
  bearing: {
    label: 'Rolamento print-in-place', group: 'Rolamentos e vedações',
    params: [
      { key: 'standard', label: 'Tamanho', type: 'select', default: 'custom', options: [{ value: 'custom', label: 'Personalizado' }, ...bearingOptions.filter((o) => o.value !== 'LM8UU')] },
      { key: 'od', label: 'Ø externo', type: 'num', unit: 'mm', min: 8, default: 32, showIf: isCustomStd },
      { key: 'height', label: 'Altura', type: 'num', unit: 'mm', min: 3, default: 10, showIf: isCustomStd },
      ...centerBoreParams({ bore: 8, showRound: (p) => isCustomStd(p) }),
      { key: 'rollerShape', label: 'Rolos', type: 'select', default: 'barrel', legacy: 'v', options: [{ value: 'barrel', label: 'Barril (meio abaulado, preso na pista)' }, { value: 'v', label: 'Com aresta em V' }] },
      clearanceParam,
    ],
    orientation: 'locked',
  },
  oRing: {
    label: 'Anel de vedação (O-ring)', group: 'Rolamentos e vedações',
    params: [
      { key: 'part', label: 'Gerar', type: 'select', default: 'ring', options: [{ value: 'ring', label: 'Anel (imprimir em TPU)' }, { value: 'groove', label: 'Canal de alojamento (ferramenta)' }] },
      { key: 'id', label: 'Ø interno', type: 'num', unit: 'mm', min: 1, default: 20 },
      { key: 'cs', label: 'Ø da seção (espessura)', type: 'num', unit: 'mm', min: 0.5, step: 0.1, default: 2 },
      { key: 'squeeze', label: 'Compressão', type: 'num', unit: '%', min: 10, max: 40, default: 25, showIf: (p) => p.part === 'groove' },
      clearanceParam,
    ],
  },
  bearingTire: {
    label: 'Borracha para rolamento (roda)', group: 'Rolamentos e vedações',
    params: [
      { key: 'bearing', label: 'Rolamento', type: 'select', default: '625', options: [...bearingOptions.filter((o) => o.value !== 'LM8UU'), { value: 'custom', label: 'Personalizado' }] },
      { key: 'D', label: 'Ø externo do rolamento', type: 'num', unit: 'mm', min: 3, default: 16, showIf: (p) => p.bearing === 'custom' },
      { key: 'B', label: 'Largura do rolamento', type: 'num', unit: 'mm', min: 1, default: 5, showIf: (p) => p.bearing === 'custom' },
      { key: 'profile', label: 'Perfil externo', type: 'select', default: 'round', options: [{ value: 'round', label: 'Redondo' }, { value: 'v', label: 'Em V (trilho em V)' }, { value: 'flat', label: 'Plano abaulado' }] },
      { key: 'wall', label: 'Espessura mínima', type: 'num', unit: 'mm', min: 0.8, step: 0.2, default: 1.6 },
      { key: 'stretch', label: 'Interferência no Ø (negativo = aperta)', type: 'num', unit: 'mm', step: 0.05, default: -0.3 },
      { key: 'lips', label: 'Abas que abraçam as faces do rolamento', type: 'bool', default: true },
    ],
    orientation: 'locked',
  },
  vWheel: {
    label: 'Roda V (V-slot)', group: 'Rolamentos e vedações',
    params: [
      { key: 'profile', label: 'Perfil', type: 'select', default: 'trap', options: [{ value: 'trap', label: 'V-slot (topo plano)' }, { value: 'v', label: 'V com ponta' }, { value: 'round', label: 'Redondo' }] },
      { key: 'od', label: 'Ø externo', type: 'num', unit: 'mm', min: 6, default: 24 },
      { key: 'land', label: 'Largura do topo plano', type: 'num', unit: 'mm', min: 0, step: 0.5, default: 6, showIf: (p) => (p.profile || 'trap') === 'trap' },
      { key: 'flankAngle', label: 'Ângulo do flanco (45° = V-slot)', type: 'num', unit: '°', min: 10, max: 80, default: 45, showIf: (p) => p.profile !== 'round' },
      { key: 'bearing', label: 'Rolamento', type: 'select', default: '625', options: [...bearingOptions.filter((o) => o.value !== 'LM8UU'), { value: 'custom', label: 'Personalizado' }] },
      { key: 'bearingD', label: 'Ø externo do rolamento', type: 'num', unit: 'mm', min: 3, default: 16, showIf: (p) => p.bearing === 'custom' },
      { key: 'bearingB', label: 'Largura do rolamento', type: 'num', unit: 'mm', min: 1, default: 5, showIf: (p) => p.bearing === 'custom' },
      { key: 'bearings', label: 'Quantidade de rolamentos', type: 'select', default: 2, options: [{ value: 1, label: '1' }, { value: 2, label: '2 (empilhados)' }] },
      { key: 'spacer', label: 'Ressalto entre os rolamentos', type: 'bool', default: false, showIf: (p) => Number(p.bearings) === 2 },
      { key: 'spacerT', label: 'Espessura do ressalto', type: 'num', unit: 'mm', min: 0.4, step: 0.2, default: 1, showIf: (p) => p.spacer && Number(p.bearings) === 2 },
      { key: 'spacerDepth', label: 'Altura do ressalto (para dentro)', type: 'num', unit: 'mm', min: 0.6, step: 0.2, default: 1.2, showIf: (p) => p.spacer && Number(p.bearings) === 2 },
      { key: 'height', label: 'Altura (0 = rolamentos + 0,2)', type: 'num', unit: 'mm', min: 0, step: 0.1, default: 0 },
      { key: 'boreAdj', label: 'Ajuste do Ø do furo (− aperta)', type: 'num', unit: 'mm', step: 0.05, default: 0 },
      { key: 'wall', label: 'Parede mínima sobre o rolamento', type: 'num', unit: 'mm', min: 0.8, step: 0.1, default: 1.2 },
      { key: 'boreChamfer', label: 'Chanfro de entrada do furo', type: 'num', unit: 'mm', min: 0, step: 0.1, default: 0 },
    ],
    orientation: 'locked',
  },
  snapFit: {
    label: 'Encaixe snap-fit', group: 'Encaixes',
    params: [
      { key: 'armLength', label: 'Comprimento do braço', type: 'num', unit: 'mm', min: 3, default: 15 },
      { key: 'armThickness', label: 'Espessura do braço', type: 'num', unit: 'mm', min: 0.6, default: 1.6 },
      { key: 'width', label: 'Largura', type: 'num', unit: 'mm', min: 1, default: 8 },
      { key: 'hookDepth', label: 'Profundidade do gancho', type: 'num', unit: 'mm', min: 0.2, default: 1.2 },
      { key: 'rampAngle', label: 'Ângulo da rampa', type: 'num', unit: '°', min: 10, max: 60, default: 30 },
      { key: 'baseLength', label: 'Comprimento da base', type: 'num', unit: 'mm', min: 1, default: 6 },
    ],
  },
  heatSet: {
    label: 'Furo p/ inserto de latão (ferramenta)', group: 'Extras', tool: true, hidden: true,
    params: [
      { key: 'size', label: 'Inserto', type: 'select', default: 'M3', options: Object.keys(HEATSET).map((k) => ({ value: k, label: k.replace('_', '.') })) },
      { key: 'extraDepth', label: 'Profundidade extra', type: 'num', unit: 'mm', min: 0, default: 1 },
    ],
  },
  magnetHole: {
    label: 'Furo p/ ímã (ferramenta)', group: 'Extras', tool: true,
    params: [
      { key: 'diameter', label: 'Ø do ímã', type: 'num', unit: 'mm', min: 1, default: 6 },
      { key: 'depth', label: 'Altura do ímã', type: 'num', unit: 'mm', min: 0.5, default: 3 },
      clearanceParam,
    ],
  },
};

export function defaultParams(gen) {
  const p = {};
  for (const d of CATALOG[gen].params) p[d.key] = d.default ?? (d.type === 'optnum' ? '' : 0);
  return p;
}

// Preenche parâmetros que não existiam quando o projeto foi salvo (usa `legacy` quando declarado)
export function migrateParams(gen, params) {
  const def = CATALOG[gen];
  if (!def) return params;
  let out = params;
  for (const d of def.params) {
    if (params[d.key] !== undefined) continue;
    if (out === params) out = { ...params };
    out[d.key] = d.legacy !== undefined ? d.legacy : d.default ?? (d.type === 'optnum' ? '' : 0);
  }
  return out;
}

// Atalhos do menu que criam um gerador existente com outros padrões
export const PRESETS = {
  pinion: { gen: 'gear', label: 'Pinhão', group: 'Engrenagens e transmissões', params: { teeth: 15, boreType: 'd', bore: 5, hubD: 12, hubH: 6 } },
  crossedGear: { gen: 'gear', label: 'Helicoidal cruzada', group: 'Engrenagens e transmissões', params: { style: 'crossed', helixAngle: 45, teeth: 18 } },
  spiralBevel: { gen: 'bevelGear', label: 'Cônica espiral', group: 'Engrenagens e transmissões', params: { spiralAngle: 15 } },
  bearing608: { gen: 'bearing', label: 'Rolamento 608 PIP', group: 'Rolamentos e vedações', params: { standard: '608' } },
  miniVWheel: { gen: 'vWheel', label: 'Mini roda V', group: 'Rolamentos e vedações', params: { od: 15.23, bearing: 'MR105', bearings: 2, land: 3, profile: 'trap' } },
  nema17: { gen: 'motor', label: 'NEMA 17', group: 'Motores', params: { model: 'nema17', variant: '40' } },
  byj48: { gen: 'motor', label: '28BYJ-48', group: 'Motores', params: { model: 'byj48', variant: 'std' } },
  unoEnclosure: { gen: 'partMount', label: 'Caixa Arduino UNO', group: 'Componentes eletrônicos', params: { part: 'uno', type: 'enclosure' } },
  megaEnclosure: { gen: 'partMount', label: 'Caixa Arduino Mega', group: 'Componentes eletrônicos', params: { part: 'mega', type: 'enclosure' } },
  orangePiEnclosure: { gen: 'partMount', label: 'Caixa Orange Pi 5', group: 'Componentes eletrônicos', params: { part: 'orangepi5', type: 'enclosure', headroom: 8 } },
};

export const DEFAULT_SETTINGS = {
  bedX: 220, bedY: 220, bedZ: 250,
  layerHeight: 0.2, lineWidth: 0.45, nozzle: 0.4,
  clearance: 0.2,
  overhangAngle: 45,
  maxBridge: 10,
  perimeters: 2,
  infill: 0.15,
  supportDensity: 0.15,
  speedPerimeter: 50, speedInfill: 80, speedSupport: 60, speedTravel: 150,
  layerOverhead: 1.5,
  filamentDensity: 1.24,
  resolution: 0.5,
  googleFontsKey: '',
  toleranceProfiles: DEFAULT_TOLERANCE_PROFILES,
  activeTolerance: '', // vazio = folga global para tudo
};

export const PALETTE = ['#4f8cff', '#ff8a3d', '#3ccf91', '#e85d75', '#b48cff', '#f2c94c', '#2ec4d6', '#a0a7b4'];
