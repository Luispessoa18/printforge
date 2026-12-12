const mm = (key, label, value, min, max, showIf) => ({ key, label, type: 'num', unit: 'mm', default: value, min, max, showIf });
const choice = (key, label, value, options, showIf) => ({
  key, label, type: 'select', default: value, options: options.map(([value, label]) => ({ value, label })), showIf,
});
const body = (p) => p.part !== 'cap';
const cap = (p) => p.part !== 'body';
const image = (p) => body(p) && !!p.artwork;
const texture = [['smooth', 'Lisa'], ['ribs', 'Frisos verticais'], ['rings', 'Anéis'], ['diamond', 'Diamantes em relevo']];

export const bottleDefinition = {
  label: 'Garrafa', group: 'Projetos simples',
  params: [
    choice('part', 'Peças', 'set', [['set', 'Garrafa e tampa'], ['body', 'Só garrafa'], ['cap', 'Só tampa']]),
    choice('shape', 'Formato', 'rectangle', [['rectangle', 'Retangular'], ['oval', 'Oval'], ['round', 'Circular'], ['square', 'Quadrado']], body),
    mm('height', 'Altura', 120, 45, 350, body),
    mm('width', 'Largura', 65, 24, 200, body),
    mm('depth', 'Profundidade', 40, 24, 200, (p) => body(p) && ['rectangle', 'oval'].includes(p.shape)),
    mm('neck', 'Diâmetro do gargalo', 23, 12, 60),
    choice('closure', 'Fechamento', 'thread', [['thread', 'Rosca'], ['press', 'Pressão']]),
    choice('bodyTexture', 'Textura da garrafa', 'smooth', texture, body),
    mm('bodyRelief', 'Altura da textura', 0.7, 0.2, 2, (p) => body(p) && p.bodyTexture !== 'smooth'),
    { key: 'artwork', label: 'Imagem frontal (SVG, PNG, JPG ou WebP)', type: 'artwork', default: false, showIf: body },
    mm('artWidth', 'Largura da imagem', 30, 2, 150, image),
    mm('artHeight', 'Posição vertical da imagem', 48, 2, 340, image),
    mm('artRelief', 'Altura do relevo da imagem', 0.8, 0.2, 3, image),
    choice('capTexture', 'Textura da tampa', 'diamond', texture, cap),
    mm('capRelief', 'Altura da textura da tampa', 0.9, 0.2, 2, (p) => cap(p) && p.capTexture !== 'smooth'),
    choice('center', 'Centro da tampa', 'flat', [['flat', 'Plano'], ['raised', 'Elevado'], ['recessed', 'Rebaixado']], cap),
    mm('centerDiameter', 'Diâmetro do centro', 15, 3, 60, (p) => cap(p) && p.center !== 'flat'),
    mm('centerRelief', 'Altura / profundidade do centro', 1, 0.2, 2, (p) => cap(p) && p.center !== 'flat'),
    choice('capOrientation', 'Posição da tampa', 'auto', [['auto', 'Impressão automática'], ['top', 'Topo visível']], cap),
  ],
};
