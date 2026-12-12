// Seletor de filamentos (MMU) com cames excêntricos circulares, sem molas.
// Um NEMA 17 gira o eixo de cames (seletor) e outro gira o eixo de tração com uma engrenagem
// MK10 por canal. Cada braço é uma alavanca simples: pivô atrás, rolamento sobre o filamento
// e, logo à frente do rolamento, o came apertando o braço para baixo. Nos canais soltos o
// braço só fica apoiado no filamento. O eixo de cames fica em dois suportes que sobem e
// descem por parafusos: é assim que se regula o aperto.
// Este módulo é compartilhado: medidas, posições das peças, simulação, resumo e firmware.

const mm = (key, label, value, min, max, step) => ({ key, label, type: 'num', unit: 'mm', default: value, min, max, step });
const choice = (key, label, value, options, showIf) => ({
  key, label, type: 'select', default: value, options: options.map(([value, label]) => ({ value, label })), showIf,
});
const never = () => false;

// Rolamentos aceitos no braço (d = furo, D = externo, B = largura).
export const MMU_BEARINGS = {
  623: { d: 3, D: 10, B: 4, label: '623ZZ (3×10×4)' },
  624: { d: 4, D: 13, B: 5, label: '624ZZ (4×13×5)' },
  625: { d: 5, D: 16, B: 5, label: '625ZZ (5×16×5)' },
  MR105: { d: 5, D: 10, B: 4, label: 'MR105ZZ (5×10×4)' },
};
// Barra de tração e rolamento das paredes para cada furo de engrenagem.
export const MMU_DRIVE = {
  5: { d: 5, D: 16, B: 5, bearing: '625ZZ' },
  7: { d: 7, D: 22, B: 7, bearing: '627ZZ' },
  8: { d: 8, D: 22, B: 7, bearing: '608ZZ' },
};
export const MMU_COLORS = ['#a35cff', '#ff9f1a', '#2ecc71', '#3ba7ff', '#ff4d6d', '#f1c40f'];

// Papéis das peças. print = sai no pacote de impressão; os outros são só referência.
// rides: acompanha a altura ajustável do came.
export const MMU_ROLES = {
  base: { label: 'Base do chassi', print: true, color: '#3b4352' },
  leftWall: { label: 'Parede do motor de tração', print: true, color: '#66758c' },
  bulkhead: { label: 'Parede interna', print: true, color: '#66758c' },
  rightWall: { label: 'Parede do motor seletor', print: true, color: '#66758c' },
  topBeam: { label: 'Viga de cima', print: true, color: '#2f9e8f' },
  camshaft: { label: 'Eixo de cames', print: true, rides: true, color: '#f0a830' },
  arm: { label: 'Braço', print: true, perChannel: true, color: '#e5484d' },
  motorPlate: { label: 'Placa do motor seletor', print: true, rides: true, color: '#8fa0b8' },
  camBlock: { label: 'Mancal do came', print: true, rides: true, color: '#8fa0b8' },
  homeDisc: { label: 'Disco de origem', print: true, rides: true, color: '#f0a830' },
  splitter: { label: 'Junção com sensor', print: true, color: '#e5484d' },
  idler: { label: 'Rolamento do braço', perChannel: true, color: '#c4c9d1' },
  drive: { label: 'Eixo de tração com MK10', color: '#c9b27a' },
  pivot: { label: 'Eixo dos braços', color: '#a0a7b4' },
  feedMotor: { label: 'Motor de tração', color: '#4a5058' },
  selMotor: { label: 'Motor seletor', rides: true, color: '#4a5058' },
  switches: { label: 'Chave de origem', rides: true, color: '#30343a' },
  filament: { label: 'Filamento', perChannel: true },
};

export const mmuDefinition = {
  label: 'Seletor de filamentos (MMU)', group: 'Projetos simples',
  params: [
    choice('part', 'Peça', 'base', Object.entries(MMU_ROLES).map(([k, r]) => [k, r.label]).concat([['plate', 'Peças menores juntas']]), never),
    choice('pose', 'Posição', 'assembly', [['assembly', 'Montagem'], ['print', 'Impressão']], never),
    { key: 'channel', label: 'Canal', type: 'int', default: 0, min: 0, max: 5, showIf: never },
    { key: 'channels', label: 'Canais (filamentos)', type: 'int', default: 4, min: 2, max: 6 },
    { key: 'neutral', label: 'Posição neutra (todos os braços soltos)', type: 'bool', default: true },
    mm('camOffset', 'Altura do came (ajuste pelos parafusos)', 0, -1.5, 1.5, 0.1),
    mm('camAdjust', 'Curso do ajuste de altura (para cada lado)', 1.5, 0.5, 4, 0.5),
    mm('pitch', 'Distância entre canais', 18, 14, 30, 0.5),
    mm('camD', 'Diâmetro do came', 20, 12, 26, 0.5),
    mm('camE', 'Excentricidade do came (furo deslocado)', 4, 1.5, 6, 0.1),
    mm('camW', 'Largura do came', 5, 4, 10, 0.5),
    mm('squeeze', 'Aperto do rolamento no filamento', 0.3, 0, 1, 0.05),
    mm('pivotY', 'Braço: pivô até o rolamento', 16, 10, 30, 0.5),
    mm('camY', 'Braço: rolamento até o came', 12, 8, 24, 0.5),
    choice('bearing', 'Rolamento do braço (prensa o filamento)', '623', Object.entries(MMU_BEARINGS).map(([k, b]) => [k, b.label])),
    mm('pivotD', 'Eixo dos braços (barra lisa ou rosca)', 4, 3, 5, 0.1),
    mm('gearEff', 'Diâmetro efetivo da engrenagem MK10', 10.6, 6, 14, 0.1),
    mm('gearOD', 'Diâmetro externo da engrenagem MK10', 11, 7, 15, 0.1),
    mm('gearL', 'Comprimento da engrenagem MK10', 11, 6, 16, 0.5),
    choice('driveD', 'Furo da MK10 / barra de tração', '5', [['5', '5 mm (rolamento 625)'], ['7', '7 mm (rolamento 627)'], ['8', '8 mm (rolamento 608)']]),
    mm('ptfeD', 'Furo do tubo PTFE', 4.25, 3.9, 6.5, 0.05),
    mm('couplerL', 'Comprimento do acoplador', 25, 18, 32, 0.5),
    mm('wall', 'Espessura das paredes', 6, 4, 10, 0.5),
    mm('homeZ', 'Chave de origem: furos acima do eixo', 14, 13.5, 24, 0.5),
    mm('loadMm', 'Firmware: do sensor até a extrusora', 60, 0, 2000, 1),
  ],
};
// Parâmetros que valem para o conjunto inteiro (o resto diz qual peça é qual).
export const MMU_SHARED = mmuDefinition.params.filter((d) => !['part', 'pose', 'channel'].includes(d.key));

const FIL = 1.75;
const NEMA_HALF = 42.3 / 2;
export const MMU_CONST = {
  FIL, NEMA_HALF, NEMA_HOLES: 31, NEMA_PILOT: 22.6, SHAFT_L: 24,
  BASE: 5, BULKHEAD: 6, HOME_GAP: 4, ZD: 24,
  PLATE_T: 7, PLATE_HALF: 26, BEAM_H: 10, BEAM_HALF: 8, TENON: 3, PLATE_CLAMP: [[-22, 10], [22, 10], [22, -10]],
  BLOCK_T: 8, BLOCK_HALF: 13, BLOCK_CLAMP: [[-9.5, 7], [9.5, 7]],
  STUB_D: 8, KEY_D: 7, HOME_W: 4,
  SWITCH: { L: 20, H: 10.3, T: 6.4, holes: 9.5 },
};

// Todas as cotas do mecanismo (X = ao longo dos eixos, Y = caminho do filamento, Z = para
// cima), com o came na altura nominal. Pose de referência dos braços: canal apertado.
export function mmuLayout(p) {
  const N = Math.round(p.channels);
  const C = MMU_CONST;
  const B = MMU_BEARINGS[p.bearing] || MMU_BEARINGS[623];
  const drive = MMU_DRIVE[p.driveD] || MMU_DRIVE[5];
  const rB = B.D / 2;
  const W = p.wall;
  const pitch = p.pitch;
  const R = p.camD / 2, e = p.camE;
  const adj = p.camAdjust;
  const positions = N + (p.neutral ? 1 : 0);
  const step = 360 / positions;
  const select = Array.from({ length: N }, (_, k) => (k + (p.neutral ? 1 : 0)) * step);
  const armHalf = B.d / 2 + 0.15 + 2.4;
  const coreR = Math.min(6.5, R - e - 0.5);

  const x = {};
  x.lwo = 0; x.lwi = W;
  x.cz = p.couplerL + 4;
  x.bho = W + x.cz; x.bhi = x.bho + C.BULKHEAD;
  x.x0 = x.bhi + C.HOME_GAP;
  x.channel = Array.from({ length: N }, (_, k) => x.x0 + (k + 0.5) * pitch);
  x.rwi = x.x0 + N * pitch + 0.3; x.rwo = x.rwi + W;
  x.block = x.bho - C.BLOCK_T;
  x.home = x.block - C.SWITCH.T / 2;

  const y = {};
  y.pivot = -p.pivotY;
  // o came precisa passar por cima do rolamento, que sai 1 mm acima do braço
  y.cam = Math.max(p.camY, rB + 2);
  y.armRear = y.pivot - (p.pivotD / 2 + 3);
  y.armFront = y.cam + 7;
  y.in1 = y.armRear - 1.5; y.in0 = y.in1 - 10;
  y.out0 = y.armFront + 1.5;
  y.max = Math.max(y.out0 + 10, y.cam + C.PLATE_HALF + 1);
  y.gap = p.gearOD / 2 + 1.5;
  y.railTip = 4.5;

  const z = {};
  z.drive = C.ZD;
  z.fil = z.drive + p.gearEff / 2 + FIL / 2;
  z.idler = z.fil + FIL / 2 - p.squeeze + rB;
  z.pivot = z.idler;
  z.armTop = z.idler + armHalf;
  z.cam = z.armTop + R + e;
  z.rail = z.fil + 1.9;
  z.pedestal = z.fil - 2;
  z.block = z.fil + 4.5;
  z.plate0 = z.cam - C.NEMA_HOLES / 2 - 4.5;
  z.plate1 = z.cam + C.NEMA_HOLES / 2 + 4.5;
  z.blockLow = z.cam - 9;
  z.blockHigh = z.cam + p.homeZ + 4;
  z.switchTop = z.cam + p.homeZ - 3 + C.SWITCH.H;
  // paredes e viga de cima: a viga fica acima de tudo que sobe com o ajuste
  z.top = Math.max(z.plate1, z.blockHigh, z.switchTop) + adj + 1.5;
  z.beamTop = z.top + C.BEAM_H;

  // Alavanca: quanto o rolamento desce para cada mm que o came empurra.
  const ratio = p.pivotY / (p.pivotY + y.cam);
  return { N, B, rB, W, R, e, adj, pitch, positions, step, select, armHalf, coreR, drive, x, y, z, ratio };
}

const DEG = Math.PI / 180;

// Ângulo do braço (graus, positivo = sobe) com o eixo de cames girado theta e o came na
// altura do ajuste. O braço fica apoiado no filamento (sobe o "aperto"); o came o empurra
// para baixo. Valor negativo = o came empurra mais que o aperto nominal.
export function armLift(p, L, k, theta) {
  const A = (theta - L.select[k]) * DEG; // 0 = excêntrico para baixo, apertando
  const cy = L.y.cam - L.e * Math.sin(A), cz = L.z.cam + (p.camOffset || 0) - L.e * Math.cos(A);
  const py = L.y.pivot, pz = L.z.pivot;
  const rest = Math.asin(Math.min(1, p.squeeze / p.pivotY));
  // fundo do came visto pelo braço girado b
  const clearance = (b) => {
    const dy = cy - py, dz = cz - pz;
    return pz - dy * Math.sin(b) + dz * Math.cos(b) - L.R - L.z.armTop;
  };
  if (clearance(rest) >= 0) return rest / DEG;
  let lo = -0.3, hi = rest;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (clearance(mid) >= 0) lo = mid; else hi = mid;
  }
  return lo / DEG;
}

// Aperto real do rolamento no filamento (mm) e folga do came acima do braço solto.
export function channelState(p, L, k, theta) {
  const lift = armLift(p, L, k, theta);
  const rest = Math.asin(Math.min(1, p.squeeze / p.pivotY)) / DEG;
  const pressing = lift < rest - 1e-6;
  const squeeze = pressing ? p.squeeze - p.pivotY * Math.sin(lift * DEG) : 0;
  const A = (theta - L.select[k]) * DEG;
  const camLow = L.z.cam + (p.camOffset || 0) - L.e * Math.cos(A) - L.R;
  const armTopFree = L.z.armTop + (L.y.cam - L.y.pivot) * Math.sin(rest * DEG);
  return { lift, pressing, squeeze, gap: pressing ? 0 : camLow - armTopFree };
}

// Transformação de cada peça na montagem. Braço e rolamento giram em volta do pivô; o eixo
// de cames e o disco de origem giram em volta do eixo; tudo que segura o came sobe e desce
// com o ajuste.
export function mmuPlacement(p, role, k, theta, L = mmuLayout(p)) {
  const T = (position = [0, 0, 0], rotation = [0, 0, 0]) => ({ position, rotation, scale: [1, 1, 1] });
  const dz = MMU_ROLES[role]?.rides ? p.camOffset || 0 : 0;
  if (['arm', 'idler'].includes(role)) return T([0, L.y.pivot, L.z.pivot], [Math.max(0, armLift(p, L, k, theta)), 0, 0]);
  if (role === 'camshaft' || role === 'homeDisc') return T([0, L.y.cam, L.z.cam + dz], [-theta, 0, 0]);
  if (role === 'splitter') return T([L.x.rwo / 2 - 20, L.y.max + 20, 0]);
  return T([0, 0, dz]);
}

// Situação de cada canal com o seletor em theta (para a simulação).
export function mmuState(p, theta, L = mmuLayout(p)) {
  return L.select.map((_, k) => channelState(p, L, k, theta));
}

export function mmuSummary(p) {
  const L = mmuLayout(p);
  const at = L.select[0];
  const neighbor = channelState(p, L, 0, at + L.step).gap;
  const pressed = channelState(p, L, 0, at);
  let window = 0;
  while (window < 180 && channelState(p, L, 0, at + window + 0.5).pressing) window += 0.5;
  const slope = Math.atan((L.R + L.e - L.coreR) / camChamfer(p, L)) / DEG;
  const minSq = p.squeeze - L.adj * L.ratio, maxSq = p.squeeze + L.adj * L.ratio;
  const rows = [
    ['Ângulo entre posições', `${fmt(L.step)}°`],
    ['Posições do seletor', [p.neutral ? 'neutro 0°' : null, ...L.select.map((a, k) => `T${k + 1} ${fmt(a)}°`)].filter(Boolean).join(' · ')],
    ['Canal aperta até', `±${fmt(window)}° da posição`],
    ['Aperto agora', `${fmt(pressed.squeeze, 2)} mm`],
    ['Ajuste dos parafusos', `${fmt(Math.max(0, minSq), 2)} a ${fmt(maxSq, 2)} mm de aperto`],
    ['Came acima dos braços soltos', `${fmt(neighbor, 2)} mm no vizinho`],
    ['Alavanca (rolamento ÷ came)', fmt(L.ratio, 2)],
    ['Conjunto montado', `${fmt(L.x.rwo + MMU_CONST.PLATE_T)} × ${fmt(L.y.max - L.y.in0)} × ${fmt(L.z.beamTop)} mm`],
    ['Maior peça do chassi', `${fmt(L.x.rwo)} × ${fmt(L.y.max - L.y.in0)} mm (base)`],
  ];
  const warnings = [];
  if (neighbor < 0.6) warnings.push('O came passa a menos de 0,6 mm dos braços vizinhos: aumente a excentricidade.');
  if (L.step - 2 * window < 4) warnings.push('A faixa de aperto de um canal encosta na do vizinho: aumente a excentricidade ou use menos canais.');
  if (!pressed.pressing) warnings.push('Com essa altura do came o canal escolhido não aperta: abaixe o came.');
  const low = { ...p, camOffset: -L.adj };
  if (channelState(low, L, 0, at + L.step).pressing) warnings.push('Com o came no ponto mais baixo do ajuste, os canais vizinhos também apertam: reduza o curso do ajuste ou aumente a excentricidade.');
  if (slope > 62) warnings.push(`Os chanfros sob os cames ficam com ${fmt(slope, 0)}° de inclinação: aumente a distância entre canais ou diminua a largura do came.`);
  return { layout: L, rows, warnings, bom: mmuBom(p, L) };
}

// Comprimento do chanfro sob cada came: não pode passar da largura do próprio braço.
export const camChamfer = (p, L) => Math.max(1, Math.min(L.R + L.e - L.coreR, (L.pitch - 1 - p.camW) / 2 - 0.3));

function mmuBom(p, L) {
  const n = L.N;
  const feedRod = L.x.rwo - 0.5 - (L.x.lwi + 1 + p.couplerL / 2);
  const pivotRod = L.x.rwo - (L.x.bhi - 4);
  return [
    ['Motores NEMA 17', 2],
    [`Engrenagens MK10 (furo ${L.drive.d} mm)`, n],
    [`Rolamentos ${p.bearing} nos braços`, n],
    [`Rolamentos ${L.drive.bearing} no eixo de tração`, 2],
    [`Barra de ${L.drive.d} mm para tração: ${Math.round(feedRod)} mm`, 1],
    [`Barra ou rosca de ${fmt(p.pivotD)} mm para os braços: ${Math.round(pivotRod)} mm`, 1],
    [`Acoplador flexível 5×${L.drive.d}`, 1],
    [`Parafusos M${L.B.d} × ${Math.ceil(p.pitch)} + porca (eixo do rolamento)`, n],
    ['Parafusos M3 × 8 (motores)', 8],
    ['Parafusos M3 × 12 (placa do seletor e mancal do came)', 5],
    ['Parafusos M3 × 12 escareados (base nas paredes)', 6],
    ['Parafusos M3 × 20 (viga de cima nas paredes)', 3],
    ['Parafusos M3 × 16 + porca (ajuste da altura do came, descem pela viga)', 2],
    ['Parafuso sem cabeça M3 (trava do eixo de cames)', 1],
    ['Microchaves com alavanca de 20 × 10 mm', 2],
    ['Graxa ou vaselina nos cames', '—'],
  ];
}

const fmt = (v, d = 1) => Number(v.toFixed(d)).toLocaleString('pt-BR');

// Firmware para Arduino UNO. Suporta o shield de motor L293D (biblioteca AFMotor) e drivers
// STEP/DIR (A4988/DRV8825 num CNC Shield V3). Os números vêm do projeto atual.
export function mmuFirmware(p) {
  const L = mmuLayout(p);
  const angles = L.select.map((a) => a.toFixed(2)).join(', ');
  return `// Seletor de filamentos (MMU) gerado pelo PrintForge
// Canais: ${L.N} · ${p.neutral ? 'posição neutra em 0° (origem)' : 'origem = canal T0'} · ${L.step.toFixed(1)}° entre posições
//
// LIGAÇÕES
//   Sensor de origem (chave do eixo de cames): A0 e GND
//   Sensor de filamento (chave da junção):      A1 e GND
//   Chaves normalmente abertas: fechada = LOW.
//
// DRIVER 1: shield de motores L293D (Adafruit Motor Shield v1)
//   Instale "Adafruit Motor Shield library" (AFMotor) no Gerenciador de Bibliotecas.
//   Tração: M1+M2. Seletor: M3+M4.
//   ATENÇÃO: o L293D não limita corrente (máx. 0,6 A por bobina). Um 17HS4401 (1,7 A, 1,5 Ω)
//   queima o L293D. Só use o DRIVER 1 com NEMA 17 de alta impedância (20 Ω ou mais).
// DRIVER 2 (padrão): A4988 ou DRV8825 num CNC Shield V3, 1/16 de passo.
//   Tração no slot X, seletor no slot Y. Para o 17HS4401, regule o Vref para cerca de 0,8 a 1 A.
//
// COMANDOS (Serial 115200, um por linha)
//   H      procura a origem${p.neutral ? ' e fica no neutro' : ''}
//   T<n>   seleciona o canal n (1 a ${L.N})
//   L      carrega o canal: avança até o sensor e mais LOAD_MM
//   U      descarrega: recua até liberar o sensor e mais UNLOAD_MM
//   C<n>   troca completa: U, T<n>, L (n de 1 a ${L.N})
//   F<mm>  move o filamento do canal atual (negativo = recua)
${p.neutral ? '//   N      vai para o neutro (todos os braços soltos)\n' : ''}//   M      desliga os motores
//   S      mostra o estado
// Se T2 e T${L.N} saírem trocados, inverta SEL_DIR. Se o filamento andar ao contrário, inverta FEED_DIR.

#define DRIVER 2

const int CHANNELS = ${L.N};
const bool HAS_NEUTRAL = ${p.neutral ? 'true' : 'false'};
const float SELECT_DEG[CHANNELS] = { ${angles} };
const float GEAR_DIAMETER = ${p.gearEff.toFixed(2)};  // diâmetro efetivo da MK10 (calibre aqui)
const float LOAD_MM = ${Math.round(p.loadMm)};          // do sensor da junção até a extrusora
const float UNLOAD_MM = 40;        // recuo depois de liberar o sensor (passa da junção)
const float SEARCH_MM = 600;       // limite de busca do sensor
const int SEL_DIR = 1, FEED_DIR = 1;
const unsigned SEL_US = 4000;      // intervalo entre passos do seletor (aumente se pular passos)
const unsigned FEED_US = 1800;     // intervalo entre passos da tração

const int HOME_PIN = A0, FIL_PIN = A1;

#if DRIVER == 1
#include <AFMotor.h>
AF_Stepper feedMotor(200, 1);
AF_Stepper selMotor(200, 2);
const long STEPS_REV = 400;  // meio passo (INTERLEAVE)
void stepSel(int d) { selMotor.onestep(d * SEL_DIR > 0 ? FORWARD : BACKWARD, INTERLEAVE); }
void stepFeed(int d) { feedMotor.onestep(d * FEED_DIR > 0 ? FORWARD : BACKWARD, INTERLEAVE); }
void motorsOff() { feedMotor.release(); selMotor.release(); }
void motorsOn() {}
void feedIdle() { feedMotor.release(); }  // a tração não precisa segurar parada
#else
const int FEED_STEP = 2, FEED_DIRPIN = 5, SEL_STEP = 3, SEL_DIRPIN = 6, ENABLE = 8;
const long STEPS_REV = 3200;  // 1/16 de passo
void pulse(int stepPin, int dirPin, int d) {
  digitalWrite(dirPin, d > 0 ? HIGH : LOW);
  digitalWrite(stepPin, HIGH); delayMicroseconds(3); digitalWrite(stepPin, LOW);
}
void stepSel(int d) { pulse(SEL_STEP, SEL_DIRPIN, d * SEL_DIR); }
void stepFeed(int d) { pulse(FEED_STEP, FEED_DIRPIN, d * FEED_DIR); }
void motorsOff() { digitalWrite(ENABLE, HIGH); }
void motorsOn() { digitalWrite(ENABLE, LOW); }
void feedIdle() {}
#endif

const float STEPS_MM = STEPS_REV / (3.14159265 * GEAR_DIAMETER);
long selPos = 0;          // passos a partir da origem (0 a STEPS_REV - 1)
bool homed = false;
int channel = -1;         // 0 a CHANNELS - 1; -1 = neutro ou desconhecido
bool loaded = false;

bool pressed(int pin) { return digitalRead(pin) == LOW; }
unsigned feedUs() { return STEPS_REV > 1000 ? FEED_US / 8 : FEED_US; }
unsigned selUs() { return STEPS_REV > 1000 ? SEL_US / 8 : SEL_US; }

void moveSel(long steps) {
  int d = steps > 0 ? 1 : -1;
  for (long i = 0; i < abs(steps); i++) { stepSel(d); delayMicroseconds(selUs()); }
  selPos = ((selPos + steps) % STEPS_REV + STEPS_REV) % STEPS_REV;
}

// Gira até a chave, mede o ressalto inteiro e para no meio dele.
bool home() {
  motorsOn();
  long limit = STEPS_REV * 2, n = 0;
  while (pressed(HOME_PIN) && n++ < limit) { stepSel(1); delayMicroseconds(selUs()); }
  n = 0;
  while (!pressed(HOME_PIN) && n++ < limit) { stepSel(1); delayMicroseconds(selUs()); }
  if (n >= limit) return false;
  long width = 0;
  while (pressed(HOME_PIN) && width < STEPS_REV / 2) { stepSel(1); delayMicroseconds(selUs()); width++; }
  for (long i = 0; i < width / 2; i++) { stepSel(-1); delayMicroseconds(selUs()); }
  selPos = 0;
  homed = true;
  channel = HAS_NEUTRAL ? -1 : 0;
  return true;
}

void goToDeg(float deg) {
  long target = lround(deg / 360.0 * STEPS_REV) % STEPS_REV;
  long diff = target - selPos;
  if (diff > STEPS_REV / 2) diff -= STEPS_REV;
  if (diff < -STEPS_REV / 2) diff += STEPS_REV;
  moveSel(diff);
}

bool selectChannel(int n) {
  if (n < 0 || n >= CHANNELS) return false;
  if (!homed && !home()) return false;
  goToDeg(SELECT_DEG[n]);
  channel = n;
  return true;
}

// Move o filamento; para cedo se o sensor chegar ao estado pedido (wantSensor 1 = acionado, 0 = livre).
bool feed(float mmDist, int wantSensor) {
  long steps = lround(fabs(mmDist) * STEPS_MM);
  int d = mmDist > 0 ? 1 : -1;
  for (long i = 0; i < steps; i++) {
    if (wantSensor >= 0 && pressed(FIL_PIN) == (wantSensor == 1)) { feedIdle(); return true; }
    stepFeed(d);
    delayMicroseconds(feedUs());
  }
  feedIdle();
  return wantSensor < 0;
}

bool load() {
  if (channel < 0) return false;
  if (!feed(SEARCH_MM, 1)) return false;
  feed(LOAD_MM, -1);
  loaded = true;
  return true;
}

bool unload() {
  if (channel < 0) return false;
  if (!feed(-SEARCH_MM, 0)) return false;
  feed(-UNLOAD_MM, -1);
  loaded = false;
  return true;
}

void reply(bool ok, const char *msg) {
  Serial.println(ok ? "ok" : msg);
}

void setup() {
  Serial.begin(115200);
  pinMode(HOME_PIN, INPUT_PULLUP);
  pinMode(FIL_PIN, INPUT_PULLUP);
#if DRIVER == 2
  pinMode(FEED_STEP, OUTPUT); pinMode(FEED_DIRPIN, OUTPUT);
  pinMode(SEL_STEP, OUTPUT); pinMode(SEL_DIRPIN, OUTPUT); pinMode(ENABLE, OUTPUT);
#endif
  motorsOff();
  Serial.println("MMU pronto");
}

void loop() {
  if (!Serial.available()) return;
  String line = Serial.readStringUntil('\\n');
  line.trim();
  if (!line.length()) return;
  char cmd = toupper(line[0]);
  String arg = line.substring(1);
  motorsOn();
  switch (cmd) {
    case 'H': reply(home(), "erro: origem não encontrada"); break;
    case 'T': reply(selectChannel(arg.toInt() - 1), "erro: canal inválido"); break;
    case 'L': reply(load(), "erro: sensor não acionou"); break;
    case 'U': reply(unload(), "erro: sensor não liberou"); break;
    case 'C': {
      int n = arg.toInt() - 1;
      bool ok = (!loaded || unload()) && selectChannel(n) && load();
      reply(ok, "erro: troca falhou");
      break;
    }
    case 'F': feed(arg.toFloat(), -1); reply(true, ""); break;
    case 'N': if (HAS_NEUTRAL) { goToDeg(0); channel = -1; } reply(HAS_NEUTRAL, "erro: sem neutro"); break;
    case 'M': motorsOff(); reply(true, ""); return;
    case 'S':
      Serial.print("canal="); Serial.print(channel + 1);
      Serial.print(" carregado="); Serial.print(loaded);
      Serial.print(" origem="); Serial.print(pressed(HOME_PIN));
      Serial.print(" filamento="); Serial.println(pressed(FIL_PIN));
      break;
    default: reply(false, "erro: comando desconhecido");
  }
  // O seletor fica energizado enquanto um canal está escolhido; no neutro tudo desliga.
  if (channel < 0) motorsOff();
}
`;
}
