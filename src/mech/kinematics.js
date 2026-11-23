import * as THREE from 'three';
import { matrixOf } from '../geom.js';
import { featuresOf, jointMatrix, jointWorldFrame } from './assembly.js';
import { JOINT_TYPES, JOINT_FIELDS } from '../shared/joints.js';
import { gt2PitchD } from '../shared/standards/drives.js';
import { LEADSCREWS } from '../shared/standards/leadscrews.js';
import { metricRow } from '../shared/standards/metric.js';

// Simulação cinemática: só relações de velocidade e restrições (sem massa, atrito ou forças).
// Ela mostra para onde e com que velocidade as peças giram; não valida resistência nem a capacidade do motor.
//
// Grafo: o motor (ou uma peça escolhida) gira; propagamos ω por
//   · vínculo concêntrico no eixo do motor ou numa peça que gira (gira junto)
//   · vínculo fixo (move junto, nos dois sentidos entre peças rotativas)
//   · engrenamento externo (ω2 = −ω1·z1/z2), interno (+), polias no mesmo plano (correia, +),
//     sem-fim → coroa (pelo avanço) e pinhão → cremalheira (v = ω × r no ponto de contato).
// Detectamos os pares pela geometria real: eixos paralelos/perpendiculares e distância entre centros.

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const RPM = (2 * Math.PI) / 60;

// dados de transmissão de cada peça (pelo gerador)
// procura um carro de eixo linear dentro de booleanas (peça transformada em carro) e devolve a porca no referencial da peça
function nestedNut(node, M = new THREE.Matrix4()) {
  if (node?.type === 'gen' && node.gen === 'axisCarriage') {
    const p = node.params;
    const ls = LEADSCREWS[p.screw] || LEADSCREWS.T8_8;
    const o = V([0, 0, Number(p.axisH) || 30]).applyMatrix4(M), d = V([1, 0, 0]).transformDirection(M);
    return { kind: 'nut', o: o.toArray(), d: d.toArray(), lead: ls.pitch * ls.starts };
  }
  if (node?.type === 'boolean') for (const ch of node.children || []) { const r = nestedNut(ch, M); if (r) return r; }
  if (node?.type === 'xform') return nestedNut(node.child, M.clone().multiply(matrixOf(node.t)));
  return null;
}

function driveInfo(o, results) {
  if (o.node?.type === 'boolean') return nestedNut(o.node);
  if (o.node?.type !== 'gen') return null;
  const p = o.node.params;
  const meta = results[o.id]?.meta || {};
  switch (o.node.gen) {
    case 'gear': return { kind: 'gear', z: p.teeth, m: p.module, rp: (p.module * p.teeth) / 2, crossed: p.style === 'crossed', helix: Number(p.helixAngle) || 0 };
    case 'bevelGear': return meta.bevel ? { kind: 'bevel', z: p.teeth, z2: p.mateTeeth, m: p.module, rp: (p.module * p.teeth) / 2, ...meta.bevel } : null;
    case 'wormWheel': return { kind: 'wheel', z: p.teeth, m: p.module, rp: (p.module * p.teeth) / 2, wormD: p.wormD };
    case 'internalGear': return { kind: 'ring', z: p.teeth, m: p.module, rp: (p.module * p.teeth) / 2 };
    case 'gt2Pulley': return { kind: 'pulley', z: p.teeth, rp: gt2PitchD(p.teeth) / 2 };
    case 'worm': return { kind: 'worm', m: p.module, starts: p.starts, d: p.diameter, lead: Math.PI * p.module * p.starts, hand: p.hand || 'right' };
    case 'rack': return { kind: 'rack', m: p.module, length: p.teeth * Math.PI * p.module, pitchY: meta.pitchLineY ?? 1.25 * p.module + p.base };
    case 'motor': return { kind: 'motor', shaft: meta.component?.shaft };
    // fuso / barra roscada: avanço por volta (passo × entradas)
    case 'thread': {
      if (p.kind === 'internal') return null;
      const ls = metricRow(p.size) ? null : LEADSCREWS[p.size];
      const row = metricRow(p.size);
      const pitch = ls ? ls.pitch : row ? (p.pitchType === 'fine' && row.Pf ? row.Pf : row.P) : Number(p.pitch) || 1;
      return { kind: 'screw', lead: pitch * (ls ? ls.starts : 1), hand: p.hand || 'right' };
    }
    case 'coupler': return { kind: 'coupling' };
    case 'axisCarriage': return meta.nut ? { kind: 'nut', ...meta.nut } : null;
    default: return null;
  }
}

function worldBoxOf(o, results) {
  const b = results[o.id]?.bbox;
  if (!b) return null;
  const box = new THREE.Box3(V(b[0]), V(b[1]));
  return box.applyMatrix4(matrixOf(o.t));
}

// eixo de rotação no mundo: vínculo concêntrico > eixo próprio (Z local na origem)
function axisOf(o, objects, results) {
  const M = matrixOf(o.t);
  const toWorld = (f) => {
    const c = V(f.o).applyMatrix4(M);
    const a = V(f.d).transformDirection(M);
    return { c, a };
  };
  if (o.mate?.type === 'concentric') {
    const f = featuresOf(results, o.id).find((x) => x.name === o.mate.fb?.name) || o.mate.fb;
    if (f) return toWorld(f);
  }
  return toWorld({ o: [0, 0, 0], d: [0, 0, 1] });
}

// distância entre duas retas (c1,a1) e (c2,a2) + pontos mais próximos
function lineGap(c1, a1, c2, a2) {
  const w0 = c1.clone().sub(c2);
  const b = a1.dot(a2), d = a1.dot(w0), e = a2.dot(w0);
  const den = 1 - b * b;
  let s, t;
  if (den < 1e-9) { s = 0; t = e; } else { s = (b * e - d) / den; t = (e - b * d) / den; }
  const p1 = c1.clone().addScaledVector(a1, s), p2 = c2.clone().addScaledVector(a2, t);
  return { dist: p1.distanceTo(p2), p1, p2 };
}

export function buildModel({ objects, results, driverId, rpm = 60, dir = 1, jointAxis }) {
  const live = objects.filter((o) => o.visible !== false && !o.tool && results[o.id]?.positions);
  const byId = new Map(live.map((o) => [o.id, o]));
  const info = new Map();
  for (const o of live) {
    const d = driveInfo(o, results);
    if (d) info.set(o.id, d);
  }
  const motion = new Map(); // id -> { kind:'rot', c, a, w } | { kind:'lin', d, v, min, max }
  const links = [];
  const warnings = [];
  const joints = [];
  const driver = byId.get(driverId);
  if (!driver) return { motion, links, warnings: ['Escolha o motor ou a peça que gira.'], joints, tMax: Infinity, outputs: [] };
  const w0 = rpm * RPM * (dir < 0 ? -1 : 1);
  const queue = [];
  const assign = (id, mo, why) => {
    const cur = motion.get(id);
    if (cur) {
      // já tem movimento: confere se a nova ligação pede a mesma velocidade angular
      if (cur.kind === 'rot' && mo.kind === 'rot') {
        const a = cur.a.clone().multiplyScalar(cur.w), b = mo.a.clone().multiplyScalar(mo.w);
        if (a.distanceTo(b) > 1e-4 * Math.max(1, a.length())) warnings.push(`Travamento: ${byId.get(id).name} recebe duas velocidades diferentes (${why}). Na prática o conjunto não gira.`);
      }
      return;
    }
    motion.set(id, mo);
    links.push(why);
    queue.push(id);
  };

  // origem do movimento
  const dInfo = info.get(driver.id);
  let shaft = null;
  const parent = driver.mate && byId.get(driver.mate.to);
  const articulated = parent && driver.mate.type !== 'fixed' && (driver.mate.type !== 'concentric' || jointAxis === 'offset');
  if (articulated) {
    const fields = JOINT_TYPES[driver.mate.type]?.fields || ['angle'];
    const key = fields.includes(jointAxis) ? jointAxis : fields[0];
    const f = JOINT_FIELDS[key];
    const frame = jointWorldFrame(parent, driver.mate, results);
    assign(driver.id, { kind: 'joint', frame, mate: driver.mate, key, lo: driver.mate[f.min] ?? f.lo, hi: driver.mate[f.max] ?? f.hi, w: w0 }, `${driver.name}: ${JOINT_TYPES[driver.mate.type].label} · ${f.label}`);
    joints.push({ c: new THREE.Vector3().setFromMatrixPosition(frame), a: new THREE.Vector3(0, 0, 1).transformDirection(frame), label: driver.name });
  } else if (dInfo?.kind === 'motor' && dInfo.shaft) {
    const M = matrixOf(driver.t);
    shaft = { c: V(dInfo.shaft.origin).applyMatrix4(M), a: V(dInfo.shaft.axis).transformDirection(M) };
    joints.push({ ...shaft, label: 'Eixo do motor' });
    const shaftBox = worldBoxOf(driver, results);
    for (const o of live) {
      if (o.id === driver.id) continue;
      // vínculo concêntrico no eixo do motor, ou peça coaxial ao eixo e encostada no motor
      const onMate = o.mate?.to === driver.id && o.mate.type === 'concentric' && /motor/i.test(o.mate.fa?.name || '');
      const ax = axisOf(o, objects, results);
      const box = worldBoxOf(o, results);
      const coax = info.has(o.id) && info.get(o.id).kind !== 'motor' && Math.abs(ax.a.dot(shaft.a)) > 0.999
        && lineGap(ax.c, ax.a, shaft.c, shaft.a).dist < 0.3 && box && shaftBox?.intersectsBox(box);
      if (onMate || coax) assign(o.id, { kind: 'rot', c: shaft.c.clone(), a: shaft.a.clone(), w: w0 }, `${o.name} no eixo de ${driver.name}`);
    }
  } else {
    const ax = axisOf(driver, objects, results);
    assign(driver.id, { kind: 'rot', c: ax.c, a: ax.a, w: w0 }, `${driver.name} gira (entrada)`);
  }

  const omega = (mo) => mo.a.clone().multiplyScalar(mo.w); // vetor ω
  const tolFor = (m) => 0.15 * (m || 1) + 0.3;

  while (queue.length) {
    const id = queue.shift();
    const X = byId.get(id);
    const mo = motion.get(id);
    const xi = info.get(id);
    // vínculos: dependentes e base rotativa
    for (const o of live) {
      if (o.id === id || motion.has(o.id)) continue;
      if (o.mate?.to === id) assign(o.id, { ...mo, c: mo.c?.clone(), a: mo.a?.clone(), d: mo.d?.clone() }, `${o.name} preso em ${X.name}`);
      else if (X.mate?.to === o.id && X.mate.type === 'fixed' && info.has(o.id) && info.get(o.id).kind !== 'motor') assign(o.id, { ...mo, c: mo.c?.clone(), a: mo.a?.clone(), d: mo.d?.clone() }, `${o.name} preso em ${X.name}`);
    }
    if (mo.kind !== 'rot' || !xi) continue;
    const ax = { c: mo.c, a: mo.a };
    const bx = worldBoxOf(X, results)?.expandByScalar(1);
    for (const o of live) {
      if (o.id === id) continue; // quem já gira também é conferido (assign acusa travamento)
      const yi = info.get(o.id);
      if (!yi || yi.kind === 'motor') continue;
      const by = axisOf(o, objects, results);
      const boxY = worldBoxOf(o, results);
      const touching = bx && boxY && bx.intersectsBox(boxY);
      const parallel = Math.abs(ax.a.dot(by.a)) > 0.999;
      const gap = lineGap(ax.c, ax.a, by.c, by.a);
      const wv = omega(mo);
      // engrenagem/polia com engrenagem/polia/anel
      if (parallel && touching && ['gear', 'ring', 'pulley', 'wheel'].includes(xi.kind) && ['gear', 'ring', 'pulley', 'wheel'].includes(yi.kind)) {
        const proj = (v) => wv.clone().multiplyScalar(v).dot(by.a);
        if (xi.kind === 'pulley' && yi.kind === 'pulley') {
          if (gap.dist > xi.rp + yi.rp + 1) {
            assign(o.id, { kind: 'rot', c: by.c, a: by.a, w: proj(xi.z / yi.z) }, `Correia: ${X.name} → ${o.name} (${xi.z}:${yi.z})`);
            joints.push({ ...by, label: o.name });
          }
          continue;
        }
        if (xi.kind === 'pulley' || yi.kind === 'pulley') continue;
        const internal = xi.kind === 'ring' || yi.kind === 'ring';
        const ideal = internal ? Math.abs((xi.kind === 'ring' ? xi.rp - yi.rp : yi.rp - xi.rp)) : xi.rp + yi.rp;
        const err = Math.abs(gap.dist - ideal);
        if (err < tolFor(xi.m)) {
          assign(o.id, { kind: 'rot', c: by.c, a: by.a, w: proj((internal ? 1 : -1) * (xi.z / yi.z)) }, `${internal ? 'Engrenamento interno' : 'Engrenamento'}: ${X.name} → ${o.name} (${xi.z}:${yi.z})`);
          joints.push({ ...by, label: o.name });
        } else if (!motion.has(o.id) && err < 2 * (xi.m || 1) + 1) {
          warnings.push(`${X.name} e ${o.name} quase engrenam: distância ${gap.dist.toFixed(2)} mm, ideal ${ideal.toFixed(2)} mm.`);
        }
        continue;
      }
      // cônica ↔ cônica: ápices coincidentes, rolam sem escorregar no cone primitivo
      if (xi.kind === 'bevel' && yi.kind === 'bevel' && !parallel && xi.z2 === yi.z && yi.z2 === xi.z) {
        const apexX = ax.c.clone().addScaledVector(ax.a, xi.apexZ), apexY = by.c.clone().addScaledVector(by.a, yi.apexZ);
        if (apexX.distanceTo(apexY) < tolFor(xi.m)) {
          const side = by.a.clone().addScaledVector(ax.a, -by.a.dot(ax.a)).negate().normalize();
          const P = apexX.clone().addScaledVector(ax.a, -xi.R * Math.cos(xi.delta)).addScaledVector(side, xi.rp);
          const v1 = wv.clone().cross(P.clone().sub(ax.c));
          const u = v1.clone().normalize();
          const lever = by.a.clone().cross(P.clone().sub(by.c)).dot(u);
          if (Math.abs(lever) > 1e-6) {
            assign(o.id, { kind: 'rot', c: by.c, a: by.a, w: v1.dot(u) / lever }, `Cônicas: ${X.name} → ${o.name} (${xi.z}:${yi.z})`);
            joints.push({ ...by, label: o.name });
          }
        } else if (apexX.distanceTo(apexY) < 3 * xi.m) warnings.push(`${X.name} e ${o.name}: os ápices das cônicas estão a ${apexX.distanceTo(apexY).toFixed(2)} mm.`);
        continue;
      }
      // helicoidais cruzadas (eixos a 90°): a velocidade normal ao dente é igual nas duas
      if (xi.kind === 'gear' && yi.kind === 'gear' && xi.crossed && yi.crossed && Math.abs(ax.a.dot(by.a)) < 0.02) {
        const ideal = xi.rp + yi.rp;
        if (Math.abs(gap.dist - ideal) < tolFor(xi.m)) {
          const P = gap.p1.clone().add(gap.p2.clone().sub(gap.p1).setLength(xi.rp));
          const rad = P.clone().sub(gap.p1).normalize();
          const tan = ax.a.clone().cross(rad);
          const b = xi.helix * Math.PI / 180;
          const tooth = tan.clone().multiplyScalar(Math.sin(b)).addScaledVector(ax.a, Math.cos(b));
          const n = rad.clone().cross(tooth).normalize();
          const v1 = wv.clone().cross(P.clone().sub(ax.c));
          const lever = by.a.clone().cross(P.clone().sub(by.c)).dot(n);
          if (Math.abs(lever) > 1e-6) {
            assign(o.id, { kind: 'rot', c: by.c, a: by.a, w: v1.dot(n) / lever }, `Helicoidais cruzadas: ${X.name} → ${o.name} (${xi.z}:${yi.z})`);
            joints.push({ ...by, label: o.name });
          }
        } else if (Math.abs(gap.dist - ideal) < 2 * xi.m + 1) warnings.push(`${X.name} e ${o.name} quase engrenam (cruzadas): ${gap.dist.toFixed(2)} mm, ideal ${ideal.toFixed(2)} mm.`);
        continue;
      }
      // acoplador ↔ fuso: coaxiais e encostados giram juntos
      if (['coupling', 'screw'].includes(xi.kind) && ['coupling', 'screw'].includes(yi.kind) && parallel && touching && gap.dist < 0.3) {
        assign(o.id, { kind: 'rot', c: ax.c.clone(), a: ax.a.clone(), w: mo.w }, `${o.name} acoplado a ${X.name}`);
        joints.push({ ...by, label: o.name });
        continue;
      }
      // fuso → porca do carro: v = ω · avanço / 2π ao longo do fuso, entre os fins de curso
      if (xi.kind === 'screw' && yi.kind === 'nut') {
        const MN = matrixOf(o.t);
        const nc = V(yi.o).applyMatrix4(MN), nd = V(yi.d).transformDirection(MN);
        const coll = Math.abs(nd.dot(ax.a)) > 0.999 && lineGap(ax.c, ax.a, nc, nd).dist < 0.5;
        if (coll) {
          const wAxis = omega(mo).dot(nd);
          const v = -(wAxis * xi.lead) / (2 * Math.PI) * (xi.hand === 'left' ? -1 : 1);
          const tr = o.axisTravel || { min: -1e6, max: 1e6 };
          assign(o.id, { kind: 'lin', d: nd, v, min: tr.min, max: tr.max }, `Fuso: ${X.name} → ${o.name} (${Math.abs(v).toFixed(2)} mm/s, avanço ${xi.lead} mm/volta)`);
          if (!o.axisTravel) warnings.push(`${o.name}: sem fim de curso definido (crie o eixo pelo assistente para limitar o curso).`);
        }
        continue;
      }
      // sem-fim → coroa
      if (xi.kind === 'worm' && yi.kind === 'wheel' && Math.abs(ax.a.dot(by.a)) < 0.02) {
        const ideal = (xi.d + yi.m * yi.z) / 2;
        if (Math.abs(gap.dist - ideal) < tolFor(xi.m)) {
          // o filete no ponto de contato anda ao longo do eixo do sem-fim
          const vThread = ax.a.clone().multiplyScalar(-mo.w * xi.lead / (2 * Math.PI) * (xi.hand === 'left' ? -1 : 1));
          const contact = gap.p1.clone().add(gap.p2.clone().sub(gap.p1).setLength(xi.d / 2));
          const r = contact.clone().sub(gap.p2);
          const wv2 = r.clone().cross(vThread).divideScalar(r.lengthSq());
          assign(o.id, { kind: 'rot', c: by.c, a: by.a, w: wv2.dot(by.a) }, `Sem-fim: ${X.name} → ${o.name} (${yi.z}:${xi.starts})`);
          joints.push({ ...by, label: o.name });
        } else if (Math.abs(gap.dist - ideal) < 3 * xi.m) warnings.push(`${X.name} e a coroa ${o.name} estão a ${gap.dist.toFixed(2)} mm (ideal ${ideal.toFixed(2)} mm).`);
        continue;
      }
      // pinhão → cremalheira
      if ((xi.kind === 'gear') && yi.kind === 'rack') {
        const MR = matrixOf(o.t);
        const inv = MR.clone().invert();
        const cLocal = ax.c.clone().applyMatrix4(inv);
        const aLocal = ax.a.clone().transformDirection(inv);
        if (Math.abs(Math.abs(aLocal.z) - 1) > 0.001) continue;
        const err = Math.abs(cLocal.y - (yi.pitchY + xi.rp));
        if (err < tolFor(xi.m) && Math.abs(cLocal.x) < yi.length / 2 + xi.rp) {
          const u = V([1, 0, 0]).transformDirection(MR);
          const n = V([0, 1, 0]).transformDirection(MR);
          const contact = ax.c.clone().addScaledVector(n, -xi.rp);
          const vc = wv.clone().cross(contact.clone().sub(ax.c));
          const v = vc.dot(u);
          // curso: o centro do pinhão precisa ficar sobre os dentes
          const margin = Math.PI * yi.m;
          const half = yi.length / 2 - margin;
          assign(o.id, { kind: 'lin', d: u, v, min: cLocal.x - half, max: cLocal.x + half }, `Cremalheira: ${X.name} → ${o.name} (${(Math.abs(v)).toFixed(1)} mm/s)`);
        } else if (err < 2 * xi.m + 1) warnings.push(`${X.name} está a ${(cLocal.y - yi.pitchY).toFixed(2)} mm da linha primitiva de ${o.name} (ideal ${xi.rp.toFixed(2)} mm).`);
      }
    }
  }

  // limite de curso: o primeiro elemento linear a bater no fim
  let tMax = Infinity;
  for (const mo of motion.values()) {
    if (mo.kind !== 'lin' || !mo.v) continue;
    const tl = mo.v > 0 ? mo.max / mo.v : mo.min / mo.v;
    tMax = Math.min(tMax, Math.max(0, tl));
  }
  const outputs = [...motion.entries()].map(([id, mo]) => ({
    id, name: byId.get(id).name,
    rpm: mo.kind === 'rot' || mo.kind === 'joint' ? (mo.w / RPM) : null,
    speed: mo.kind === 'lin' ? mo.v : null,
  }));
  return { motion, links, warnings: [...new Set(warnings)], joints, tMax, outputs, driverName: driver.name };
}

// pose (matriz de delta no mundo) de cada peça em movimento no tempo t (s)
export function poseAt(model, t, { bounce = false } = {}) {
  let tau = t;
  if (Number.isFinite(model.tMax)) {
    if (bounce && model.tMax > 0) {
      const k = Math.floor(t / model.tMax);
      const f = t - k * model.tMax;
      tau = k % 2 ? model.tMax - f : f;
    } else tau = Math.min(t, model.tMax);
  }
  const out = new Map();
  for (const [id, mo] of model.motion) {
    if (mo.kind === 'joint') {
      const mid = (mo.lo + mo.hi) / 2, amp = (mo.hi - mo.lo) / 2;
      const phase = amp > 0 ? Math.asin(Math.max(-1, Math.min(1, ((mo.mate[mo.key] || 0) - mid) / amp))) : 0;
      const value = mid + amp * Math.sin(phase + mo.w * tau);
      const delta = jointMatrix({ ...mo.mate, [mo.key]: value }).multiply(jointMatrix(mo.mate).invert());
      out.set(id, mo.frame.clone().multiply(delta).multiply(mo.frame.clone().invert()));
    } else if (mo.kind === 'rot') {
      const m = new THREE.Matrix4().makeTranslation(mo.c.x, mo.c.y, mo.c.z)
        .multiply(new THREE.Matrix4().makeRotationAxis(mo.a, mo.w * tau))
        .multiply(new THREE.Matrix4().makeTranslation(-mo.c.x, -mo.c.y, -mo.c.z));
      out.set(id, m);
    } else {
      const s = mo.v * tau;
      out.set(id, new THREE.Matrix4().makeTranslation(mo.d.x * s, mo.d.y * s, mo.d.z * s));
    }
  }
  return { poses: out, tau, atLimit: Number.isFinite(model.tMax) && !bounce && t >= model.tMax };
}
