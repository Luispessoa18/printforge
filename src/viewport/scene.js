import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { useStore } from '../store.js';
import { D2R, R2D, eulerOf, matrixOf, nodeAtPath, replaceXformAtPath } from '../geom.js';
import { buildModel, poseAt } from '../mech/kinematics.js';
import { dropToBed, finishSketch } from '../ops.js';
import { analysisKey } from '../engine.js';
import { SKETCH_PLANES, profilePoints } from '../shared/sketch.js';

// Todos os painéis usam o mesmo relógio; não há quatro simulações independentes.
const clock = { time: 0, last: 0, reset: null, playing: false };

const CLS_COLORS = [
  [0.62, 0.66, 0.72], // ok -> cor da peça (substituída abaixo)
  [0.96, 0.78, 0.25], // perto do limite
  [0.91, 0.3, 0.33], // precisa de suporte
  [0.24, 0.6, 1.0], // ponte
  [0.45, 0.82, 0.55], // mesa
];
const IMPORTANT = [0.72, 0.45, 1.0];

export function createViewport(container, { view = 'iso' } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#14161b');
  const orthographic = view !== 'iso';
  const camera = orthographic ? new THREE.OrthographicCamera(-150, 150, 150, -150, 0.1, 8000) : new THREE.PerspectiveCamera(40, 1, 0.5, 8000);
  camera.up.set(...(view === 'top' ? [0, 1, 0] : [0, 0, 1]));
  const direction = { top: [0, 0, 1], front: [0, -1, 0], right: [1, 0, 0], iso: [0.75, -1, 0.8] }[view];
  camera.position.set(...direction).multiplyScalar(400).add(new THREE.Vector3(0, 0, 15));

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0, 15);
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.enableRotate = !orthographic;
  controls.screenSpacePanning = true;
  controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
  controls.mouseButtons.MIDDLE = THREE.MOUSE.DOLLY;
  controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
  controls.touches.ONE = orthographic ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x2a2c33, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(220, -160, 380);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0x9db4ff, 0.5);
  fill.position.set(-240, 200, 120);
  scene.add(fill);

  // ---------- mesa ----------
  const bed = new THREE.Group();
  scene.add(bed);
  function buildBed(s) {
    bed.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    bed.clear();
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(s.bedX, s.bedY),
      new THREE.MeshStandardMaterial({ color: '#1d2027', roughness: 0.95, metalness: 0 }),
    );
    plane.position.z = -0.02;
    plane.receiveShadow = true;
    bed.add(plane);
    const lines = [];
    const major = [];
    for (let x = -s.bedX / 2; x <= s.bedX / 2 + 1e-6; x += 10) (Math.round(x) % 50 === 0 ? major : lines).push(x, -s.bedY / 2, 0, x, s.bedY / 2, 0);
    for (let y = -s.bedY / 2; y <= s.bedY / 2 + 1e-6; y += 10) (Math.round(y) % 50 === 0 ? major : lines).push(-s.bedX / 2, y, 0, s.bedX / 2, y, 0);
    const mk = (arr, color, op) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
      return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: true, opacity: op }));
    };
    bed.add(mk(lines, '#3a3f4b', 0.55));
    bed.add(mk(major, '#4f5666', 0.9));
    const box = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(s.bedX, s.bedY, s.bedZ)),
      new THREE.LineBasicMaterial({ color: '#3a4152', transparent: true, opacity: 0.6 }),
    );
    box.position.z = s.bedZ / 2;
    bed.add(box);
    // eixos no canto
    const o = new THREE.Vector3(-s.bedX / 2, -s.bedY / 2, 0.05);
    bed.add(new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), o, 20, 0xe5484d, 4, 3));
    bed.add(new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), o, 20, 0x3ccf91, 4, 3));
    bed.add(new THREE.ArrowHelper(new THREE.Vector3(0, 0, 1), o, 20, 0x4f8cff, 4, 3));
  }

  // ---------- objetos ----------
  const objGroup = new THREE.Group();
  scene.add(objGroup);
  const views = new Map(); // id -> { holder, mesh, geoKey, edges, colorKey }
  const overlay = new THREE.Group();
  scene.add(overlay);
  const sketchGroup = new THREE.Group();
  scene.add(sketchGroup);
  let drawingRef;
  function syncSketch(d) {
    if (d === drawingRef) return;
    drawingRef = d;
    for (const o of [...sketchGroup.children]) { o.geometry.dispose(); o.material.dispose(); sketchGroup.remove(o); }
    if (!d.tool || !d.points.length) return;
    const points = [...d.points];
    if (d.cursor) points.push(d.cursor);
    let profile = d.tool === 'polygon' ? points : profilePoints(d.tool, points.slice(0, 2));
    if (!profile.length) profile = points;
    if (profile.length > 2) profile = [...profile, profile[0]];
    const positions = profile.flatMap((p) => SKETCH_PLANES[d.plane].world(p, d.elevation));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    sketchGroup.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#4fffd0', depthTest: false })));
  }

  const gizmo = new TransformControls(camera, renderer.domElement);
  gizmo.setSize(0.85);
  const gizmoHelper = gizmo.getHelper();
  scene.add(gizmoHelper);
  let dragStart = null;
  let childHolder = null; // Object3D usado para mover filhos de booleanas

  // O gizmo fica num pivô no centro da caixa da peça (não na origem dela). O arrasto do pivô
  // é transferido para a peça (`target`). Na escala por um eixo, o lado oposto fica parado;
  // com Shift ou Alt a escala é espelhada (pelo centro).
  const pivot = new THREE.Object3D();
  scene.add(pivot);
  let target = null;
  let drag = null;
  const mods = { shift: false, alt: false };
  const onMods = (e) => { mods.shift = e.shiftKey; mods.alt = e.altKey; };
  const clearMods = () => { mods.shift = mods.alt = false; };
  window.addEventListener('keydown', onMods);
  window.addEventListener('keyup', onMods);
  window.addEventListener('blur', clearMods);

  function boxOf(obj3d) {
    let mesh = null;
    obj3d.traverse((o) => { if (!mesh && o.isMesh) mesh = o; });
    if (!mesh) return null;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    return { mesh, bb: mesh.geometry.boundingBox };
  }
  function placePivot() {
    if (!target || gizmo.dragging) return;
    target.updateMatrixWorld(true);
    const info = boxOf(target);
    const c = new THREE.Vector3();
    if (info) info.bb.getCenter(c).applyMatrix4(info.mesh.matrixWorld);
    else target.getWorldPosition(c);
    pivot.position.copy(c);
    target.getWorldQuaternion(pivot.quaternion);
    pivot.scale.set(1, 1, 1);
    pivot.updateMatrixWorld(true);
  }
  function startDrag() {
    if (!target) return (drag = null);
    target.updateMatrixWorld(true);
    pivot.updateMatrixWorld(true);
    drag = { targetWorld: target.matrixWorld.clone(), pivotInv: pivot.matrixWorld.clone().invert(), anchor: null, q: pivot.quaternion.clone() };
    const ax = { X: 0, Y: 1, Z: 2 }[gizmo.axis];
    const info = boxOf(target);
    if (gizmo.mode === 'scale' && ax !== undefined && info) {
      // qual lado foi pego: projeção do ponto inicial do arrasto no eixo local
      const dir = new THREE.Vector3().setComponent(ax, 1).applyQuaternion(pivot.quaternion);
      const sign = Math.sign(gizmo.pointStart.dot(dir)) || 1;
      const p = info.bb.getCenter(new THREE.Vector3());
      p.setComponent(ax, sign > 0 ? info.bb.min.getComponent(ax) : info.bb.max.getComponent(ax));
      drag.anchor = p.applyMatrix4(info.mesh.matrixWorld);
    }
  }
  function applyDrag() {
    if (!drag || !target) return;
    pivot.updateMatrixWorld(true);
    let D;
    if (drag.anchor && !mods.shift && !mods.alt) {
      // escala em torno da face oposta
      const one = new THREE.Vector3(1, 1, 1);
      D = new THREE.Matrix4().compose(drag.anchor, drag.q, pivot.scale).multiply(new THREE.Matrix4().compose(drag.anchor, drag.q, one).invert());
    } else {
      D = pivot.matrixWorld.clone().multiply(drag.pivotInv);
    }
    const world = D.multiply(drag.targetWorld);
    const local = target.parent ? target.parent.matrixWorld.clone().invert().multiply(world) : world;
    local.decompose(target.position, target.quaternion, target.scale);
    target.updateMatrixWorld(true);
  }

  gizmo.addEventListener('dragging-changed', (e) => {
    controls.enabled = !e.value;
    const st = useStore.getState();
    if (e.value) {
      dragStart = st.objects;
      startDrag();
      return;
    }
    drag = null;
    // fim do arrasto
    if (st.childPath && childHolder) {
      const [id, ...path] = st.childPath;
      const t = objectT(childHolder);
      useStore.setState({ objects: dragStart });
      st.updateObject(id, (o) => ({ node: replaceXformAtPath(o.node, path, () => t) }));
    } else if (dragStart) {
      const id = st.selection[st.selection.length - 1];
      st.commitFrom(dragStart);
      const obj = useStore.getState().objects.find((o) => o.id === id);
      if (st.ui.keepOnBed && obj && !obj.tool && !obj.noDrop) dropToBed(id, { commit: false });
    }
    dragStart = null;
  });
  gizmo.addEventListener('objectChange', () => {
    applyDrag();
    const st = useStore.getState();
    if (st.childPath) return; // filho: aplica no fim do arrasto
    const id = st.selection[st.selection.length - 1];
    const v = views.get(id);
    if (!v) return;
    st.updateObject(id, { t: objectT(v.holder) }, { commit: false });
  });

  function objectT(o) {
    const r = new THREE.Euler().setFromQuaternion(o.quaternion, 'ZYX');
    const f = (x, d = 1e4) => Math.round(x * d) / d;
    return {
      position: [f(o.position.x), f(o.position.y), f(o.position.z)],
      rotation: [f(r.x * R2D, 1e3), f(r.y * R2D, 1e3), f(r.z * R2D, 1e3)],
      scale: [f(o.scale.x), f(o.scale.y), f(o.scale.z)],
    };
  }
  function setT(o, t) {
    o.position.set(...t.position);
    o.rotation.copy(eulerOf(t.rotation));
    o.scale.set(...t.scale);
  }

  function geometryFrom(res) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(res.positions, 3));
    g.setIndex(new THREE.BufferAttribute(res.indices, 1));
    const ng = g.toNonIndexed();
    ng.computeVertexNormals();
    g.dispose();
    return ng;
  }

  function colorize(view, obj, res, analysis, ui, fresh) {
    const g = view.mesh.geometry;
    const useHeat = ui.heatmap && fresh && analysis && analysis.cls && analysis.cls.length * 9 === g.attributes.position.array.length;
    const imp = obj.important && obj.important.key === res.key ? obj.important.tris : null;
    const key = `${useHeat ? analysis.key : ''}|${imp ? imp.length + ':' + imp[0] : ''}|${obj.color}`;
    if (view.colorKey === key) return;
    view.colorKey = key;
    if (!useHeat && !imp) {
      g.deleteAttribute('color');
      view.mesh.material.vertexColors = false;
      view.mesh.material.color.set(obj.color);
      view.mesh.material.needsUpdate = true;
      return;
    }
    const n = g.attributes.position.count / 3;
    const col = new Float32Array(n * 9);
    const base = new THREE.Color(obj.color);
    const impSet = imp ? new Set(imp) : null;
    for (let t = 0; t < n; t++) {
      let c = useHeat ? CLS_COLORS[analysis.cls[t]] : null;
      if (!c || (useHeat && analysis.cls[t] === 0)) c = useHeat ? [0.55, 0.58, 0.64] : [base.r, base.g, base.b];
      if (impSet?.has(t)) c = IMPORTANT;
      for (let k = 0; k < 3; k++) col.set(c, t * 9 + k * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    view.mesh.material.vertexColors = true;
    view.mesh.material.color.set('#ffffff');
    view.mesh.material.needsUpdate = true;
  }

  function sync() {
    const st = useStore.getState();
    const { objects, results, selection, analysis, ui, settings } = st;
    controls.enabled = !ui.drawing.tool && !gizmo.dragging;
    renderer.domElement.style.cursor = ui.drawing.tool && orthographic ? 'crosshair' : '';
    syncSketch(ui.drawing);
    const collisionIds = new Set(st.collisions.hits.flatMap((c) => [c.aId, c.bId]));
    if (st.sim.collisionHit) for (const id of st.sim.collisionIds || []) collisionIds.add(id);
    const alive = new Set();
    for (const obj of objects) {
      alive.add(obj.id);
      let v = views.get(obj.id);
      if (!v) {
        const holder = new THREE.Group();
        holder.userData.id = obj.id;
        objGroup.add(holder);
        v = { holder, mesh: null, geoKey: null };
        views.set(obj.id, v);
      }
      setT(v.holder, obj.t);
      v.holder.visible = obj.visible;
      const res = results[obj.id];
      if (res?.positions && res.key !== v.geoKey) {
        if (v.mesh) {
          v.mesh.geometry.dispose();
          v.mesh.material.dispose();
          v.holder.remove(v.mesh);
        }
        if (v.edges) {
          v.edges.geometry.dispose();
          v.edges.material.dispose();
          v.holder.remove(v.edges);
          v.edges = null;
        }
        const isTool = obj.tool || res.meta?.tool;
        const mat = new THREE.MeshStandardMaterial({
          color: obj.color, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide,
          transparent: !!isTool, opacity: isTool ? 0.45 : 1, depthWrite: !isTool,
        });
        v.mesh = new THREE.Mesh(geometryFrom(res), mat);
        v.mesh.userData.id = obj.id;
        v.holder.add(v.mesh);
        v.geoKey = res.key;
        v.colorKey = null;
      }
      if (v.mesh) {
        const sel = selection.includes(obj.id);
        v.mesh.material.emissive.set(sel ? '#1b2a4a' : '#000000');
        if (!v.mesh.material.vertexColors) v.mesh.material.color.set(obj.color);
        const an = analysis[obj.id];
        colorize(v, obj, res, an, ui, an && !an.pending && an.key === analysisKey(obj, settings, results));
        // fora do volume de impressão?
        v.holder.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(v.mesh);
        const out = box.min.x < -settings.bedX / 2 - 0.01 || box.max.x > settings.bedX / 2 + 0.01 || box.min.y < -settings.bedY / 2 - 0.01 ||
          box.max.y > settings.bedY / 2 + 0.01 || box.max.z > settings.bedZ + 0.01 || box.min.z < -0.05;
        if (out && obj.visible && !obj.tool) v.mesh.material.emissive.set('#5a1218');
        if (collisionIds.has(obj.id)) v.mesh.material.emissive.set('#8f1525');
        // contorno da seleção
        if (sel && !v.edges && res.indices.length / 3 < 150000) {
          v.edges = new THREE.LineSegments(new THREE.EdgesGeometry(v.mesh.geometry, 35), new THREE.LineBasicMaterial({ color: '#7fb0ff', transparent: true, opacity: 0.55 }));
          v.holder.add(v.edges);
        } else if (!sel && v.edges) {
          v.edges.geometry.dispose();
          v.edges.material.dispose();
          v.holder.remove(v.edges);
          v.edges = null;
        }
      }
    }
    for (const [id, v] of views) {
      if (alive.has(id)) continue;
      v.mesh?.geometry.dispose();
      v.mesh?.material.dispose();
      v.edges?.geometry.dispose();
      v.edges?.material.dispose();
      objGroup.remove(v.holder);
      views.delete(id);
    }
    syncOverlay(st);
    syncGizmo(st);
    placePivot();
  }

  // ---------- sobreposições: suporte, fantasma, plano de corte ----------
  let overlayKey = '';
  function syncOverlay(st) {
    const { ui, selection, analysis, objects } = st;
    const id = selection[selection.length - 1];
    const obj = objects.find((o) => o.id === id);
    const a = analysis[id];
    const key = [ui.supportPreview, a?.key, obj?.t.position.join(), JSON.stringify(ui.cutPreview), st.settings.bedX, st.settings.bedY].join('|');
    if (key === overlayKey) return;
    overlayKey = key;
    overlay.traverse((o) => o.geometry?.dispose?.());
    overlay.clear();
    if (ui.supportPreview && obj && a?.supportPrisms?.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(a.supportPrisms, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#ff5a64', transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }));
      m.position.set(obj.t.position[0], obj.t.position[1], obj.t.position[2]);
      overlay.add(m);
    }
    if (ui.cutPreview) {
      const { axis, offset } = ui.cutPreview;
      const s = st.settings;
      const size = ui.cutPreview.size || Math.max(s.bedX, s.bedY) * 0.6;
      const cc = ui.cutPreview.center || [0, 0, size / 2];
      const plane = new THREE.Mesh(
        new THREE.PlaneGeometry(size, size),
        new THREE.MeshBasicMaterial({ color: '#ffb547', transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
      );
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(plane.geometry), new THREE.LineBasicMaterial({ color: '#ffb547' }));
      const g = new THREE.Group();
      g.add(plane, edge);
      if (axis === 'x') { g.rotation.y = Math.PI / 2; g.position.set(offset, cc[1], cc[2]); }
      else if (axis === 'y') { g.rotation.x = Math.PI / 2; g.position.set(cc[0], offset, cc[2]); }
      else g.position.set(cc[0], cc[1], offset);
      overlay.add(g);
    }
  }

  // ---------- gizmo ----------
  let gizmoKey = '';
  function syncGizmo(st) {
    const { selection, childPath, ui, objects } = st;
    gizmo.setMode(ui.gizmo);
    gizmo.setTranslationSnap(ui.snap ? 1 : null);
    gizmo.setRotationSnap(ui.snap ? 15 * D2R : null);
    gizmo.setScaleSnap(ui.snap ? 0.05 : null);
    if (gizmo.dragging) return;
    const key = JSON.stringify([selection, childPath, ui.paintImportant, st.sim.active, childPath ? objects.find((o) => o.id === childPath[0])?.node : null, st.ghost ? st.ghost.positions.length : 0]);
    if (key === gizmoKey && gizmo.object && !ui.drawing.tool) return;
    gizmoKey = key;
    if (childHolder) {
      childHolder.traverse((o) => o.geometry?.dispose?.());
      let root = childHolder;
      while (root.parent && root.parent !== objGroup && !root.parent.userData.id) root = root.parent;
      root.parent?.remove(root);
      childHolder = null;
    }
    target = null;
    if (ui.paintImportant || ui.drawing.tool || selection.length !== 1 || st.sim.active) return gizmo.detach();
    if (childPath) {
      const [id, ...path] = childPath;
      const v = views.get(id);
      const obj = objects.find((o) => o.id === id);
      if (!v || !obj || !path.length) return gizmo.detach();
      // cadeia de xforms até o pai do filho
      let parent = v.holder;
      for (let i = 1; i < path.length; i++) {
        const at = nodeAtPath(obj.node, path.slice(0, i));
        const xf = at?.xforms[at.xforms.length - 1];
        if (!xf) break;
        const g = new THREE.Group();
        setT(g, xf);
        parent.add(g);
        parent = g;
      }
      const at = nodeAtPath(obj.node, path);
      const xf = at?.xforms[at.xforms.length - 1];
      if (!xf) return gizmo.detach();
      childHolder = new THREE.Group();
      setT(childHolder, xf);
      parent.add(childHolder);
      // fantasma (geometria do filho) acompanha o arrasto
      if (st.ghost && st.ghost.objId === id) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(st.ghost.positions, 3));
        g.setIndex(new THREE.BufferAttribute(st.ghost.indices, 1));
        childHolder.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#4fd1ff', wireframe: true, transparent: true, opacity: 0.4 })));
      }
      target = childHolder;
      placePivot();
      gizmo.attach(pivot);
      return;
    }
    const v = views.get(selection[0]);
    if (v) {
      target = v.holder;
      placePivot();
      gizmo.attach(pivot);
    } else gizmo.detach();
  }

  // ---------- seleção / pintura ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function sketchPoint(e) {
    const d = useStore.getState().ui.drawing;
    if (!d.tool || !orthographic) return null;
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set((e.clientX - rect.left) / rect.width * 2 - 1, -(e.clientY - rect.top) / rect.height * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const plane = SKETCH_PLANES[d.points.length ? d.plane : view];
    // Não mistura pontos de planos diferentes num único perfil.
    if (d.points.length && d.plane !== view) return null;
    const p = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(...plane.normal), -d.elevation), new THREE.Vector3());
    if (!p) return null;
    const point = view === 'top' ? [p.x, p.y] : view === 'front' ? [p.x, p.z] : [p.y, p.z];
    return point.map((v) => useStore.getState().ui.snap ? Math.round(v) : Math.round(v * 1000) / 1000);
  }
  renderer.domElement.addEventListener('pointermove', (e) => {
    const st = useStore.getState(), d = st.ui.drawing;
    if (!d.points.length) return;
    const cursor = sketchPoint(e);
    if (cursor) st.setUi({ drawing: { ...d, cursor } });
  });
  let downAt = null;
  renderer.domElement.addEventListener('pointerdown', (e) => {
    downAt = [e.clientX, e.clientY];
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!downAt || gizmo.dragging) return;
    const moved = Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]);
    downAt = null;
    if (moved > 4 || e.button !== 0) return;
    const st = useStore.getState();
    if (st.ui.drawing.tool) {
      if (st.sim.active) return;
      const point = sketchPoint(e);
      if (!point) return;
      const d = st.ui.drawing;
      if (d.tool === 'polygon' && d.points.length >= 3 && Math.hypot(point[0] - d.points[0][0], point[1] - d.points[0][1]) < (st.ui.snap ? 1 : 0.1)) { finishSketch(); return; }
      st.setUi({ drawing: { ...d, plane: view, points: [...d.points, point], cursor: null } });
      if (d.tool !== 'polygon' && d.points.length === 1) finishSketch();
      return;
    }
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const meshes = [...views.values()].filter((v) => v.mesh && v.holder.visible).map((v) => v.mesh);
    const hit = raycaster.intersectObjects(meshes, false)[0];
    if (st.ui.paintImportant) {
      if (hit) paint(hit.object.userData.id, hit.faceIndex, e.shiftKey);
      return;
    }
    if (!hit) {
      if (!e.shiftKey) st.select(null);
      return;
    }
    if (st.ui.faceEdit?.picking) {
      const objId = hit.object.userData.id;
      if (objId !== st.ui.faceEdit.objId) return st.toast('Clique numa face da peça selecionada.', 'warn');
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      const values = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
      const axis = values.indexOf(Math.max(...values));
      st.setUi({ faceEdit: { objId, axis, side: n.getComponent(axis) >= 0 ? 'max' : 'min' } });
      return;
    }
    st.select(hit.object.userData.id, e.shiftKey || e.ctrlKey || e.metaKey);
  });

  const adjCache = new Map();
  function adjacency(res) {
    if (adjCache.has(res.key)) return adjCache.get(res.key);
    const I = res.indices;
    const T = I.length / 3;
    const nv = res.positions.length / 3;
    const nbr = new Int32Array(T * 3).fill(-1);
    const edges = new Map();
    for (let t = 0; t < T; t++) {
      for (let k = 0; k < 3; k++) {
        const a = I[3 * t + k], b = I[3 * t + ((k + 1) % 3)];
        const key = a < b ? a * nv + b : b * nv + a;
        const o = edges.get(key);
        if (o === undefined) edges.set(key, t * 3 + k);
        else { nbr[t * 3 + k] = Math.floor(o / 3); nbr[o] = t; }
      }
    }
    const P = res.positions;
    const normals = new Float32Array(T * 3);
    for (let t = 0; t < T; t++) {
      const a = new THREE.Vector3().fromArray(P, I[3 * t] * 3);
      const b = new THREE.Vector3().fromArray(P, I[3 * t + 1] * 3);
      const c = new THREE.Vector3().fromArray(P, I[3 * t + 2] * 3);
      const n = b.sub(a).cross(c.sub(a)).normalize();
      normals.set([n.x, n.y, n.z], 3 * t);
    }
    const out = { nbr, normals };
    adjCache.clear();
    adjCache.set(res.key, out);
    return out;
  }

  function paint(id, face, erase) {
    const st = useStore.getState();
    const obj = st.objects.find((o) => o.id === id);
    const res = st.results[id];
    if (!obj || !res?.indices) return;
    const { nbr, normals } = adjacency(res);
    const seedN = new THREE.Vector3().fromArray(normals, face * 3);
    const region = [face];
    const seen = new Set(region);
    for (let i = 0; i < region.length && region.length < 200000; i++) {
      const t = region[i];
      const tn = new THREE.Vector3().fromArray(normals, t * 3);
      for (let k = 0; k < 3; k++) {
        const nb = nbr[t * 3 + k];
        if (nb < 0 || seen.has(nb)) continue;
        const nn = new THREE.Vector3().fromArray(normals, nb * 3);
        if (nn.dot(tn) > Math.cos(12 * D2R) && nn.dot(seedN) > Math.cos(40 * D2R)) {
          seen.add(nb);
          region.push(nb);
        }
      }
    }
    const prev = obj.important?.key === res.key ? new Set(obj.important.tris) : new Set();
    const already = prev.has(face);
    for (const t of region) (erase || already ? prev.delete(t) : prev.add(t));
    st.updateObject(id, { important: { key: res.key, tris: [...prev] } });
  }

  // ---------- enquadrar ----------
  function frame() {
    const st = useStore.getState();
    const ids = st.selection.length ? st.selection : st.objects.map((o) => o.id);
    const box = new THREE.Box3();
    objGroup.updateMatrixWorld(true);
    for (const id of ids) {
      const v = views.get(id);
      if (v?.mesh && v.holder.visible) box.expandByObject(v.mesh);
    }
    if (box.isEmpty()) box.set(new THREE.Vector3(-st.settings.bedX / 2, -st.settings.bedY / 2, 0), new THREE.Vector3(st.settings.bedX / 2, st.settings.bedY / 2, 30));
    const c = box.getCenter(new THREE.Vector3());
    const r = Math.max(30, box.getSize(new THREE.Vector3()).length() / 2);
    const dir = camera.position.clone().sub(controls.target).normalize();
    controls.target.copy(c);
    camera.position.copy(c.clone().add(dir.multiplyScalar(orthographic ? 500 : r / Math.sin((camera.fov * D2R) / 2) * 1.1)));
    if (orthographic) { orthoSize = r * 1.2; camera.zoom = 1; resize(); }
    controls.update();
  }
  window.addEventListener('pf:frame', frame);
  const setView = (e) => {
    if (orthographic) return;
    const d = { top: [0, -0.001, 1], front: [0, -1, 0], right: [1, 0, 0], iso: [0.75, -1, 0.8] }[e.detail];
    if (!d) return;
    const dist = camera.position.distanceTo(controls.target);
    camera.position.copy(controls.target.clone().add(new THREE.Vector3(...d).normalize().multiplyScalar(dist)));
    controls.update();
  };
  window.addEventListener('pf:view', setView);
  const nudgeView = (e) => {
    const { key, pan } = e.detail || {};
    const step = pan ? 8 : 8 * D2R;
    if (key === '+' || key === '=') camera.position.lerp(controls.target, 0.12);
    else if (key === '-') camera.position.sub(controls.target).multiplyScalar(1.15).add(controls.target);
    else if (pan || orthographic) {
      const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      const d = key === 'arrowleft' ? right.multiplyScalar(-step) : key === 'arrowright' ? right.multiplyScalar(step) : key === 'arrowup' ? up.multiplyScalar(step) : up.multiplyScalar(-step);
      camera.position.add(d); controls.target.add(d);
    } else {
      const off = camera.position.clone().sub(controls.target);
      const q = key === 'arrowleft' || key === 'arrowright'
        ? new THREE.Quaternion().setFromAxisAngle(camera.up, key === 'arrowleft' ? step : -step)
        : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), key === 'arrowup' ? step : -step);
      camera.position.copy(controls.target).add(off.applyQuaternion(q));
    }
    controls.update();
  };
  window.addEventListener('pf:nudgeView', nudgeView);

  // ---------- loop ----------
  let orthoSize = 150;
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    if (orthographic) {
      camera.left = -orthoSize * camera.aspect;
      camera.right = orthoSize * camera.aspect;
      camera.top = orthoSize;
      camera.bottom = -orthoSize;
    }
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  let bedKey = '';
  const unsub = useStore.subscribe((s) => {
    const k = `${s.settings.bedX}x${s.settings.bedY}x${s.settings.bedZ}`;
    if (k !== bedKey) {
      bedKey = k;
      buildBed(s.settings);
    }
    sync();
  });
  bedKey = '';
  const s0 = useStore.getState();
  bedKey = `${s0.settings.bedX}x${s0.settings.bedY}x${s0.settings.bedZ}`;
  buildBed(s0.settings);
  sync();

  // ---------- simulação cinemática (só altera a visualização) ----------
  const jointGroup = new THREE.Group();
  scene.add(jointGroup);
  const sim = { model: null, refs: [], time: 0, reset: 0, applied: false, lastPush: 0, last: performance.now() };
  function clearJoints() {
    for (const c of [...jointGroup.children]) { c.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); }); jointGroup.remove(c); }
  }
  function restoreSim(st) {
    for (const [id, v] of views) {
      if (v.holder.matrixAutoUpdate) continue;
      v.holder.matrixAutoUpdate = true;
      const obj = st.objects.find((o) => o.id === id);
      if (obj) setT(v.holder, obj.t);
    }
    clearJoints();
    sim.model = null;
    sim.applied = false;
  }
  function stepSim(dt, now) {
    const st = useStore.getState();
    const sp = st.sim;
    if (!sp.active) { if (sim.applied) restoreSim(st); return; }
    const refs = [st.objects, st.results, sp.driverId, sp.rpm, sp.dir, sp.jointAxis];
    if (!sim.model || refs.some((r, i) => r !== sim.refs[i])) {
      sim.model = buildModel({ objects: st.objects, results: st.results, driverId: sp.driverId, rpm: sp.rpm, dir: sp.dir, jointAxis: sp.jointAxis });
      sim.refs = refs;
      clearJoints();
      for (const j of sim.model.joints) {
        const arrow = new THREE.ArrowHelper(j.a.clone().normalize(), j.c, 30, 0xffb020, 5, 3);
        jointGroup.add(arrow);
      }
      window.dispatchEvent(new CustomEvent('pf:simModel', { detail: sim.model }));
    }
    jointGroup.visible = !!sp.showJoints;
    if (clock.reset !== sp.resetAt) { clock.reset = sp.resetAt; clock.time = 0; clock.last = now; }
    if (sp.playing && clock.playing) clock.time += Math.max(0, Math.min(0.1, (now - clock.last) / 1000)) * (sp.speed || 1);
    clock.last = now;
    clock.playing = sp.playing;
    const boundary = Math.min(sp.collisionAt ?? Infinity, sp.verifiedUntil ?? Infinity);
    clock.time = Math.min(clock.time, boundary);
    sim.time = clock.time;
    const { poses, atLimit, tau } = poseAt(sim.model, sim.time, { bounce: sp.bounce });
    for (const [id, v] of views) {
      const pose = poses.get(id);
      const obj = st.objects.find((o) => o.id === id);
      if (pose && obj) {
        v.holder.matrixAutoUpdate = false;
        v.holder.matrix.copy(pose).multiply(matrixOf(obj.t));
        v.holder.matrixWorldNeedsUpdate = true;
      } else if (!v.holder.matrixAutoUpdate) {
        v.holder.matrixAutoUpdate = true;
        if (obj) setT(v.holder, obj.t);
      }
    }
    sim.applied = true;
    if (sp.playing && sim.time >= boundary) st.setSim({ playing: false, collisionHit: sp.collisionAt != null && sp.collisionAt <= boundary, verifiedEnd: sp.collisionAt == null, t: sim.time });
    else if (atLimit && sp.playing) st.setSim({ playing: false, limitHit: true, t: sim.time });
    else if (sp.playing && now - sim.lastPush > 250) { sim.lastPush = now; st.setSim({ t: tau }); }
  }

  let raf = 0;
  const loop = (now = performance.now()) => {
    raf = requestAnimationFrame(loop);
    stepSim(Math.min(0.1, (now - sim.last) / 1000), now);
    sim.last = now;
    controls.update();
    renderer.render(scene, camera);
  };
  loop();

  return {
    dispose() {
      cancelAnimationFrame(raf);
      unsub();
      ro.disconnect();
      window.removeEventListener('pf:frame', frame);
      window.removeEventListener('pf:view', setView);
      window.removeEventListener('pf:nudgeView', nudgeView);
      gizmo.dispose();
      window.removeEventListener('keydown', onMods);
      window.removeEventListener('keyup', onMods);
      window.removeEventListener('blur', clearMods);
      controls.dispose();
      scene.traverse((o) => { o.geometry?.dispose(); if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose()); else o.material?.dispose(); });
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
