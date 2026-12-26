// Ruls-dgt — siguiente visor low poly tras la 1.8/1.9 de Samuel.
// Escala estándar de maqueta (×4 sobre metros reales, uniforme en todo):
// coche 4,5×1,8 m, bus 12×2,5 m, camión 10×2,5 m; carril urbano 3 m y
// carril de autovía 3,5 m. Manzana 154, edificio 108 (70 %), acera libre.
// Fidelidad a la maqueta final y a la navideña: paleta cálida de manzanas
// Barcelona, montaña verde facetada con mirador iluminado, plaza-fuente con
// arbolado y farolas, puentes con arco y barcas, base de maqueta de madera
// y modo noche cálido. Urbano todo alrededor, también fuera del anillo interior.
// Urbano estilo Barcelona todo alrededor: manzanas con chaflán y patio en los
// cuatro cuadrantes, calles locales con entrada/salida por bloque, anillos
// curvos completos, superrotonda elevada este, montaña norte con serpentina,
// río con puentes y plaza-fuente, polígono SO, estadio SE y parque sur.
// Datos en data/*.json: origen plaza fuente, X este, Z sur, metros.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const S = 0.01; // 1 unidad = 100 m de maqueta
const STANDARD = {
  laneUrban: 12, laneMotorway: 14, // 3 m y 3,5 m reales ×4
  vehicles: {
    coche: { l: 18, w: 7.2, h: 6 },   // 4,5×1,8×1,5 m reales ×4
    bus: { l: 48, w: 10, h: 12 },     // 12×2,5×3 m reales ×4
    camion: { l: 40, w: 10, h: 13 }   // 10×2,5×3,25 m reales ×4
  }
};
const P = (x, z, y = 0) => new THREE.Vector3(x * S, y, z * S);
const app = document.getElementById('app');
const errBox = document.getElementById('err');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe0ee);
scene.fog = new THREE.Fog(0xbfe0ee, 85, 190);

const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 400);
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 5;
controls.maxDistance = 130;
// Vista maqueta: desde el sur, montaña al fondo, superrotonda a la derecha,
// polígono a la izquierda y estadio/parque en primer plano.
function frameIso() {
  const d = innerWidth < innerHeight ? 80 : 46;
  camera.position.set(-d * 0.16, d * 0.72, d * 0.92);
  controls.target.set(1.2, 0, 0.4);
}
frameIso();

const sun = new THREE.DirectionalLight(0xfff2dd, 2.7);
sun.position.set(-22, 34, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -32; sun.shadow.camera.right = 32;
sun.shadow.camera.top = 32; sun.shadow.camera.bottom = -32;
sun.shadow.camera.far = 110;
const hemi = new THREE.HemisphereLight(0xdff2ff, 0x8a7a5c, 0.95);
scene.add(sun, hemi);

const LAYERS = [
  ['terreno', 'Terreno y montaña'], ['agua', 'Agua (río y fuente)'],
  ['vegetacion', 'Vegetación'], ['carreteras', 'Carreteras y puentes'],
  ['edificios', 'Manzanas Barcelona'], ['horizontal', 'Señalización horizontal'],
  ['vertical', 'Señalización vertical'], ['semaforos', 'Semáforos'],
  ['rotondas', 'Rotondas y superrotonda'], ['trafico', 'Tráfico (coches, buses, carga)'],
  ['etiquetas', 'Etiquetas de zona']
];
const groups = {};
for (const [id] of LAYERS) { groups[id] = new THREE.Group(); groups[id].name = id; scene.add(groups[id]); }
const layerList = document.getElementById('layerList');
for (const [id, label] of LAYERS) {
  const row = document.createElement('label');
  row.innerHTML = `<input type="checkbox" checked data-layer="${id}"> ${label}`;
  row.querySelector('input').addEventListener('change', (e) => { groups[id].visible = e.target.checked; });
  layerList.appendChild(row);
}

// ---------- materiales y geometrías compartidas ----------
const matCache = new Map();
const mat = (color, opts = {}) => {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts }));
  return matCache.get(key);
};
// Fachada con ventanas dibujada una vez; el color tiñe cada manzana.
function facadeTexture() {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f4ead8'; g.fillRect(0, 0, 128, 128);
  for (let y = 10; y < 118; y += 22) for (let x = 8; x < 118; x += 20) {
    g.fillStyle = (x * 7 + y * 3) % 5 === 0 ? '#ffd98a' : (x + y) % 3 ? '#5d6b72' : '#7d8b90'; g.fillRect(x, y, 11, 14);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x, y, 11, 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const facadeTex = facadeTexture();
const facadeMat = (color) => new THREE.MeshLambertMaterial({ color, map: facadeTex });

// Cajas fusionadas por cubo de material: miles de piezas, pocos draw calls.
const buckets = new Map();
function bucketBox(key, material, w, h, d, x, z, y = h / 2, ry = 0, group = 'edificios') {
  const geo = new THREE.BoxGeometry(w * S, h * S, d * S);
  const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x * S, y * S, z * S);
  geo.applyMatrix4(m);
  const id = group + '|' + key;
  if (!buckets.has(id)) buckets.set(id, { material, group, geos: [] });
  buckets.get(id).geos.push(geo);
}
function flushBuckets() {
  for (const { material, group, geos } of buckets.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    groups[group].add(mesh);
    geos.forEach((g) => g.dispose());
  }
  buckets.clear();
}
function box(group, w, h, d, color, x, z, y = h / 2, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w * S, h * S, d * S), mat(color));
  m.position.copy(P(x, z, y * S)); m.rotation.y = ry;
  m.castShadow = true; m.receiveShadow = true; groups[group].add(m); return m;
}
function disc(group, r, color, x, z, y = 2, seg = 40) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r * S, seg), mat(color));
  m.rotation.x = -Math.PI / 2; m.position.copy(P(x, z, y * S)); m.receiveShadow = true;
  groups[group].add(m); return m;
}
function ring(group, rIn, rOut, color, x, z, y = 3) {
  const m = new THREE.Mesh(new THREE.RingGeometry(rIn * S, rOut * S, 64),
    mat(color, { side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.copy(P(x, z, y * S)); m.receiveShadow = true;
  groups[group].add(m); return m;
}
// Cinta plana sobre una polilínea (metros, y = altura en metros).
function ribbon(points, width, color, group = 'carreteras', closed = false) {
  const pts = closed ? [...points, points[0]] : points;
  const pos = [], idx = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b.x - a.x, dz = b.z - a.z; const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const nx = -dz * width / 2, nz = dx * width / 2, y = (p.y || 0) * S;
    pos.push((p.x + nx) * S, y, (p.z + nz) * S, (p.x - nx) * S, y, (p.z - nz) * S);
    if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat(color, { side: THREE.DoubleSide }));
  m.receiveShadow = true; groups[group].add(m); return m;
}
const curve = (pts, closed = false, seg = 140) =>
  new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p.x, p.y || 0, p.z)), closed, 'catmullrom', 0.55)
    .getPoints(seg).map((v) => ({ x: v.x, z: v.z, y: v.y }));
const seg2 = (a, b, y = 2.5) => [{ x: a.x_m ?? a.x, z: a.z_m ?? a.z, y }, { x: b.x_m ?? b.x, z: b.z_m ?? b.z, y }];
// Serpentina de montaña 1+1: subida con curvas cerradas hasta el mirador
// de la cima y bajada por el este, como la referencia de Samuel.
const MOUNTAIN_ROAD = [
  { x: -820, z: -760, y: 8 }, { x: -690, z: -900, y: 24 }, { x: -830, z: -1010, y: 40 },
  { x: -610, z: -1085, y: 56 }, { x: -735, z: -1205, y: 72 }, { x: -455, z: -1265, y: 88 },
  { x: -300, z: -1160, y: 104 }, { x: -105, z: -1245, y: 120 }, { x: 60, z: -1280, y: 128 },
  { x: 255, z: -1190, y: 116 }, { x: 390, z: -1285, y: 100 }, { x: 620, z: -1120, y: 80 },
  { x: 790, z: -1010, y: 58 }, { x: 900, z: -910, y: 36 }, { x: 980, z: -820, y: 14 }
];

// Marcas viales, árboles y vehículos instanciados.
const dashes = [], trees = [], cars = [];
function dashAlong(points, { step = 46, len = 15, w = 2.4, offset = 0, y = 4.5, color = 0xffffff } = {}) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
    if (L < 8) continue;
    const nx = -dz / L, nz = dx / L;
    for (let d = step / 2; d < L; d += step) {
      const t = d / L;
      dashes.push({ x: a.x + dx * t + nx * offset, z: a.z + dz * t + nz * offset,
        y: (a.y ?? y) + ((b.y ?? y) - (a.y ?? y)) * t + 1.6, a: Math.atan2(dz, dx), len, w, color });
    }
  }
}
function zebra(x, z, ry = 0, w = 34) {
  for (let i = -2; i <= 2; i++) dashes.push({ x: x + Math.sin(ry) * i * 8, z: z + Math.cos(ry) * i * 8,
    y: 4.6, a: ry + Math.PI / 2, len: w, w: 4, color: 0xffffff });
}
function yellowBox(x, z, size = 48) {
  for (let i = -2; i <= 2; i++) for (const a of [Math.PI / 4, -Math.PI / 4])
    dashes.push({ x: x + i * 12, z, y: 4.4, a, len: size * 1.3, w: 2.4, color: 0xffc928 });
}
const tree = (x, z, s = 1) => trees.push({ x, z, s });
function vehicle(x, z, a, color, kind = 'coche', y = 3) { cars.push({ x, z, a, color, kind, y }); }
function vehiclesAlong(points, every, colors, kind = 'coche', lane = 9) {
  let acc = every * 0.4;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i], L = Math.hypot(b.x - a.x, b.z - a.z);
    acc += L;
    if (acc < every) continue;
    acc = 0;
    const dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
    vehicle(b.x - dz * lane, b.z + dx * lane, Math.atan2(dz, dx),
      colors[Math.floor(rnd() * colors.length)], kind, (b.y ?? 3) + 1);
    if (kind === 'coche' && rnd() > 0.55)
      vehicle(b.x + dz * lane, b.z - dx * lane, Math.atan2(-dz, -dx),
        colors[Math.floor(rnd() * colors.length)], kind, (b.y ?? 3) + 1);
  }
}
function flushInstances() {
  const dummy = new THREE.Object3D();
  const dashMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), dashes.length);
  dashes.forEach((d, i) => {
    dummy.position.copy(P(d.x, d.z, d.y * S));
    dummy.rotation.set(-Math.PI / 2, 0, -d.a);
    dummy.scale.set(d.len * S, d.w * S, 1); dummy.updateMatrix();
    dashMesh.setMatrixAt(i, dummy.matrix); dashMesh.setColorAt(i, new THREE.Color(d.color));
  });
  groups.horizontal.add(dashMesh);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.028, 0.24, 6), mat(0x7a5230), trees.length);
  const crown = new THREE.InstancedMesh(new THREE.ConeGeometry(0.17, 0.55, 7), mat(0x2e7d46), trees.length);
  trees.forEach((t, i) => {
    dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(t.s);
    dummy.position.copy(P(t.x, t.z, 0.12 * t.s)); dummy.updateMatrix(); trunk.setMatrixAt(i, dummy.matrix);
    dummy.position.copy(P(t.x, t.z, 0.5 * t.s)); dummy.updateMatrix(); crown.setMatrixAt(i, dummy.matrix);
    crown.setColorAt(i, new THREE.Color().setHSL(0.34 + rnd() * 0.05, 0.45, 0.26 + rnd() * 0.12));
  });
  crown.castShadow = true;
  groups.vegetacion.add(trunk, crown);
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0xffffff), cars.length);
  const cabin = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat(0x2b3438), cars.length);
  cars.forEach((c, i) => {
    const { l: L, w: W, h: H } = STANDARD.vehicles[c.kind] || STANDARD.vehicles.coche;
    dummy.rotation.set(0, -c.a, 0); dummy.scale.set(L * S, H * S, W * S);
    dummy.position.copy(P(c.x, c.z, (H / 2 + (c.y ?? 3)) * S)); dummy.updateMatrix();
    body.setMatrixAt(i, dummy.matrix); body.setColorAt(i, new THREE.Color(c.color));
    dummy.scale.set(L * (c.kind === 'coche' ? 0.45 : 0.92) * S, H * 0.42 * S, W * 0.86 * S);
    dummy.position.copy(P(c.x - Math.cos(c.a) * L * 0.08, c.z - Math.sin(c.a) * L * 0.08, (H + H * 0.24 + (c.y ?? 3)) * S));
    dummy.updateMatrix(); cabin.setMatrixAt(i, dummy.matrix);
  });
  body.castShadow = true;
  groups.trafico.add(body, cabin);
}

const lamps = [], streetLampGlobes = [];
function streetLamp(x, z, y = 0) {
  bucketBox('farola', mat(0x3c4147), 4, 52, 4, x, z, y + 26, 0, 'vertical');
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffe2a8 }));
  globe.position.copy(P(x, z, (y + 56) * S)); groups.vertical.add(globe);
  streetLampGlobes.push(globe);
}
function sign(x, z, color, shape = 'circle') {
  bucketBox('poste', mat(0x777777), 3, 46, 3, x, z, 23, 0, 'vertical');
  if (shape === 'triangle') {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 3), mat(0xffffff));
    m.position.copy(P(x, z, 0.56)); groups.vertical.add(m);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.16, 3), mat(0xd23b2e));
    inner.position.copy(P(x, z + 1, 0.56)); groups.vertical.add(inner);
  } else {
    const face = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 24), mat(color));
    face.rotation.x = Math.PI / 2; face.position.copy(P(x, z, 0.58)); groups.vertical.add(face);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.035, 24), mat(0xffffff));
    core.rotation.x = Math.PI / 2; core.position.copy(P(x, z + 1, 0.58)); groups.vertical.add(core);
  }
}
function trafficLight(x, z, phase = 0) {
  bucketBox('posteS', mat(0x222222), 4, 58, 4, x, z, 29, 0, 'semaforos');
  bucketBox('cajaS', mat(0x181818), 13, 36, 13, x, z, 66, 0, 'semaforos');
  [0xff3b30, 0xffc928, 0x2ecc71].forEach((c, i) => {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x333333 }));
    lamp.position.copy(P(x, z + 8, 0.78 - i * 0.12));
    groups.semaforos.add(lamp); lamps.push({ lamp, color: c, i, phase });
  });
}
function label(text, x, z, y = 105) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 80;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(10,25,19,.78)'; g.beginPath(); g.roundRect(6, 10, 500, 60, 16); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 31px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 256, 42);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  sp.scale.set(2.5, 0.39, 1); sp.position.copy(P(x, z, y * S)); groups.etiquetas.add(sp);
}
let seed = 20261224;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const distToSeg = (x, z, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz;
  const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
};

async function loadJSON(name) {
  const res = await fetch(`data/${name}.json`);
  if (!res.ok) throw new Error(`data/${name}.json (${res.status})`);
  return res.json();
}

// ---------- terreno, montaña, agua ----------
function buildTerrain(byId = {}) {
  // Peana de maqueta: losa con laterales oscuros y tapa verde apagada.
  box('terreno', 4650, 55, 3700, 0x5d3d28, 200, 0, -72); // peana de madera, terreno agrandado
  box('terreno', 4550, 90, 3600, 0x6b4a30, 200, 0, -46);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(4550 * S, 3600 * S), mat(0x93b06e));
  top.rotation.x = -Math.PI / 2; top.position.copy(P(200, 0, 0.2 * S));
  top.receiveShadow = true; groups.terreno.add(top);
  // Suelo urbano arenoso dentro del anillo interior, como la maqueta.
  const urban = new THREE.Mesh(new THREE.CircleGeometry(1160 * S, 64), mat(0xcbbfa2));
  urban.rotation.x = -Math.PI / 2; urban.scale.set(1, 0.82, 1);
  urban.position.copy(P(0, 90, 0.8 * S)); urban.receiveShadow = true; groups.terreno.add(urban);
  disc('terreno', 300, 0x77a95c, 400, 880, 1.1, 44);           // parque sur
  disc('terreno', 150, 0xd9c9a3, 0, 0, 1.4, 48);               // plaza fuente
  ring('terreno', 118, 150, 0x6fae57, 0, 0, 1.8);              // anillo verde plaza
  // Montaña norte limpia: se mantiene la calle que la cruza (serpentina),
  // pero ningún cono ni árbol invade su calzada ni el anillo este/norte.
  const nodePt = (id) => byId[id] ? { x: byId[id].x_m, z: byId[id].z_m } : null;
  const serpPts = MOUNTAIN_ROAD;
  const ringPts = ['autovia_no', 'autovia_norte', 'autovia_ne'].map(nodePt).filter(Boolean);
  const eastArc = [{ x: 1180, z: -620 }, { x: 1450, z: -700 }, { x: 1660, z: -430 }, { x: 1710, z: -160 }, { x: 1652, z: -60 }];
  const corridors = [];
  for (const pts of [serpPts, ringPts, eastArc])
    for (let i = 1; i < pts.length; i++) corridors.push([pts[i - 1], pts[i]]);
  const clearOfRoads = (x, z, margin) => corridors.every(([a, b]) => distToSeg(x, z, a, b) > margin);
  for (let i = 0; i < 38; i++) {
    const x = -1120 + i * 58 + rnd() * 46;
    const z = -1240 + Math.sin(i * 0.5) * 130 + rnd() * 90;
    const r = 105 + rnd() * 85;
    if (!clearOfRoads(x, z, r * 0.72 + 78)) continue; // la montaña no pilla la carretera
    const h = 105 + rnd() * 175 * Math.max(0.25, 1 - Math.abs(i - 17) / 21);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r * S, h * S, 6),
      mat(i % 3 ? 0x4e7d4a : 0x3f6b45));
    cone.position.copy(P(x, z, h * S / 2)); cone.scale.z = 0.62;
    cone.castShadow = true; cone.receiveShadow = true; groups.terreno.add(cone);
    if (i % 2 && clearOfRoads(x + 70, z + 105, 42)) tree(x + 70, z + 105, 1.2);
    if (i % 3 && clearOfRoads(x - 55, z + 150, 42)) tree(x - 55, z + 150, 1.0);
  }
  for (let i = 0; i < 190; i++) {
    const x = -1550 + rnd() * 3000, z = -1520 + rnd() * 520;
    if (clearOfRoads(x, z, 62)) tree(x, z, 0.9 + rnd() * 0.6);
  }
  // Cima y ermita al norte de la serpentina, sin invadirla.
  const cima = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.5, 7), mat(0x47784a));
  cima.position.copy(P(60, -1460, 1.25)); cima.castShadow = true; groups.terreno.add(cima);
  bucketBox('ermita', mat(0xf0dfc2), 74, 42, 54, 95, -1460, 268, 0, 'edificios');
  bucketBox('ermitaTejado', mat(0xa85f4a), 84, 12, 64, 95, -1460, 295, 0, 'edificios');
  bucketBox('torre', mat(0xf6ead2), 24, 105, 24, 48, -1460, 300, 0, 'edificios');
  const aguja = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.75, 6), mat(0x8a5a44));
  aguja.position.copy(P(48, -1460, 3.9)); groups.edificios.add(aguja);
  bucketBox('antena', mat(0xd23b2e), 7, 130, 7, -55, -1480, 300, 0, 'vertical');
  bucketBox('antenaBlanca', mat(0xffffff), 9, 22, 9, -55, -1480, 330, 0, 'vertical');
}
function buildWater(byId) {
  // Río norte-sur con orillas de piedra; solo se cruza por los puentes.
  ribbon([{ x: 0, z: -860, y: 1.6 }, { x: 0, z: 1300, y: 1.6 }], 104, 0xb7ab90, 'agua');
  ribbon([{ x: 0, z: -860, y: 2.1 }, { x: 0, z: 1300, y: 2.1 }], 84, 0x2e6f9e, 'agua');
  disc('agua', 34, 0x35a6d8, 0, 0, 3, 40);
  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.62, 10), mat(0xd8f4ff));
  jet.position.copy(P(0, 0, 0.36)); groups.agua.add(jet);
  ring('terreno', 62, 92, 0xc9a189, 0, 0, 2.4); ring('terreno', 104, 132, 0xb7a582, 0, 0, 2.4);
  tree(86, -72, 2.1); // gran árbol de la plaza, junto a la fuente
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; streetLamp(Math.cos(a) * 128, Math.sin(a) * 128); }
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + 0.4; tree(Math.cos(a) * 112, Math.sin(a) * 112, 0.95); }
  disc('agua', 55, 0x7fb8c9, 820, 520, 1.6, 30); // lámina junto al estadio, como en la maqueta
  // Barcas en el río.
  for (const z of [-430, 300, 840]) {
    bucketBox('barca', mat(0x8a5a3a), 30, 8, 62, (z % 2 ? -14 : 14), z, 6, 0.12, 'agua');
    bucketBox('barcaCabina', mat(0xf2e6cf), 20, 12, 26, (z % 2 ? -14 : 14), z, 15, 0.12, 'agua');
  }
  // Puentes con tablero, barandillas y pilares.
  for (const id of ['puente_n1', 'puente_n2', 'puente_diagonal', 'puente_plaza_sur',
                    'puente_avenida_ew', 'puente_parque_1', 'puente_parque_2', 'puente_anillo_sur']) {
    const n = byId[id]; if (!n) continue;
    bucketBox('puente', mat(0xa8a49a), 190, 9, 42, n.x_m, n.z_m, 7, 0, 'carreteras');
    bucketBox('barandilla', mat(0x6d7278), 190, 7, 4, n.x_m, n.z_m - 20, 15, 0, 'carreteras');
    bucketBox('barandilla', mat(0x6d7278), 190, 7, 4, n.x_m, n.z_m + 20, 15, 0, 'carreteras');
    bucketBox('pilarPuente', mat(0x8d8d84), 16, 14, 30, n.x_m - 42, n.z_m, 0, 0, 'carreteras');
    bucketBox('pilarPuente', mat(0x8d8d84), 16, 14, 30, n.x_m + 42, n.z_m, 0, 0, 'carreteras');
    bucketBox('arcoPuente', mat(0xb0a08a), 86, 7, 36, n.x_m - 48, n.z_m, 13, 0, 'carreteras');
    bucketBox('arcoPuente', mat(0xb0a08a), 86, 7, 36, n.x_m + 48, n.z_m, 13, 0, 'carreteras');
  }
}

// ---------- manzanas Barcelona ----------
const PALETTE = [0xe8dcc0, 0xd9b48f, 0xc96f5a, 0xe3c9a8, 0xb85c4e, 0xead9b8, 0xd08a68];
function manzana(cx, cz, rot = 0) {
  const size = 154, building = 108, chamfer = 28, depth = 22, inner = building - depth * 2; // edificio = 70 % de la manzana, resto acera
  // Pavimento octogonal con chaflanes.
  const s = new THREE.Shape(), h = size / 2;
  [[-h + chamfer, -h], [h - chamfer, -h], [h, -h + chamfer], [h, h - chamfer],
   [h - chamfer, h], [-h + chamfer, h], [-h, h - chamfer], [-h, -h + chamfer]]
    .forEach(([x, y], i) => i ? s.lineTo(x * S, y * S) : s.moveTo(x * S, y * S));
  const pave = new THREE.Mesh(new THREE.ShapeGeometry(s), mat(0xbdb096));
  pave.rotation.x = -Math.PI / 2; pave.rotation.z = rot;
  pave.position.copy(P(cx, cz, 1.5 * S)); pave.receiveShadow = true; groups.edificios.add(pave);
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const at = (lx, lz) => [cx + lx * cos - lz * sin, cz + lx * sin + lz * cos];
  const height = 42 + rnd() * 12; // altura estable por manzana
  const tone = PALETTE[Math.floor(rnd() * PALETTE.length)];
  // Cuatro frentes + esquinas achaflanadas alrededor de un patio arbolado.
  const bh = building / 2;
  const sides = [[0, -bh + depth / 2, building - chamfer * 1.4, depth, 0], [0, bh - depth / 2, building - chamfer * 1.4, depth, 0],
                 [-bh + depth / 2, 0, depth, building - chamfer * 1.4, 0], [bh - depth / 2, 0, depth, building - chamfer * 1.4, 0]];
  for (const [lx, lz, w, d] of sides) {
    const [x, z] = at(lx, lz), hh = height * (0.94 + rnd() * 0.12);
    bucketBox('fachada' + tone, facadeMat(tone), w, hh, d, x, z, hh / 2, -rot);
    bucketBox(rnd() > 0.5 ? 'tejado' : 'tejado2', mat(rnd() > 0.5 ? 0xa85f4a : 0x8f7a5e), w + 3, 4, d + 3, x, z, hh + 2, -rot);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const [x, z] = at(sx * (bh - chamfer / 2 - 3), sz * (bh - chamfer / 2 - 3));
    const hh = height * (0.96 + rnd() * 0.1);
    bucketBox('fachada' + tone, facadeMat(tone), chamfer * 1.25, hh, depth, x, z, hh / 2, -rot + sx * sz * Math.PI / 4);
    bucketBox('tejado', mat(0xa89478), chamfer * 1.3, 4, depth + 3, x, z, hh + 2, -rot + sx * sz * Math.PI / 4);
  }
  disc('vegetacion', inner / 2 - 4, 0x7fae62, cx, cz, 1.9, 24); // patio interior
  tree(cx + (rnd() - 0.5) * 30, cz + (rnd() - 0.5) * 30, 0.85);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (rnd() > 0.35) tree(cx + sx * (bh + 18), cz + sz * (bh + 18), 0.82); // arbolado en la acera libre
}
function buildCity(byId) {
  const roundabouts = Object.values(byId).filter((n) => n.tipo === 'rotonda');
  const free = (x, z) => {
    if (Math.abs(x) < 122) return false;                                  // río
    if (Math.hypot(x, z) < 190) return false;                             // plaza
    if ((x / 1040) ** 2 + ((z - 80) / 830) ** 2 > 1) return false;        // dentro del anillo interior
    if (Math.abs(z) < 70 || Math.abs(z - 380) < 70) return false;         // avenidas E-W
    if (Math.abs(x + 460) < 70 || Math.abs(x - 760) < 70) return false;   // avenidas con mediana
    if (x > 90 && z > 540) return false;                                  // parque sur
    if (x < -690 && z > 400) return false;                                // polígono SO
    if (x > 820 && z > 430) return false;                                 // estadio/servicio SE
    if (roundabouts.some((n) => Math.hypot(x - n.x_m, z - n.z_m) < 126)) return false;
    return true;
  };
  // Retícula densa en los cuatro cuadrantes + calles locales entre manzanas.
  let blocks = 0;
  for (let gx = -880; gx <= 880; gx += 176) for (let gz = -616; gz <= 704; gz += 176) {
    if (!free(gx, gz)) continue;
    manzana(gx, gz, 0); blocks++;
  }
  // Calles locales 1+1: 2 carriles urbanos estándar + aceras.
  const localStreet = (pts) => { if (pts.length > 2) {
    ribbon(pts, STANDARD.laneUrban * 2 + 10, 0xb9ac92);
    ribbon(pts, STANDARD.laneUrban * 2, 0x3a3f45, 'carreteras');
    dashAlong(pts, { step: 58, len: 11, w: 1.8 }); } };
  for (let gx = -968; gx <= 968; gx += 176) {
    const pts = [];
    for (let gz = -704; gz <= 792; gz += 88) if (Math.abs(gx) > 70 && (gx / 1060) ** 2 + ((gz - 80) / 850) ** 2 < 1 && !(gx > 90 && gz > 540)) pts.push({ x: gx, z: gz, y: 2.2 });
    localStreet(pts);
  }
  for (let gz = -704; gz <= 792; gz += 176) {
    const pts = [];
    for (let gx = -968; gx <= 968; gx += 88) if ((gx / 1060) ** 2 + ((gz - 80) / 850) ** 2 < 1 && !(gx > 90 && gz > 540) && Math.abs(gx) > 70) pts.push({ x: gx, z: gz, y: 2.2 });
    localStreet(pts);
  }
  // Urbano también entre anillo interior y autovía: banda de manzanas
  // todo alrededor, sin invadir superrotonda, polígono, estadio ni parque.
  let outerBlocks = 0;
  for (let gx = -1232; gx <= 1232; gx += 176) for (let gz = -704; gz <= 880; gz += 176) {
    const innerE = (gx / 1040) ** 2 + ((gz - 80) / 830) ** 2;
    const outerE = (gx / 1330) ** 2 + ((gz - 40) / 1045) ** 2;
    if (innerE < 1.22 || outerE > 1 || Math.abs(gx) < 190) continue;
    if (gx > 900 && Math.abs(gz) < 460) continue;              // superrotonda este
    if (gx < -640 && gz > 380) continue;                       // polígono SO
    if (gx > 760 && gz > 400) continue;                        // estadio/servicio
    if (gx > 60 && gz > 540) continue;                         // parque sur
    if (gz < -560) continue;                                   // ladera montaña
    manzana(gx, gz, 0); outerBlocks++;
  }
  console.info('Ruls-dgt manzanas Barcelona:', blocks, '+ banda exterior', outerBlocks);
  // Polígono SO: naves, muelles y camiones de carga/descarga.
  for (let i = 0; i < 6; i++) {
    const x = -1060 + (i % 3) * 215, z = 520 + Math.floor(i / 3) * 210;
    bucketBox('nave', mat(0xc9ced4), 175, 30, 105, x, z, 15, 0.32);
    bucketBox('naveTejado', mat(0x9aa3ab), 183, 6, 113, x, z, 33, 0.32);
    bucketBox('muelle', mat(0x8d949b), 120, 12, 18, x + 30, z + 66, 6, 0.32);
    vehicle(x + 40, z + 105, 0.32, [0xffffff, 0xd23b2e, 0x2e6f9e][i % 3], 'camion');
  }
  // Estadio SE con grada ovalada, campo, focos y parking.
  const est = byId.estadio_se || { x_m: 1080, z_m: 700 };
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    bucketBox('grada', mat(i % 2 ? 0xe8e8e8 : 0xd8d8d8), 62, 34, 30,
      est.x_m + Math.cos(a) * 128, est.z_m + Math.sin(a) * 94, 17, -a);
  }
  const field = disc('edificios', 82, 0x3f9e4d, est.x_m, est.z_m, 3, 40);
  field.scale.set(1.35, 1, 1);
  for (const [dx, dz] of [[-150, -110], [150, -110], [-150, 110], [150, 110]]) {
    bucketBox('foco', mat(0x555b61), 5, 95, 5, est.x_m + dx, est.z_m + dz, 47, 0);
    bucketBox('focoLuz', mat(0xfff6c9), 26, 12, 6, est.x_m + dx, est.z_m + dz, 98, 0);
  }
  // Servicio y estación de buses recolocados fuera de la calzada, con
  // explanada propia y dársenas a escala estándar de bus.
  ribbon([{ x: 1330, z: 430, y: 2.4 }, { x: 1460, z: 500, y: 2.4 }, { x: 1540, z: 560, y: 2.4 }], 24, 0x3a3f45);
  bucketBox('explanadaServicio', mat(0x8f969d), 210, 3, 130, 1560, 590, 1.5, 0, 'carreteras');
  bucketBox('servicio', mat(0xf2f2f2), 140, 20, 62, 1560, 545, 10, 0);
  bucketBox('servicioTecho', mat(0xd23b2e), 150, 6, 72, 1560, 545, 23, 0);
  for (let i = 0; i < 3; i++) vehicle(1505 + i * 55, 625, 0, CAR_COLORS[i], 'coche');
  ribbon([{ x: 620, z: 1020, y: 2.4 }, { x: 500, z: 1085, y: 2.4 }, { x: 430, z: 1110, y: 2.4 }], 24, 0x3a3f45);
  bucketBox('explanadaBuses', mat(0x8f969d), 300, 3, 150, 430, 1145, 1.5, 0, 'carreteras');
  bucketBox('buses', mat(0xd7dee6), 190, 16, 54, 430, 1095, 8, 0);
  bucketBox('busesTecho', mat(0x2e6f9e), 200, 5, 62, 430, 1095, 19, 0);
  for (let i = 0; i < 4; i++) vehicle(325 + i * 70, 1165, 0, [0xffc928, 0x2e6f9e, 0xffffff, 0x27ae60][i], 'bus');
  for (const [x, z, ry] of [[-980, 300, 0.5], [620, 1040, 0], [1560, 730, 0], [-700, 880, 0.4]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(240 * S, 120 * S), mat(0x454b52));
    p.rotation.x = -Math.PI / 2; p.rotation.z = ry; p.position.copy(P(x, z, 2.3 * S));
    p.receiveShadow = true; groups.carreteras.add(p);
    for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j += 2)
      if (rnd() > 0.35) vehicle(x + i * 24, z + j * 34, Math.PI / 2 + ry,
        [0xffffff, 0xc0c6cc, 0x33383d, 0xd23b2e, 0x2e6f9e][Math.floor(rnd() * 5)]);
  }
  // Parque sur: senderos curvos, praderas y arbolado denso.
  for (const pts of [[{ x: 90, z: 620 }, { x: 330, z: 760 }, { x: 620, z: 820 }, { x: 760, z: 1010 }],
                     [{ x: 140, z: 1080 }, { x: 380, z: 920 }, { x: 560, z: 700 }],
                     [{ x: 90, z: 860 }, { x: 400, z: 860 }, { x: 720, z: 900 }]])
    ribbon(curve(pts.map((p) => ({ ...p, y: 2.6 })), false, 60), 13, 0xd9c9a3, 'terreno');
  for (let i = 0; i < 170; i++) { const tx = 90 + rnd() * 680, tz = 580 + rnd() * 440; if (!(tx > 250 && tz > 1010)) tree(tx, tz, 0.8 + rnd() * 0.8); }
  for (let i = 0; i < 70; i++) tree(-1250 + rnd() * 2600, 1180 + rnd() * 220, 0.9 + rnd() * 0.6);
}

// ---------- carreteras ----------
const CAR_COLORS = [0xffffff, 0xc0c6cc, 0x33383d, 0xd23b2e, 0x2e6f9e, 0xffc928, 0x27ae60];
function avenue(a, b, width, median = true) {
  const pts = seg2(a, b);
  ribbon(pts, width + 14, 0xb9ac92);                    // aceras
  ribbon(pts, width, 0x33383d);
  if (median) {
    ribbon(pts, 9, 0x6fae57, 'vegetacion');
    const L = Math.hypot(b.x_m - a.x_m, b.z_m - a.z_m), n = Math.floor(L / 95);
    for (let i = 1; i < n; i++) { const lx = a.x_m + (b.x_m - a.x_m) * i / n, lz = a.z_m + (b.z_m - a.z_m) * i / n; tree(lx, lz, 0.85); if (i % 2) streetLamp(lx + 14, lz + 14); }
    dashAlong(pts, { offset: STANDARD.laneUrban, step: 52 }); dashAlong(pts, { offset: -STANDARD.laneUrban, step: 52 });
  } else dashAlong(pts, { step: 48 });
  vehiclesAlong(pts, 340, CAR_COLORS, 'coche', STANDARD.laneUrban);
}
const supEastX = (byId) => (byId.superrotonda_este ? byId.superrotonda_este.x_m + 232 : 1652);
function buildRoads(nodos, zonas) {
  const byId = Object.fromEntries(nodos.nodos.map((n) => [n.id, n]));
  const removed = new Set(['avenida_mediana_no', 'avenida_mediana_ne', 'avenida_ew_sur']);
  const skip = (via) => via.startsWith('diagonal') || removed.has(via) ||
    via.startsWith('autovia_anillo') || via.startsWith('autovia_tramo') ||
    via.startsWith('anillo_interior') || via === 'serpentina_montana' || via.startsWith('superrotonda_brazo');
  for (const c of nodos.conexiones) {
    const a = byId[c.desde], b = byId[c.hasta];
    if (!a || !b || skip(c.via)) continue;
    const w = c.via.includes('avenida') ? STANDARD.laneUrban * 4
      : c.via.includes('enlace') || c.via.includes('rampa') || c.via.includes('retorno') ? STANDARD.laneUrban * 2 + 4
      : STANDARD.laneUrban * 2;
    if (c.via === 'ribera' || c.via === 'ribera_parque' || c.via === 'sendero_parque') {
      ribbon(seg2(a, b), 15, 0xcbbfa2, 'terreno');
      dashAlong(seg2(a, b), { step: 34, len: 10, w: 4, color: 0x27ae60 }); // carril bici
    } else avenue(a, b, w, w >= STANDARD.laneUrban * 4);
  }
  // Anillo interior curvo completo 2+2 con mediana.
  const innerIds = ['anillo_int_no', 'anillo_int_oeste', 'anillo_int_so', 'anillo_int_sur',
    'puente_anillo_sur', 'anillo_int_se', 'anillo_int_este', 'anillo_int_ne', 'puente_n1'];
  const inner = curve(innerIds.map((id) => ({ x: byId[id].x_m, z: byId[id].z_m, y: 2.8 })), true, 220);
  ribbon(inner, STANDARD.laneUrban * 4 + 14, 0xb9ac92, 'carreteras', true);
  ribbon(inner, STANDARD.laneUrban * 4, 0x33383d, 'carreteras', true); // 2+2 urbano
  ribbon(inner, 8, 0x6fae57, 'vegetacion', true);
  dashAlong(inner, { offset: STANDARD.laneUrban, step: 54 }); dashAlong(inner, { offset: -STANDARD.laneUrban, step: 54 });
  vehiclesAlong(inner, 300, CAR_COLORS, 'coche', STANDARD.laneUrban);
  vehiclesAlong(inner, 900, [0xffc928, 0xffffff], 'bus', STANDARD.laneUrban);
  // Autovía exterior curva completa, calzadas separadas y mediana verde.
  const outerIds = ['autovia_no', 'autovia_oeste', 'autovia_so', 'autovia_sur_oeste', 'intercambiador_sur',
    'autovia_sur_este', 'autovia_se', 'brazo_super_sur', 'superrotonda_este', 'brazo_super_no',
    'autovia_ne', 'autovia_norte'];
  const outer = curve(outerIds.map((id) => ({ x: byId[id].x_m, z: byId[id].z_m, y: 3.2 })), true, 260);
  const motorway = (pts, closed = false) => {
    ribbon(pts, STANDARD.laneMotorway * 4 + 20, 0x9db380, 'terreno', closed);
    ribbon(pts, STANDARD.laneMotorway * 4 + 8, 0x2f3338, 'carreteras', closed); // 2+2 + mediana
    ribbon(pts, 8, 0x6fae57, 'vegetacion', closed);
    for (const off of [-18, 18]) dashAlong(pts, { offset: off, step: 62, len: 18 });
    vehiclesAlong(pts, 260, CAR_COLORS, 'coche', 11);
    vehiclesAlong(pts, 850, [0xffffff, 0xd23b2e], 'camion', 25);
  };
  motorway(outer, true);
  // Cierre del anillo este por fuera de la montaña: arco continuo desde
  // autovia_ne hasta el borde este de la superrotonda.
  const east = curve([{ x: byId.autovia_ne.x_m, z: byId.autovia_ne.z_m, y: 3.4 },
    { x: 1450, z: -700, y: 3.4 }, { x: 1660, z: -430, y: 3.4 },
    { x: 1710, z: -160, y: 3.4 }, { x: supEastX(byId), z: -60, y: 3.4 }], false, 120);
  motorway(east);
  sign(1510, -660, 0x1e7d46); // preseñalización del cierre este
  // Serpentina de montaña 1+1 con mirador en la cima: calzada de doble
  // sentido, línea central, bordes, quitamiedos y plataforma de mirador.
  const serp = curve(MOUNTAIN_ROAD, false, 260);
  ribbon(serp, 46, 0x8d7c5f, 'terreno'); // talud/muro de contención
  ribbon(serp, STANDARD.laneUrban * 2 + 8, 0xb9ac92); // arcenes
  ribbon(serp, STANDARD.laneUrban * 2, 0x33383d); // 1+1, un carril por sentido
  dashAlong(serp, { step: 46, len: 14, w: 2.6, color: 0xffc928 });
  dashAlong(serp, { step: 30, len: 24, w: 2.2, offset: STANDARD.laneUrban - 1 });
  dashAlong(serp, { step: 30, len: 24, w: 2.2, offset: -STANDARD.laneUrban + 1 });
  vehiclesAlong(serp, 620, CAR_COLORS, 'coche', STANDARD.laneUrban / 2);
  const mir = byId.mirador_cima || { x_m: 60, z_m: -1280 };
  disc('carreteras', 58, 0x454b52, mir.x_m, mir.z_m - 58, 126, 36); // explanada del mirador
  ring('horizontal', 50, 54, 0xffffff, mir.x_m, mir.z_m - 58, 128);
  for (let i = -2; i <= 2; i++) vehicle(mir.x_m + i * 22, mir.z_m - 76, 0, CAR_COLORS[i + 2], 'coche', 128);
  streetLamp(mir.x_m - 48, mir.z_m - 42, 126); streetLamp(mir.x_m + 48, mir.z_m - 42, 126);
  sign(mir.x_m + 72, mir.z_m - 24, 0x1e7d46);
  label('Mirador · 40', mir.x_m, mir.z_m - 70, 205);
  // Rotondas interiores con isla, ceda, cebra y semáforo en accesos.
  for (const n of nodos.nodos.filter((x) => x.tipo === 'rotonda')) {
    ring('rotondas', 36, 64, 0x33383d, n.x_m, n.z_m, 3.4);
    disc('rotondas', 36, 0x6fae57, n.x_m, n.z_m, 3.8, 40);
    ring('horizontal', 48, 50, 0xffffff, n.x_m, n.z_m, 4.6);
    sign(n.x_m + 76, n.z_m + 24, 0xffffff, 'triangle');
    zebra(n.x_m, n.z_m + 88); zebra(n.x_m + 88, n.z_m, Math.PI / 2);
    trafficLight(n.x_m + 58, n.z_m - 58, (n.x_m + n.z_m) % 3);
    tree(n.x_m, n.z_m, 1.1);
  }
  for (const id of ['rotonda_centro_oeste', 'rotonda_este_fuente', 'cruce_este_avenida', 'plaza_fuente']) {
    const n = byId[id]; if (!n) continue;
    yellowBox(n.x_m + 90, n.z_m, 44); zebra(n.x_m + 130, n.z_m);
    trafficLight(n.x_m + 104, n.z_m - 34, 1); trafficLight(n.x_m - 104, n.z_m + 34, 2);
  }
  // Superrotonda elevada este: tablero con faldón, carriles, pilares y
  // cinco rampas curvas que conectan naturalmente con cada brazo.
  const sup = byId.superrotonda_este;
  if (sup) {
    const deckY = 15;
    ring('rotondas', 190, 232, 0x3d434a, sup.x_m, sup.z_m, deckY); // tablero de 3 carriles estándar
    ring('horizontal', 209, 212, 0xffffff, sup.x_m, sup.z_m, deckY + 1.4);
    ring('horizontal', 227, 230, 0xffffff, sup.x_m, sup.z_m, deckY + 1.4);
    ring('horizontal', 193, 196, 0xffffff, sup.x_m, sup.z_m, deckY + 1.4);
    ring('rotondas', 228, 232, 0xd8dde2, sup.x_m, sup.z_m, deckY + 7); // quitamiedos
    ring('rotondas', 190, 194, 0xd8dde2, sup.x_m, sup.z_m, deckY + 7);
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2;
      streetLamp(sup.x_m + Math.cos(a) * 224, sup.z_m + Math.sin(a) * 224, deckY); }
    for (const [r, h] of [[232, deckY], [190, deckY]]) {
      const skirt = new THREE.Mesh(new THREE.CylinderGeometry(r * S, r * S, h * S, 64, 1, true),
        mat(0x9aa0a6, { side: THREE.DoubleSide }));
      skirt.position.copy(P(sup.x_m, sup.z_m, h * S / 2)); groups.rotondas.add(skirt);
    }
    disc('terreno', 188, 0x7db35f, sup.x_m, sup.z_m, 2, 48);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      tree(sup.x_m + Math.cos(a) * 120, sup.z_m + Math.sin(a) * 120, 1);
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, deckY * S, 8), mat(0xb9bec5));
      pillar.position.copy(P(sup.x_m + Math.cos(a) * 211, sup.z_m + Math.sin(a) * 211, deckY * S / 2));
      pillar.castShadow = true; groups.rotondas.add(pillar);
      const ca = a + 0.22;
      vehicle(sup.x_m + Math.cos(ca) * 211, sup.z_m + Math.sin(ca) * 211, ca + Math.PI / 2,
        CAR_COLORS[i % CAR_COLORS.length], 'coche', deckY + 1);
    }
    for (const id of ['brazo_super_no', 'brazo_super_oeste', 'portal_este', 'brazo_super_sur', 'brazo_super_so_servicio']) {
      const b = byId[id]; if (!b) continue;
      const ang = Math.atan2(b.z_m - sup.z_m, b.x_m - sup.x_m);
      const edge = { x: sup.x_m + Math.cos(ang) * 218, z: sup.z_m + Math.sin(ang) * 218, y: deckY };
      const mid = { x: (edge.x + b.x_m) / 2 + Math.cos(ang + Math.PI / 2) * 55,
                    z: (edge.z + b.z_m) / 2 + Math.sin(ang + Math.PI / 2) * 55, y: deckY * 0.45 };
      const ramp = curve([edge, mid, { x: b.x_m, z: b.z_m, y: 3 }], false, 42);
      ribbon(ramp, STANDARD.laneUrban * 2 + 4, 0x3d434a);
      dashAlong(ramp, { step: 52 });
      sign(b.x_m, b.z_m + 34, 0x1e7d46);
    }
    sign(sup.x_m - 360, sup.z_m - 46, 0x1e7d46); // preseñalización glorieta/salida
  }
  // Señales de límite por zona, escolar y etiquetas más pequeñas.
  const signColor = { 20: 0xffc928, 30: 0xd23b2e, 40: 0xd23b2e, 50: 0xd23b2e, 100: 0x1e7d46 };
  for (const z of zonas.zonas) {
    sign(z.centro_m.x + z.radio_m * 0.5, z.centro_m.z + 30, signColor[z.velocidad_kmh] || 0xd23b2e);
    label(`${z.nombre.split('—')[0].trim()} · ${z.velocidad_kmh}`, z.centro_m.x, z.centro_m.z,
      z.id === 'superrotonda_este' ? 150 : 105);
  }
  trafficLight(-700, 560, 0); zebra(-700, 604); yellowBox(-700, 560, 40); // escolar SO
  sign(-740, 500, 0xffc928);
  // Carril bici de ribera y parque.
  dashAlong([{ x: 62, z: -700, y: 4 }, { x: 62, z: 1180, y: 4 }], { step: 30, len: 16, w: 5, color: 0x27ae60 });
  dashAlong([{ x: 90, z: 1090, y: 4 }, { x: 760, z: 1090, y: 4 }], { step: 30, len: 16, w: 5, color: 0x27ae60 });
  return byId;
}

function fillZones(zonas, reglas) {
  const el = document.getElementById('zonas');
  el.innerHTML = zonas.zonas.map((z) =>
    `<div class="zona" data-x="${z.centro_m.x}" data-z="${z.centro_m.z}"><strong>${z.nombre}</strong> · ${z.velocidad_kmh} km/h<small>${z.simulacro}</small></div>`).join('')
    + `<p><small>${reglas.reglas.length} reglas DGT provisionales en data/reglas_dgt.json, a reconciliar con tu manual.</small></p>`;
  el.querySelectorAll('.zona').forEach((node) => node.addEventListener('click', () => {
    controls.target.copy(P(+node.dataset.x, +node.dataset.z, 0));
    camera.position.set(+node.dataset.x * S - 5, 9, +node.dataset.z * S + 10);
  }));
}

async function init() {
  const [mundo, zonas, nodos, senalizacion, reglas] = await Promise.all(
    ['mundo', 'zonas', 'nodos', 'senalizacion', 'reglas_dgt'].map(loadJSON));
  console.info('Ruls-dgt siguiente', mundo.nombre, mundo.version, nodos.nodos.length, 'nodos',
    nodos.conexiones.length, 'conexiones', senalizacion.vertical.length, 'señales verticales');
  const byId = Object.fromEntries(nodos.nodos.map((n) => [n.id, n]));
  buildTerrain(byId); buildWater(byId); buildCity(byId); buildRoads(nodos, zonas);
  flushBuckets(); flushInstances(); fillZones(zonas, reglas);
}
init().catch((e) => {
  errBox.style.display = 'block';
  errBox.textContent = `No se pudieron cargar los datos (${e.message}). Sirve la carpeta por http(s) o GitHub Pages; abrir index.html como archivo bloquea fetch de data/.`;
});

const btn = (id) => document.getElementById(id);
function setView(top) {
  btn('vIso').classList.toggle('on', !top); btn('vTop').classList.toggle('on', top);
  if (top) { camera.position.set(1.2, innerWidth < innerHeight ? 80 : 48, 0.9); controls.target.set(1.2, 0, 0.4); }
  else frameIso();
}
btn('vIso').addEventListener('click', () => setView(false));
btn('vTop').addEventListener('click', () => setView(true));
let night = false;
btn('vNight').addEventListener('click', () => {
  night = !night; btn('vNight').classList.toggle('on', night);
  scene.background.set(night ? 0x2a1428 : 0xbfe0ee); // noche cálida granate
  scene.fog.color.set(night ? 0x2a1428 : 0xbfe0ee);
  sun.intensity = night ? 0.5 : 2.7; sun.color.set(night ? 0xbcd2ff : 0xfff2dd);
  hemi.intensity = night ? 0.42 : 0.95;
  for (const g of streetLampGlobes) g.material.color.set(night ? 0xffc46b : 0xffe2a8);
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  for (const { lamp, color, i, phase } of lamps) {
    const cycle = Math.floor(t / 4 + phase) % 3;
    lamp.material.color.set(cycle === i ? color : 0x333333);
  }
  controls.update(); renderer.render(scene, camera);
});
