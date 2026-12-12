import Module from 'manifold-3d';
import fs from 'fs';
import { createCore } from '../src/kernel/core.js';
import { CATALOG, defaultParams, DEFAULT_SETTINGS, migrateParams } from '../src/shared/catalog.js';
import { LEGACY, legacyVolumes } from './snapshot.mjs';
import { makeMate, solveMates } from '../src/mech/assembly.js';
import { buildModel, poseAt } from '../src/mech/kinematics.js';
import { solveTransmission, beltLength, centerForBelt, contactRatio } from '../src/shared/standards/drives.js';
import { ELECTRONICS } from '../src/shared/standards/electronics.js';
import * as THREE from 'three';
import { scanCollisions } from '../src/mech/collisions.js';
import { profilePoints, validateProfile, SKETCH_PLANES } from '../src/shared/sketch.js';
import { JOINT_TYPES } from '../src/shared/joints.js';
import { matrixOf } from '../src/geom.js';
import { buildHingePip, buildHingePin } from '../src/kernel/mechanisms.js';
import { mmuAssemblyPart, placed } from '../src/kernel/mmu.js';
import { mmuFirmware, mmuLayout, mmuPlacement, mmuState, mmuSummary } from '../src/shared/mmu.js';

const w = await Module(); w.setup();
const { handlers } = createCore(w);
const S = DEFAULT_SETTINGS;
let fail = 0;
const ok = (c, msg) => { if (!c) { fail++; console.log('  FALHOU:', msg); } };
const font = fs.readFileSync('node_modules/@fontsource/roboto/files/roboto-latin-700-normal.woff');
handlers.registerFont({ name: 'Roboto', buffer: font.buffer.slice(font.byteOffset, font.byteOffset + font.length) });

for (const gen of Object.keys(CATALOG)) {
  if (CATALOG[gen].assembly) continue;
  const t0 = Date.now();
  try {
    const r = await handlers.evaluate({ node: { type: 'gen', gen, params: defaultParams(gen) }, settings: S });
    const tris = r.indices.length / 3;
    console.log(`${gen.padEnd(14)} vol=${r.volume?.toFixed(1)} tris=${tris} ${Date.now() - t0}ms ${r.warnings.join(' | ')}`);
    ok(r.volume > 0 && tris > 0, gen + ' vazio');
  } catch (e) { fail++; console.log(gen, 'ERRO', e.message); }
}

// variações
for (const [gen, p] of [['gear', { style: 'helical' }], ['gear', { style: 'herringbone', boreType: 'd', hubD: 14 }], ['gear', { boreType: 'key' }],
  ['bolt', { size: 'M3', head: 'socket' }], ['bolt', { size: 'M10', head: 'pan' }], ['bolt', { head: 'none', profile: 'trap', size: 'custom', diameter: 8, pitch: 2 }],
  ['nut', { size: 'M3' }], ['cylinder', { teardrop: true }], ['text', { text: 'AV\nWa', align: 'left' }]]) {
  const params = { ...defaultParams(gen), ...p };
  const r = await handlers.evaluate({ node: { type: 'gen', gen, params }, settings: S });
  console.log(`${gen} ${JSON.stringify(p)} vol=${r.volume.toFixed(1)} genus? tris=${r.indices.length / 3}`);
  ok(r.volume > 0, gen + JSON.stringify(p));
}

// booleanas + rosca no furo
const plate = { type: 'gen', gen: 'cube', params: { x: 30, y: 30, z: 10 } };
const hole = { type: 'gen', gen: 'threadedHole', params: { ...defaultParams('threadedHole'), depth: 10 } };
const bool = { type: 'boolean', op: 'subtract', children: [
  { type: 'xform', t: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: plate },
  { type: 'xform', t: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: hole }] };
let r = await handlers.evaluate({ node: bool, settings: S });
console.log('placa com furo M6: vol', r.volume.toFixed(1), 'threadAxes', JSON.stringify(r.meta.threadAxes));
ok(r.volume < 9000 && r.volume > 8000, 'subtração');

// T invertido para análise: coluna + teto (ponte entre duas colunas = arco)
const arch = { type: 'boolean', op: 'subtract', children: [
  { type: 'xform', t: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: { type: 'gen', gen: 'cube', params: { x: 30, y: 10, z: 15 } } },
  { type: 'xform', t: { position: [0, 0, -1], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: { type: 'gen', gen: 'cube', params: { x: 8, y: 12, z: 11 } } }] };
let a = await handlers.analyze({ node: arch, t: { rotation: [0, 0, 0], scale: [1, 1, 1] }, settings: S });
console.log('arco (vão 8 mm):', JSON.stringify({ sup: a.metrics.supportVolume.toFixed(1), bridge: a.metrics.bridgeArea.toFixed(1), bed: a.metrics.bedArea.toFixed(1) }));
ok(a.metrics.bridgeArea > 50 && a.metrics.supportVolume < 1, 'ponte detectada');
a = await handlers.analyze({ node: arch, t: { rotation: [0, 0, 0], scale: [1, 1, 1] }, settings: { ...S, maxBridge: 5 } });
console.log('arco com ponte máx 5:', a.metrics.supportVolume.toFixed(1));
ok(a.metrics.supportVolume > 500, 'sem ponte => suporte');

// T: haste fina em pé com chapéu largo -> otimizador deve virar
const T = { type: 'boolean', op: 'union', children: [
  { type: 'xform', t: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: { type: 'gen', gen: 'cube', params: { x: 6, y: 6, z: 30 } } },
  { type: 'xform', t: { position: [0, 0, 30], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: { type: 'gen', gen: 'cube', params: { x: 30, y: 30, z: 4 } } }] };
let t0 = Date.now();
const o = await handlers.optimize({ node: T, t: { rotation: [0, 0, 0], scale: [1, 1, 1] }, settings: S, weights: { time: 1, support: 1, quality: 1 } });
console.log(`otimizador (${o.evaluated} candidatas, ${Date.now() - t0}ms):`);
for (const op of o.options) console.log('  u=', op.u.map((x) => x.toFixed(2)).join(','), 'min=', (op.metrics.seconds / 60).toFixed(1), 'sup g=', op.metrics.supportGrams.toFixed(2), op.flags.join(','));
console.log('  atual: min=', (o.current.metrics.seconds / 60).toFixed(1), 'sup g=', o.current.metrics.supportGrams.toFixed(2));
ok(o.options[0].u[2] < -0.99, 'T deve ficar de cabeça para baixo');

// sugestão de corte numa forma de "H" deitado / carretel
const spool = { type: 'boolean', op: 'union', children: [
  { type: 'xform', t: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: { type: 'gen', gen: 'cylinder', params: { d: 40, h: 4 } } },
  { type: 'xform', t: { position: [0, 0, 4], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: { type: 'gen', gen: 'cylinder', params: { d: 12, h: 30 } } },
  { type: 'xform', t: { position: [0, 0, 34], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: { type: 'gen', gen: 'cylinder', params: { d: 40, h: 4 } } }] };
t0 = Date.now();
const cs = await handlers.cutSuggest({ node: spool, t: { rotation: [0, 0, 0], scale: [1, 1, 1] }, settings: S });
console.log(`corte (${Date.now() - t0}ms): atual=${cs.current.toFixed(0)} melhor inteiro=${cs.bestWhole.toFixed(0)}`, cs.suggestions.map((s) => `${s.axis}@${s.offset.toFixed(1)} -> ${s.support.toFixed(0)}`).join('; '));
ok(cs.suggestions.length && cs.suggestions[0].support < cs.bestWhole * 0.3, 'carretel cortado');
const pins = await handlers.cutPins({ node: spool, axis: 'z', offset: 19, pinD: 4, settings: S });
console.log('pinos:', JSON.stringify(pins.points));
const pinsX = await handlers.cutPins({ node: T, axis: 'z', offset: 32, pinD: 4, settings: S });
console.log('pinos no chapéu:', JSON.stringify(pinsX.points.map((p) => p.map((v) => +v.toFixed(1)))));

// corte com pinos
const cutNode = { type: 'cut', child: { type: 'xform', t: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: spool }, axis: 'z', offset: 19, keep: 'above', pins: pins.points.map((p) => ({ p, d: 4, depth: 5 })) };
r = await handlers.evaluate({ node: cutNode, settings: S });
console.log('metade de cima com furo de pino: vol', r.volume.toFixed(1));

// chanfro 45 sob beiral curto
const ledge = { type: 'boolean', op: 'union', children: [
  { type: 'xform', t: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: { type: 'gen', gen: 'cube', params: { x: 20, y: 20, z: 20 } } },
  { type: 'xform', t: { position: [0, 0, 15], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: { type: 'gen', gen: 'cube', params: { x: 26, y: 20, z: 5 } } }] };
t0 = Date.now();
const ch = await handlers.evaluate({ node: { type: 'chamfer45', child: { type: 'xform', t: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: ledge }, size: 5, dz: 0.4 }, settings: S });
const before = await handlers.analyze({ node: ledge, t: { rotation: [0, 0, 0], scale: [1, 1, 1] }, settings: S });
const after = await handlers.analyze({ node: { type: 'chamfer45', child: { type: 'xform', t: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: ledge }, size: 5, dz: 0.4 }, t: { rotation: [0, 0, 0], scale: [1, 1, 1] }, settings: S });
console.log(`chanfro (${Date.now() - t0}ms): add=${ch.meta.chamferAdded.toFixed(1)} suporte antes=${before.metrics.supportVolume.toFixed(0)} depois=${after.metrics.supportVolume.toFixed(0)}`);
ok(after.metrics.supportVolume < before.metrics.supportVolume * 0.1, 'chanfro removeu suporte');

// malha importada (cubo não indexado estilo STL) + furo
const cube = await handlers.evaluate({ node: { type: 'gen', gen: 'cube', params: { x: 10, y: 10, z: 10 } }, settings: S });
const flat = new Float32Array(cube.indices.length * 3);
cube.indices.forEach((vi, i) => { flat[3 * i] = cube.positions[3 * vi]; flat[3 * i + 1] = cube.positions[3 * vi + 1]; flat[3 * i + 2] = cube.positions[3 * vi + 2]; });
console.log('registro de malha:', JSON.stringify(handlers.registerMesh({ id: 'm1', positions: flat })));
r = await handlers.evaluate({ node: { type: 'mesh', meshId: 'm1' }, settings: S });
ok(r.solid && Math.abs(r.volume - 1000) < 1, 'malha importada sólida');

// ---------- mecânica (fase 1) ----------
const I = () => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
const gen = (g, p = {}) => ({ type: 'gen', gen: g, params: { ...defaultParams(g), ...p } });
const ev = async (node, settings = S) => handlers.evaluate({ node, settings });

// projetos antigos (sem os parâmetros novos) continuam idênticos
const legacy = await legacyVolumes(handlers, S);
const legacyRef = JSON.parse(fs.readFileSync('test/legacy-volumes.json', 'utf8'));
legacy.forEach((v, i) => ok(Math.abs(v - legacyRef[i]) < 1e-3, `legado ${LEGACY[i][0]} mudou: ${v} ≠ ${legacyRef[i]}`));
// e a migração preenche com os valores `legacy`
ok(migrateParams('bolt', LEGACY[0][1]).standardDims === false, 'migração usa legacy');
ok(migrateParams('bolt', LEGACY[0][1]).hand === 'right', 'migração preenche default');

for (const size of ['M1', 'M1_2', 'M1_6', 'M12']) {
  const ext = await ev(gen('thread', { size, length: 6 }));
  const int = await ev(gen('thread', { size, kind: 'internal', length: 6 }));
  ok(ext.volume > 0 && int.volume > 0, `rosca ${size} vazia`);
}
const rh = await ev(gen('thread', { size: 'M6', length: 10 }));
const lh = await ev(gen('thread', { size: 'M6', length: 10, hand: 'left' }));
console.log('rosca M6 direita/esquerda:', rh.volume.toFixed(2), lh.volume.toFixed(2), rh.meta.engineering.rows[5]);
ok(Math.abs(rh.volume - lh.volume) / rh.volume < 0.01, 'esquerda ≈ direita');
const vis = await ev(gen('thread', { size: 'M6', length: 10, mode: 'visual' }));
ok(Math.abs(vis.volume - rh.volume) / rh.volume < 0.05 && vis.indices.length < rh.indices.length, 'rosca visual leve e equivalente');
const iso = await ev(gen('bolt', { size: 'M6', tolerance: 'iso6' }));
const prn = await ev(gen('bolt', { size: 'M6' }));
ok(iso.volume < prn.volume, 'ISO 6g tira material além da folga');
const csk = await ev(gen('bolt', { size: 'M4', head: 'countersunk', shank: 5 }));
const bh0 = await ev(gen('boltHole', { size: 'M4', length: 10, margin: 0, includeHead: false }));
const bh1 = await ev(gen('boltHole', { size: 'M4', length: 10, margin: 0.05, includeHead: false }));
const bhHead = await ev(gen('boltHole', { size: 'M4', length: 10, margin: 0.05, includeHead: true, head: 'socket' }));
ok(bh0.indices.length / 3 > 1000 && bh1.volume > bh0.volume && bhHead.volume > bh1.volume, 'furo pelo parafuso preserva rosca, margem e alojamento da cabeça');
ok(csk.volume > 0, 'cabeça escareada');

// parafuso M3 dentro da porca M3: com folga, as roscas não se tocam
const bolt3 = gen('bolt', { size: 'M3', head: 'none', length: 6, leadIn: false });
const nut3 = gen('nut', { size: 'M3', standardDims: false });
r = await ev({ type: 'boolean', op: 'intersect', children: [{ type: 'xform', t: I(), child: bolt3 }, { type: 'xform', t: I(), child: nut3 }] });
console.log('interseção parafuso × porca M3:', r.volume.toFixed(3));
ok(r.volume < 0.5, 'parafuso e porca M3 se interceptam');

// cada tipo de furo tira volume de um bloco 30×30×15
const blockVol = 30 * 30 * 15;
for (const type of ['through', 'blind', 'tapped', 'counterbore', 'countersink', 'nutTrap', 'heatset', 'slot']) {
  const extra = type === 'nutTrap' ? [{}, { nutSide: 'lateral' }] : type === 'tapped' ? [{}, { threadMode: 'tapDrill' }] : [{}];
  for (const e of extra) {
    const hole = gen('hole', { type, size: 'M4', depth: 15, ...e });
    r = await ev({ type: 'boolean', op: 'subtract', children: [{ type: 'xform', t: I(), child: gen('cube', { x: 30, y: 30, z: 15 }) }, { type: 'xform', t: I(), child: hole }] });
    const removed = blockVol - r.volume;
    console.log(`furo ${type} ${JSON.stringify(e)}: removido ${removed.toFixed(1)} mm³`);
    ok(removed > 100 && removed < 2000, `furo ${type} fora da faixa`);
  }
}
const fine = (await ev(gen('hole', { size: 'M4', fit: 'fine' }))).volume;
const coarse = (await ev(gen('hole', { size: 'M4', fit: 'coarse' }))).volume;
ok(fine < coarse, 'ajuste fino < grosso');

// perfil de tolerância muda a folga sem mexer na peça
const SP = { ...S, activeTolerance: 'fdm-petg-04' };
const holePla = (await ev(gen('hole', { size: 'M4' }))).volume;
const holePetg = (await ev(gen('hole', { size: 'M4' }), SP)).volume;
ok(holePetg > holePla, 'perfil PETG compensa mais o furo');

// motor NEMA 17
const nema = await ev(gen('motor', { model: 'nema17', variant: '48' }));
const holesXY = nema.meta.component.mountHoles.map((h) => h.p);
ok(nema.meta.reference && Math.abs(holesXY[1][0] - holesXY[0][0] - 31) < 1e-9, 'NEMA 17 furos a 31 mm');
ok(Math.abs(nema.meta.component.face.z - 48) < 1e-9, 'NEMA 17 comprimento 48');
const byj = await ev(gen('motor', { model: 'byj48', variant: 'std' }));
ok(byj.volume > 0 && byj.meta.component.mountHoles.length === 2, '28BYJ-48');

// furação de motor: furos + cavidade central; oblongo tira mais material; cavidade maior que o eixo
for (const model of ['nema17', 'byj48']) {
  const v = model === 'nema17' ? '40' : 'std';
  const plain = await ev(gen('motorCutout', { model, variant: v }));
  const slotH = await ev(gen('motorCutout', { model, variant: v, slot: 'horizontal', slotLength: 6 }));
  const slotV = await ev(gen('motorCutout', { model, variant: v, slot: 'vertical', slotLength: 6 }));
  const tiny = await ev(gen('motorCutout', { model, variant: v, centerD: 2 }));
  console.log(`furação ${model}: ${plain.volume.toFixed(0)} / oblongo H ${slotH.volume.toFixed(0)} / V ${slotV.volume.toFixed(0)}`);
  ok(plain.meta.tool && slotH.volume > plain.volume && slotV.volume > plain.volume, `furação ${model}`);
  ok(tiny.warnings.some((x) => x.includes('maior que o eixo')), `cavidade < eixo avisa (${model})`);
}
// placa encostada na face do NEMA 17 (Z = 40) menos a furação
r = await ev({ type: 'boolean', op: 'subtract', children: [
  { type: 'xform', t: { position: [0, 0, 40], rotation: [0, 0, 0], scale: [1, 1, 1] }, child: gen('cube', { x: 60, y: 60, z: 5 }) },
  { type: 'xform', t: I(), child: gen('motorCutout', { model: 'nema17', variant: '40', thickness: 5 }) }] });
console.log('placa NEMA 17 furada: removido', (60 * 60 * 5 - r.volume).toFixed(0));
ok(60 * 60 * 5 - r.volume > 4 * Math.PI * 1.7 ** 2 * 5 + Math.PI * 11.5 ** 2 * 5 - 50, 'placa NEMA 17 furada');

// arestas do cubo
const cubeVol = (p) => ev(gen('cube', { x: 30, y: 20, z: 10, ...p })).then((x) => x.volume);
const vSharp = await cubeVol({});
for (const edgeStyle of ['round', 'chamfer']) {
  const vv = await cubeVol({ edgeStyle, edgeSize: 2, edges: 'vertical' });
  const vt = await cubeVol({ edgeStyle, edgeSize: 2, edges: 'top' });
  const va = await cubeVol({ edgeStyle, edgeSize: 2, edges: 'all' });
  console.log(`cubo ${edgeStyle}: vertical ${vv.toFixed(1)} topo ${vt.toFixed(1)} todas ${va.toFixed(1)} (vivo ${vSharp})`);
  ok(vSharp > vv && vv > vt && vt > va, `arestas ${edgeStyle} em ordem`);
}
ok(Math.abs(vSharp - (await cubeVol({ edgeStyle: 'chamfer', edgeSize: 2 })) - 4 * 2 * 10) < 1e-6, 'chanfro vertical exato');
const expandedTool = await ev({ type: 'clearance', margin: 0.5, child: gen('cube', { x: 10, y: 20, z: 30 }) });
ok(Math.abs(expandedTool.volume - 11 * 21 * 31) < 1e-5 && expandedTool.meta.tool, 'envelope de folga expande o molde nos três eixos');

// placa de montagem: continua o contorno e sai furada
for (const model of ['nema17', 'byj48']) {
  const v = model === 'nema17' ? '40' : 'std';
  const pl = await ev(gen('motorPlate', { model, variant: v, thickness: 4 }));
  const plSlot = await ev(gen('motorPlate', { model, variant: v, thickness: 4, slot: 'vertical', margin: 4 }));
  console.log(`placa ${model}: vol ${pl.volume.toFixed(0)} · oblongo+margem ${plSlot.volume.toFixed(0)}`, pl.warnings.join(' | '));
  ok(pl.volume > 0 && !pl.meta.tool, `placa ${model}`);
}
const plNema = await ev(gen('motorPlate', { model: 'nema17', variant: '40', thickness: 4, center: false, holes: false }));
ok(Math.abs(plNema.volume - (42.3 ** 2 - 2 * 4 ** 2) * 4) < 0.5, 'placa NEMA = flange chanfrada');

// ---------- fase 2 ----------
// todos os motores × todos os tipos de suporte geram; L do NEMA 17 sem colisão e com pé
for (const type of ['flat', 'L', 'vertical', 'adjustable', 'U', 'housing', 'adapter', 'gearbox']) {
  for (const model of ['nema8', 'nema11', 'nema14', 'nema17', 'nema23', 'byj48', 'dc130', 'dc370', 'dc775', 'sg90', 'mg90s', 'mg996r']) {
    const r = await ev(gen('motorMount', { model, variant: undefined, type, margin: 4 }));
    ok(r.volume > 0, `suporte ${type} ${model}`);
    if (['nema17', 'nema23', 'dc370', 'sg90'].includes(model)) ok(!r.warnings.some((x) => x.startsWith('Colisão')), `suporte ${type} ${model} colide: ${r.warnings.join(' | ')}`);
  }
}
const lMount = await ev(gen('motorMount', { model: 'nema17', variant: '40', type: 'L', thickness: 4 }));
const lb = { min: Infinity, max: -Infinity };
for (let i = 1; i < lMount.positions.length; i += 3) { lb.min = Math.min(lb.min, lMount.positions[i]); lb.max = Math.max(lb.max, lMount.positions[i]); }
ok(Math.abs(lb.min - (-42.3 / 2 - 2 - 4)) < 0.01, 'pé do L logo abaixo do motor');
ok(lMount.meta.engineering.rows.some((r) => r[0] === 'Parafuso do motor'), 'parafuso recomendado');
// colisão de verdade: alojamento sem folga e parede invadindo
const tight = await ev(gen('motorMount', { model: 'nema17', variant: '40', type: 'housing', clearance: -1 }));
ok(tight.warnings.some((x) => x.startsWith('Colisão')), 'colisão detectada');

// eletrônica: caixa com recorte de conector tira material; placa sem furos usa cantoneiras
const enc = (p) => ev(gen('partMount', { part: 'uno', type: 'enclosure', ...p })).then((x) => x.volume);
ok((await enc({ connCut: false })) > (await enc({})), 'recortes dos conectores');
ok((await enc({ vents: true })) < (await enc({})), 'ventilação');
ok((await enc({ cableSide: '+y' })) < (await enc({})), 'passagem de cabo');
ok((await enc({ shield: 'l293d' })) > (await enc({})), 'shield L293D aumenta a caixa e cria saídas laterais');
ok((await enc({ floorHoneycomb: true })) < (await enc({})), 'honeycomb no fundo');
const fanLid = await ev(gen('partMount', { part: 'uno', type: 'lid', fanStyle: 'honeyInside', fanSize: '40', lidHoneycomb: true }));
ok(fanLid.volume > 0 && fanLid.meta.engineering.rows.some((r) => r[0] === 'Ventoinha'), 'tampa com ventoinha e honeycomb');
const orangeBox = await ev(gen('partMount', { part: 'orangepi5', type: 'enclosure', screw: 'insert' }));
ok(orangeBox.volume > 0 && orangeBox.meta.engineering.title.includes('Orange Pi 5'), 'caixa Orange Pi 5');
const holder = await ev(gen('partMount', { part: 'esp32', type: 'holder' }));
ok(holder.volume > 0 && holder.meta.engineering.rows.some((r) => String(r[1]).includes('cantoneiras')), 'cantoneiras');
const lidOled = await ev(gen('partMount', { part: 'oled096', type: 'lid' }));
ok(lidOled.meta.engineering.rows.some((r) => r[0] === 'Janela do display'), 'janela do display');
for (const part of Object.keys(ELECTRONICS)) ok((await ev(gen('eComponent', { part }))).volume > 0, `componente ${part}`);

// vínculos: concêntrico segue a base, absorve deslize ao longo do eixo; fixo mantém a posição relativa
{
  const T = (position, rotation = [0, 0, 0]) => ({ position, rotation, scale: [1, 1, 1] });
  const shaft = { name: 'Eixo do motor', o: [0, 0, 40], d: [0, 0, 1] };
  const res = { m: { meta: { features: [shaft] } } };
  let objs = [{ id: 'm', t: T([10, 0, 0]) }, { id: 'g', t: T([12, 3, 41]) }];
  objs = solveMates(objs, objs.map((o) => (o.id === 'g' ? { ...o, mate: makeMate(objs[0], o, 'concentric', res, shaft) } : o)), res);
  const g1 = objs[1];
  ok(Math.abs(g1.t.position[0] - 10) < 1e-6 && Math.abs(g1.t.position[1]) < 1e-6 && Math.abs(g1.t.position[2] - 41) < 1e-6, 'concêntrico projeta no eixo: ' + g1.t.position);
  let moved = objs.map((o) => (o.id === 'm' ? { ...o, t: T([50, 20, 0], [90, 0, 0]) } : o));
  moved = solveMates(objs, moved, res);
  const gp = moved[1].t.position;
  ok(Math.abs(gp[0] - 50) < 1e-3 && Math.abs(gp[1] - (20 - 41)) < 1e-3 && Math.abs(gp[2]) < 1e-3, 'concêntrico segue a base: ' + gp);
  // usuário arrasta a engrenagem 5 mm ao longo do eixo (em Y do mundo, já que a base girou) e 3 mm para o lado
  const drag = moved.map((o) => (o.id === 'g' ? { ...o, t: { ...o.t, position: [gp[0] + 3, gp[1] - 5, gp[2]] } } : o));
  const after = solveMates(moved, drag, res);
  ok(Math.abs(after[1].mate.offset - 6) < 1e-3 && Math.abs(after[1].t.position[0] - 50) < 1e-3, 'arrasto vira deslocamento no eixo: ' + after[1].mate.offset);
  // fixo
  let fx = [{ id: 'a', t: T([0, 0, 0]) }, { id: 'b', t: T([5, 0, 2], [0, 0, 30]) }];
  fx = solveMates(fx, fx.map((o) => (o.id === 'b' ? { ...o, mate: makeMate(fx[0], o, 'fixed', {}) } : o)), {});
  const fx2 = solveMates(fx, fx.map((o) => (o.id === 'a' ? { ...o, t: T([0, 0, 10], [0, 0, 90]) } : o)), {});
  const bp = fx2[1].t;
  ok(Math.abs(bp.position[0]) < 1e-3 && Math.abs(bp.position[1] - 5) < 1e-3 && Math.abs(bp.position[2] - 12) < 1e-3 && Math.abs(bp.rotation[2] - 120) < 1e-2, 'fixo segue a base: ' + JSON.stringify(bp));
}

// ---------- fase 3 ----------
// calculadora: 300 rpm, 5:1 -> 60 rpm, torque ×5 antes das perdas
{
  const r = solveTransmission({ rpm: 300, torque: 0.5, ratio: 5, stages: 1, module: 1, efficiency: 0.97 });
  console.log('transmissão 5:1:', r.stages.map((s) => `${s.z1}:${s.z2}`).join(' '), 'i=', r.iEff.toFixed(3), 'rpm=', r.rpmOut.toFixed(1), 'T=', r.torqueOut.toFixed(3));
  ok(Math.abs(r.iEff - 5) < 0.06 && Math.abs(r.rpmOut - 60) < 1 && Math.abs(r.torqueIdeal - 2.5) < 0.05 && r.torqueOut < r.torqueIdeal, 'redução 5:1');
  ok(r.pOut <= r.pIn + 1e-9, 'potência não cresce');
  ok(r.direction.startsWith('Oposto'), 'um estágio inverte');
  const mlt = solveTransmission({ rpm: 300, torque: 0.5, ratio: 5, stages: 1, module: 1, mode: 'multiply' });
  ok(Math.abs(mlt.rpmOut - 1500) < 20 && mlt.torqueOut < 0.1 && mlt.pOut <= mlt.pIn + 1e-9, 'multiplicadora: mais rápido, menos torque');
  const two = solveTransmission({ rpm: 1000, torque: 0.2, ratio: 20, stages: 2, module: 1 });
  ok(Math.abs(two.errPct) < 3 && two.stages.length === 2 && two.direction.startsWith('Igual'), '2 estágios 20:1: ' + two.iEff);
  const tight = solveTransmission({ rpm: 100, torque: 1, ratio: 10, stages: 1, module: 1, maxDiameter: 60 });
  ok(tight.warnings.length > 0, 'espaço insuficiente avisa');
  const belt = solveTransmission({ rpm: 600, torque: 0.3, ratio: 2, kind: 'belt', maxCenter: 60 });
  ok(belt.stages[0].belt && Math.abs(beltLength(belt.stages[0].d1, belt.stages[0].d2, belt.stages[0].center) - belt.stages[0].belt) < 0.01, 'correia fecha no comprimento');
  ok(Math.abs(centerForBelt(12.73, 25.46, 200) - 70.0) < 1, 'centro para correia 200');
  ok(contactRatio(1, 20, 40) > 1.5 && contactRatio(1, 20, 40) < 1.8, 'recobrimento típico');
  const worm = solveTransmission({ rpm: 1000, torque: 0.1, ratio: 30, kind: 'worm', module: 1, wormStarts: 1 });
  ok(worm.stages[0].z2 === 30 && Math.abs(worm.rpmOut - 33.33) < 0.1, 'sem-fim 30:1');
}
// Garrafa, tampa e relevo são sólidos exportáveis.
{
  const bottle = (p) => gen('bottle', p);
  const smooth = await ev(bottle({ part: 'body', closure: 'press', shape: 'oval' }));
  const textured = await ev(bottle({ part: 'body', closure: 'press', shape: 'oval', bodyTexture: 'diamond' }));
  ok(textured.solid && textured.volume > smooth.volume && textured.bbox[1][2] === 120, 'textura em relevo no corpo');
  const artwork = { shapes: [{ c: [[[-5, -5], [5, -5], [5, 5], [-5, 5]], [[-2, -2], [2, -2], [2, 2], [-2, 2]]], r: 'EvenOdd' }] };
  const decorated = await ev(bottle({ part: 'body', closure: 'press', shape: 'oval', bodyTexture: 'diamond', artwork }));
  ok(decorated.solid && decorated.volume > textured.volume && decorated.bbox[0][1] < textured.bbox[0][1], 'imagem conformada à face frontal texturizada');

  const cap = (p) => ev(bottle({ part: 'cap', closure: 'press', ...p }));
  const plain = await cap({ capTexture: 'smooth' });
  const diamond = await cap({});
  const raised = await cap({ center: 'raised', centerRelief: 1.5 });
  const recessed = await cap({ center: 'recessed', centerRelief: 1.5 });
  ok(diamond.volume > plain.volume && diamond.indices.length > plain.indices.length, 'tampa com pontas de diamante em relevo');
  ok(raised.volume > diamond.volume && raised.bbox[1][2] === 16.5, 'centro elevado na tampa');
  ok(recessed.solid && recessed.volume < diamond.volume && recessed.bbox[0][2] === 0, 'centro rebaixado com apoio no perímetro');

  const t = (z, rx = 0) => ({ position: [0, 0, z], rotation: [rx, 0, 0], scale: [1, 1, 1] });
  const body = { node: bottle({ part: 'body' }), t: t(0) };
  const probe = { node: gen('cylinder', { d: 8, h: 118 }), t: t(3.5) };
  const bore = await handlers.intersectVolume({ a: body, b: probe, settings: S });
  ok(bore.volume < 0.001, 'gargalo roscado aberto até a cavidade');
  const seated = { node: bottle({ part: 'cap', capTexture: 'smooth' }), t: t(123, 180) };
  const fit = await handlers.intersectVolume({ a: body, b: seated, settings: S });
  ok(fit.volume < 0.01, 'roscas da garrafa e tampa encaixam na posição final');
}

// Seletor de filamentos: braço simples apertado pelo came logo à frente do rolamento.
// As peças separadas não se tocam em nenhuma posição da volta (altura nominal e mais alta
// do came), só o canal escolhido aperta e as peças de impressão ficam na mesa.
{
  const base = defaultParams('mmu');
  const summary = mmuSummary(base);
  const L = summary.layout;
  ok(L.select.length === 4 && Math.abs(L.step - 72) < 1e-9, 'MMU: 4 canais + neutro a 72°');
  ok(summary.warnings.length === 0, 'MMU padrão sem avisos: ' + summary.warnings.join(' | '));
  const noNeutral = mmuLayout({ ...base, neutral: false });
  ok(Math.abs(noNeutral.step - 90) < 1e-9 && noNeutral.select[0] === 0, 'MMU sem neutro: 90° e T1 na origem');
  for (const camOffset of [0, base.camAdjust]) {
    const p = { ...base, camOffset };
    const piece = (role, k, theta) => placed(mmuAssemblyPart(w, p, S, role, k), mmuPlacement(p, role, k, theta, L));
    const FIXED = ['base', 'leftWall', 'bulkhead', 'rightWall', 'topBeam', 'drive', 'pivot', 'motorPlate', 'camBlock', 'switches', 'selMotor', 'feedMotor'];
    const fixed = Object.fromEntries(FIXED.map((r) => [r, piece(r, 0, 0)]));
    const fil = L.x.channel.map((_, k) => piece('filament', k, 0));
    const clash = [];
    for (let i = 0; i < FIXED.length; i++) for (let j = i + 1; j < FIXED.length; j++) {
      const v = fixed[FIXED[i]].intersect(fixed[FIXED[j]]).volume();
      if (v > 0.05) clash.push(`${FIXED[i]} × ${FIXED[j]} ${v.toFixed(2)}`);
    }
    ok(!clash.length, `MMU (came ${camOffset} mm): chassi parafusado sem sobreposição: ${clash.join(' | ')}`);
    for (let theta = 0; theta < 360; theta += 12) {
      const hit = [];
      const touch = (a, b, name) => { const v = a.intersect(b).volume(); if (v > 0.05) hit.push(`${name} ${v.toFixed(2)}`); };
      const cam = piece('camshaft', 0, theta), home = piece('homeDisc', 0, theta);
      for (const [name, m] of Object.entries(fixed)) { touch(cam, m, `cames × ${name}`); touch(home, m, `disco × ${name}`); }
      L.x.channel.forEach((_, k) => {
        const arm = piece('arm', k, theta), idler = piece('idler', k, theta);
        for (const [name, m] of Object.entries(fixed)) { touch(arm, m, `braço ${k} × ${name}`); touch(idler, m, `rolamento ${k} × ${name}`); }
        touch(arm, cam, `braço ${k} × cames`); touch(idler, cam, `rolamento ${k} × cames`); touch(idler, fil[k], `rolamento ${k} × filamento`);
        if (k) touch(arm, piece('arm', k - 1, theta), `braço ${k} × braço ${k - 1}`);
      });
      ok(!hit.length, `MMU (came ${camOffset} mm) em ${theta}° sem interferência: ${hit.join(' | ')}`);
    }
  }
  for (const camOffset of [-base.camAdjust, 0]) {
    for (const [c, theta] of L.select.entries()) {
      const state = mmuState({ ...base, camOffset }, theta, L);
      ok(state.every((s, k) => (k === c ? s.pressing && s.squeeze > 0.25 : !s.pressing && s.gap > 0.5)), `MMU T${c + 1} (came ${camOffset} mm): só esse canal aperta`);
    }
  }
  ok(mmuState(base, 0, L).every((s) => !s.pressing && s.gap > 1), 'MMU neutro: todos soltos');
  ok(!mmuState({ ...base, camOffset: base.camAdjust }, L.select[0], L)[0].pressing, 'MMU: subir o came no máximo solta o aperto');
  for (const part of ['base', 'leftWall', 'bulkhead', 'rightWall', 'topBeam', 'arm', 'camshaft', 'homeDisc', 'motorPlate', 'camBlock', 'splitter', 'plate']) {
    const r = await ev(gen('mmu', { part, pose: 'print' }));
    ok(r.solid && r.volume > 0 && Math.abs(r.bbox[0][2]) < 1e-6, `MMU ${part} sólido e na mesa`);
  }
  for (const part of ['leftWall', 'bulkhead', 'rightWall']) {
    const r = await ev(gen('mmu', { part, pose: 'print' }));
    const size = r.bbox[1].map((v, i) => v - r.bbox[0][i]);
    ok(size[2] < 11 && size[0] < 80 && size[1] < 80, `MMU ${part} deitada e pequena`);
  }
  const basePrint = await ev(gen('mmu', { part: 'base', pose: 'print' }));
  ok(basePrint.volume < 75000, 'MMU: base aliviada ' + basePrint.volume.toFixed(0));
  const six = await ev(gen('mmu', { part: 'base', channels: 6, pitch: 16 }));
  ok(six.solid && six.bbox[1][0] > 140, 'MMU com 6 canais');
  const ino = mmuFirmware(base);
  ok(ino.includes('const int CHANNELS = 4;') && ino.includes('72.00, 144.00, 216.00, 288.00') && ino.includes('#define DRIVER 2') && (ino.match(/{/g) || []).length === (ino.match(/}/g) || []).length, 'firmware do MMU com os ângulos do projeto');
}

// geradores
for (const [g, p2] of [['gt2Pulley', { teeth: 16, hubD: 0 }], ['gt2Belt', { loop: '200' }], ['worm', { starts: 2, hand: 'left' }], ['linearGuide', { part: 'carriage' }]]) {
  const r = await ev(gen(g, p2));
  ok(r.volume > 0, `${g} ${JSON.stringify(p2)}`);
}

// Perfis sincronizadores não podem regredir para dentes em blocos e os encaixes
// especiais precisam continuar gerando sólidos válidos.
for (const p2 of [
  { profile: 'gt3_3m', toothShape: 'round', teeth: 18, hubD: 16, shaftFit: 'doubleFlat', bore: 5, acrossFlats: 3 },
  { profile: 't2_5', toothShape: 'triangle', sizeMode: 'diameter', pitchDiameter: 24, hubD: 16, shaftFit: 'gearSocket', socketTeeth: 10, socketD: 8, socketDepth: 3 },
  { profile: 'gt2_2m', teeth: 20, hubD: 16, shaftFit: 'servo25', servoD: 5.9, servoScrew: 2, socketDepth: 3 },
]) {
  const r = await ev(gen('gt2Pulley', p2));
  ok(r.positions.length > 0 && r.volume > 0, `polia especial inválida: ${JSON.stringify(p2)}`);
}
for (const toothShape of ['round', 'triangle', 'trapezoid']) {
  const r = await ev(gen('gt2Belt', { profile: 'custom', pitch: 3, toothWidth: 1.6, toothDepth: 1, backT: 0.8, toothShape, z1: 18, z2: 36, loop: 'free', distanceMode: 'edges', edgeGap: 25 }));
  ok(r.meta.beltCenter > 25, `distância por bordas inválida (${toothShape})`);
}
for (const part of ['fixed', 'moving', 'link', 'set']) ok((await ev(gen('hiddenHinge', { part }))).volume > 0, `dobradiça invisível: ${part}`);
const springA = await ev(gen('flexureSpring', { layers: 5, bore: 0 }));
const springB = await ev(gen('flexureSpring', { layers: 9, bore: 2 }));
ok(springA.volume > 0 && springB.volume > springA.volume, 'mola flexível varia com lâminas e furo');
{
  const b = await ev(gen('gt2Belt', { z1: 20, z2: 20, loop: '200' }));
  ok(Math.abs(b.meta.beltCenter - (200 - Math.PI * 12.732) / 2) < 0.05, 'correia 1:1 em 200 mm');
ok(b.indices.length / 3 > 1000, 'correia GT2 possui dentes físicos na malha');
}

// simulação cinemática (dados sintéticos: bbox local + meta como o kernel devolve)
{
  const T = (position, rotation = [0, 0, 0]) => ({ position, rotation, scale: [1, 1, 1] });
  const gearObj = (id, z, m, pos, rot) => ({ id, name: id, visible: true, t: T(pos, rot), node: { type: 'gen', gen: 'gear', params: { teeth: z, module: m } } });
  const gearRes = (z, m, h = 8) => ({ positions: [0], bbox: [[-(m * z) / 2 - m, -(m * z) / 2 - m, 0], [(m * z) / 2 + m, (m * z) / 2 + m, h]], meta: {} });
  const motorObj = { id: 'mot', name: 'motor', visible: true, t: T([0, 0, 0]), node: { type: 'gen', gen: 'motor', params: {} } };
  const motorRes = { positions: [0], bbox: [[-21, -21, 0], [21, 21, 64]], meta: { component: { shaft: { origin: [0, 0, 40], axis: [0, 0, 1] } } } };
  let objects = [motorObj, gearObj('g1', 15, 1, [0, 0, 42]), gearObj('g2', 45, 1, [30, 0, 42])];
  let results = { mot: motorRes, g1: gearRes(15, 1), g2: gearRes(45, 1) };
  let mdl = buildModel({ objects, results, driverId: 'mot', rpm: 300, dir: 1 });
  const rpmOf = (id) => mdl.outputs.find((o) => o.id === id)?.rpm;
  console.log('sim motor→g1→g2:', mdl.links.join(' | '), mdl.warnings.join(' | '));
  ok(Math.abs(rpmOf('g1') - 300) < 1e-6 && Math.abs(rpmOf('g2') + 100) < 1e-6, 'engrenamento 15:45 a 300 rpm => -100 rpm');
  const pose = poseAt(mdl, 0.1).poses.get('g2');
  const p0 = new (await import('three')).Vector3(30 + 22.5, 0, 42).applyMatrix4(pose);
  ok(Math.abs(Math.hypot(p0.x - 30, p0.y) - 22.5) < 1e-6, 'g2 gira em torno do próprio eixo');
  // distância errada: avisa "quase engrenam"
  objects[2] = gearObj('g2', 45, 1, [31.5, 0, 42]);
  mdl = buildModel({ objects, results, driverId: 'mot', rpm: 300 });
  ok(!mdl.motion.has('g2') && mdl.warnings.some((x) => x.includes('quase engrenam')), 'distância errada não engrena');
  // correia: polias coplanares
  objects = [{ ...gearObj('p1', 20, 1, [0, 0, 0]), node: { type: 'gen', gen: 'gt2Pulley', params: { teeth: 20 } } }, { ...gearObj('p2', 40, 1, [60, 0, 0]), node: { type: 'gen', gen: 'gt2Pulley', params: { teeth: 40 } } }];
  results = { p1: gearRes(7, 1), p2: { positions: [0], bbox: [[-14, -14, 0], [14, 14, 8]], meta: {} } };
  results.p1.bbox = [[-7, -7, 0], [7, 7, 8]];
  // as caixas das polias não se tocam: a correia fica implícita só se as caixas se cruzam → aproxima com uma correia (caixa grande na p1)
  results.p1.bbox = [[-7, -7, 0], [60, 7, 8]];
  mdl = buildModel({ objects, results, driverId: 'p1', rpm: 100 });
  ok(Math.abs(mdl.outputs.find((o) => o.id === 'p2')?.rpm - 50) < 1e-6, 'correia 20:40 mesmo sentido');
  // sem-fim → coroa (eixos a 90°)
  objects = [{ id: 'w', name: 'w', visible: true, t: T([0, 0, -12.5]), node: { type: 'gen', gen: 'worm', params: { module: 1.5, starts: 1, diameter: 15, hand: 'right' } } },
    { id: 'c', name: 'c', visible: true, t: T([-4, 30, 0], [0, 90, 0]), node: { type: 'gen', gen: 'wormWheel', params: { module: 1.5, teeth: 30, wormD: 15 } } }];
  results = { w: { positions: [0], bbox: [[-9, -9, 0], [9, 9, 25]], meta: {} }, c: { positions: [0], bbox: [[-24, -24, 0], [24, 24, 8]], meta: {} } };
  mdl = buildModel({ objects, results, driverId: 'w', rpm: 300 });
  ok(Math.abs(Math.abs(mdl.outputs.find((o) => o.id === 'c')?.rpm ?? 0) - 10) < 1e-6, 'sem-fim 30:1 => 10 rpm: ' + mdl.warnings.join('|'));
  // pinhão → cremalheira com limite de curso
  objects = [gearObj('pin', 20, 1, [0, 0, 0]), { id: 'rk', name: 'rk', visible: true, t: T([0, -10 - 6.25, 0]), node: { type: 'gen', gen: 'rack', params: { module: 1, teeth: 20, base: 5 } } }];
  results = { pin: gearRes(20, 1), rk: { positions: [0], bbox: [[-31.4, 0, 0], [31.4, 7.25, 8]], meta: { pitchLineY: 6.25 } } };
  mdl = buildModel({ objects, results, driverId: 'pin', rpm: 60 });
  const lin = mdl.motion.get('rk');
  ok(lin?.kind === 'lin' && Math.abs(Math.abs(lin.v) - 2 * Math.PI * 10) < 1e-6 && Number.isFinite(mdl.tMax), 'cremalheira v = ω·r e com limite');
  ok(poseAt(mdl, mdl.tMax + 5).atLimit, 'para no fim do curso');
  // travamento: três engrenagens em triângulo
  objects = [gearObj('a', 20, 1, [0, 0, 0]), gearObj('b', 20, 1, [20, 0, 0]), gearObj('c3', 20, 1, [10, 17.3205, 0])];
  results = { a: gearRes(20, 1), b: gearRes(20, 1), c3: gearRes(20, 1) };
  mdl = buildModel({ objects, results, driverId: 'a', rpm: 60 });
  ok(mdl.warnings.some((x) => x.startsWith('Travamento')), 'trem em triângulo trava');
}

// colisão: par 18:90 com a fase do gerarPar não se toca; com meio dente de erro, colide
{
  const g = (z) => gen('gear', { teeth: z, module: 1, thickness: 6, hubD: 0 });
  const rot = 90 % 2 === 0 ? 180 / 90 : 0;
  const okPair = await handlers.intersectVolume({ a: { node: g(18), t: I() }, b: { node: g(90), t: { position: [54, 0, 0], rotation: [0, 0, rot], scale: [1, 1, 1] } }, settings: S });
  const badPair = await handlers.intersectVolume({ a: { node: g(18), t: I() }, b: { node: g(90), t: { position: [54, 0, 0], rotation: [0, 0, rot + 2], scale: [1, 1, 1] } }, settings: S });
  console.log('colisão par 18:90 fase certa / meio dente errado:', okPair.volume.toFixed(3), badPair.volume.toFixed(3));
  ok(okPair.volume < 0.05 && badPair.volume > 1, 'checagem de colisão distingue fase');
}

// engrenagem: backlash afina, furos de fixação, aviso de adelgaçamento
const g0 = await ev(gen('gear'));
const g1 = await ev(gen('gear', { backlash: 0.2 }));
const g2 = await ev(gen('gear', { holesN: 4, hubD: 0, bore: 5, module: 2, teeth: 30 }));
const g3 = await ev(gen('gear', { teeth: 10 }));
ok(g1.volume < g0.volume, 'backlash afina os dentes');
ok(g2.volume > 0 && !g2.warnings.some((x) => x.includes('fixação')), 'furos de fixação');
ok(g3.warnings.some((x) => x.includes('adelgaçamento')), 'aviso de adelgaçamento');

// Perfis desenhados: volume, validação e orientação das três vistas.
{
  const rectangle = profilePoints('rectangle', [[10, 10], [-10, -5]]);
  const r = await ev(gen('sketch', { points: JSON.stringify(rectangle), height: 4 }));
  ok(Math.abs(r.volume - 1200) < 1e-6, 'retângulo desenhado aceita cantos invertidos e extruda');
  const circle = await ev(gen('sketch', { points: JSON.stringify(profilePoints('circle', [[0, 0], [10, 0]])), height: 2 }));
  ok(Math.abs(circle.volume - 200 * Math.PI) < 2, 'círculo desenhado');
  for (const points of [[[0, 0], [1, 1], [2, 2]], [[0, 0], [10, 10], [0, 10], [10, 0]], [[0, 0], [10, 0], [10, 0], [0, 10]]]) {
    let rejected = false;
    try { validateProfile(points); } catch { rejected = true; }
    ok(rejected, 'perfil degenerado, repetido ou cruzado rejeitado');
  }
  for (const plane of Object.values(SKETCH_PLANES)) {
    const m = matrixOf({ position: plane.world([0, 0], 7), rotation: plane.rotation, scale: [1, 1, 1] });
    const p = new THREE.Vector3(3, 5, 0).applyMatrix4(m);
    ok(p.distanceTo(new THREE.Vector3(...plane.world([3, 5], 7))) < 1e-6, 'coordenadas do desenho ' + plane.label);
  }
}

// Articulações: bloqueiam graus proibidos, respeitam curso e simulam a partir da pose salva.
{
  const T = (position = [0, 0, 0], rotation = [0, 0, 0]) => ({ position, rotation, scale: [1, 1, 1] });
  for (const type of Object.keys(JOINT_TYPES).filter((t) => t !== 'fixed')) {
    const parent = { id: 'base', name: 'Base', visible: true, node: gen('cube'), t: T([20, 10, 5], [20, 0, 30]) };
    const child = { id: 'child', name: 'Móvel', visible: true, node: gen('cube'), t: T([20, 10, 5]) };
    child.mate = { ...makeMate(parent, child, type, {}), offsetMin: -2, offsetMax: 2, angleMin: -30, angleMax: 30, tiltXMin: -20, tiltXMax: 20, tiltYMin: -20, tiltYMax: 20 };
    const solved = solveMates(null, [parent, child], {});
    const moved = solved.map((o) => o.id === 'child' ? { ...o, t: T([200, -100, 300], [70, 60, 50]) } : o);
    const constrained = solveMates(solved, moved, {});
    const mate = constrained[1].mate;
    if (JOINT_TYPES[type].fields.includes('offset')) ok(Math.abs(mate.offset) <= 2, type + ' limita curso');
    if (JOINT_TYPES[type].fields.includes('angle')) ok(Math.abs(mate.angle) <= 30, type + ' limita giro');
    const key = JOINT_TYPES[type].fields[0];
    const results = { base: { positions: [0] }, child: { positions: [0] } };
    const model = buildModel({ objects: solved, results, driverId: 'child', rpm: 30, jointAxis: type === 'concentric' ? 'offset' : key });
    const initial = poseAt(model, 0).poses.get('child');
    ok(initial && initial.elements.every((v, i) => Math.abs(v - new THREE.Matrix4().elements[i]) < 1e-5), type + ' inicia na pose salva');
    const later = poseAt(model, 0.25).poses.get('child');
    ok(later && later.elements.some((v, i) => Math.abs(v - initial.elements[i]) > 1e-5), type + ' produz movimento');
    ok(parent.t.position[0] === 20, type + ' preserva base');
  }
  const base = { id: 'b', t: T() };
  const child = { id: 'c', t: T(), mate: { to: 'b', type: 'hinge', offset: 0, angle: 25 } };
  const moved = solveMates([base, child], [base, { ...child, t: T([5, 5, 8], [20, 30, 10]) }], {});
  ok(moved[1].t.position.every((v) => Math.abs(v) < 1e-6) && Math.abs(moved[1].t.rotation[0]) < 1e-6 && Math.abs(moved[1].t.rotation[1]) < 1e-6, 'dobradiça bloqueia translação e inclinações');
}

// Colisão: pares parados, cavidades, referências, peças fixadas, ferramentas e movimento.
{
  const cube = gen('cube', { x: 10, y: 10, z: 10 });
  const obj = (id, node, x = 0, extra = {}) => ({ id, name: id, node, visible: true, t: { position: [x, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] }, ...extra });
  const a = obj('A', cube), b = obj('B', cube, 5, { reference: true, mate: { type: 'fixed', to: 'A' } });
  const results = { A: await ev(cube), B: await ev(cube) };
  const scan = (objects, extra = {}) => scanCollisions({ objects, results, settings: S, intersect: handlers.intersectVolume, ...extra });
  const overlap = await scan([a, b]);
  ok(overlap.hits.length === 1 && Math.abs(overlap.hits[0].volume - 500) < 1e-5, 'detecta interferência parada em referências e peças fixas');
  ok(!(await scan([a, { ...b, tool: true }])).hits.length, 'ferramenta não conta como colisão');
  ok(!(await scan([a, { ...b, visible: false }])).hits.length, 'peça oculta não conta como colisão');
  ok(!(await scan([a, obj('B', cube, 10)])).hits.length, 'contato sem volume não conta como interferência');
  const tube = gen('tube', { od: 30, id: 20, h: 10 });
  const tubeResult = await ev(tube);
  const hollow = await scan([obj('A', tube), obj('B', cube)], { results: { A: tubeResult, B: results.B } });
  ok(!hollow.hits.length, 'caixas sobrepostas dentro de cavidade não são colisão');
  const partial = await scan([a, b], { results: { ...results, B: { ...results.B, solid: false } } });
  ok(partial.skipped.includes('B'), 'malha aberta fica explicitamente não verificada');
  const model = { motion: new Map([['B', { kind: 'lin', d: new THREE.Vector3(-1, 0, 0), v: 10, min: -100, max: 100 }]]), tMax: Infinity };
  const dynamic = await scan([a, obj('B', cube, 20)], { model, samples: 9, duration: 2 });
  ok(dynamic.hits.length === 1 && dynamic.hits[0].t > 1 && dynamic.hits[0].t <= 1.5, 'colisão durante translação preserva primeira amostra');
  ok(await scan([a, b], { cancelled: () => true }) === null, 'verificação obsoleta cancelada');
  let failed = false;
  try { await scan([a, b], { intersect: async () => { throw new Error('worker falhou'); } }); } catch { failed = true; }
  ok(failed, 'erro de interseção não é reportado como ausência de colisão');
}

// ---------- dobradiças: furos, reforço e eixo elevado ----------
{
  for (const [b, g, p] of [[buildHingePip, 'hingePip', { bossH: 3 }], [buildHingePin, 'hingePin', { bossH: 2, thickness: 4 }], [buildHingePip, 'hingePip', {}]]) {
    const r = b(w, { ...defaultParams(g), ...p }, S);
    const az = r.meta.engineering.rows[0][1];
    ok(az >= (p.thickness || 3) + (p.bossH || 0), `${g}: eixo sobe com o reforço`);
    const parts = r.m.decompose().filter((m) => m.volume() > 50);
    const cy = (m) => { const bb = m.boundingBox(); return (bb.min[1] + bb.max[1]) / 2; };
    const A = parts.filter((m) => cy(m) < 0), B = parts.filter((m) => cy(m) > 0 && cy(m) < 20);
    ok(A.length && B.length, `${g}: abas separadas (print-in-place)`);
    const closed = w.Manifold.union(B).translate([0, 0, -az]).rotate([180, 0, 0]).translate([0, 0, az]);
    ok(w.Manifold.union(A).intersect(closed).volume() < 1e-3, `${g} ${JSON.stringify(p)}: fechada sem colisão`);
  }
  const plainH = await ev(gen('hingePip', { holes: 0, corner: 'none' }));
  const cskH = await ev(gen('hingePip', { holes: 2, corner: 'none' }));
  ok(cskH.volume < plainH.volume - 5, 'dobradiça: furos escareados tiram material');
  const lh = await ev(gen('livingHinge', { holes: 1, holeType: 'heatset' }));
  ok(lh.volume > 0, 'dobradiça flexível com furos');
}

// ---------- rolamento em barril, vedações, polias e engrenagens cônicas/cruzadas ----------
{
  const { buildBearing } = await import('../src/kernel/mechanisms.js');
  const { buildGear, buildBevelGear, bevelPairPlacement, crossedPairPlacement } = await import('../src/kernel/gears.js');
  for (const p of [{}, { standard: '608' }, { boreMode: 'nut', nutSize: 'M3', od: 24, height: 8 }]) {
    const r = buildBearing(w, { ...defaultParams('bearing'), ...p }, S);
    const parts = r.m.decompose();
    ok(parts.length >= 5, `rolamento barril ${JSON.stringify(p)}: anéis e rolos soltos`);
    const vols = parts.map((m) => m.volume());
    const roller = parts[vols.indexOf(Math.min(...vols))];
    const rest = w.Manifold.union(parts.filter((m) => m !== roller));
    ok(rest.intersect(roller).volume() < 1e-4, `rolamento barril ${JSON.stringify(p)}: rolo livre`);
    ok(rest.intersect(roller.translate([0, 0, 1])).volume() > 0.01, `rolamento barril ${JSON.stringify(p)}: rolo preso na pista`);
  }
  const hexB = await ev(gen('bearing', { boreMode: 'nut', nutSize: 'M3' }));
  ok(hexB.meta.engineering.rows[1][1].includes('M3'), 'rolamento com centro sextavado p/ porca M3');
  const oring = await ev(gen('oRing', { id: 20, cs: 2 }));
  const torus = 2 * Math.PI ** 2 * 11 * 1;
  ok(Math.abs(oring.volume - torus) / torus < 0.04, `O-ring ≈ toro (${oring.volume.toFixed(1)} × ${torus.toFixed(1)})`);
  ok((await ev(gen('oRing', { part: 'groove' }))).meta.tool, 'canal do O-ring é ferramenta');
  for (const profile of ['round', 'v', 'flat']) ok((await ev(gen('bearingTire', { profile }))).volume > 0, `borracha de rolamento ${profile}`);
  for (const groove of ['v', 'round', 'flat']) ok((await ev(gen('pulley', { groove, boreMode: groove === 'flat' ? 'd' : 'round' }))).volume > 0, `polia lisa ${groove}`);
  const cap = await ev(gen('capstan', { flanges: false }));
  const Lg = 6 * 1.4 + 1.4, Rout = 10 + 0.2, rb = (5 + 0.2) / 2;
  const plainCap = Math.PI * (Rout ** 2 - rb ** 2) * Lg;
  ok(cap.volume < plainCap - 50, `tambor de cabo tem canal helicoidal (${cap.volume.toFixed(0)} < ${plainCap.toFixed(0)})`);

  // cônicas retas e espirais (≤ 20°) engrenam sem interferência; δ1 + δ2 = 90°
  for (const [z1, z2, sp] of [[15, 30, 0], [12, 36, 0], [16, 32, 15]]) {
    const p1 = { ...defaultParams('bevelGear'), teeth: z1, mateTeeth: z2, spiralAngle: sp, hand: 'right' };
    const r1 = buildBevelGear(w, p1, S);
    const r2 = buildBevelGear(w, { ...p1, teeth: z2, mateTeeth: z1, hand: 'left' }, S);
    ok(Math.abs(r1.meta.bevel.delta + r2.meta.bevel.delta - Math.PI / 2) < 1e-9, `cônica ${z1}:${z2}: δ1 + δ2 = 90°`);
    const pl = bevelPairPlacement(p1, r1.meta.bevel.apexZ, r2.meta.bevel.apexZ);
    const inter = r1.m.intersect(r2.m.rotate([0, 0, pl.phase]).rotate(pl.rotation).translate(pl.position)).volume();
    ok(inter < 0.05, `cônica ${z1}:${z2} espiral ${sp}°: engrena sem interferência (${inter.toFixed(3)} mm³)`);
  }
  // helicoidais cruzadas a 45° (as duas mãos)
  for (const [z1, z2, hx] of [[20, 20, 45], [15, 24, 45], [18, 30, -45]]) {
    const p1 = { ...defaultParams('gear'), style: 'crossed', helixAngle: hx, teeth: z1, boreType: 'none' };
    const pl = crossedPairPlacement(p1, z2);
    const g1 = buildGear(w, p1, S).m;
    const g2 = buildGear(w, { ...p1, teeth: z2, module: pl.module, helixAngle: pl.helixAngle }, S).m;
    const inter = g1.intersect(g2.rotate([0, 0, pl.phase]).translate([0, 0, -pl.h2 / 2]).rotate([90, 0, 0]).translate([pl.distance, 0, pl.h1 / 2])).volume();
    ok(inter < 0.05, `cruzada ${z1}:${z2} ${hx}°: engrena sem interferência (${inter.toFixed(3)} mm³)`);
  }

  // simulação: o par cônico e o cruzado giram juntos, com a relação de dentes
  const THREE = await import('three');
  const D = Math.PI / 180;
  const I0 = () => ({ position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] });
  const place = (local) => { const { tFromMatrix } = geom; return tFromMatrix(local); };
  const geom = await import('../src/geom.js');
  {
    const p1 = { ...defaultParams('bevelGear'), teeth: 15, mateTeeth: 30 };
    const p2 = { ...p1, teeth: 30, mateTeeth: 15, hand: 'left' };
    const r1 = await ev({ type: 'gen', gen: 'bevelGear', params: p1 }), r2 = await ev({ type: 'gen', gen: 'bevelGear', params: p2 });
    const pl = bevelPairPlacement(p1, r1.meta.bevel.apexZ, r2.meta.bevel.apexZ);
    const local = new THREE.Matrix4().makeTranslation(...pl.position).multiply(new THREE.Matrix4().makeRotationY(pl.rotation[1] * D)).multiply(new THREE.Matrix4().makeRotationZ(pl.phase * D));
    const objects = [{ id: 'b1', name: 'b1', visible: true, t: I0(), node: { type: 'gen', gen: 'bevelGear', params: p1 } }, { id: 'b2', name: 'b2', visible: true, t: place(local), node: { type: 'gen', gen: 'bevelGear', params: p2 } }];
    const mdl = buildModel({ objects, results: { b1: r1, b2: r2 }, driverId: 'b1', rpm: 60, dir: 1 });
    const rpm2 = mdl.outputs.find((o) => o.id === 'b2')?.rpm;
    console.log('sim cônicas:', mdl.links.join(' | '), mdl.warnings.join(' | '));
    ok(rpm2 != null && Math.abs(Math.abs(rpm2) - 30) < 1e-6, `simulação: cônicas 15:30 a 60 rpm → 30 rpm (${rpm2})`);
  }
  {
    const p1 = { ...defaultParams('gear'), style: 'crossed', helixAngle: 45, teeth: 15 };
    const pl = crossedPairPlacement(p1, 30);
    const p2 = { ...p1, teeth: 30, module: pl.module, helixAngle: pl.helixAngle };
    const r1 = await ev({ type: 'gen', gen: 'gear', params: p1 }), r2 = await ev({ type: 'gen', gen: 'gear', params: p2 });
    const local = new THREE.Matrix4().makeTranslation(pl.distance, 0, pl.h1 / 2).multiply(new THREE.Matrix4().makeRotationX(90 * D)).multiply(new THREE.Matrix4().makeTranslation(0, 0, -pl.h2 / 2)).multiply(new THREE.Matrix4().makeRotationZ(pl.phase * D));
    const objects = [{ id: 'c1', name: 'c1', visible: true, t: I0(), node: { type: 'gen', gen: 'gear', params: p1 } }, { id: 'c2', name: 'c2', visible: true, t: place(local), node: { type: 'gen', gen: 'gear', params: p2 } }];
    const mdl = buildModel({ objects, results: { c1: r1, c2: r2 }, driverId: 'c1', rpm: 60, dir: 1 });
    const rpm2 = mdl.outputs.find((o) => o.id === 'c2')?.rpm;
    console.log('sim cruzadas:', mdl.links.join(' | '), mdl.warnings.join(' | '));
    ok(rpm2 != null && Math.abs(Math.abs(rpm2) - 30) < 1e-6, `simulação: cruzadas 15:30 a 60 rpm → 30 rpm (${rpm2})`);
  }
}

// ---------- roda V (referência: V-slot Ø24 × 10,2 para 2 × 625, volume do STL de exemplo 2248,3 mm³) ----------
{
  const vw = await ev(gen('vWheel', {}));
  const [mn, mx] = vw.bbox;
  ok(Math.abs(mx[0] - mn[0] - 24) < 0.01 && Math.abs(mx[2] - mn[2] - 10.2) < 0.01, 'roda V padrão: Ø24 × 10,2');
  ok(Math.abs(vw.volume - 2250.4) / 2250.4 < 0.005, `roda V padrão igual ao exemplo (${vw.volume.toFixed(1)} mm³)`);
  ok(!vw.warnings.length, 'roda V padrão sem avisos');
  for (const p of [{ profile: 'v' }, { profile: 'round' }, { spacer: true, height: 11.2 }, { bearing: 'MR105', od: 15.23, land: 3 }, { bearings: 1, bearing: '608', od: 30, boreChamfer: 0.4 }]) {
    const r = await ev(gen('vWheel', p));
    ok(r.volume > 0 && r.solid !== false, `roda V ${JSON.stringify(p)}`);
  }
  const lip = await ev(gen('vWheel', { spacer: true, height: 11.2 }));
  ok(lip.volume > vw.volume, 'roda V: ressalto entre rolamentos adiciona material');
}

// ---------- fusos, perfil estrutural, escoras do L e eixo linear ----------
{
  // fusos de várias entradas e polegada
  const t8 = await ev(gen('thread', { size: 'T8_8', length: 16 }));
  ok(t8.meta.engineering.rows.some(([k, v]) => k === 'Avanço por volta' && v === 8), 'T8 de 4 entradas: avanço 8 mm');
  const unc = await ev(gen('nut', { size: 'UNC1_4' }));
  ok(unc.volume > 0 && Math.abs(unc.meta.engineering.rows.find(([k]) => k === 'Chave (s)')[1] - 11.1125) < 1e-6, 'porca 1/4"-20 UNC com chave 7/16"');
  const m8nut = await ev(gen('nut', { size: 'M8' }));
  ok(m8nut.meta.engineering.standard.startsWith('Métrica'), 'M8 continua pela tabela ISO');
  // perfil estrutural
  const p2020 = await ev(gen('extrusion', { length: 100 }));
  ok(p2020.solid && Math.abs(p2020.bbox[1][0] - p2020.bbox[0][0] - 20) < 1e-6, 'perfil 2020: 20 mm');
  for (const slot of ['vslot', 'tslot', 'dovetail', 'rect', 'none']) ok((await ev(gen('extrusion', { slot, size: '2040', length: 50 }))).solid, `perfil 2040 ${slot}`);
  const { extrusionSection } = await import('../src/kernel/extrusion.js');
  for (const size of ['1515', '2020', '2040', '4040', '3030']) for (const slot of ['vslot', 'tslot', 'dovetail', 'rect']) {
    const n = extrusionSection(w, { ...defaultParams('extrusion'), size, slot }, S).cs.extrude(1).decompose().length;
    ok(n === 1, `perfil ${size} ${slot}: seção inteira, cantos ligados ao núcleo (${n} parte(s))`);
  }
  const seg = await ev(gen('extrusion', { length: 300, segments: 3, layout: 'pieces' }));
  ok(seg.solid && Math.abs(seg.bbox[1][2] - (100 + 8)) < 0.05, 'perfil em 3 partes com pinos de 8 mm');
  const keys = await ev(gen('extrusion', { length: 200, segments: 2, joint: 'keys', layout: 'pieces' }));
  ok(keys.meta.engineering.rows.some(([k, v]) => k === 'Encaixe' && /Chavetas \(4\)/.test(v)), 'perfil: 4 chavetas por emenda');
  // escoras do L: recortadas no motor, inteiras com o pé para a frente
  const inner = await ev(gen('motorMount', { type: 'L', gussetMode: 'inner' }));
  const innerF = await ev(gen('motorMount', { type: 'L', gussetMode: 'inner', footSide: 'front', footL: 45 }));
  const kept = (r) => parseFloat(r.meta.engineering.rows.find(([k]) => k === 'Escoras que sobram fora do motor')[1]);
  ok(kept(inner) < 100 && kept(innerF) === 100, 'escoras internas recortadas onde tocariam o motor');
  const motorRef = await ev(gen('motor', {}));
  ok((await ev(gen('motorMount', { type: 'vertical' }))).volume > (await ev(gen('motorMount', { type: 'L' }))).volume, 'suporte vertical mantém os reforços laterais');

  // eixo linear montado: motor → acoplador → fuso → carro
  const h = 30, tt = 5;
  const T = (position, rotation = [0, 0, 0]) => ({ position, rotation, scale: [1, 1, 1] });
  const shared = { screw: 'T8_8', axisH: h, guide: 'rod2' };
  const parts = {
    end: [gen('axisEnd', { ...shared, end: 'motor' }), T([0, 0, 0])],
    mot: [gen('motor', {}), T([-tt - 40, 0, h], [0, 90, 0])],
    cpl: [gen('coupler', { screw: 'T8_8' }), T([6.5, 0, h], [0, 90, 0])],
    scr: [gen('thread', { kind: 'external', size: 'T8_8', length: 150, mode: 'visual', leadIn: false }), T([19, 0, h], [0, 90, 0])],
    car: [gen('axisCarriage', { ...shared, length: 40 }), T([55, 0, 0])],
  };
  const results = {}, objects = [];
  for (const [id, [node, t]] of Object.entries(parts)) {
    results[id] = await ev(node);
    objects.push({ id, name: id, visible: true, t, node, ...(id === 'car' ? { axisTravel: { min: 0, max: 100 } } : {}) });
  }
  ok(results.end.warnings.every((x) => !/bate no pé/.test(x)), 'ponta do motor: corpo livre do pé');
  const mdl = buildModel({ objects, results, driverId: 'mot', rpm: 60, dir: 1 });
  console.log('sim eixo linear:', mdl.links.join(' | '), mdl.warnings.join(' | '));
  const car = mdl.outputs.find((o) => o.id === 'car');
  ok(car && Math.abs(Math.abs(car.speed) - 8) < 1e-6, `eixo linear: 60 rpm × 8 mm/volta = 8 mm/s (${car?.speed})`);
  ok(Math.abs(mdl.tMax - 100 / 8) < 1e-6 || Math.abs(mdl.tMax) < 1e-6, `fim de curso em ${mdl.tMax} s`);
  // carro fundido com outra peça continua sendo carro
  const mergedNode = { type: 'boolean', op: 'subtract', children: [
    { type: 'xform', t: T([0, 0, 0]), child: { type: 'boolean', op: 'union', children: [{ type: 'xform', t: T([0, 0, 0]), child: parts.car[0] }, { type: 'xform', t: T([0, 0, 40]), child: gen('cube', { x: 40, y: 40, z: 10 }) }] } },
    { type: 'xform', t: T([0, 0, 0]), child: gen('axisClearance', shared) }] };
  results.mrg = await ev(mergedNode);
  ok(results.mrg.solid && results.mrg.volume > results.car.volume, 'peça transformada em carro');
  const objs2 = objects.filter((o) => o.id !== 'car').concat({ id: 'mrg', name: 'mrg', visible: true, t: T([55, 0, 0]), node: mergedNode, axisTravel: { min: 0, max: 100 } });
  const mdl2 = buildModel({ objects: objs2, results, driverId: 'mot', rpm: 60, dir: 1 });
  ok(Math.abs(Math.abs(mdl2.outputs.find((o) => o.id === 'mrg')?.speed || 0) - 8) < 1e-6, 'carro fundido anda com o fuso');
  void motorRef;
}

console.log(fail ? `\n${fail} FALHAS` : '\nTUDO OK');
process.exit(fail ? 1 : 0);
