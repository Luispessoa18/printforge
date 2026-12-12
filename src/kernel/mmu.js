import { segmentsFor } from './util.js';
import { MMU_CONST, camChamfer, mmuLayout, mmuPlacement, mmuSummary } from '../shared/mmu.js';

// Seletor de filamentos (MMU). Cada peça é um objeto separado na cena. Na pose de montagem,
// braço e rolamento são modelados com o pivô na origem e o eixo de cames e o disco de origem
// com o eixo na origem: a simulação só gira os objetos (ver mmuPlacement). Na pose de
// impressão cada peça sai deitada na mesa.
const C = MMU_CONST;
const DEG = Math.PI / 180;

const box = (w, x0, x1, y0, y1, z0, z1) => w.Manifold.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]);

// Seção no plano YZ extrudada ao longo de X.
const alongX = (cs, x0, x1) => cs.extrude(x1 - x0).transform([0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, x0, 0, 0, 1]);

function circleYZ(w, d, y, z, settings, teardrop = false) {
  const { CrossSection } = w;
  const r = d / 2;
  let cs = CrossSection.circle(r, segmentsFor(d, settings));
  if (teardrop) {
    // ponta a 45° para cima: o furo na parede em pé imprime sem suporte
    const s = r * Math.SQRT1_2;
    cs = cs.add(new CrossSection([[[s, s], [0, r * Math.SQRT2], [-s, s]]], 'Positive'));
  }
  return cs.translate([y, z]);
}
const cylX = (w, d, x0, x1, y, z, settings, teardrop) => alongX(circleYZ(w, d, y, z, settings, teardrop), x0, x1);
const cylY = (w, d, y0, y1, x, z, settings) => w.Manifold.cylinder(y1 - y0, d / 2, d / 2, segmentsFor(d, settings)).rotate([-90, 0, 0]).translate([x, y0, z]);
const cylZ = (w, d, z0, z1, x, y, settings, sides) => w.Manifold.cylinder(z1 - z0, d / 2, d / 2, sides || segmentsFor(d, settings)).translate([x, y, z0]);

// Rasgo vertical atravessando X (furo que deixa a peça subir e descer).
function slotX(w, d, x0, x1, y, z0, z1, settings, teardrop = true) {
  const cs = w.CrossSection.hull([circleYZ(w, d, y, z0, settings), circleYZ(w, d, y, z1, settings, teardrop)]);
  return alongX(cs, x0, x1);
}

function toBed(m) {
  const b = m.boundingBox();
  return m.translate([-b.min[0], -b.min[1], -b.min[2]]);
}
// Deita uma peça modelada ao longo de X sobre a face −X (X da montagem vira Z).
const sideways = (m) => toBed(m.transform([0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1]));

// ---------- chassi ----------
// Base, três paredes e a viga de cima, todos parafusados. As paredes imprimem deitadas.

// Contorno de parede (plano YZ) com os cantos de cima arredondados.
function wallOutline(w, y0, y1, z0, z1, r = 5) {
  const { CrossSection } = w;
  return CrossSection.hull([
    CrossSection.square([y1 - y0, 1]).translate([y0, z0]),
    CrossSection.circle(r, 32).translate([y0 + r, z1 - r]),
    CrossSection.circle(r, 32).translate([y1 - r, z1 - r]),
  ]);
}

// Janelas de alívio: tudo o que sobra longe dos furos (keep = círculos [y, z, r] e retângulos
// [y0, y1, z0, z1]), com cantos arredondados e sem pedacinhos.
function reliefWindows(w, area, circles, rects, margin = 4, minArea = 60) {
  const { CrossSection } = w;
  const keep = [
    ...circles.map(([y, z, r]) => CrossSection.circle(r + margin, 32).translate([y, z])),
    ...rects.map(([y0, y1, z0, z1]) => CrossSection.square([y1 - y0 + 2 * margin, z1 - z0 + 2 * margin]).translate([y0 - margin, z0 - margin])),
  ];
  const free = area.subtract(CrossSection.union(keep)).offset(-3, 'Round', 2, 24).offset(3, 'Round', 2, 24);
  const parts = free.decompose().filter((c) => c.area() > minArea);
  return parts.length ? CrossSection.union(parts) : null;
}

// Parede entre x0 e x1. holes: furos ao longo de X [d, y, z]; slots: rasgos [d, y, z0, z1];
// keep: retângulos que ficam cheios.
function buildWall(w, L, x0, x1, { holes = [], slots = [], keep = [], extra = [] }, settings) {
  const { Manifold, CrossSection } = w;
  const { y, z } = L;
  const z0 = C.BASE - 1;
  const outline = wallOutline(w, y.in0, y.max, z0, z.top);
  const xm = (x0 + x1) / 2;
  const screws = wallScrewY(L);
  const circles = [
    ...holes.map(([d, yy, zz]) => [yy, zz, d / 2]),
    ...screws.map((yy) => [yy, z0 + 6, 3]),
  ];
  const rects = [
    ...keep,
    ...slots.map(([d, yy, za, zb]) => [yy - d / 2, yy + d / 2, za - d / 2, zb + d / 2]),
    [y.cam - C.BEAM_HALF, y.cam + C.BEAM_HALF, z.top - 8, z.top],
  ];
  const inner = CrossSection.square([y.max - y.in0 - 12, z.top - z0 - 12]).translate([y.in0 + 6, z0 + 6]);
  const win = reliefWindows(w, inner, circles, rects);
  let wall = alongX(win ? outline.subtract(win) : outline, x0, x1);
  // espiga que encaixa na viga de cima
  wall = wall.add(box(w, x0, x1, y.cam - 5, y.cam + 5, z.top - 0.5, z.top + C.TENON));
  if (extra.length) wall = Manifold.union([wall, ...extra]);
  const cuts = [
    ...holes.map(([d, yy, zz, from, to]) => cylX(w, d, from ?? x0 - 1, to ?? x1 + 1, yy, zz, settings, true)),
    ...slots.map(([d, yy, za, zb]) => slotX(w, d, x0 - 1, x1 + 1, yy, za, zb, settings)),
    // furos para os parafusos da base (por baixo) e da viga (por cima)
    ...screws.map((yy) => cylZ(w, 2.6, z0 - 1, z0 + 12, xm, yy, settings, 16)),
    cylZ(w, 2.6, z.top - 12, z.top + C.TENON + 1, xm, y.cam, settings, 16),
  ];
  return wall.subtract(Manifold.union(cuts));
}

const wallScrewY = (L) => [L.y.in0 + 7, L.y.max - 7];
const WALLS = (L) => [[L.x.lwo, L.x.lwi], [L.x.bho, L.x.bhi], [L.x.rwi, L.x.rwo]];

function buildBase(w, p, L, settings) {
  const { Manifold, CrossSection } = w;
  const { x, y, z } = L;
  const r = 5;
  const outline = CrossSection.hull([[0, y.in0], [x.rwo, y.in0], [x.rwo, y.max], [0, y.max]]
    .map(([px, py]) => CrossSection.circle(r, 32).translate([Math.min(Math.max(px, r), x.rwo - r), Math.min(Math.max(py, y.in0 + r), y.max - r)])));
  // janelas: na região do acoplador e entre os canais
  const holesXY = [CrossSection.square([x.bho - x.lwi - 14, y.max - y.in0 - 20]).translate([x.lwi + 7, y.in0 + 10])];
  const between = CrossSection.square([x.rwi - x.bhi - 3, y.out0 - y.in1 - 2]).translate([x.bhi + 1.5, y.in1 + 1])
    .subtract(CrossSection.union(x.channel.map((xc) => CrossSection.square([8.5, 200]).translate([xc - 4.25, -100]))));
  holesXY.push(...between.decompose().filter((c) => c.area() > 40));
  const win = CrossSection.union(holesXY).offset(-2, 'Round', 2, 24).offset(2, 'Round', 2, 24);
  const solids = [outline.subtract(win).extrude(C.BASE)];
  for (const xc of x.channel) {
    solids.push(
      box(w, xc - 5, xc + 5, y.in0, y.in1, 0, z.block),
      box(w, xc - 5, xc + 5, y.out0, y.max, 0, z.block),
      box(w, xc - 2.75, xc + 2.75, y.in1 - 0.5, -y.gap + 0.5, 0, z.rail),
      box(w, xc - 2.75, xc + 2.75, y.gap - 0.5, y.out0 + 0.5, 0, z.rail),
      box(w, xc - 2.75, xc + 2.75, -y.gap - 0.5, -y.railTip, z.fil - 1.6, z.rail),
      box(w, xc - 2.75, xc + 2.75, y.railTip, y.gap + 0.5, z.fil - 1.6, z.rail),
    );
  }
  const holes = [];
  for (const [x0, x1] of WALLS(L)) {
    // rebaixo que alinha cada parede e parafusos escareados por baixo
    holes.push(box(w, x0 - 0.15, x1 + 0.15, y.in0 - 1, y.max + 1, C.BASE - 1, C.BASE + 1));
    for (const yy of wallScrewY(L)) {
      holes.push(cylZ(w, 3.4, -1, C.BASE + 1, (x0 + x1) / 2, yy, settings, 16));
      holes.push(Manifold.cylinder(1.8, 3.4, 1.7, 24).translate([(x0 + x1) / 2, yy, -0.01]));
    }
  }
  for (const xc of x.channel) {
    holes.push(
      cylY(w, 2, y.in0 - 1, y.max + 1, xc, z.fil, settings),
      cylY(w, p.ptfeD, y.in0 - 1, y.in0 + 8, xc, z.fil, settings),
      cylY(w, p.ptfeD, y.max - 8, y.max + 1, xc, z.fil, settings),
    );
  }
  // blocos de entrada e saída ocos por baixo
  for (const xc of x.channel) for (const [y0, y1] of [[y.in0, y.in1], [y.out0, y.max]]) holes.push(box(w, xc - 3, xc + 3, y0 + 2, y1 - 2, -1, z.fil - 4.5));
  // furos M4 para prender o MMU na impressora
  for (const yy of [y.in0 + 5.5, y.max - 5.5]) holes.push(cylZ(w, 4.5, -1, C.BASE + 1, x.lwi + 4.5, yy, settings));
  return Manifold.union(solids).subtract(Manifold.union(holes));
}

function buildLeftWall(w, p, L, settings) {
  const { x, z } = L;
  const holes = [[C.NEMA_PILOT, 0, z.drive]];
  for (const dy of [-1, 1]) for (const dz of [-1, 1]) holes.push([3.4, dy * C.NEMA_HOLES / 2, z.drive + dz * C.NEMA_HOLES / 2]);
  return buildWall(w, L, x.lwo, x.lwi, { holes }, settings);
}

function buildBulkhead(w, p, L, settings) {
  const { x, y, z, drive, adj } = L;
  const holes = [
    [drive.D + 0.2, 0, z.drive, x.bhi - drive.B, x.bhi + 1],
    [drive.d + 2, 0, z.drive],
    [p.pivotD + 0.1, y.pivot, z.pivot, x.bhi - 4, x.x0 + 1],
  ];
  const slots = [[C.STUB_D + 1.5, y.cam, z.cam - adj, z.cam + adj], ...C.BLOCK_CLAMP.map(([dy, dz]) => [3.4, y.cam + dy, z.cam + dz - adj, z.cam + dz + adj])];
  const keep = [[y.cam - C.BLOCK_HALF, y.cam + C.BLOCK_HALF, z.blockLow - adj, z.blockHigh + adj], [y.pivot - 6, y.pivot + 6, z.pivot - 6, z.pivot + 6]];
  // ressalto do pivô: afasta o primeiro braço da parede
  const boss = cylX(w, p.pivotD + 6, x.bhi - 0.5, x.x0 + 0.2, y.pivot, z.pivot, settings);
  return buildWall(w, L, x.bho, x.bhi, { holes, slots, keep, extra: [boss] }, settings);
}

function buildRightWall(w, p, L, settings) {
  const { x, y, z, drive, adj } = L;
  const holes = [
    [drive.D + 0.2, 0, z.drive, x.rwi - 1, x.rwi + drive.B],
    [drive.d + 2, 0, z.drive],
    [p.pivotD + 0.1, y.pivot, z.pivot],
  ];
  const slots = [
    // a janela também deixa o eixo de cames entrar por este lado
    [Math.max(C.NEMA_PILOT, 2 * (L.R + L.e) + 0.8), y.cam, z.cam - adj, z.cam + adj],
    ...C.PLATE_CLAMP.map(([dy, dz]) => [3.4, y.cam + dy, z.cam + dz - adj, z.cam + dz + adj]),
  ];
  return buildWall(w, L, x.rwi, x.rwo, { holes, slots }, settings);
}

// Viga de cima: tubo retangular que amarra as três paredes e segura o came pelos parafusos
// de ajuste, que descem por ela até a placa do motor e o mancal.
function buildTopBeam(w, p, L, settings) {
  const { Manifold, CrossSection } = w;
  const { x, y, z } = L;
  const hw = C.BEAM_HALF, H = C.BEAM_H, c = 2;
  const x1 = x.rwo + C.PLATE_T;
  const profile = new CrossSection([[[y.cam - hw, z.top], [y.cam + hw, z.top], [y.cam + hw, z.top + H - c], [y.cam + hw - c, z.top + H], [y.cam - hw + c, z.top + H], [y.cam - hw, z.top + H - c]]], 'Positive');
  const beam = alongX(profile, 0, x1);
  const cuts = [box(w, 3, x1 - 3, y.cam - hw + 3, y.cam + hw - 3, z.top + C.TENON, z.top + H - 2.5)];
  for (const [x0, xb] of WALLS(L)) {
    cuts.push(box(w, x0 - 0.15, xb + 0.15, y.cam - 5.15, y.cam + 5.15, z.top - 1, z.top + C.TENON + 0.1));
    cuts.push(cylZ(w, 3.4, z.top - 1, z.top + H + 1, (x0 + xb) / 2, y.cam, settings, 16));
  }
  for (const xs of [x.rwo + C.PLATE_T / 2, x.block + C.BLOCK_T / 2]) cuts.push(cylZ(w, 2.7, z.top - 1, z.top + H + 1, xs, y.cam, settings, 16));
  return beam.subtract(Manifold.union(cuts));
}

// ---------- braço ----------
// Alavanca simples: pivô atrás, rolamento no meio e o topo reto onde o came aperta.
function armSpan(L, k) {
  const xc = L.x.channel[k];
  return { xc, xa0: xc - (L.pitch - 1) / 2, xa1: xc + (L.pitch - 1) / 2 };
}

function buildArm(w, p, L, k, settings) {
  const { Manifold, CrossSection } = w;
  const { y, z, B, rB, armHalf: h } = L;
  const { xc, xa0, xa1 } = armSpan(L, k);
  const profile = CrossSection.union([
    CrossSection.square([y.armFront - y.pivot, 2 * h]).translate([y.pivot, z.idler - h]),
    CrossSection.circle(h, 48).translate([y.pivot, z.idler]),
  ]);
  let arm = alongX(profile, xa0, xa1).add(cylX(w, p.pivotD + 6, xa0, xa1 + 0.7, y.pivot, z.pivot, settings));
  const slotW = B.B / 2 + 0.3, slotL = rB + 0.6;
  const cuts = [
    box(w, xc - slotW, xc + slotW, -slotL, slotL, z.idler - 20, z.idler + 20),
    cylX(w, B.d + 0.2, xa0 - 1, xa1 + 2, 0, z.idler, settings),
    cylX(w, p.pivotD + 0.4, xa0 - 1, xa1 + 2, y.pivot, z.pivot, settings),
    // canal por baixo: o braço passa por cima dos trilhos do filamento
    box(w, xc - 3.35, xc + 3.35, y.armRear - 5, y.armFront + 5, z.idler - 20, z.rail + 0.8),
  ];
  return arm.subtract(Manifold.union(cuts));
}

function buildIdler(w, p, L, k, settings) {
  const { xc } = armSpan(L, k);
  const { B, z } = L;
  return cylX(w, B.D, xc - B.B / 2, xc + B.B / 2, 0, z.idler, settings).subtract(cylX(w, B.d, xc - B.B, xc + B.B, 0, z.idler, settings));
}

// ---------- eixo de cames ----------
// Construído em pé (eixo Z, encaixe do motor em Z = 0) para imprimir sem suporte.
// direção A (graus, de +Z para +Y na montagem) → plano local (x = Y, y = −Z)
const dir = (A) => [Math.sin(A * DEG), -Math.cos(A * DEG)];
// chave em D na ponta do eixo: só encaixa o disco de origem numa posição
const keySection = (w, d) => w.CrossSection.circle(d / 2, 48).subtract(w.CrossSection.square([10, 10]).translate([-5, d / 2 - 1.2]));

function buildCamshaft(w, p, L, settings) {
  const { Manifold, CrossSection } = w;
  const { x, select, R, e, coreR } = L;
  const top = x.rwi - 0.5;
  const toZ = (X) => top - X;
  const zCore = toZ(x.bhi + 0.3);
  const zStub = toZ(x.block - 0.5);
  const zKey = toZ(x.home - C.HOME_W / 2 - 2);
  const thin = (cs, z0) => cs.extrude(0.01).translate([0, 0, z0]);
  const core = CrossSection.circle(coreR, 64);
  const solids = [
    cylZ(w, 2 * coreR, 0, zCore, 0, 0, settings),
    cylZ(w, C.STUB_D, zCore - 0.1, zStub, 0, 0, settings),
    keySection(w, C.KEY_D).extrude(zKey - zStub + 0.1).translate([0, 0, zStub - 0.1]),
  ];
  const chamfer = camChamfer(p, L);
  x.channel.forEach((xc, k) => {
    // no canal escolhido o excêntrico aponta para baixo
    const [cx, cy] = dir(180 - select[k]);
    const disc = CrossSection.circle(R, 96).translate([e * cx, e * cy]);
    const z0 = toZ(xc + p.camW / 2);
    solids.push(disc.extrude(p.camW).translate([0, 0, z0]));
    solids.push(Manifold.hull([thin(disc, z0 - 0.01), thin(core, z0 - 0.01 - chamfer)]));
  });
  let shaft = Manifold.union(solids);
  const flat = CrossSection.square([10, 10]).translate([2.1, -5]);
  const socket = CrossSection.circle(2.6, 32).subtract(flat).extrude(19.5).translate([0, 0, -1]);
  const grub = cylZ(w, 2.7, 0, 8, 0, 0, settings).rotate([0, 90, 0]).translate([0, 0, 8]);
  return { shaft: shaft.subtract(socket).subtract(grub).trimByPlane([0, 0, 1], 0), top };
}

// Peça construída em pé (Z local = −X da montagem) com o eixo na origem.
const onAxis = (m, top) => m.transform([0, 1, 0, 0, 0, 0, -1, 0, -1, 0, 0, 0, top, 0, 0, 1]);

// Disco de origem: ressalto suave apontando para a chave (+Z) com o seletor em 0°.
function buildHomeDisc(w, p, L) {
  const { CrossSection } = w;
  const [hx, hy] = dir(0);
  const shape = CrossSection.hull([CrossSection.circle(7, 64), CrossSection.circle(3, 32).translate([7 * hx, 7 * hy])]);
  const bore = keySection(w, C.KEY_D + 0.25);
  return shape.subtract(bore).extrude(C.HOME_W);
}

// ---------- suportes ajustáveis do came ----------
// Placa do motor seletor: fica do lado de fora da parede direita, presa por 3 parafusos em
// rasgos verticais e apoiada num parafuso de ajuste por baixo.
function buildMotorPlate(w, p, L, settings) {
  const { Manifold } = w;
  const { x, y, z } = L;
  const x0 = x.rwo, x1 = x.rwo + C.PLATE_T;
  const plate = box(w, x0, x1, y.cam - C.PLATE_HALF, y.cam + C.PLATE_HALF, z.plate0, z.cam + C.NEMA_HOLES / 2 + 6.5);
  const holes = [cylX(w, C.NEMA_PILOT, x0 - 1, x1 + 1, y.cam, z.cam, settings)];
  for (const dy of [-1, 1]) for (const dz of [-1, 1]) {
    const yy = y.cam + dy * C.NEMA_HOLES / 2, zz = z.cam + dz * C.NEMA_HOLES / 2;
    holes.push(cylX(w, 3.4, x0 - 1, x1 + 1, yy, zz, settings), cylX(w, 6.2, x0 - 1, x0 + 3, yy, zz, settings));
  }
  for (const [dy, dz] of C.PLATE_CLAMP) holes.push(cylX(w, 2.6, x0 - 1, x1 - 1.5, y.cam + dy, z.cam + dz, settings));
  return plate.subtract(Manifold.union(holes));
}

// Mancal do came: bloco do lado do acoplador, com a chave de origem presa nele.
function buildCamBlock(w, p, L, settings) {
  const { Manifold } = w;
  const { x, y, z } = L;
  const block = box(w, x.block, x.bho, y.cam - C.BLOCK_HALF, y.cam + C.BLOCK_HALF, z.blockLow, z.blockHigh);
  const holes = [cylX(w, C.STUB_D + 0.4, x.block - 1, x.bho + 1, y.cam, z.cam, settings)];
  for (const [dy, dz] of C.BLOCK_CLAMP) holes.push(cylX(w, 2.6, x.block + 1.5, x.bho + 1, y.cam + dy, z.cam + dz, settings));
  for (const dy of [-1, 1]) holes.push(cylX(w, 2.2, x.block - 1, x.bho + 1, y.cam + dy * C.SWITCH.holes / 2, z.cam + p.homeZ, settings));
  return block.subtract(Manifold.union(holes));
}

// ---------- junção N→1 com sensor de filamento ----------
function buildSplitter(w, p, L, settings) {
  const { Manifold } = w;
  const n = L.N, gap = 7, merge = 40, H = 10, zf = 5;
  const pocket0 = merge + 6, pocket1 = pocket0 + 26;
  const length = pocket1 + 16;
  const width = n * gap + 14;
  const body = box(w, -width / 2, width / 2, 0, length, 0, H);
  const holes = [];
  const segment = (a, b, d) => {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const angle = Math.atan2(-dx, dy) / DEG;
    return w.Manifold.cylinder(Math.hypot(dx, dy), d / 2, d / 2, segmentsFor(d, settings)).rotate([-90, 0, 0]).rotate([0, 0, angle]).translate([a[0], a[1], zf]);
  };
  for (let i = 0; i < n; i++) {
    const xi = (i - (n - 1) / 2) * gap;
    const len = Math.hypot(xi, merge);
    const u = [-xi / len, merge / len];
    holes.push(segment([xi - u[0], -u[1]], [0, merge], 2.1));
    holes.push(segment([xi - u[0], -u[1]], [xi + 12 * u[0], 12 * u[1]], p.ptfeD));
  }
  holes.push(
    cylY(w, 2.1, merge - 1, length + 1, 0, zf, settings),
    cylY(w, p.ptfeD, length - 12, length + 1, 0, zf, settings),
    box(w, 0.5, 0.5 + C.SWITCH.H + 4, pocket0, pocket1, zf - C.SWITCH.T / 2 - 0.2, H + 1),
  );
  const mid = (pocket0 + pocket1) / 2;
  for (const dy of [-1, 1]) {
    const yy = mid + dy * C.SWITCH.holes / 2;
    holes.push(w.Manifold.hull([cylZ(w, 2.2, -1, H, 4.5, yy, settings), cylZ(w, 2.2, -1, H, 10.5, yy, settings)]));
  }
  for (const yy of [8 + width / 6, length - 8]) holes.push(cylZ(w, 3.4, -1, H + 1, -width / 2 + 4.5, yy, settings));
  return toBed(body.subtract(Manifold.union(holes)));
}

// ---------- peças de referência (não impressas) ----------
function buildDrive(w, p, L, settings) {
  const { x, z, drive } = L;
  const parts = [
    cylX(w, drive.d, x.lwi + 1 + p.couplerL / 2, x.rwo - 0.5, 0, z.drive, settings),
    cylX(w, 19, x.lwi + 1, x.lwi + 1 + p.couplerL, 0, z.drive, settings),
  ];
  // MK10: dois flancos com o canal dentado no meio, onde o filamento passa
  for (const xc of x.channel) {
    parts.push(cylX(w, p.gearOD, xc - p.gearL / 2, xc - 1.3, 0, z.drive, settings));
    parts.push(cylX(w, p.gearEff, xc - 1.3, xc + 1.3, 0, z.drive, settings));
    parts.push(cylX(w, p.gearOD, xc + 1.3, xc + p.gearL / 2, 0, z.drive, settings));
  }
  return w.Manifold.union(parts);
}

const nema = (w, x0, x1, yc, zc) => box(w, x0, x1, yc - C.NEMA_HALF, yc + C.NEMA_HALF, zc - C.NEMA_HALF, zc + C.NEMA_HALF);

function buildSwitch(w, p, L) {
  const { x, y, z } = L;
  return box(w, x.block - C.SWITCH.T, x.block, y.cam - C.SWITCH.L / 2, y.cam + C.SWITCH.L / 2, z.cam + p.homeZ - 3, z.cam + p.homeZ - 3 + C.SWITCH.H);
}

// Filamento na prévia: um pouco mais fino que 1,75 mm porque o rolamento já está na posição de aperto.
function buildFilament(w, p, L, k, settings) {
  const d = Math.max(0.8, C.FIL - 2 * p.squeeze - 0.05);
  return cylY(w, d, L.y.in0 - 25, L.y.max + 25, L.x.channel[k], L.z.fil, settings);
}

// ---------- montagem ----------
// Peça na pose de montagem, no referencial do objeto (sem a transformação de mmuPlacement).
export function mmuAssemblyPart(w, p, settings, role, k = 0) {
  const L = mmuLayout(p);
  const k1 = Math.min(Math.max(0, Math.round(k)), L.N - 1);
  const atPivot = (m) => m.translate([0, -L.y.pivot, -L.z.pivot]);
  switch (role) {
    case 'base': return buildBase(w, p, L, settings);
    case 'leftWall': return buildLeftWall(w, p, L, settings);
    case 'bulkhead': return buildBulkhead(w, p, L, settings);
    case 'rightWall': return buildRightWall(w, p, L, settings);
    case 'topBeam': return buildTopBeam(w, p, L, settings);
    case 'camshaft': { const { shaft, top } = buildCamshaft(w, p, L, settings); return onAxis(shaft, top); }
    case 'homeDisc': return onAxis(buildHomeDisc(w, p, L), L.x.home + C.HOME_W / 2);
    case 'arm': return atPivot(buildArm(w, p, L, k1, settings));
    case 'idler': return atPivot(buildIdler(w, p, L, k1, settings));
    case 'motorPlate': return buildMotorPlate(w, p, L, settings);
    case 'camBlock': return buildCamBlock(w, p, L, settings);
    case 'splitter': return buildSplitter(w, p, L, settings);
    case 'drive': return buildDrive(w, p, L, settings);
    case 'pivot': return cylX(w, p.pivotD, L.x.bhi - 4, L.x.rwo, L.y.pivot, L.z.pivot, settings);
    case 'feedMotor': return nema(w, L.x.lwo - 40, L.x.lwo, 0, L.z.drive);
    case 'selMotor': return nema(w, L.x.rwo + C.PLATE_T, L.x.rwo + C.PLATE_T + 40, L.y.cam, L.z.cam);
    case 'switches': return buildSwitch(w, p, L);
    case 'filament': return buildFilament(w, p, L, k1, settings);
  }
  return null;
}

// Aplica a transformação de objeto (giro em X + posição) como a cena faz.
export function placed(m, t) {
  return m.rotate([t.rotation[0], t.rotation[1], t.rotation[2]]).translate(t.position);
}

// ---------- peças para impressão ----------
export function mmuPrintPart(w, p, settings, part) {
  const L = mmuLayout(p);
  switch (part) {
    case 'base': return toBed(buildBase(w, p, L, settings));
    // paredes deitadas com a face −X na mesa (o ressalto do pivô fica para cima)
    case 'leftWall': return sideways(buildLeftWall(w, p, L, settings));
    case 'bulkhead': return sideways(buildBulkhead(w, p, L, settings));
    case 'rightWall': return sideways(buildRightWall(w, p, L, settings));
    case 'topBeam': return toBed(buildTopBeam(w, p, L, settings));
    case 'arm': return sideways(buildArm(w, p, L, 0, settings).translate([-armSpan(L, 0).xa0, 0, 0]));
    case 'camshaft': return buildCamshaft(w, p, L, settings).shaft;
    case 'homeDisc': return buildHomeDisc(w, p, L);
    // placa deitada com a face da parede para baixo; mancal deitado com a face da chave para baixo
    case 'motorPlate': return toBed(buildMotorPlate(w, p, L, settings).rotate([0, -90, 0]));
    case 'camBlock': return toBed(buildCamBlock(w, p, L, settings).rotate([0, 90, 0]));
    case 'splitter': return buildSplitter(w, p, L, settings);
  }
  return null;
}

function buildPlate(w, p, settings) {
  const L = mmuLayout(p);
  const items = [
    ...Array.from({ length: L.N }, () => mmuPrintPart(w, p, settings, 'arm')),
    mmuPrintPart(w, p, settings, 'camshaft'),
    mmuPrintPart(w, p, settings, 'motorPlate'),
    mmuPrintPart(w, p, settings, 'camBlock'),
    mmuPrintPart(w, p, settings, 'homeDisc'),
    mmuPrintPart(w, p, settings, 'splitter'),
  ];
  const out = [];
  let cx = 0, cy = 0, row = 0;
  for (const m of items) {
    const b = m.boundingBox();
    const sx = b.max[0] - b.min[0], sy = b.max[1] - b.min[1];
    if (cx > 0 && cx + sx > 200) { cx = 0; cy += row + 6; row = 0; }
    out.push(m.translate([cx - b.min[0], cy - b.min[1], -b.min[2]]));
    cx += sx + 6;
    row = Math.max(row, sy);
  }
  return w.Manifold.union(out);
}

export const MMU_PRINT_NOTES = {
  base: 'Imprima como está. Os parafusos das paredes entram por baixo (escareados).',
  leftWall: 'Imprima deitada.',
  bulkhead: 'Imprima deitada, com o ressalto do pivô para cima.',
  rightWall: 'Imprima deitada.',
  topBeam: 'Imprima como está, com as fendas das espigas na mesa.',
  arm: 'Imprima deitado, como está. Faça um braço por canal.',
  camshaft: 'Imprima em pé, com o encaixe do motor na mesa. Use brim: a peça é alta e fina.',
  homeDisc: 'Disco de origem: encaixa na ponta em D do eixo de cames, só numa posição.',
  motorPlate: 'Placa do motor seletor: imprima deitada.',
  camBlock: 'Mancal do came: imprima deitado.',
  splitter: 'Imprima como está. Prenda a microchave na janela com a alavanca encostando no filamento.',
  plate: 'Peças menores juntas. Base, paredes e viga saem separadas.',
};

export function buildMmu(w, p, settings) {
  const part = p.part === 'frame' ? 'base' : p.part || 'base';
  const { warnings } = mmuSummary(p);
  const notes = [...warnings];
  let m;
  if (p.pose === 'print' || part === 'plate') {
    m = part === 'plate' ? buildPlate(w, p, settings) : mmuPrintPart(w, p, settings, part);
    if (MMU_PRINT_NOTES[part]) notes.push(MMU_PRINT_NOTES[part]);
  } else m = mmuAssemblyPart(w, p, settings, part, p.channel);
  if (!m) throw new Error(`Peça desconhecida: ${part}`);
  return { m, warnings: notes, meta: {} };
}

export { mmuPlacement };
