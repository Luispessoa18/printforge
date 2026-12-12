import { layerToNode, parseSVG } from './svg.js';

export async function readArtwork(file) {
  if (/\.svg$/i.test(file.name) || file.type === 'image/svg+xml') {
    const parsed = parseSVG(await file.text(), { divisions: 8 });
    const nodes = parsed.layers.map((layer) => layerToNode(parsed, layer, { openMode: 'outline' }).node);
    const shapes = nodes.flatMap((node) => node.shapes);
    const strokes = nodes.flatMap((node) => node.strokes);
    if (!shapes.length && !strokes.length) throw new Error('O SVG precisa conter formas ou traços.');
    return { name: file.name, shapes, strokes };
  }

  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 96 / Math.max(bitmap.width, bitmap.height));
  const width = canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  const height = canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  try {
    ctx.drawImage(bitmap, 0, 0, width, height);
  } finally {
    bitmap.close();
  }
  const { data } = ctx.getImageData(0, 0, width, height);
  const transparent = data.some((value, i) => i % 4 === 3 && value < 32);
  const filled = (x, y) => {
    const i = (y * width + x) * 4;
    return data[i + 3] >= 128 && (transparent || 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2] < 160);
  };
  const contours = [];
  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      if (!filled(x, y)) { x++; continue; }
      const left = x;
      while (x < width && filled(x, y)) x++;
      const bottom = height - y - 1;
      contours.push([[left, bottom], [x, bottom], [x, bottom + 1], [left, bottom + 1]]);
    }
  }
  if (!contours.length) throw new Error('Nenhuma área escura ou opaca foi encontrada na imagem.');
  return { name: file.name, shapes: [{ c: contours, r: 'Positive' }], strokes: [] };
}
