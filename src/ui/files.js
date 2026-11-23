import { useStore } from '../store.js';
import { addObjects, importFile } from '../ops.js';
import { parseSVG } from '../io/svg.js';
import { call } from '../kernel/client.js';

export async function handleFiles(files) {
  const st = useStore.getState();
  for (const f of files) {
    const ext = f.name.split('.').pop().toLowerCase();
    try {
      if (ext === 'svg') {
        const text = await f.text();
        const parsed = parseSVG(text);
        if (!parsed.layers.length) throw new Error('Nenhuma forma encontrada no SVG.');
        st.setUi({ modal: { type: 'svg', parsed, text, name: f.name.replace(/\.svg$/i, '') } });
        continue;
      }
      if (['ttf', 'otf', 'woff'].includes(ext)) {
        const name = f.name.replace(/\.[^.]+$/, '');
        await call('registerFont', { name, buffer: await f.arrayBuffer() });
        const fonts = useStore.getState().uploadedFonts || [];
        if (!fonts.includes(name)) useStore.setState({ uploadedFonts: [...fonts, name] });
        st.toast(`Fonte "${name}" carregada: escolha-a no campo Fonte do texto.`, 'ok');
        continue;
      }
      const tid = st.toast(`Importando ${f.name}…`, 'info', 0);
      const objs = await importFile(f);
      st.dismiss(tid);
      if (objs.length) addObjects(objs);
    } catch (e) {
      st.toast(`${f.name}: ${e.message}`, 'error', 8000);
    }
  }
}

export function pickFiles(accept, multiple = true) {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = accept;
  input.multiple = multiple;
  input.onchange = () => handleFiles([...input.files]);
  input.click();
}
