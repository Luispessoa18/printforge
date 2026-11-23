// Biblioteca de componentes eletrônicos (mm). Medidas típicas dos módulos mais comuns; clones variam,
// então confira furação e conectores do seu exemplar antes de imprimir a caixa.
// Coordenadas a partir do canto inferior esquerdo da placa, PCB com a face de baixo em Z = 0.
//   w × h      contorno da placa (X × Y)   t  espessura da PCB (ou do corpo, em peças sem PCB)
//   up         altura dos componentes acima da PCB   below  pinos/componentes abaixo da PCB
//   holes      [x, y, Ø]
//   conns      conectores: side '-x' | '+x' | '-y' | '+y' | 'top', a0..a1 ao longo da borda (ou x0..x1/y0..y1 no topo),
//              z0..z1 acima da face de baixo da PCB, out = quanto passa da borda
//   window     área visível do display (no topo)
// Peças de painel (kind 'panel') são só recortes: shape { circle d } | { rect w h r }.

const conn = (name, side, a0, a1, z0, z1, out = 0) => ({ name, side, a0, a1, z0, z1, out });
const inset = (w, h, i, d) => [[i, i, d], [w - i, i, d], [i, h - i, d], [w - i, h - i, d]];

export const ELECTRONICS = {
  // ---------- microcontroladores ----------
  uno: {
    label: 'Arduino Uno', cat: 'Microcontroladores', kind: 'board', w: 68.6, h: 53.3, t: 1.6, up: 13, below: 2,
    holes: [[14, 2.5, 3.2], [15.3, 50.7, 3.2], [66.1, 7.6, 3.2], [66.1, 35.5, 3.2]],
    conns: [conn('USB-B', '-x', 31.8, 43.8, 1.6, 12.6, 6.3), conn('Jack DC', '-x', 3.3, 12.3, 1.6, 12.6, 1.8)],
  },
  mega: {
    label: 'Arduino Mega 2560', cat: 'Microcontroladores', kind: 'board', w: 101.6, h: 53.3, t: 1.6, up: 13, below: 2,
    holes: [[14, 2.5, 3.2], [15.3, 50.7, 3.2], [66.1, 7.6, 3.2], [66.1, 35.5, 3.2], [90.2, 50.7, 3.2], [96.5, 2.5, 3.2]],
    conns: [conn('USB-B', '-x', 31.8, 43.8, 1.6, 12.6, 6.3), conn('Jack DC', '-x', 3.3, 12.3, 1.6, 12.6, 1.8)],
  },
  orangepi5: {
    label: 'Orange Pi 5', cat: 'Microcontroladores', kind: 'board', w: 100, h: 62, t: 1.6, up: 18, below: 3,
    holes: [[3.5, 3.5, 3], [96.5, 3.5, 3], [3.5, 58.5, 3], [96.5, 58.5, 3]],
    conns: [
      conn('USB-C alimentação', '-x', 5, 14, 1.6, 5.6, 2),
      conn('HDMI', '-x', 22, 37, 1.6, 8.6, 2),
      conn('Ethernet', '+x', 5, 22, 1.6, 15.6, 3),
      conn('USB', '+x', 31, 55, 1.6, 16.6, 3),
    ],
    note: 'Preset dimensional típico do Orange Pi 5; confirme a revisão e a posição dos conectores da sua placa.',
  },
  nano: {
    label: 'Arduino Nano', cat: 'Microcontroladores', kind: 'board', w: 18, h: 43.2, t: 1.6, up: 4.5, below: 8.5,
    holes: [[1.27, 1.27, 1.7], [16.73, 1.27, 1.7], [1.27, 41.93, 1.7], [16.73, 41.93, 1.7]],
    conns: [conn('Mini-USB', '+y', 5.2, 12.8, 1.6, 5.6, 1.5)],
  },
  esp32: {
    label: 'ESP32 DevKit (30 pinos)', cat: 'Microcontroladores', kind: 'board', w: 28.3, h: 51.4, t: 1.6, up: 4.5, below: 8.5,
    holes: [],
    conns: [conn('Micro-USB', '-y', 10.2, 18.2, 1.6, 4.6, 1)],
  },
  nodemcu: {
    label: 'ESP8266 NodeMCU (v2)', cat: 'Microcontroladores', kind: 'board', w: 26, h: 48, t: 1.6, up: 4.5, below: 8.5,
    holes: inset(26, 48, 2.5, 3),
    conns: [conn('Micro-USB', '-y', 9, 17, 1.6, 4.6, 1)],
  },
  pico: {
    label: 'Raspberry Pi Pico', cat: 'Microcontroladores', kind: 'board', w: 21, h: 51, t: 1, up: 3, below: 0,
    holes: [[4.8, 2, 2.1], [16.2, 2, 2.1], [4.8, 49, 2.1], [16.2, 49, 2.1]],
    conns: [conn('Micro-USB', '+y', 6.5, 14.5, 1, 4, 1.3)],
  },
  // ---------- drivers ----------
  a4988: {
    label: 'Driver A4988', cat: 'Drivers', kind: 'board', w: 15.24, h: 20.32, t: 1.6, up: 11, below: 8.5, holes: [],
    conns: [], note: 'Sem furos: vai num soquete de pinos. Deixe espaço acima para o dissipador.',
  },
  drv8825: {
    label: 'Driver DRV8825', cat: 'Drivers', kind: 'board', w: 15.24, h: 20.32, t: 1.6, up: 11, below: 8.5, holes: [],
    conns: [], note: 'Sem furos: vai num soquete de pinos. Deixe espaço acima para o dissipador.',
  },
  uln2003: {
    label: 'Módulo ULN2003', cat: 'Drivers', kind: 'board', w: 35, h: 32, t: 1.6, up: 13, below: 2,
    holes: inset(35, 32, 2.5, 3),
    conns: [{ name: 'Conector do motor', side: 'top', x0: 11, x1: 24, y0: 24, y1: 30, z0: 1.6, z1: 9 }],
  },
  l298n: {
    label: 'Driver L298N', cat: 'Drivers', kind: 'board', w: 43, h: 43, t: 1.6, up: 27, below: 2,
    holes: inset(43, 43, 3, 3.2),
    conns: [conn('Borne motor A', '-x', 12, 22, 1.6, 11.6), conn('Borne motor B', '+x', 12, 22, 1.6, 11.6), conn('Borne de alimentação', '-y', 6, 22, 1.6, 11.6)],
  },
  tb6612: {
    label: 'Ponte H TB6612FNG', cat: 'Drivers', kind: 'board', w: 20.3, h: 15.2, t: 1.6, up: 2, below: 8.5, holes: [], conns: [],
    note: 'Sem furos: vai num soquete de pinos.',
  },
  // ---------- sensores e chaves ----------
  limitSwitch: {
    label: 'Microchave fim de curso (KW12)', cat: 'Sensores', kind: 'board', w: 20, h: 10.3, t: 6.4, up: 0, below: 0,
    holes: [[5.25, 3, 2.35], [14.75, 3, 2.35]],
    conns: [{ name: 'Alavanca', side: '+y', a0: 2, a1: 18, z0: 0, z1: 6.4, out: 8 }],
    note: 'Corpo deitado: os furos atravessam a espessura de 6,4 mm.',
  },
  ir: {
    label: 'Sensor de obstáculo IR (FC-51)', cat: 'Sensores', kind: 'board', w: 31, h: 14, t: 1.6, up: 6, below: 2.5,
    holes: [[3, 7, 3]], conns: [{ name: 'LEDs IR', side: '+x', a0: 2, a1: 12, z0: 1.6, z1: 7.6, out: 3 }],
  },
  inductive: {
    label: 'Sensor indutivo M12 (LJ12A3-4)', cat: 'Sensores', kind: 'panel', shape: { circle: true, d: 12.3 }, depth: 60,
    note: 'Preso por duas porcas M12: o recorte é um furo de 12,3 mm.',
  },
  // ---------- displays ----------
  oled096: {
    label: 'Display OLED 0,96" I2C', cat: 'Displays', kind: 'board', w: 27.3, h: 27.8, t: 1.2, up: 2.6, below: 2.5,
    holes: inset(27.3, 27.8, 1.9, 2),
    window: { x0: 2.8, y0: 8.5, x1: 24.5, y1: 20.5 },
    conns: [{ name: 'Pinos', side: 'top', x0: 8.5, x1: 18.8, y0: 23.5, y1: 26.5, z0: 1.2, z1: 3 }],
  },
  lcd1602: {
    label: 'Display LCD 16×2 (1602)', cat: 'Displays', kind: 'board', w: 80, h: 36, t: 1.6, up: 7.8, below: 3,
    holes: inset(80, 36, 2.5, 3),
    window: { x0: 7.75, y0: 10.75, x1: 72.25, y1: 25.25 },
    conns: [],
  },
  lcd2004: {
    label: 'Display LCD 20×4 (2004)', cat: 'Displays', kind: 'board', w: 98, h: 60, t: 1.6, up: 9, below: 3,
    holes: inset(98, 60, 2.5, 3.5),
    window: { x0: 11, y0: 17.4, x1: 87, y1: 42.6 },
    conns: [],
  },
  // ---------- ventoinhas (furo de fixação para parafuso autoatarraxante) ----------
  fan30: { label: 'Ventoinha 30 mm', cat: 'Ventoinhas', kind: 'fan', s: 30, t: 10, spacing: 24, hole: 3.2, r: 2 },
  fan40: { label: 'Ventoinha 40 mm', cat: 'Ventoinhas', kind: 'fan', s: 40, t: 10, spacing: 32, hole: 3.4, r: 2 },
  fan60: { label: 'Ventoinha 60 mm', cat: 'Ventoinhas', kind: 'fan', s: 60, t: 15, spacing: 50, hole: 4.3, r: 3 },
  fan80: { label: 'Ventoinha 80 mm', cat: 'Ventoinhas', kind: 'fan', s: 80, t: 25, spacing: 71.5, hole: 4.3, r: 4 },
  // ---------- conectores e bornes ----------
  kf301_2: { label: 'Borne KF301 2 vias', cat: 'Conectores', kind: 'board', w: 10.16, h: 7.6, t: 10, up: 0, below: 3.5, holes: [],
    conns: [{ name: 'Entrada dos fios', side: '-y', a0: 0.5, a1: 9.66, z0: 1, z1: 6 }] },
  kf301_3: { label: 'Borne KF301 3 vias', cat: 'Conectores', kind: 'board', w: 15.24, h: 7.6, t: 10, up: 0, below: 3.5, holes: [],
    conns: [{ name: 'Entrada dos fios', side: '-y', a0: 0.5, a1: 14.74, z0: 1, z1: 6 }] },
  dcJack: { label: 'Jack DC 5,5×2,1 de painel', cat: 'Conectores', kind: 'panel', shape: { circle: true, d: 8.2 }, depth: 15, note: 'Modelo DC-022 (rosca M8).' },
  usbcPanel: { label: 'USB-C de painel', cat: 'Conectores', kind: 'panel', shape: { w: 9.4, h: 3.6, r: 1.6 }, depth: 8 },
  rocker: { label: 'Chave gangorra KCD1', cat: 'Conectores', kind: 'panel', shape: { w: 19.2, h: 13, r: 0.5 }, depth: 20 },
};

// Shields empilhados sobre Arduino. Coordenadas dos recortes já são centradas na placa.
export const SHIELDS = {
  none: { label: 'Nenhum', addHeight: 0, conns: [] },
  l293d: {
    label: 'Motor Shield L293D', addHeight: 20,
    conns: [
      { name: 'Motores M1/M2', side: '+x', a0: -23, a1: -3, z0: 7, z1: 17, out: 4 },
      { name: 'Motores M3/M4', side: '+x', a0: 3, a1: 23, z0: 7, z1: 17, out: 4 },
      { name: 'Alimentação motores', side: '-y', a0: -23, a1: -7, z0: 7, z1: 17, out: 4 },
    ],
  },
  cnc: {
    label: 'CNC Shield V3', addHeight: 24,
    conns: [
      { name: 'Saídas dos motores', side: '+x', a0: -24, a1: 24, z0: 7, z1: 18, out: 4 },
      { name: 'Alimentação CNC', side: '-y', a0: -26, a1: -8, z0: 7, z1: 18, out: 4 },
    ],
  },
  tft24: {
    label: 'TFT 2,4″ Shield', addHeight: 16, conns: [],
    window: { x0: -27, x1: 27, y0: -20, y1: 20 },
  },
};

export const ELECTRONICS_CATS = ['Microcontroladores', 'Drivers', 'Sensores', 'Displays', 'Ventoinhas', 'Conectores'];
export const electronicsOptions = (filter) => Object.entries(ELECTRONICS)
  .filter(([, e]) => !filter || filter(e))
  .map(([value, e]) => ({ value, label: `${e.cat} · ${e.label}` }));
