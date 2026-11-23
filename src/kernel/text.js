import opentype from 'opentype.js';

const fontCache = new Map(); // chave -> Promise<Font>
const uploaded = new Map(); // nome -> ArrayBuffer
let googleList = null;

export function registerUploadedFont(name, buffer) {
  uploaded.set(name, buffer);
  for (const k of [...fontCache.keys()]) if (k.startsWith(name + '|')) fontCache.delete(k);
}

async function fetchBuf(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.arrayBuffer();
}

async function googleUrl(family, weight, italic, key) {
  if (!googleList) {
    const j = await (await fetch(`https://www.googleapis.com/webfonts/v1/webfonts?key=${encodeURIComponent(key)}`)).json();
    googleList = new Map((j.items || []).map((it) => [it.family.toLowerCase(), it]));
  }
  const it = googleList.get(family.toLowerCase());
  if (!it) return null;
  const v = `${weight === 400 ? '' : weight}${italic ? 'italic' : ''}` || 'regular';
  return it.files[v] || it.files[weight === 400 && italic ? 'italic' : 'regular'] || Object.values(it.files)[0];
}

async function loadFont(family, weight, italic, settings, baseUrl) {
  const key = `${family}|${weight}|${italic}`;
  if (fontCache.has(key)) return fontCache.get(key);
  const pr = (async () => {
    if (uploaded.has(family)) return opentype.parse(uploaded.get(family));
    const errors = [];
    if (settings?.googleFontsKey) {
      try {
        const u = await googleUrl(family, weight, italic, settings.googleFontsKey);
        if (u) return opentype.parse(await fetchBuf(u.replace('http://', 'https://')));
      } catch (e) { errors.push('Google: ' + e.message); }
    }
    const id = family.toLowerCase().trim().replace(/\s+/g, '-');
    const style = italic ? 'italic' : 'normal';
    for (const w of [...new Set([weight, 400])]) {
      const urls = [
        `https://cdn.jsdelivr.net/fontsource/fonts/${id}@latest/latin-${w}-${style}.ttf`,
        `https://cdn.jsdelivr.net/fontsource/fonts/${id}@latest/latin-${w}-${style}.woff`,
        `https://cdn.jsdelivr.net/npm/@fontsource/${id}/files/${id}-latin-${w}-${style}.woff`,
      ];
      for (const url of urls) {
        try {
          return opentype.parse(await fetchBuf(url));
        } catch (e) { errors.push(`${w}: ${e.message}`); }
      }
    }
    // fallback offline: Roboto embutida
    const local = weight >= 600 ? 'roboto-latin-700-normal.woff' : 'roboto-latin-400-normal.woff';
    try {
      const f = opentype.parse(await fetchBuf(`${baseUrl}fonts/${local}`));
      f.__fallback = true;
      return f;
    } catch (e) {
      throw new Error(`Não consegui carregar a fonte "${family}". ${errors.join('; ')}`);
    }
  })();
  fontCache.set(key, pr);
  pr.catch(() => fontCache.delete(key));
  return pr;
}

function pathToPolys(commands, tol = 8) {
  const polys = [];
  let cur = null;
  let x0 = 0, y0 = 0;
  const push = (x, y) => cur.push([x, -y]);
  for (const c of commands) {
    switch (c.type) {
      case 'M':
        if (cur && cur.length > 2) polys.push(cur);
        cur = [];
        push(c.x, c.y);
        x0 = c.x; y0 = c.y;
        break;
      case 'L':
        push(c.x, c.y); x0 = c.x; y0 = c.y;
        break;
      case 'Q':
        for (let i = 1; i <= tol; i++) {
          const t = i / tol, u = 1 - t;
          push(u * u * x0 + 2 * u * t * c.x1 + t * t * c.x, u * u * y0 + 2 * u * t * c.y1 + t * t * c.y);
        }
        x0 = c.x; y0 = c.y;
        break;
      case 'C':
        for (let i = 1; i <= tol; i++) {
          const t = i / tol, u = 1 - t;
          push(
            u * u * u * x0 + 3 * u * u * t * c.x1 + 3 * u * t * t * c.x2 + t * t * t * c.x,
            u * u * u * y0 + 3 * u * u * t * c.y1 + 3 * u * t * t * c.y2 + t * t * t * c.y,
          );
        }
        x0 = c.x; y0 = c.y;
        break;
      case 'Z':
        if (cur && cur.length > 2) polys.push(cur);
        cur = null;
        break;
    }
  }
  if (cur && cur.length > 2) polys.push(cur);
  // remove pontos duplicados consecutivos
  return polys.map((p) => p.filter((q, i) => i === 0 || Math.abs(q[0] - p[i - 1][0]) + Math.abs(q[1] - p[i - 1][1]) > 1e-6));
}

export async function buildText(w, p, settings, baseUrl) {
  const { CrossSection } = w;
  const font = await loadFont(p.font || 'Roboto', Number(p.weight) || 400, !!p.italic, settings, baseUrl);
  const size = Number(p.size);
  const scale = size / font.unitsPerEm;
  const lines = String(p.text ?? '').split('\n');
  const lineH = size * 1.25;
  const allPolys = [];
  lines.forEach((line, li) => {
    const glyphs = [];
    let x = 0;
    let prev = null;
    for (const ch of line) {
      const g = font.charToGlyph(ch);
      if (prev) x += font.getKerningValue(prev, g) * scale;
      glyphs.push({ g, x });
      x += g.advanceWidth * scale + Number(p.spacing || 0);
      prev = g;
    }
    const width = x - Number(p.spacing || 0);
    const off = p.align === 'left' ? 0 : p.align === 'right' ? -width : -width / 2;
    for (const { g, x: gx } of glyphs) {
      const path = g.getPath(gx + off, li * lineH, size);
      allPolys.push(...pathToPolys(path.commands));
    }
  });
  const warnings = [];
  if (font.__fallback) warnings.push(`Fonte "${p.font}" indisponível (sem internet?): usando Roboto embutida.`);
  if (!allPolys.length) return { m: null, meta: {}, warnings: ['Texto vazio.'] };
  const cs = new CrossSection(allPolys, 'NonZero');
  return { m: cs.extrude(Number(p.height)), meta: {}, warnings };
}
