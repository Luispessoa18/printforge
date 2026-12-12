import * as THREE from 'three';
import { call } from './kernel/client.js';
import { CATALOG, defaultParams, migrateParams } from './shared/catalog.js';
import { IDENTITY, meshStore, nextColor, uid, useStore } from './store.js';
import { childList, eulerOf, matrixOf, nodeAtPath, replaceAtPath, rotationFromQuaternion, tFromMatrix, worldBBox, settingsKey } from './geom.js';
import { parseSTL, writeSTL } from './io/stl.js';
import { read3MF, write3MF } from './io/threemf.js';
import { bevelGeometry, bevelPairPlacement, crossedPairPlacement, pairPlacement } from './kernel/gears.js';
import { MOTORS } from './shared/standards/motors.js';
import { LEADSCREWS, LM_BEARINGS } from './shared/standards/leadscrews.js';
import { extrusionDims } from './kernel/extrusion.js';
import { dependentsOf, makeMate } from './mech/assembly.js';
import { scanCollisions } from './mech/collisions.js';
import { profilePoints, validateProfile, SKETCH_PLANES } from './shared/sketch.js';
import { mountPcbZ } from './kernel/electronics.js';

const S = () => useStore.getState();

export function finishSketch() {
  const st = S(), d = st.ui.drawing;
  try {
    const points = validateProfile(profilePoints(d.tool, d.points));
    const plane = SKETCH_PLANES[d.plane];
    if (!plane) return;
    const sketch = newObject('Perfil desenhado', { type: 'gen', gen: 'sketch', params: { points: JSON.stringify(points), height: d.height } }, {
      autoplace: false, noDrop: true, t: { position: plane.world([0, 0], d.elevation), rotation: plane.rotation, scale: [1, 1, 1] },
    });
    const base = st.objects.find((o) => o.id === st.selection[st.selection.length - 1]);
    if (d.operation !== 'new' && base) {
      const op = d.operation === 'cut' ? 'subtract' : 'union';
      const obj = { id: uid(), name: `${d.operation === 'cut' ? 'Corte' : 'Extrusão'}: ${base.name}`, color: base.color, visible: true, t: IDENTITY(), node: {
        type: 'boolean', op, children: [
          { type: 'xform', t: base.t, child: base.node, name: base.name },
          { type: 'xform', t: sketch.t, child: sketch.node, name: 'Perfil extrudado' },
        ],
      } };
      st.setObjects((list) => [...list.filter((o) => o.id !== base.id), obj]);
      st.select(obj.id);
    } else {
      st.setObjects((list) => [...list, sketch]);
      st.select(sketch.id);
    }
    st.setUi({ drawing: { ...d, points: [], cursor: null, tool: null } });
  } catch (e) { st.toast(e.message, 'warn'); }
}

function newObject(name, node, extra = {}) {
  return { id: uid(), name, color: nextColor(), visible: true, t: IDENTITY(), node, autoplace: true, ...extra };
}

export function addGen(gen, params = {}, name) {
  const def = CATALOG[gen];
  const isTool = def.tool || (gen === 'oRing' && params.part === 'groove');
  const extra = isTool ? { color: '#e5484d', tool: true } : def.reference ? { color: '#8a9099', reference: true } : {};
  const obj = newObject(name || def.label, { type: 'gen', gen, params: { ...defaultParams(gen), ...params } }, extra);
  S().setObjects((o) => [...o, obj]);
  S().select(obj.id);
  return obj;
}

// Furação (ferramenta) ou placa de montagem alinhadas à face do motor (mesmo transform, sem reposicionar)
export function motorCutoutFor(id, kind = 'motorCutout', extra = {}) {
  const motor = S().objects.find((o) => o.id === id);
  if (!motor || motor.node.type !== 'gen' || motor.node.gen !== 'motor') return null;
  const { model, variant } = motor.node.params;
  const tool = kind === 'motorCutout';
  const name = tool ? `Furação ${motor.name}` : kind === 'motorMount' ? `Suporte ${motor.name}` : `Placa ${motor.name}`;
  const obj = newObject(name, { type: 'gen', gen: kind, params: { ...defaultParams(kind), ...extra, model, variant } },
    { ...(tool ? { color: '#e5484d', tool: true } : {}), autoplace: false, noDrop: true, t: { ...motor.t } });
  S().setObjects((o) => [...o, obj]);
  // o motor passa a acompanhar o suporte/placa (girar o suporte para a mesa leva o motor junto)
  if (!tool) {
    const st = S();
    const created = st.objects.find((o) => o.id === obj.id);
    st.setObjects((list) => list.map((o) => (o.id === motor.id && !o.mate ? { ...o, autoplace: false, mate: makeMate(created, o, 'fixed', st.results) } : o)), { commit: false });
  }
  S().select(obj.id);
  return obj;
}

// ---------- montagem ----------
// A primeira peça selecionada é a base; os tipos estão em shared/joints.js.
export function mateSelected(type, fa, fb) {
  const st = S();
  const [baseId, ...rest] = st.selection;
  const base = st.objects.find((o) => o.id === baseId);
  if (!base || !rest.length) return st.toast('Selecione a peça-base e depois a(s) peça(s) a vincular.', 'warn');
  // evita ciclos: a base não pode depender da peça
  const dependsOn = (id, target) => {
    for (let o = st.objects.find((x) => x.id === id), n = 0; o?.mate && n < 100; n++) {
      if (o.mate.to === target) return true;
      o = st.objects.find((x) => x.id === o.mate.to);
    }
    return false;
  };
  st.setObjects((list) => list.map((o) => {
    if (!rest.includes(o.id)) return o;
    if (dependsOn(base.id, o.id)) return o;
    return { ...o, autoplace: false, mate: makeMate(base, o, type, st.results, fa, fb) };
  }));
  st.toast(type === 'fixed' ? `${rest.length} peça(s) fixada(s) em ${base.name}.` : `Articulação criada com ${base.name}. Ajuste os limites no inspetor.`, 'info');
}

export function updateMate(id, patch) {
  S().setObjects((list) => list.map((o) => (o.id === id && o.mate ? { ...o, mate: { ...o.mate, ...patch } } : o)), { commit: true });
  S().resolveMates();
}

export function removeMate(id) {
  S().setObjects((list) => list.map((o) => {
    if (o.id !== id || !o.mate) return o;
    const { mate, ...rest } = o;
    return rest;
  }));
}

// solta tudo que depende de uma peça (desagrupar)
export function releaseDependents(id) {
  const ids = new Set(dependentsOf(S().objects, id).map((o) => o.id));
  S().setObjects((list) => list.map((o) => {
    if (!ids.has(o.id)) return o;
    const { mate, ...rest } = o;
    return rest;
  }));
}

// Base / caixa / tampa para um componente eletrônico, com a placa assentando nos espaçadores
export function partMountFor(id, type) {
  const part = S().objects.find((o) => o.id === id);
  if (!part || part.node.type !== 'gen' || part.node.gen !== 'eComponent') return;
  const key = part.node.params.part;
  const types = type === 'enclosure' ? ['enclosure', 'lid'] : [type];
  const objs = types.map((tp) => {
    const params = { ...defaultParams('partMount'), part: key, type: tp };
    // a montagem fica no lugar e a placa sobe para a face de cima dos espaçadores
    const z = mountPcbZ(params);
    const m = matrixOf(part.t).multiply(new THREE.Matrix4().makeTranslation(0, 0, -z));
    const t = { ...tFromMatrix(m), scale: [1, 1, 1] };
    const label = { base: 'Base', standoffs: 'Espaçadores', holder: 'Suporte', enclosure: 'Caixa', lid: 'Tampa', cutout: 'Recorte' }[tp];
    return newObject(`${label} ${part.name}`, { type: 'gen', gen: 'partMount', params }, { autoplace: false, noDrop: true, t, ...(tp === 'cutout' ? { tool: true, color: '#e5484d' } : {}) });
  });
  // a placa passa a acompanhar a montagem
  S().setObjects((o) => [...o, ...objs]);
  if (type !== 'cutout') {
    const st = S();
    const base = st.objects.find((o) => o.id === objs[0].id);
    const lifted = matrixOf(base.t).multiply(new THREE.Matrix4().makeTranslation(0, 0, mountPcbZ(base.node.params)));
    st.setObjects((list) => list.map((o) => (o.id === part.id ? { ...o, t: { ...tFromMatrix(lifted), scale: o.t.scale } } : o)), { commit: false });
    const st2 = S();
    const moved = st2.objects.find((o) => o.id === part.id);
    st2.setObjects((list) => list.map((o) => (o.id === part.id ? { ...o, autoplace: false, mate: makeMate(base, moved, 'fixed', st2.results) } : o)), { commit: false });
  }
  S().select(objs[0].id);
}

// ---------- transmissão ----------
// Cria o conjunto calculado (engrenagens, polias+correia ou sem-fim+coroa). Os eixos ficam em fila em +X;
// num eixo intermediário a coroa do estágio k e o pinhão do estágio k+1 ficam empilhados e fixos entre si.
// Se um motor estiver selecionado, o conjunto nasce na ponta do eixo dele e o primeiro pinhão fica concêntrico ao eixo.
export async function generateTrain(res, options = {}) {
  const { thickness = 6, bore = 5, gap = 1, profile = 'gt2_2m', inputFit = 'round', outputFit = 'round',
    inputBore = bore, outputBore = bore, acrossFlats = 3, socketTeeth = 10, socketD = 8, socketDepth = 3,
    shaftLength = 15, addMotor = false, motorModel = 'nema17', addMount = false, mountType = 'L', mountDirection = 0, assemblyAngle = 0 } = options;
  const st = S();
  const selected = st.objects.find((o) => o.id === options.sourceBeltId) || st.objects.find((o) => o.id === st.selection[st.selection.length - 1]);
  if (selected?.node.type === 'gen' && selected.node.gen === 'gt2Belt') return generatePulleysForBelt(selected, options);
  let motor = st.objects.find((o) => o.id === st.selection[st.selection.length - 1] && o.node.type === 'gen' && o.node.gen === 'motor');
  let shaft = motor && st.results[motor.id]?.meta?.component?.shaft;
  const accessories = [];
  if (!motor && addMotor) {
    const def = MOTORS[motorModel] || MOTORS.nema17;
    const variant = def.defaultVariant;
    let origin;
    if (def.kind === 'nema') origin = [0, 0, def.variants[variant].L];
    else if (def.kind === 'byj') origin = [0, def.shaftOffset, def.body.h + def.boss.h];
    else if (def.kind === 'servo') origin = [def.output.x, 0, def.body.h + def.top.h];
    else origin = [0, 0, def.body.L];
    const rz = (assemblyAngle + mountDirection) * Math.PI / 180;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), rz);
    const offset = new THREE.Vector3(...origin).applyQuaternion(q).multiplyScalar(-1);
    const mt = { position: offset.toArray(), rotation: [0, 0, assemblyAngle + mountDirection], scale: [1, 1, 1] };
    motor = newObject(def.label, { type: 'gen', gen: 'motor', params: { ...defaultParams('motor'), model: motorModel, variant } }, { color: '#8a9099', reference: true, autoplace: false, noDrop: true, t: mt });
    shaft = { origin, axis: [0, 0, 1], d: def.shaft.d || def.output?.d || inputBore, L: def.shaft.L || def.output?.L || 5 };
    accessories.push(motor);
    if (addMount) {
      const support = newObject(`Suporte ${def.label}`, { type: 'gen', gen: 'motorMount', params: { ...defaultParams('motorMount'), model: motorModel, variant, type: mountType } }, { autoplace: false, noDrop: true, t: mt });
      accessories.push(support);
      motor.fixTo = support.id;
    }
  }
  const B = motor && shaft
    ? matrixOf(motor.t).multiply(new THREE.Matrix4().makeTranslation(shaft.origin[0], shaft.origin[1], shaft.origin[2] + 2))
    : new THREE.Matrix4().makeRotationZ(assemblyAngle * Math.PI / 180);
  const place = (x, y, z, rz = 0, rx = 0) => {
    const m = B.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z)).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx * Math.PI / 180, 0, rz * Math.PI / 180)));
    return { ...tFromMatrix(m), scale: [1, 1, 1] };
  };
  const m = res.module;
  const objs = [];
  const gearFit = (fit, d) => ({ bore: d,
    boreType: ['solid', 'hexShaft', 'gearSocket', 'servo25'].includes(fit) ? 'none' : ['hex', 'd', 'doubleFlat'].includes(fit) ? fit : 'round',
    socketType: fit === 'gearSocket' ? 'gear' : fit === 'servo25' ? 'servo25' : 'none', socketTeeth, socketD, socketDepth, socketClearance: 0.15, servoD: d, servoScrew: 2 });
  const gearParams = (z, fit = 'round', d = bore) => ({ ...defaultParams('gear'), module: m, teeth: z, thickness, pressureAngle: res.pa || 20, hubD: 0, ...gearFit(fit, d) });
  const pulleyParams = (zz, fit, d) => ({ ...defaultParams('gt2Pulley'), profile, teeth: zz, bore: d, hubD: 0,
    shaftFit: fit === 'hex' || fit === 'hexShaft' || fit === 'solid' ? 'round' : fit, socketTeeth, socketD, socketDepth, acrossFlats });
  let x = 0, z = 0, prevStage = null;
  let lastOutput = null;
  res.stages.forEach((sg, k) => {
    const first = k === 0, last = k === res.stages.length - 1;
    if (sg.kind === 'spur') {
      const pin = newObject(`Pinhão ${k + 1} (${sg.z1}d)`, { type: 'gen', gen: 'gear', params: gearParams(sg.z1, first ? inputFit : 'round', first ? inputBore : bore) }, { autoplace: false, noDrop: true, t: place(x, 0, z) });
      const { rotation } = pairPlacement(m, sg.z1, sg.z2);
      const crown = newObject(`Coroa ${k + 1} (${sg.z2}d)`, { type: 'gen', gen: 'gear', params: gearParams(sg.z2, last ? outputFit : 'round', last ? outputBore : bore) }, { autoplace: false, noDrop: true, t: place(x + sg.center, 0, z, rotation) });
      if (prevStage) pin.fixTo = prevStage.id; // engrenagem composta: o pinhão gira junto com a coroa anterior
      objs.push(pin, crown);
      prevStage = crown;
      lastOutput = crown;
      x += sg.center;
      z += thickness + gap;
    } else if (sg.kind === 'belt') {
      const p1 = newObject(`Polia ${k + 1} (${sg.z1}d)`, { type: 'gen', gen: 'gt2Pulley', params: pulleyParams(sg.z1, first ? inputFit : 'round', first ? inputBore : bore) }, { autoplace: false, noDrop: true, t: place(x, 0, z) });
      const p2 = newObject(`Polia ${k + 1} (${sg.z2}d)`, { type: 'gen', gen: 'gt2Pulley', params: pulleyParams(sg.z2, last ? outputFit : 'round', last ? outputBore : bore) }, { autoplace: false, noDrop: true, t: place(x + sg.center, 0, z) });
      const belt = newObject(`Correia ${sg.belt} mm`, { type: 'gen', gen: 'gt2Belt', params: { ...defaultParams('gt2Belt'), profile, z1: sg.z1, z2: sg.z2, loop: String(sg.belt) } }, { autoplace: false, noDrop: true, t: place(x, 0, z + 1) });
      if (prevStage) p1.fixTo = prevStage.id;
      objs.push(p1, p2, belt);
      prevStage = p2;
      lastOutput = p2;
      x += sg.center;
      z += 10;
    } else {
      // sem-fim no eixo de entrada (Z); coroa com eixo em X, a meia altura do sem-fim
      const L = Math.max(20, 4 * Math.PI * m);
      const worm = newObject(`Sem-fim (${sg.z1} entrada${sg.z1 > 1 ? 's' : ''})`, { type: 'gen', gen: 'worm', params: { ...defaultParams('worm'), module: m, starts: sg.z1, diameter: sg.d1, length: L, bore } }, { autoplace: false, noDrop: true, t: place(0, 0, 0) });
      const mW = B.clone().multiply(new THREE.Matrix4().makeTranslation(-thickness / 2, sg.center, L / 2)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
      const wheel = newObject(`Coroa (${sg.z2}d)`, { type: 'gen', gen: 'wormWheel', params: { ...defaultParams('wormWheel'), module: m, teeth: sg.z2, starts: sg.z1, wormD: sg.d1, thickness, bore } }, { autoplace: false, noDrop: true, t: { ...tFromMatrix(mW), scale: [1, 1, 1] } });
      objs.push(worm, wheel);
      prevStage = wheel;
      lastOutput = wheel;
    }
  });
  if (outputFit === 'hexShaft' && lastOutput) {
    const shaftObj = newObject(`Eixo hexagonal ${outputBore} mm`, { type: 'gen', gen: 'prism', params: { sides: 6, d: (2 * outputBore) / Math.sqrt(3), h: shaftLength } }, { autoplace: false, noDrop: true,
      t: { ...lastOutput.t, position: matrixOf(lastOutput.t).multiply(new THREE.Matrix4().makeTranslation(0, 0, thickness)).elements.slice(12, 15) } });
    shaftObj.fixTo = lastOutput.id;
    objs.push(shaftObj);
  }
  if (motor && shaft) {
    const obstacles = st.objects.filter((o) => o.visible !== false && !o.tool && !st.results[o.id]?.meta?.tool);
    if (obstacles.some((o) => !st.results[o.id]?.solid || st.results[o.id]?.pending || st.results[o.id]?.error)) throw new Error('Aguarde a geometria e repare sólidos não verificáveis antes de gerar o conjunto no motor.');
    const generatedResults = { ...st.results };
    for (const o of objs) generatedResults[o.id] = await call('evaluate', { node: o.node, settings: st.settings });
    const ids = new Set(objs.map((o) => o.id));
    const axis = new THREE.Vector3(...shaft.axis).transformDirection(matrixOf(motor.t));
    const originals = objs.map((o) => [...o.t.position]);
    const limit = Math.max(0, (shaft.L - 4) * Math.abs(motor.t.scale[2]));
    let found = false;
    for (let shift = 0; shift <= limit + 1e-6; shift += 0.5) {
      for (let i = 0; i < objs.length; i++) objs[i].t = { ...objs[i].t, position: originals[i].map((v, k) => v + axis.getComponent(k) * shift) };
      const report = await scanCollisions({ objects: [...obstacles, ...objs], results: generatedResults, settings: st.settings,
        intersect: (payload) => call('intersectVolume', payload), pairFilter: (a, b) => ids.has(a.id) !== ids.has(b.id) });
      if (!report.hits.length) { found = true; break; }
    }
    if (S().objects !== st.objects || S().settings !== st.settings) throw new Error('A montagem mudou durante a geração. Gere o conjunto novamente.');
    if (!found) throw new Error('Sem espaço livre no eixo para este conjunto: ele atravessaria o motor ou o suporte. Ajuste o suporte, a espessura ou a montagem.');
  }
  st.setObjects((list) => [...list, ...accessories.map(({ fixTo, ...o }) => o), ...objs.map(({ fixTo, ...o }) => o)]);
  // vínculos depois de criadas (precisam das poses finais)
  const st2 = S();
  st2.setObjects((list) => list.map((o) => {
    const src = [...accessories, ...objs].find((x) => x.id === o.id);
    if (!src) return o;
    if (src.fixTo) return { ...o, mate: makeMate(list.find((x) => x.id === src.fixTo), o, 'fixed', st2.results) };
    if (motor && src === objs[0]) return { ...o, mate: makeMate(motor, o, 'concentric', st2.results, st2.results[motor.id]?.meta?.features?.[0], { name: 'Eixo da engrenagem', o: [0, 0, 0], d: [0, 0, 1] }) };
    return o;
  }), { commit: false });
  st2.select(objs[0].id);
  st2.toast(motor ? `Conjunto criado no eixo de ${motor.name}.` : 'Conjunto criado na origem. Selecione um motor antes para montá-lo no eixo.', 'info');
}

// Gera as duas polias exatamente nos centros dos arcos de uma correia existente.
// A correia é a fonte paramétrica e não é duplicada: perfil, dentes, largura,
// distância e orientação vêm dela.
export async function generatePulleysForBelt(belt, options = {}) {
  const st = S();
  const p = belt.node.params;
  const result = st.results[belt.id];
  if (!result?.positions || result.pending) throw new Error('Aguarde a correia terminar de calcular.');
  const center = Number(result.meta?.beltCenter);
  if (!(center > 0)) throw new Error('A correia não possui uma distância entre centros válida.');
  const inputFit = options.inputFit || 'round', outputFit = options.outputFit || 'round';
  const inputBore = Number(options.inputBore ?? options.bore ?? 5), outputBore = Number(options.outputBore ?? options.bore ?? 5);
  const common = {
    ...defaultParams('gt2Pulley'), profile: p.profile || 'gt2_2m', beltWidth: Number(p.beltWidth) || 6, hubD: 0,
    socketTeeth: options.socketTeeth || 10, socketD: options.socketD || 8, socketDepth: options.socketDepth || 3,
    acrossFlats: options.acrossFlats || 3,
  };
  const pulley = (name, teeth, fit, d, dx) => {
    const shaftFit = ['solid', 'hex', 'hexShaft'].includes(fit) ? 'round' : fit;
    const params = { ...common, teeth, bore: fit === 'solid' || fit === 'hexShaft' ? 0.01 : d, shaftFit };
    const local = new THREE.Matrix4().makeTranslation(dx, 0, 0);
    const t = { ...tFromMatrix(matrixOf(belt.t).multiply(local)), scale: [1, 1, 1] };
    return newObject(name, { type: 'gen', gen: 'gt2Pulley', params }, { autoplace: false, noDrop: true, t, transmissionGroup: belt.id });
  };
  const a = pulley(`Polia motora (${p.z1}d)`, Math.round(Number(p.z1)), inputFit, inputBore, 0);
  const b = pulley(`Polia movida (${p.z2}d)`, Math.round(Number(p.z2)), outputFit, outputBore, center);
  const objs = [a, b];
  const accessories = [];
  if (options.addMotor) {
    const model = options.motorModel || 'nema17';
    const def = MOTORS[model] || MOTORS.nema17;
    const variant = def.defaultVariant;
    let origin;
    if (def.kind === 'nema') origin = [0, 0, def.variants[variant].L];
    else if (def.kind === 'byj') origin = [0, def.shaftOffset, def.body.h + def.boss.h];
    else if (def.kind === 'servo') origin = [def.output.x, 0, def.body.h + def.top.h];
    else origin = [0, 0, def.body.L];
    const angle = Number(options.mountDirection) || 0;
    const shaftL = def.shaft?.L || def.output?.L || 5;
    const axialOffset = options.addMount ? Math.min(Math.max(0, Number(options.axialOffset) || 3), Math.max(0, shaftL - 1)) : 0;
    const motorMatrix = matrixOf(belt.t)
      .multiply(new THREE.Matrix4().makeTranslation(0, 0, -axialOffset))
      .multiply(new THREE.Matrix4().makeRotationZ(angle * Math.PI / 180))
      .multiply(new THREE.Matrix4().makeTranslation(-origin[0], -origin[1], -origin[2]));
    const mt = { ...tFromMatrix(motorMatrix), scale: [1, 1, 1] };
    const motor = newObject(def.label, { type: 'gen', gen: 'motor', params: { ...defaultParams('motor'), model, variant } },
      { color: '#8a9099', reference: true, autoplace: false, noDrop: true, t: mt, transmissionGroup: belt.id });
    accessories.push(motor);
    if (options.addMount) {
      const support = newObject(`Suporte ${def.label}`, { type: 'gen', gen: 'motorMount', params: { ...defaultParams('motorMount'), model, variant, type: options.mountType || 'L' } },
        { autoplace: false, noDrop: true, t: mt, transmissionGroup: belt.id });
      accessories.push(support);
      motor.fixTo = support.id;
    }
  }
  if (outputFit === 'hexShaft') {
    const length = Number(options.shaftLength) || 15;
    const shaft = newObject(`Eixo hexagonal ${outputBore} mm`, { type: 'gen', gen: 'prism', params: { sides: 6, d: (2 * outputBore) / Math.sqrt(3), h: length } },
      { autoplace: false, noDrop: true, t: { ...b.t, position: matrixOf(b.t).multiply(new THREE.Matrix4().makeTranslation(0, 0, Number(p.beltWidth) + 3)).elements.slice(12, 15) }, transmissionGroup: belt.id });
    shaft.fixTo = b.id;
    objs.push(shaft);
  }
  // Mantém a montagem inteira no espaço positivo. A correia já existente também
  // sobe, preservando os centros relativos e a posição do motor no eixo.
  const placed = [{ o: belt, r: result }, ...accessories.map((o) => ({ o })), ...objs.map((o) => ({ o }))];
  let minZ = Infinity;
  for (const item of placed) {
    const r = item.r || await call('evaluate', { node: item.o.node, settings: st.settings });
    if (!r?.positions) continue;
    minZ = Math.min(minZ, worldBBox(r.positions, item.o.t).min.z);
  }
  const dz = Number.isFinite(minZ) && minZ < 0 ? -minZ : 0;
  if (dz > 1e-6) {
    const lift = (o) => { o.t = { ...o.t, position: [o.t.position[0], o.t.position[1], +(o.t.position[2] + dz).toFixed(4)] }; };
    lift(belt);
    accessories.forEach(lift);
    objs.forEach(lift);
  }
  st.updateObject(belt.id, { transmissionGroup: belt.id }, { commit: false });
  st.setObjects((list) => [...list, ...accessories.map(({ fixTo, ...o }) => o), ...objs.map(({ fixTo, ...o }) => o)]);
  const st2 = S();
  st2.setObjects((list) => list.map((o) => {
    const src = [...accessories, ...objs].find((x) => x.id === o.id);
    if (!src?.fixTo) return o;
    return { ...o, mate: makeMate(list.find((x) => x.id === src.fixTo), o, 'fixed', st2.results) };
  }), { commit: false });
  useStore.setState({ selection: [a.id, b.id], childPath: null });
  st2.toast(`Polias alinhadas à correia: centros em 0 e ${center.toFixed(2)} mm.`, 'ok');
  return objs;
}

// Verifica todos os sólidos, inclusive suporte, motor e pares parados.
export async function checkCollisions(model = null, options = {}) {
  const st = S();
  return scanCollisions({ ...st, model, ...options, intersect: (payload) => call('intersectVolume', payload) });
}

let collisionRevision = 0;
let collisionTimer;
export function scheduleCollisions() {
  const revision = ++collisionRevision;
  clearTimeout(collisionTimer);
  useStore.setState({ collisions: { pending: true, hits: [], skipped: [], error: null } });
  collisionTimer = setTimeout(async () => {
    const st = S();
    if (st.objects.some((o) => !st.results[o.id] || st.results[o.id].pending || st.results[o.id].key !== settingsKeyForCollision(o, st.settings))) return;
    try {
      const report = await checkCollisions(null, { cancelled: () => revision !== collisionRevision });
      if (report && revision === collisionRevision) useStore.setState({ collisions: { ...report, pending: false, error: null } });
    } catch (e) {
      if (revision === collisionRevision) useStore.setState({ collisions: { pending: false, hits: [], skipped: [], error: e.message } });
    }
  }, 450);
}

function settingsKeyForCollision(o, settings) {
  return settingsKey(settings) + JSON.stringify(o.node);
}

// Pinhão já engrenado numa cremalheira (sobre a linha primitiva, no meio, com fase certa)
export function rackPinion(rackId, teeth = 20) {
  const st = S();
  const rack = st.objects.find((o) => o.id === rackId);
  if (!rack) return;
  const p = rack.node.params;
  const rp = (p.module * teeth) / 2;
  const pitchY = st.results[rack.id]?.meta?.pitchLineY ?? 1.25 * p.module + p.base;
  // dente da cremalheira no meio (nº ímpar) → vão do pinhão embaixo; senão dente embaixo
  const rot = p.teeth % 2 ? -90 + 180 / teeth : -90;
  const m = matrixOf(rack.t).multiply(new THREE.Matrix4().makeTranslation(0, pitchY + rp, 0)).multiply(new THREE.Matrix4().makeRotationZ((rot * Math.PI) / 180));
  const obj = newObject(`Pinhão (${teeth}d)`, { type: 'gen', gen: 'gear', params: { ...defaultParams('gear'), module: p.module, teeth, pressureAngle: p.pressureAngle, thickness: p.thickness } }, { autoplace: false, noDrop: true, t: { ...tFromMatrix(m), scale: [1, 1, 1] } });
  st.setObjects((o) => [...o, obj]);
  st.select(obj.id);
}

export function addObjects(objs, select = true) {
  S().setObjects((o) => [...o, ...objs]);
  if (select && objs.length) useStore.setState({ selection: objs.map((o) => o.id), childPath: null });
}

// ---------- posição ----------
export function bboxOf(obj) {
  const r = S().results[obj.id];
  if (!r?.positions) return null;
  return worldBBox(r.positions, obj.t);
}

export function dropToBed(id, { commit = true } = {}) {
  const obj = S().objects.find((o) => o.id === id);
  if (!obj || obj.mate) return; // peça vinculada segue a base
  const b = bboxOf(obj);
  if (!b) return;
  const dz = -b.min.z;
  if (Math.abs(dz) < 1e-4) return;
  S().updateObject(id, { t: { ...obj.t, position: [obj.t.position[0], obj.t.position[1], +(obj.t.position[2] + dz).toFixed(4)] } }, { commit });
}

// Alinha a seleção (ou todas as peças, se nada estiver selecionado) num eixo.
// ref: 'bed' (volume de impressão) | 'selection' (caixa da seleção) | 'first' (primeira peça selecionada, fica parada)
// side: 'min' | 'center' | 'max'  (X: esquerda/direita · Y: frente/trás · Z: base/topo)
export function alignObjects(axis, side, ref = 'bed') {
  const st = S();
  const ai = { x: 0, y: 1, z: 2 }[axis];
  const k = ['x', 'y', 'z'][ai];
  let objs = st.selection.length ? st.selection.map((id) => st.objects.find((o) => o.id === id)) : st.objects.filter((o) => o.visible);
  objs = objs.filter(Boolean).map((o) => ({ o, b: bboxOf(o) })).filter((x) => x.b);
  if (!objs.length) return st.toast('Nada para alinhar.', 'warn');
  let R;
  if (ref === 'bed') {
    const { bedX, bedY, bedZ } = st.settings;
    R = new THREE.Box3(new THREE.Vector3(-bedX / 2, -bedY / 2, 0), new THREE.Vector3(bedX / 2, bedY / 2, bedZ));
  } else if (ref === 'first') {
    R = objs[0].b;
    objs = objs.slice(1);
  } else {
    R = new THREE.Box3();
    for (const { b } of objs) R.union(b);
  }
  const target = (b) => {
    if (side === 'min') return R.min[k] - b.min[k];
    if (side === 'max') return R.max[k] - b.max[k];
    return (R.min[k] + R.max[k]) / 2 - (b.min[k] + b.max[k]) / 2;
  };
  const moves = new Map(objs.map(({ o, b }) => [o.id, target(b)]));
  st.setObjects((list) => list.map((o) => {
    const d = moves.get(o.id);
    if (!d) return o;
    const position = [...o.t.position];
    position[ai] = +(position[ai] + d).toFixed(4);
    return { ...o, t: { ...o.t, position } };
  }));
  if (axis === 'z' && side !== 'min' && st.ui.keepOnBed) st.toast('"Na mesa" está ligado: a peça volta para a mesa no próximo arrasto.', 'info');
}

// Distribui a seleção com espaços iguais entre as peças ao longo de um eixo
export function distributeObjects(axis) {
  const st = S();
  const ai = { x: 0, y: 1, z: 2 }[axis];
  const k = ['x', 'y', 'z'][ai];
  const objs = st.selection.map((id) => st.objects.find((o) => o.id === id)).filter(Boolean).map((o) => ({ o, b: bboxOf(o) })).filter((x) => x.b);
  if (objs.length < 3) return st.toast('Selecione pelo menos 3 peças para distribuir.', 'warn');
  objs.sort((a, b) => a.b.min[k] - b.b.min[k]);
  const lo = objs[0].b.min[k], hi = Math.max(...objs.map((x) => x.b.max[k]));
  const total = objs.reduce((s, x) => s + (x.b.max[k] - x.b.min[k]), 0);
  const gap = (hi - lo - total) / (objs.length - 1);
  let cur = lo;
  const moves = new Map();
  for (const { o, b } of objs) {
    moves.set(o.id, cur - b.min[k]);
    cur += b.max[k] - b.min[k] + gap;
  }
  st.setObjects((list) => list.map((o) => {
    const d = moves.get(o.id);
    if (!d) return o;
    const position = [...o.t.position];
    position[ai] = +(position[ai] + d).toFixed(4);
    return { ...o, t: { ...o.t, position } };
  }));
}

// Muda o tamanho da peça num eixo do mundo. anchor: 'min' (cresce para +), 'max' (cresce para −) ou 'center' (espelhado)
export function resizeObject(id, axis, size, anchor = 'min') {
  const st = S();
  const obj = st.objects.find((o) => o.id === id);
  const b = obj && bboxOf(obj);
  if (!b || !(size > 0)) return;
  const ai = { x: 0, y: 1, z: 2 }[axis];
  const k = ['x', 'y', 'z'][ai];
  const cur = b.max[k] - b.min[k];
  if (cur < 1e-6) return;
  const f = size / cur;
  // eixo local que mais aponta para o eixo do mundo pedido
  const q = new THREE.Quaternion().setFromEuler(eulerOf(obj.t.rotation));
  const w = new THREE.Vector3().setComponent(ai, 1);
  let li = 0, best = -1;
  for (let i = 0; i < 3; i++) {
    const d = Math.abs(new THREE.Vector3().setComponent(i, 1).applyQuaternion(q).dot(w));
    if (d > best) { best = d; li = i; }
  }
  const scale = [...obj.t.scale];
  scale[li] = +(scale[li] * f).toFixed(5);
  // ponto fixo no mundo: lado mínimo, máximo ou centro da caixa
  const fixed = new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
  if (anchor === 'min') fixed.setComponent(ai, b.min[k]);
  if (anchor === 'max') fixed.setComponent(ai, b.max[k]);
  const t2 = { ...obj.t, scale };
  const b2 = worldBBox(st.results[id].positions, t2);
  const now = anchor === 'min' ? b2.min[k] : anchor === 'max' ? b2.max[k] : (b2.min[k] + b2.max[k]) / 2;
  const position = [...obj.t.position];
  position[ai] = +(position[ai] + fixed.getComponent(ai) - now).toFixed(4);
  st.updateObject(id, { t: { ...t2, position } });
}

// encontra um lugar livre na mesa para uma peça recém-criada
export function autoPlace(id, tries = 0) {
  const st = S();
  const obj = st.objects.find((o) => o.id === id);
  if (!obj) return;
  const b = bboxOf(obj);
  if (!b) return;
  // espera as outras peças terem geometria (senão elas se sobrepõem ao chegar juntas)
  const waiting = st.objects.some((o) => o.id !== id && o.visible && !st.results[o.id]?.positions && !st.results[o.id]?.error);
  if (waiting && tries < 100) return void setTimeout(() => autoPlace(id, tries + 1), 120);
  const earlier = st.objects.filter((o) => o.id !== id && o.autoplace);
  if (earlier.length && st.objects.indexOf(obj) > st.objects.indexOf(earlier[0]) && tries < 100) return void setTimeout(() => autoPlace(id, tries + 1), 60);
  const others = st.objects.filter((o) => o.id !== id && o.visible).map(bboxOf).filter(Boolean);
  const w = b.max.x - b.min.x, d = b.max.y - b.min.y;
  const cx0 = (b.min.x + b.max.x) / 2 - obj.t.position[0], cy0 = (b.min.y + b.max.y) / 2 - obj.t.position[1];
  const gap = 4;
  const fits = (x, y) => others.every((o) => x + w / 2 + gap <= o.min.x || x - w / 2 - gap >= o.max.x || y + d / 2 + gap <= o.min.y || y - d / 2 - gap >= o.max.y);
  let best = [0, 0];
  if (!fits(0, 0)) {
    let found = false;
    for (let r = 5; r < 400 && !found; r += 5) {
      for (let a = 0; a < 360; a += 15) {
        const x = r * Math.cos((a * Math.PI) / 180), y = r * Math.sin((a * Math.PI) / 180);
        if (fits(x, y)) { best = [x, y]; found = true; break; }
      }
    }
  }
  const pos = [+(best[0] - cx0).toFixed(3), +(best[1] - cy0).toFixed(3), +(obj.t.position[2] - b.min.z).toFixed(4)];
  S().updateObject(id, { t: { ...obj.t, position: pos }, autoplace: false }, { commit: false });
}

export function arrangeAll() {
  const st = S();
  const { bedX, bedY } = st.settings;
  const items = st.objects.filter((o) => o.visible && !o.tool && !o.reference).map((o) => ({ o, b: bboxOf(o) })).filter((x) => x.b);
  items.sort((a, b) => (b.b.max.y - b.b.min.y) - (a.b.max.y - a.b.min.y));
  const gap = 5;
  let x = -bedX / 2 + gap, y = -bedY / 2 + gap, rowH = 0;
  const moves = new Map();
  for (const { o, b } of items) {
    const w = b.max.x - b.min.x, d = b.max.y - b.min.y;
    if (x + w > bedX / 2 - gap && x > -bedX / 2 + gap) { x = -bedX / 2 + gap; y += rowH + gap; rowH = 0; }
    moves.set(o.id, [o.t.position[0] + (x - b.min.x), o.t.position[1] + (y - b.min.y), o.t.position[2] - b.min.z]);
    x += w + gap;
    rowH = Math.max(rowH, d);
  }
  // centraliza o conjunto
  let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
  for (const { o, b } of items) {
    const p = moves.get(o.id);
    const dx = p[0] - o.t.position[0], dy = p[1] - o.t.position[1];
    mnx = Math.min(mnx, b.min.x + dx); mxx = Math.max(mxx, b.max.x + dx);
    mny = Math.min(mny, b.min.y + dy); mxy = Math.max(mxy, b.max.y + dy);
  }
  const ox = -(mnx + mxx) / 2, oy = -(mny + mxy) / 2;
  st.setObjects((objs) => objs.map((o) => (moves.has(o.id) ? { ...o, t: { ...o.t, position: moves.get(o.id).map((v, i) => +(v + (i === 0 ? ox : i === 1 ? oy : 0)).toFixed(3)) } } : o)));
  if (y + rowH > bedY / 2) st.toast('Nem tudo coube na mesa: confira as peças fora da área.', 'warn');
}

// ---------- edição ----------
export function removeSelected() {
  const sel = new Set(S().selection);
  if (!sel.size) return;
  S().setObjects((o) => o.filter((x) => !sel.has(x.id)));
  S().select(null);
}

export function duplicateSelected() {
  const sel = S().selection;
  const objs = S().objects.filter((o) => sel.includes(o.id));
  const copies = objs.map((o) => ({ ...structuredClone(o), id: uid(), name: o.name + ' (cópia)', autoplace: true }));
  addObjects(copies);
}

export function mirror(id, axis) {
  const obj = S().objects.find((o) => o.id === id);
  if (!obj) return;
  const s = [...obj.t.scale];
  s[axis] = -s[axis];
  S().updateObject(id, { t: { ...obj.t, scale: s } });
}

export function booleanOp(op) {
  const st = S();
  const sel = st.selection;
  if (sel.length < 2) return st.toast('Selecione 2 ou mais peças (Shift+clique). A primeira é a base.', 'warn');
  const objs = sel.map((id) => st.objects.find((o) => o.id === id)).filter(Boolean);
  const names = { union: 'União', subtract: 'Subtração', intersect: 'Interseção' };
  const node = { type: 'boolean', op, children: objs.map((o) => ({ type: 'xform', t: o.t, child: o.node, name: o.name })) };
  const obj = { id: uid(), name: `${names[op]}: ${objs[0].name}`, color: objs[0].color, visible: true, t: IDENTITY(), node };
  st.setObjects((list) => [...list.filter((o) => !sel.includes(o.id)), obj]);
  st.select(obj.id);
}

// Fura todas as peças selecionadas com o envelope do único parafuso selecionado,
// preservando o parafuso como objeto independente na montagem.
export function subtractBoltKeep() {
  const st = S();
  const selected = st.selection.map((id) => st.objects.find((o) => o.id === id)).filter(Boolean);
  const bolts = selected.filter((o) => o.node.type === 'gen' && o.node.gen === 'bolt');
  const targets = selected.filter((o) => !bolts.includes(o));
  if (bolts.length !== 1 || !targets.length) return st.toast('Selecione uma ou mais peças e exatamente um parafuso.', 'warn');
  const bolt = bolts[0];
  const p = bolt.node.params;
  const cutter = {
    type: 'gen', gen: 'boltHole', params: {
      ...defaultParams('boltHole'),
      size: p.size, diameter: p.diameter, pitchType: p.pitchType, pitch: p.pitch, profile: p.profile,
      length: p.length, shank: p.shank, head: p.head, standardDims: p.standardDims,
      hand: p.hand, tolerance: p.tolerance, tolOffset: p.tolOffset, mode: p.mode, leadIn: p.leadIn,
      margin: p.holeMargin ?? 0.05, includeHead: !!p.holeHead,
    },
  };
  const replacements = targets.map((base) => ({
    id: uid(), name: `Furado: ${base.name}`, color: base.color, visible: base.visible !== false, t: IDENTITY(),
    node: { type: 'boolean', op: 'subtract', children: [
      { type: 'xform', t: base.t, child: base.node, name: base.name },
      { type: 'xform', t: bolt.t, child: structuredClone(cutter), name: `Furo de ${bolt.name}` },
    ] },
  }));
  const targetIds = new Set(targets.map((o) => o.id));
  st.setObjects((list) => [...list.filter((o) => !targetIds.has(o.id)), ...replacements]);
  useStore.setState({ selection: [...replacements.map((o) => o.id), bolt.id], childPath: null });
  st.toast(`${targets.length} peça(s) furada(s); ${bolt.name} foi mantido.`, 'ok');
}

// O último objeto selecionado funciona como molde; os anteriores são recortados.
// A folga usa uma expansão editável do envelope e o molde original permanece na cena.
export function subtractKeep(clearance = 0.05) {
  const st = S();
  const selected = st.selection.map((id) => st.objects.find((o) => o.id === id)).filter(Boolean);
  if (selected.length < 2) return st.toast('Selecione as peças a cortar e, por último, o objeto que servirá de molde.', 'warn');
  const source = selected[selected.length - 1];
  const targets = selected.slice(0, -1);
  const cutter = { type: 'clearance', margin: Math.max(0, Number(clearance) || 0), child: { type: 'xform', t: source.t, child: source.node } };
  const replacements = targets.map((base) => ({
    id: uid(), name: `Com vão: ${base.name}`, color: base.color, visible: base.visible !== false, t: IDENTITY(),
    node: { type: 'boolean', op: 'subtract', children: [
      { type: 'xform', t: base.t, child: base.node, name: base.name },
      { type: 'xform', t: IDENTITY(), child: structuredClone(cutter), name: `Vão de ${source.name}` },
    ] },
  }));
  const ids = new Set(targets.map((o) => o.id));
  st.setObjects((list) => [...list.filter((o) => !ids.has(o.id)), ...replacements]);
  useStore.setState({ selection: [...replacements.map((o) => o.id), source.id], childPath: null });
  st.toast(`${targets.length} peça(s) recortada(s) com vão de ${Math.max(0, Number(clearance) || 0)} mm; molde mantido.`, 'ok');
}

export function pushPullFace(objId, axis, side, amount) {
  const st = S();
  const obj = st.objects.find((o) => o.id === objId);
  const b = obj && bboxOf(obj);
  const k = ['x', 'y', 'z'][axis];
  if (!b || !k || !Number.isFinite(amount)) return;
  const size = b.max[k] - b.min[k];
  if (size + amount <= 0.01) return st.toast('O deslocamento eliminaria a peça.', 'warn');
  resizeObject(objId, k, size + amount, side === 'max' ? 'min' : 'max');
  st.setUi({ faceEdit: null });
}

export function ungroup(id) {
  const st = S();
  const obj = st.objects.find((o) => o.id === id);
  if (!obj || obj.node.type !== 'boolean') return;
  const M = matrixOf(obj.t);
  const kids = obj.node.children.map((c, i) => {
    const t = c.type === 'xform' ? c.t : IDENTITY();
    const wt = tFromMatrix(M.clone().multiply(matrixOf(t)));
    return { id: uid(), name: c.name || `${obj.name} · ${i + 1}`, color: i === 0 ? obj.color : nextColor(), visible: true, t: wt, node: c.type === 'xform' ? c.child : c };
  });
  st.setObjects((list) => [...list.filter((o) => o.id !== id), ...kids]);
  useStore.setState({ selection: kids.map((k) => k.id), childPath: null });
}

export function updateParams(objId, path, patch) {
  S().updateObject(objId, (o) => ({
    node: replaceAtPath(o.node, path, (n) => {
      const params = { ...n.params, ...patch };
      // trocar o modelo do motor volta a variante para a padrão do novo modelo
      if (['motor', 'motorCutout', 'motorPlate', 'motorMount'].includes(n.gen) && patch.model && patch.model !== n.params.model) params.variant = MOTORS[patch.model]?.defaultVariant;
      if (n.gen === 'motorMount' && patch.model2 && patch.model2 !== n.params.model2) params.variant2 = MOTORS[patch.model2]?.defaultVariant;
      return { ...n, params };
    }),
  }));
}

// ---------- orientação ----------
export function applyUp(id, u, { commit = true } = {}) {
  const obj = S().objects.find((o) => o.id === id);
  if (!obj) return;
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...u).normalize(), new THREE.Vector3(0, 0, 1));
  const cur = new THREE.Quaternion().setFromEuler(eulerOf(obj.t.rotation));
  const next = q.multiply(cur);
  S().updateObject(id, { t: { ...obj.t, rotation: rotationFromQuaternion(next) } }, { commit });
  // a malha do resultado não muda com a rotação: dá para assentar já
  setTimeout(() => dropToBed(id, { commit: false }), 0);
}

// ---------- engrenagens ----------
// coloca uma segunda peça usando uma transformação local (matriz) relativa à primeira
function placeRelative(obj, local) {
  return tFromMatrix(matrixOf(obj.t).multiply(local));
}

export function gearPair(id, teeth2) {
  const st = S();
  const obj = st.objects.find((o) => o.id === id);
  if (!obj || obj.node.type !== 'gen' || obj.node.gen !== 'gear') return;
  const p = obj.node.params;
  if (p.style === 'crossed') {
    // helicoidal cruzada: eixos a 90°, mesma mão, hélices complementares (45° + 45°)
    const pl = crossedPairPlacement(p, teeth2);
    const D = Math.PI / 180;
    const local = new THREE.Matrix4().makeTranslation(pl.distance, 0, pl.h1 / 2)
      .multiply(new THREE.Matrix4().makeRotationX(90 * D))
      .multiply(new THREE.Matrix4().makeTranslation(0, 0, -pl.h2 / 2))
      .multiply(new THREE.Matrix4().makeRotationZ(pl.phase * D));
    const node = { type: 'gen', gen: 'gear', params: { ...p, teeth: teeth2, module: +pl.module.toFixed(4), helixAngle: pl.helixAngle } };
    const g2 = { id: uid(), name: `Engrenagem cruzada ${teeth2}d (par)`, color: nextColor(), visible: true, noDrop: true, t: placeRelative(obj, local), node };
    st.setObjects((list) => [...list, g2]);
    st.toast(`Par cruzado: eixos a 90°, centros a ${pl.distance.toFixed(2)} mm, relação ${(teeth2 / p.teeth).toFixed(3)}:1.${Math.abs(Math.abs(p.helixAngle) - 45) > 0.5 ? ' Use 45° para o melhor engrenamento.' : ''}`, 'ok');
    return;
  }
  const { distance, rotation } = pairPlacement(p.module, p.teeth, teeth2);
  const rz = obj.t.rotation[2];
  const a = (rz * Math.PI) / 180;
  const pos = [obj.t.position[0] + distance * Math.cos(a), obj.t.position[1] + distance * Math.sin(a), obj.t.position[2]];
  const node = { type: 'gen', gen: 'gear', params: { ...p, teeth: teeth2, helixAngle: -p.helixAngle } };
  const g2 = { id: uid(), name: `Engrenagem ${teeth2}d (par)`, color: nextColor(), visible: true, t: { ...obj.t, position: pos, rotation: [obj.t.rotation[0], obj.t.rotation[1], +(rz + rotation).toFixed(4)] }, node };
  st.setObjects((list) => [...list, g2]);
  st.toast(`Par criado: distância entre centros ${distance.toFixed(2)} mm, relação ${(teeth2 / p.teeth).toFixed(3)}:1.`, 'ok');
}

// Par cônico: a segunda usa os dentes da primeira como par, espiral de mão oposta e o mesmo ápice
const bevelApex = (p) => {
  const { delta, R } = bevelGeometry(Number(p.module), Math.round(p.teeth), Math.round(p.mateTeeth), Number(p.shaftAngle) || 90);
  return (Number(p.hubD) > 0 ? Number(p.hubH) || 0 : 0) + (Number(p.backT) || 0) + R * Math.cos(delta);
};
export function bevelPair(id) {
  const st = S();
  const obj = st.objects.find((o) => o.id === id);
  if (!obj || obj.node.type !== 'gen' || obj.node.gen !== 'bevelGear') return;
  const p = obj.node.params;
  const p2 = { ...p, teeth: p.mateTeeth, mateTeeth: p.teeth, hand: p.hand === 'left' ? 'right' : 'left' };
  const pl = bevelPairPlacement(p, bevelApex(p), bevelApex(p2));
  const D = Math.PI / 180;
  const local = new THREE.Matrix4().makeTranslation(...pl.position)
    .multiply(new THREE.Matrix4().makeRotationY(pl.rotation[1] * D))
    .multiply(new THREE.Matrix4().makeRotationZ(pl.phase * D));
  const g2 = { id: uid(), name: `Cônica ${p2.teeth}d (par)`, color: nextColor(), visible: true, noDrop: true, t: placeRelative(obj, local), node: { type: 'gen', gen: 'bevelGear', params: p2 } };
  st.setObjects((list) => [...list, g2]);
  st.toast(`Par cônico ${p.teeth}:${p2.teeth} criado com eixos a ${Number(p.shaftAngle) || 90}° e ápice comum.`, 'ok');
}

// ---------- furos em gota ----------
export function teardropCandidates(obj) {
  const out = [];
  const M0 = matrixOf(obj.t);
  const walk = (node, M, path, subtracted) => {
    if (node.type === 'gen' && node.gen === 'cylinder' && subtracted) {
      const axis = new THREE.Vector3(0, 0, 1).transformDirection(M);
      if (Math.abs(axis.z) < 0.3) {
        // direção "para cima" no espaço local do cilindro
        const inv = new THREE.Matrix3().setFromMatrix4(M).invert();
        const upLocal = new THREE.Vector3(0, 0, 1).applyMatrix3(inv);
        const ang = (Math.atan2(upLocal.y, upLocal.x) * 180) / Math.PI;
        out.push({ path, d: node.params.d, done: !!node.params.teardrop, angle: +ang.toFixed(2), tilt: +((Math.asin(Math.min(1, Math.abs(axis.z))) * 180) / Math.PI).toFixed(1) });
      }
      return;
    }
    const kids = childList(node);
    kids.forEach((c, i) => {
      const sub = subtracted || (node.type === 'boolean' && node.op === 'subtract' && i > 0);
      if (c.type === 'xform') walk(c.child, M.clone().multiply(matrixOf(c.t)), [...path, i], sub);
      else walk(c, M, [...path, i], sub);
    });
  };
  walk(obj.node, M0, [], false);
  return out;
}

export function convertTeardrops(id, cands) {
  S().updateObject(id, (o) => {
    let node = o.node;
    for (const c of cands) node = replaceAtPath(node, c.path, (n) => ({ ...n, params: { ...n.params, teardrop: true, tdAngle: c.angle } }));
    return { node };
  });
}

// ---------- chanfro 45° ----------
export function applyChamfer(id, size) {
  const st = S();
  const obj = st.objects.find((o) => o.id === id);
  if (!obj) return;
  const node = { type: 'chamfer45', child: { type: 'xform', t: obj.t, child: obj.node }, size, dz: Math.max(0.2, st.settings.layerHeight * 2) };
  st.updateObject(id, { node, t: IDENTITY(), name: obj.name + ' (chanfrado)' });
}

// ---------- corte ----------
export async function cutObject(id, { axis, offset, pins = true, pinD = 4, pinDepth = 5, layFlat = true, ups = null }) {
  const st = S();
  const obj = st.objects.find((o) => o.id === id);
  if (!obj) return;
  const child = { type: 'xform', t: obj.t, child: obj.node };
  let points = [];
  if (pins) {
    try {
      points = (await call('cutPins', { node: child, axis, offset, pinD, settings: st.settings })).points;
    } catch (e) {
      st.toast('Pinos: ' + e.message, 'warn');
    }
  }
  const pinList = points.map((p) => ({ p, d: pinD, depth: pinDepth }));
  const mk = (keep, label) => ({
    id: uid(), name: `${obj.name} (${label})`, color: obj.color, visible: true, t: IDENTITY(),
    node: { type: 'cut', child, axis, offset, keep, pins: pinList },
  });
  const A = mk('above', 'parte 1');
  const B = mk('below', 'parte 2');
  const pinObjs = points.map((_, i) => ({
    id: uid(), name: `Pino ${i + 1} Ø${pinD}`, color: '#a0a7b4', visible: true, t: IDENTITY(), autoplace: true,
    node: { type: 'pin', d: pinD, depth: pinDepth },
  }));
  st.setObjects((list) => [...list.filter((o) => o.id !== id), A, B, ...pinObjs]);
  useStore.setState({ selection: [A.id, B.id], childPath: null });
  // deitar cada metade pela face de corte
  const n = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1];
  const upA = ups?.[0] || (layFlat ? n : [0, 0, 1]);
  const upB = ups?.[1] || (layFlat ? n.map((v) => -v) : [0, 0, 1]);
  await waitResults([A.id, B.id]);
  applyUp(A.id, upA, { commit: false });
  applyUp(B.id, upB, { commit: false });
  setTimeout(() => {
    for (const p of pinObjs) autoPlace(p.id);
    arrangeSome([A.id, B.id, ...pinObjs.map((p) => p.id)]);
  }, 50);
  st.toast(`Peça cortada em 2 partes${points.length ? ` com ${points.length} pino(s) de encaixe` : ''}.`, 'ok');
}

function arrangeSome(ids) {
  // coloca as peças em linha, lado a lado
  const st = S();
  let x = null;
  const moves = new Map();
  for (const id of ids) {
    const o = st.objects.find((q) => q.id === id);
    const b = o && bboxOf(o);
    if (!b) continue;
    if (x === null) x = b.min.x;
    moves.set(id, [o.t.position[0] + (x - b.min.x), o.t.position[1] - (b.min.y + b.max.y) / 2, o.t.position[2] - b.min.z]);
    x += b.max.x - b.min.x + 6;
  }
  st.setObjects((list) => list.map((o) => (moves.has(o.id) ? { ...o, t: { ...o.t, position: moves.get(o.id).map((v) => +v.toFixed(3)) } } : o)), { commit: false });
}

export function waitResults(ids, timeout = 60000) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const check = () => {
      const st = S();
      const ready = ids.every((id) => {
        const r = st.results[id];
        const o = st.objects.find((q) => q.id === id);
        return r && !r.pending && r.positions && o;
      });
      if (ready || Date.now() - t0 > timeout) return resolve(ready);
      setTimeout(check, 80);
    };
    check();
  });
}

// ---------- importação ----------
export async function importFile(file) {
  const name = file.name.replace(/\.[^.]+$/, '');
  const ext = file.name.split('.').pop().toLowerCase();
  const buf = await file.arrayBuffer();
  if (ext === 'stl') {
    const { positions } = parseSTL(buf);
    return [await registerImported(name, positions, null)];
  }
  if (ext === '3mf') {
    const parts = read3MF(buf);
    const out = [];
    for (const p of parts) out.push(await registerImported(p.name || name, p.positions, p.indices, p.color));
    return out;
  }
  if (ext === 'json' || ext === 'pfproj') {
    await loadProject(JSON.parse(new TextDecoder().decode(buf)));
    return [];
  }
  throw new Error(`Formato não suportado: .${ext}`);
}

async function registerImported(name, positions, indices, color) {
  const id = uid();
  const r = await call('registerMesh', { id, positions, indices });
  meshStore.set(id, { positions, indices });
  if (!r.manifold) S().toast(`"${name}" não é uma malha fechada: dá para ver, orientar e analisar, mas não para booleanas.`, 'warn', 8000);
  return { id: uid(), name, color: color || nextColor(), visible: true, t: IDENTITY(), node: { type: 'mesh', meshId: id }, autoplace: true };
}

// ---------- exportação ----------
async function worldMeshes(objs) {
  const st = S();
  const out = [];
  for (const o of objs) {
    const m = await call('worldMesh', { node: o.node, t: o.t, settings: st.settings });
    out.push({ ...m, name: o.name, color: o.color });
  }
  return out;
}

function download(data, filename, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function exportables(selectionOnly) {
  const st = S();
  // componentes de referência (motores, placas) só saem se o usuário pedir
  let objs = st.objects.filter((o) => o.visible && !o.tool && (!o.reference || o.exportRef));
  if (selectionOnly && st.selection.length) objs = st.objects.filter((o) => st.selection.includes(o.id));
  return objs;
}

export async function exportSTL(selectionOnly = false) {
  const objs = exportables(selectionOnly);
  if (!objs.length) return S().toast('Nada para exportar.', 'warn');
  const meshes = await worldMeshes(objs);
  download(writeSTL(meshes), `${objs.length === 1 ? objs[0].name : 'printforge'}.stl`, 'model/stl');
}

export async function export3MF(selectionOnly = false) {
  const st = S();
  const objs = exportables(selectionOnly);
  if (!objs.length) return st.toast('Nada para exportar.', 'warn');
  const meshes = await worldMeshes(objs);
  const data = write3MF(meshes, { offset: [st.settings.bedX / 2, st.settings.bedY / 2, 0] });
  download(data, `${objs.length === 1 ? objs[0].name : 'printforge'}.3mf`, 'model/3mf');
}

// ---------- projeto ----------
const b64 = (arr) => {
  const u8 = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s, Type) => {
  const bin = atob(s);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Type(u8.buffer);
};

export function saveProject() {
  const st = S();
  const used = new Set();
  const scan = (n) => {
    if (n.type === 'mesh') used.add(n.meshId);
    for (const c of childList(n)) scan(c.type === 'xform' ? c.child : c);
  };
  st.objects.forEach((o) => scan(o.node));
  const meshes = {};
  for (const id of used) {
    const m = meshStore.get(id);
    if (m) meshes[id] = { positions: b64(m.positions), indices: m.indices ? b64(m.indices) : null };
  }
  const proj = { app: 'PrintForge', version: PROJECT_VERSION, workspace: st.workspace, objects: st.objects.map(({ autoplace, ...o }) => o), settings: st.settings, meshes };
  download(JSON.stringify(proj), 'projeto.pfproj', 'application/json');
}

// v2: parâmetros novos de roscas/engrenagens, perfis de tolerância, componentes de referência
const PROJECT_VERSION = 2;

function migrateNode(node) {
  if (!node || typeof node !== 'object') return node;
  if (node.type === 'gen') {
    const params = migrateParams(node.gen, node.params || {});
    return params === node.params ? node : { ...node, params };
  }
  let out = node;
  if (node.child) {
    const c = migrateNode(node.child);
    if (c !== node.child) out = { ...out, child: c };
  }
  if (node.children) {
    const cs = node.children.map(migrateNode);
    if (cs.some((c, i) => c !== node.children[i])) out = { ...out, children: cs };
  }
  return out;
}

export async function loadProject(proj) {
  if (proj.app !== 'PrintForge') throw new Error('Arquivo de projeto inválido.');
  if ((proj.version || 1) > PROJECT_VERSION) S().toast('Projeto salvo numa versão mais nova do PrintForge: algumas partes podem não abrir.', 'warn');
  for (const [id, m] of Object.entries(proj.meshes || {})) {
    const positions = unb64(m.positions, Float32Array);
    const indices = m.indices ? unb64(m.indices, Uint32Array) : null;
    meshStore.set(id, { positions, indices });
    await call('registerMesh', { id, positions, indices });
  }
  const objects = proj.objects.map((o) => {
    const node = migrateNode(o.node);
    return node === o.node ? o : { ...o, node };
  });
  if (proj.workspace === 'simple' || proj.workspace === 'mechanical') S().switchWorkspace(proj.workspace);
  if (proj.settings) S().setSettings(proj.settings);
  S().setObjects(objects);
  S().select(null);
}

export { nodeAtPath };

// ---------- eixo linear (assistente) ----------
// Cria ponta do motor, mancal, motor, acoplador, fuso, guias e carro já alinhados ao longo de +X.
const AXIS_KEYS = ['screw', 'guide', 'rodD', 'rodSpacing', 'rodOffset', 'rodDz', 'profileSize', 'profileOffset', 'railOffset', 'railW', 'railH', 'railAngle', 'railBase', 'clearance'];
export function linearAxisHeight(P) {
  const m = MOTORS[P.model] || MOTORS.nema17;
  const half = m.flange ? m.flange / 2 : (m.body?.d || 40) / 2;
  const t = Number(P.thickness) || 5;
  let h = half + t + 1;
  const wall = 3;
  if (P.guide === 'vslot') {
    const D = extrusionDims({ size: P.profileSize || '2020' });
    h = Math.max(h, D.H / 2 + 24 - 0.1075 * D.M + 1.5);
  }
  if (P.guide === 'rod1' || P.guide === 'rod2' || !P.guide) {
    const lm = LM_BEARINGS[Number(P.rodD) || 8];
    const r = (lm ? lm[0] / 2 : (Number(P.rodD) || 8) / 2 + 1) + wall + 1;
    h = Math.max(h, r - (Number(P.rodDz) || 0));
  }
  if (P.guide === 'dovetail') h = Math.max(h, (Number(P.railBase) || 3) + (Number(P.railH) || 5) + 8);
  return Math.ceil(h * 2) / 2;
}

export function createLinearAxis(P) {
  const st = S();
  const model = P.model || 'nema17';
  const md = MOTORS[model] || MOTORS.nema17;
  const variant = P.variant || md.defaultVariant;
  const hAuto = linearAxisHeight(P);
  const h = Number(P.axisH) > 0 ? Number(P.axisH) : hAuto;
  if (Number(P.axisH) > 0 && Number(P.axisH) < hAuto - 0.01) st.toast(`Altura do eixo ${P.axisH} mm é menor que a mínima (${hAuto} mm): confira os avisos das peças.`, 'warn');
  const shared = Object.fromEntries(AXIS_KEYS.map((k) => [k, P[k]]).filter(([, v]) => v !== undefined));
  shared.axisH = h;
  const t = Number(P.thickness) || 5;
  const travel = Math.max(1, Number(P.travel) || 200);
  const Lc = Math.max(10, Number(P.carriageL) || 40);
  const screw = LEADSCREWS[P.screw] || LEADSCREWS.T8_8;
  const shaftL = md.shaft?.L || 24, shaftD = md.shaft?.d || 5;
  const couplerL = 25;
  const rodBossIn = ['rod1', 'rod2'].includes(P.guide || 'rod2') ? Math.max(0, (Number(P.rodBossL) || 12) - t) : 0;
  // o eixo do motor entra até a metade do acoplador
  const couplerX0 = Math.max(0.5, -t + shaftL - couplerL / 2);
  const couplerX1 = couplerX0 + couplerL;
  const start = Math.max(couplerX1 + 2, rodBossIn + 1) + Lc / 2; // centro do carro no início do curso
  const idlerIn = Math.max(rodBossIn, 7 + 1.2 - t, 1);
  const Ltot = start + travel + Lc / 2 + 1 + idlerIn;
  const I = (position = [0, 0, 0], rotation = [0, 0, 0]) => ({ position, rotation, scale: [1, 1, 1] });
  const endCommon = {
    ...shared, thickness: t, footL: P.footL, margin: P.margin, sideExtra: P.sideExtra, rodMount: P.rodMount, rodBossL: P.rodBossL, wall: 3,
    gussetCount: P.gussetCount, gussetAngle: P.gussetAngle, gussetShape: P.gussetShape, strutW: P.strutW, gussetT: 0, gussetSize: 0, rim: P.rim, rimW: 3, rimH: 3, fixSize: P.fixSize || 'M4',
  };
  const gen = (g, params, name, t0, extra = {}) => newObject(name, { type: 'gen', gen: g, params: { ...defaultParams(g), ...params } }, { autoplace: false, noDrop: true, t: t0, ...extra });
  const motorEnd = gen('axisEnd', { ...endCommon, end: 'motor', model, variant }, 'Eixo · ponta do motor', I());
  // a ponta do mancal é a mesma peça girada 180° em Z: o que fica de um lado (1 barra, perfil, trilho) é espelhado
  const mirrored = { rodOffset: -(Number(P.rodOffset) || 30), profileOffset: -(Number(P.profileOffset) || 40), railOffset: -(Number(P.railOffset) || 0) };
  const idlerEnd = gen('axisEnd', { ...endCommon, ...mirrored, end: 'idler', endBearing: 'auto' }, 'Eixo · mancal', I([Ltot, 0, 0], [0, 0, 180]));
  // motor: face encostada na chapa, eixo em +X na altura do fuso (convenção NEMA: face em z = comprimento)
  const L = md.variants?.[variant]?.L || 40;
  const motor = gen('motor', { model, variant }, `Motor ${md.label}`, I([-t - L, 0, h], [0, 90, 0]), { color: '#8a9099', reference: true });
  const coupler = gen('coupler', { d1: shaftD, screw: P.screw, length: couplerL, style: P.couplerStyle || 'rigid' }, 'Eixo · acoplador', I([couplerX0, 0, h], [0, 90, 0]));
  const screwLen = +(Ltot + t + 2 - (couplerX0 + couplerL / 2)).toFixed(1);
  const screwObj = gen('thread', { kind: 'external', size: P.screw, length: screwLen, mode: P.screwPrint ? 'helical' : 'visual', leadIn: false }, `Fuso ${screw.label} × ${screwLen.toFixed(0)}`, I([couplerX0 + couplerL / 2, 0, h], [0, 90, 0]), P.screwPrint ? {} : { color: '#b8a77a', reference: true });
  const statics = [idlerEnd, motor];
  const guides = [];
  const lay = { guide: P.guide || 'rod2' };
  if (lay.guide === 'rod2' || lay.guide === 'rod1') {
    const d = Number(P.rodD) || 8;
    const ys = lay.guide === 'rod2' ? [-(Number(P.rodSpacing) || 60) / 2, (Number(P.rodSpacing) || 60) / 2] : [Number(P.rodOffset) || 30];
    ys.forEach((y, i) => guides.push(gen('cylinder', { d, h: +(Ltot + 2 * t).toFixed(1) }, `Barra lisa Ø${d} (${i + 1})`, I([-t, y, h + (Number(P.rodDz) || 0)], [0, 90, 0]), { color: '#a0a7b4', reference: true })));
  }
  if (lay.guide === 'vslot') guides.push(gen('extrusion', { size: P.profileSize || '2020', length: +Ltot.toFixed(1), segments: P.profileSegments || 1 }, `Perfil ${P.profileSize || '2020'}`, I([0, Number(P.profileOffset) || 40, h], [0, 90, 0])));
  if (lay.guide === 'dovetail') guides.push(gen('linearGuide', { part: 'rail', width: Number(P.railW) || 12, height: Number(P.railH) || 5, angle: Number(P.railAngle) || 60, baseT: Number(P.railBase) || 3, length: +Ltot.toFixed(1) }, 'Trilho rabo de andorinha', I([Ltot / 2, Number(P.railOffset) || 0, 0], [0, 0, -90])));
  const carriage = gen('axisCarriage', {
    ...shared, length: Lc, nut: P.nut || 'auto', nutCount: P.nutCount || 1, bushing: P.bushing || 'lm', top: P.top || 'grid', gridSize: P.gridSize || 'M3', gridHole: P.gridHole || 'heatset',
  }, 'Eixo · carro', I([start, 0, 0]), { axisTravel: { min: 0, max: travel }, color: '#4f8cff' });
  const fixed = [...statics, ...guides].map((o) => ({ ...o, mate: makeMate(motorEnd, o, 'fixed') }));
  const all = [motorEnd, ...fixed, coupler, screwObj, carriage];
  st.setObjects((list) => [...list, ...all]);
  useStore.setState({ selection: all.map((o) => o.id), childPath: null });
  // simulação pronta: o motor é a entrada e o carro sai do início do curso (rosca direita: sentido negativo afasta do motor)
  const lead = screw.pitch * screw.starts, rpm = 120;
  st.setSim({ driverId: motor.id, rpm, dir: -1, duration: +Math.min(120, travel / ((rpm * lead) / 60)).toFixed(2), samples: Math.max(48, Math.min(400, Math.round(travel / 2))) });
  st.toast(`Eixo linear criado: curso ${travel} mm, fuso ${screw.label} (${screw.pitch * screw.starts} mm/volta), altura ${h} mm. Use "Montagem e simulação" para ver o carro andar.`, 'ok');
  return all;
}

// "Transformar em carro": une a peça ao carro e abre a passagem do fuso e das guias através dela
export function mergeIntoCarriage() {
  const st = S();
  const objs = st.selection.map((id) => st.objects.find((o) => o.id === id)).filter(Boolean);
  const car = objs.find((o) => o.node.type === 'gen' && o.node.gen === 'axisCarriage');
  const others = objs.filter((o) => o !== car);
  if (!car || !others.length) return st.toast('Selecione o carro e a(s) peça(s) que vão virar carro.', 'warn');
  const clearance = { type: 'gen', gen: 'axisClearance', params: { ...defaultParams('axisClearance'), ...Object.fromEntries(Object.keys(defaultParams('axisClearance')).map((k) => [k, car.node.params[k]])) } };
  const I = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };
  const rel = (o) => tFromMatrix(matrixOf(car.t).invert().multiply(matrixOf(o.t)));
  const node = {
    type: 'boolean', op: 'subtract', children: [
      { type: 'xform', t: I, name: 'Carro + peças', child: { type: 'boolean', op: 'union', children: [{ type: 'xform', t: I, child: car.node, name: car.name }, ...others.map((o) => ({ type: 'xform', t: rel(o), child: o.node, name: o.name }))] } },
      { type: 'xform', t: I, child: clearance, name: 'Passagem do fuso e guias' },
    ],
  };
  const merged = { ...car, id: uid(), name: `${others[0].name} (carro)`, node };
  const drop = new Set([car.id, ...others.map((o) => o.id)]);
  st.setObjects((list) => [...list.filter((o) => !drop.has(o.id)), merged]);
  st.select(merged.id);
  st.toast('Peça transformada em carro: fuso e guias atravessam a peça. Desfaça a booleana para separar.', 'ok');
}
