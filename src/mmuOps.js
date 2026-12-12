// Operações do seletor de filamentos (MMU): cria as peças separadas, mantém os parâmetros
// do conjunto sincronizados, anima a troca de canal e exporta o pacote para impressão.
import { zipSync, strToU8 } from 'fflate';
import { call } from './kernel/client.js';
import { defaultParams } from './shared/catalog.js';
import { MMU_COLORS, MMU_ROLES, MMU_SHARED, mmuFirmware, mmuLayout, mmuPlacement, mmuSummary } from './shared/mmu.js';
import { uid, useStore } from './store.js';
import { writeSTL } from './io/stl.js';

const S = () => useStore.getState();
// A altura do came só move peças: fica no objeto (mmu.camOffset), fora da geometria.
const SHARED_KEYS = MMU_SHARED.map((d) => d.key).filter((k) => k !== 'camOffset');

const sharedOf = (params) => Object.fromEntries(SHARED_KEYS.map((k) => [k, params[k]]));
// Parâmetros completos de um objeto do conjunto (geometria + altura atual do came).
export const mmuParamsOf = (o) => ({ ...defaultParams('mmu'), ...sharedOf(o.node.params), camOffset: o.mmu?.camOffset ?? 0 });
export const mmuGroupObjects = (group) => S().objects.filter((o) => o.mmu?.group === group);
export const mmuThetaOf = (group) => mmuGroupObjects(group)[0]?.mmu.theta ?? 0;

function roleName(role, k) {
  const r = MMU_ROLES[role];
  return r.perChannel ? `${r.label} T${k + 1}` : r.label;
}

// Lista de peças do conjunto (papel + canal).
function roster(L) {
  const list = [];
  for (const [role, r] of Object.entries(MMU_ROLES)) {
    if (r.perChannel) for (let k = 0; k < L.N; k++) list.push([role, k]);
    else list.push([role, 0]);
  }
  return list;
}

function makeObject(group, shared, role, k, theta, L, camOffset = 0) {
  const r = MMU_ROLES[role];
  return {
    id: uid(),
    name: roleName(role, k),
    color: role === 'filament' ? MMU_COLORS[k % MMU_COLORS.length] : r.color,
    visible: true,
    t: mmuPlacement({ ...shared, camOffset }, role, k, theta, L),
    node: { type: 'gen', gen: 'mmu', params: { ...shared, part: role, pose: 'assembly', channel: k } },
    autoplace: false,
    noDrop: true,
    ...(r.print ? {} : { reference: true }),
    mmu: { group, role, channel: k, theta, camOffset },
  };
}

export function createMmu(params) {
  const shared = sharedOf({ ...defaultParams('mmu'), ...params });
  const L = mmuLayout(shared);
  const group = uid();
  const theta = 0;
  const camOffset = Number(params.camOffset) || 0;
  const objects = roster(L).map(([role, k]) => makeObject(group, shared, role, k, theta, L, camOffset));
  S().setObjects((list) => [...list, ...objects]);
  useStore.setState({ selection: [objects[0].id], childPath: null });
  setTimeout(() => window.dispatchEvent(new Event('pf:frame')), 400);
  S().toast(`MMU criado com ${objects.length} peças. Use os botões T1–T${L.N} para simular a troca.`, 'ok');
  return objects;
}

// Muda parâmetros do conjunto: todas as peças recebem o mesmo valor; se o número de canais
// mudar, as peças por canal são recriadas.
export function updateMmu(group, patch) {
  const members = mmuGroupObjects(group);
  if (!members.length) return;
  const { camOffset = members[0].mmu.camOffset ?? 0, ...rest } = patch;
  const shared = { ...sharedOf(members[0].node.params), ...rest };
  const full = { ...shared, camOffset };
  const L = mmuLayout(full);
  const theta = members[0].mmu.theta ?? 0;
  const wanted = new Set(roster(L).map(([role, k]) => `${role}:${k}`));
  const kept = new Set();
  S().setObjects((list) => {
    const out = [];
    for (const o of list) {
      if (o.mmu?.group !== group) { out.push(o); continue; }
      const key = `${o.mmu.role}:${o.mmu.channel}`;
      if (!wanted.has(key)) continue;
      kept.add(key);
      const geometryChanged = SHARED_KEYS.some((key) => o.node.params[key] !== shared[key]);
      out.push({
        ...o,
        t: mmuPlacement(full, o.mmu.role, o.mmu.channel, theta, L),
        mmu: { ...o.mmu, camOffset },
        node: geometryChanged ? { ...o.node, params: { ...o.node.params, ...shared } } : o.node,
      });
    }
    for (const [role, k] of roster(L)) if (!kept.has(`${role}:${k}`)) out.push(makeObject(group, shared, role, k, theta, L, camOffset));
    return out;
  });
}

function applyTheta(group, theta) {
  const members = mmuGroupObjects(group);
  if (!members.length) return;
  const params = mmuParamsOf(members[0]);
  const L = mmuLayout(params);
  S().setObjects((list) => list.map((o) => (o.mmu?.group === group
    ? { ...o, t: mmuPlacement(params, o.mmu.role, o.mmu.channel, theta, L), mmu: { ...o.mmu, theta } }
    : o)), { commit: false });
}

// Gira o seletor até o ângulo pedido pelo caminho mais curto, como o firmware faz.
let animation = null;
export function animateMmu(group, target, onFrame) {
  if (animation) cancelAnimationFrame(animation);
  const from = mmuThetaOf(group);
  const diff = ((((target - from) % 360) + 540) % 360) - 180;
  const duration = Math.max(250, Math.abs(diff) * 9);
  const t0 = performance.now();
  const frame = (now) => {
    const u = Math.min(1, (now - t0) / duration);
    const eased = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    const theta = from + diff * eased;
    applyTheta(group, u < 1 ? theta : ((target % 360) + 360) % 360);
    onFrame?.(theta);
    animation = u < 1 ? requestAnimationFrame(frame) : null;
  };
  animation = requestAnimationFrame(frame);
}

const FILES = [
  ['base', 'base_do_chassi.stl', 1],
  ['leftWall', 'parede_motor_tracao.stl', 1],
  ['bulkhead', 'parede_interna.stl', 1],
  ['rightWall', 'parede_motor_seletor.stl', 1],
  ['topBeam', 'viga_de_cima.stl', 1],
  ['camshaft', 'eixo_de_cames.stl', 1],
  ['arm', 'braco', 'N'],
  ['motorPlate', 'placa_do_motor_seletor.stl', 1],
  ['camBlock', 'mancal_do_came.stl', 1],
  ['homeDisc', 'disco_de_origem.stl', 1],
  ['splitter', 'juncao_com_sensor.stl', 1],
];

// Pacote .zip com as peças já deitadas para imprimir, o firmware e a lista de compras.
export async function exportMmuPackage(group) {
  const members = mmuGroupObjects(group);
  if (!members.length) return;
  const shared = sharedOf(members[0].node.params);
  const { bom, layout: L } = mmuSummary(shared);
  const settings = S().settings;
  const files = {};
  for (const [part, base, count] of FILES) {
    const r = await call('evaluate', { node: { type: 'gen', gen: 'mmu', params: { ...shared, part, pose: 'print', channel: 0 } }, settings });
    const name = count === 'N' ? `${base}_x${L.N}.stl` : base;
    files[name] = new Uint8Array(writeSTL([{ positions: r.positions, indices: r.indices }]));
  }
  files['mmu_seletor/mmu_seletor.ino'] = strToU8(mmuFirmware(shared));
  const lines = ['SELETOR DE FILAMENTOS (MMU)', '', 'Peças compradas:', ...bom.map(([k, n]) => `- ${k}: ${n}`), '',
    'Impressão:', '- base e viga de cima: como estão', '- três paredes: deitadas (a interna com o ressalto do pivô para cima)', '- eixo de cames: em pé, encaixe do motor na mesa, com brim',
    `- braço: imprima ${L.N}`, '- placa do motor, mancal do came e disco de origem: deitados', '',
    'Montagem:',
    '1. Parafuse as três paredes na base (parafusos escareados por baixo).',
    '2. Monte o eixo de tração com os rolamentos e as MK10, o eixo dos braços e os braços.',
    '3. Prenda o mancal do came e a placa do motor seletor sem apertar.',
    '4. Passe o eixo de cames pela janela da parede do motor seletor até a ponta entrar no mancal.',
    '5. Encaixe o disco de origem na ponta em D (só entra numa posição).',
    '6. Encaixe a viga de cima nas espigas das paredes e parafuse.',
    '',
    'Ajuste do aperto: os 2 parafusos que descem pela viga empurram a placa do motor e o mancal para',
    'baixo (é para cima que o came é empurrado quando aperta). Solte os parafusos de fixação, gire os',
    'dois de ajuste por igual, aperte a fixação e trave cada um com a porca em cima da viga.'];
  files['LEIAME.txt'] = strToU8(lines.join('\r\n'));
  const zip = zipSync(files, { level: 6 });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
  a.download = 'mmu_pecas.zip';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
