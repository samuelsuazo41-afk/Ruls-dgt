// Ruls-dgt — visor low poly de Diamond City (maqueta final mapeada).
// Datos en data/*.json: origen plaza fuente, X este, Z sur, metros.
// Capas: terreno, agua, vegetación, carreteras, edificios,
// señalización horizontal, señalización vertical, semáforos, rotondas, etiquetas.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const S = 0.01; // 1 unidad = 100 m
const P = (x, z, y = 0) => new THREE.Vector3(x * S, y, z * S);
const app = document.getElementById('app');
const errBox = document.getElementById('err');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd3e8);
scene.fog = new THREE.Fog(0x9fd3e8, 55, 120);

const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 300);
camera.position.set(24, 26, 30);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(1, 0, 0.5);
controls.maxPolarAngle = Math.PI * 0.49;
controls.minDistance = 6;
controls.maxDistance = 90;

const sun = new THREE.DirectionalLight(0xffffff, 2.6);
sun.position.set(18, 30, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
scene.add(sun, new THREE.AmbientLight(0xffffff, 0.75));

const LAYERS = [
  ['terreno', 'Terreno y montaña'], ['agua', 'Agua (río y fuente)'],
  ['vegetacion', 'Vegetación'], ['carreteras', 'Carreteras y puentes'],
  ['edificios', 'Edificios y manzanas'], ['horizontal', 'Señalización horizontal'],
  ['vertical', 'Señalización vertical'], ['semaforos', 'Semáforos'],
  ['rotondas', 'Rotondas y superrotonda'], ['etiquetas', 'Etiquetas de zona']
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

const mat = (color, opts = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
function box(group, w, h, d, color, x, z, y = h / 2, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w * S, h * S, d * S), mat(color));
  m.position.copy(P(x, z, y * S)); m.rotation.y = ry;
  m.castShadow = true; m.receiveShadow = true; group.add(m); return m;
}
function disc(group, r, color, x, z, y = 0.02, seg = 40) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r * S, seg), mat(color));
  m.rotation.x = -Math.PI / 2; m.position.copy(P(x, z, y)); m.receiveShadow = true; group.add(m); return m;
}
function ring(group, rIn, rOut, color, x, z, y = 0.03) {
  const m = new THREE.Mesh(new THREE.RingGeometry(rIn * S, rOut * S, 56), mat(color, { side: THREE.DoubleSide }));
  m.rotation.x = -Math.PI / 2; m.position.copy(P(x, z, y)); m.receiveShadow = true; group.add(m); return m;
}
// Tramo de carretera entre dos puntos (metros), con ancho según vía.
function road(a, b, width, color = 0x33383d, y = 0.025) {
  const dx = b.x_m - a.x_m, dz = b.z_m - a.z_m;
  const len = Math.hypot(dx, dz);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len * S, width * S), mat(color));
  m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(dz, dx);
  m.position.copy(P((a.x_m + b.x_m) / 2, (a.z_m + b.z_m) / 2, y));
  m.receiveShadow = true; groups.carreteras.add(m);
  return { len, angle: Math.atan2(dz, dx) };
}
function dashLine(a, b, color = 0xffffff, step = 42, w = 2.2, y = 0.045) {
  const dx = b.x_m - a.x_m, dz = b.z_m - a.z_m, len = Math.hypot(dx, dz);
  const n = Math.max(1, Math.floor(len / step));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(14 * S, w * S), mat(color));
    m.rotation.x = -Math.PI / 2; m.rotation.z = -Math.atan2(dz, dx);
    m.position.copy(P(a.x_m + dx * t, a.z_m + dz * t, y));
    groups.horizontal.add(m);
  }
}
function zebra(x, z, ry = 0) {
  for (let i = -2; i <= 2; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2 * S, 16 * S), mat(0xffffff));
    m.rotation.x = -Math.PI / 2; m.rotation.z = ry;
    m.position.copy(P(x + i * 7 * Math.cos(ry), z - i * 7 * Math.sin(ry), 0.05));
    groups.horizontal.add(m);
  }
}
function yellowBox(x, z, size = 46) {
  const g = new THREE.Group();
  for (let i = -2; i <= 2; i++) for (const rot of [Math.PI / 4, -Math.PI / 4]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size * 1.35 * S, 2 * S), mat(0xffc928));
    m.rotation.x = -Math.PI / 2; m.rotation.z = rot;
    m.position.copy(P(x + i * 11, z, 0.048)); g.add(m);
  }
  groups.horizontal.add(g);
}
function sign(x, z, color, shape = 'circle') {
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), mat(0x777777));
  post.position.copy(P(x, z, 0.21)); groups.vertical.add(post);
  const geo = shape === 'triangle' ? new THREE.ConeGeometry(0.11, 0.2, 3) : new THREE.CylinderGeometry(0.11, 0.11, 0.025, 24);
  const face = new THREE.Mesh(geo, mat(color));
  face.rotation.x = shape === 'triangle' ? 0 : Math.PI / 2;
  face.position.copy(P(x, z, 0.5)); groups.vertical.add(face);
}
function trafficLight(x, z) {
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.55, 6), mat(0x222222));
  post.position.copy(P(x, z, 0.275)); groups.semaforos.add(post);
  box(groups.semaforos, 12, 34, 12, 0x181818, x, z, 62);
  [0xff3b30, 0xffc928, 0x2ecc71].forEach((c, i) => {
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8),
      new THREE.MeshBasicMaterial({ color: i === 2 ? c : 0x333333 }));
    lamp.position.copy(P(x, z + 8, 0.72 - i * 0.11)); groups.semaforos.add(lamp);
  });
}
function tree(x, z, s = 1) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.03, 0.22, 6), mat(0x7a5230));
  trunk.position.copy(P(x, z, 0.11 * s)); groups.vegetacion.add(trunk);
  const crown = new THREE.Mesh(new THREE.ConeGeometry(0.16 * s, 0.5 * s, 7), mat(0x2e7d46));
  crown.position.copy(P(x, z, 0.45 * s)); crown.castShadow = true; groups.vegetacion.add(crown);
}
function label(text, x, z, y = 1.15) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(10,25,19,.82)'; ctx.beginPath(); ctx.roundRect(6, 14, 500, 68, 18); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 34px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false }));
  sp.scale.set(3.4, 0.64, 1); sp.position.copy(P(x, z, y)); groups.etiquetas.add(sp);
}
// Aleatorio determinista: la maqueta no cambia entre aperturas.
let seed = 20261223;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

async function loadJSON(name) {
  const res = await fetch(`data/${name}.json`);
  if (!res.ok) throw new Error(`data/${name}.json (${res.status})`);
  return res.json();
}

function buildTerrain(mundo) {
  const base = new THREE.Mesh(new THREE.CylinderGeometry(19.5, 20.5, 0.5, 4), mat(0x8fbf6f));
  base.rotation.y = Math.PI / 4; base.scale.set(1, 1, 0.82); base.position.y = -0.26;
  base.receiveShadow = true; groups.terreno.add(base);
  disc(groups.terreno, 1030, 0xa8c98a, 0, 80, 0.005, 56); // suelo urbano
  disc(groups.terreno, 330, 0x6fae57, 380, 860, 0.012, 40); // parque sur
  disc(groups.terreno, 130, 0xd9c9a3, 0, 0, 0.015, 44); // plaza fuente
  // Montaña norte facetada (240 m) con mirador.
  for (let i = 0; i < 26; i++) {
    const x = -880 + i * 70 + rnd() * 50, z = -1120 + Math.sin(i * 0.7) * 150 + rnd() * 80;
    const h = 90 + rnd() * 150 * (1 - Math.abs(i - 13) / 16);
    const cone = new THREE.Mesh(new THREE.ConeGeometry((150 + rnd() * 130) * S, h * S, 6),
      mat(i % 3 ? 0x8a7a5c : 0x77694f));
    cone.position.copy(P(x, z, h * S / 2)); cone.castShadow = true; groups.terreno.add(cone);
    if (i % 2) tree(x + 60, z + 90, 1.3);
  }
  void mundo;
}
function buildWater() {
  const river = new THREE.Mesh(new THREE.PlaneGeometry(80 * S, 2000 * S), mat(0x2f7fc4));
  river.rotation.x = -Math.PI / 2; river.position.copy(P(0, 240, 0.018)); groups.agua.add(river);
  disc(groups.agua, 30, 0x35a6d8, 0, 0, 0.03, 36); // fuente Ø60
  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.55, 10), mat(0xbfeaff));
  jet.position.copy(P(0, 0, 0.3)); groups.agua.add(jet);
}
function buildBuildings() {
  // Manzanas Barcelona 110×110 chaflán 20 en 4 cuadrantes, calles de 20 m.
  const palette = [0xe8e0d0, 0xded2bd, 0xf0e7d6, 0xd8c9ae];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) {
      const x = sx * (235 + i * 132), z = sz * (215 + j * 132) + (sz > 0 ? 60 : 0);
      if (Math.hypot(x, z) > 880 || (sx > 0 && sz > 0 && x > 620)) continue; // estadio SE libre
      const h = 28 + rnd() * 55;
      box(groups.edificios, 104, h, 104, palette[Math.floor(rnd() * palette.length)], x, z);
      box(groups.edificios, 112, 4, 112, 0xb8a888, x, z, h + 2);
      if (rnd() > 0.45) tree(x + 62, z + 62, 0.9);
    }
  }
  // Polígono SO: naves + carga/descarga.
  for (let i = 0; i < 4; i++) box(groups.edificios, 170, 26, 90, 0xc9ced4, -1010 + (i % 2) * 230, 520 + Math.floor(i / 2) * 190);
  // Estadio SE.
  const estadio = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.24, 8, 36), mat(0xe6e6e6));
  estadio.rotation.x = Math.PI / 2; estadio.scale.set(1.18, 0.85, 0.55);
  estadio.position.copy(P(1080, 700, 0.22)); estadio.castShadow = true; groups.edificios.add(estadio);
  disc(groups.edificios, 82, 0x3f9e4d, 1080, 700, 0.04, 36);
  // Área de servicio y buses SE.
  box(groups.edificios, 150, 18, 70, 0xf2f2f2, 1280, 415);
  box(groups.edificios, 190, 14, 60, 0xd7dee6, 890, 930);
  // Parkings O / S / estadio con plazas pintadas.
  for (const [x, z] of [[-980, 300], [620, 1040], [1280, 560]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(220 * S, 110 * S), mat(0x454b52));
    p.rotation.x = -Math.PI / 2; p.position.copy(P(x, z, 0.02)); groups.carreteras.add(p);
    for (let i = -4; i <= 4; i++) dashLine({ x_m: x + i * 22, z_m: z - 48 }, { x_m: x + i * 22, z_m: z + 48 }, 0xffffff, 100, 1.6);
  }
  for (let i = 0; i < 90; i++) tree(-700 + rnd() * 1500, 620 + rnd() * 520, 0.8 + rnd() * 0.7); // parque
}
const ROAD_WIDTH = (via, carriles) =>
  via.includes('autovia') ? (String(carriles).includes('3+3') ? 46 : 34)
  : via.includes('anillo_interior') || via.includes('avenida') || via.includes('diagonal') ? 36
  : via.includes('serpentina') ? 14 : via.includes('rampa') || via.includes('enlace') ? 16 : 20;

function buildRoads(nodos, zonas) {
  const byId = Object.fromEntries(nodos.nodos.map((n) => [n.id, n]));
  for (const c of nodos.conexiones) {
    const a = byId[c.desde], b = byId[c.hasta];
    if (!a || !b) { console.warn('Conexión sin nodo', c); continue; }
    const elevated = a.id.includes('super') || b.id.includes('super') || c.via.includes('superrotonda');
    road(a, b, ROAD_WIDTH(c.via, c.carriles), elevated ? 0x3d434a : 0x33383d, elevated ? 0.14 : 0.025);
    if (!elevated) dashLine(a, b, c.via.includes('autovia') ? 0xffffff : 0xf5f5f5, c.via.includes('autovia') ? 60 : 42);
    if (c.via.includes('puente')) box(groups.carreteras, Math.hypot(b.x_m - a.x_m, b.z_m - a.z_m), 7, 26, 0x9aa0a6,
      (a.x_m + b.x_m) / 2, (a.z_m + b.z_m) / 2, 2, -Math.atan2(b.z_m - a.z_m, b.x_m - a.x_m));
  }
  // Carril bici verde: ribera y parque sur.
  dashLine({ x_m: 58, z_m: -650 }, { x_m: 58, z_m: 1180 }, 0x27ae60, 26, 5, 0.05);
  dashLine({ x_m: 90, z_m: 1090 }, { x_m: 760, z_m: 1090 }, 0x27ae60, 26, 5, 0.05);
  // Cuadros amarillos en cruces a no bloquear + cebras y semáforos en diagonales.
  for (const id of ['rotonda_centro_oeste', 'rotonda_este_fuente', 'cruce_este_avenida']) {
    const n = byId[id]; if (!n) continue;
    yellowBox(n.x_m, n.z_m); zebra(n.x_m + 78, n.z_m); trafficLight(n.x_m + 52, n.z_m - 52);
  }
  // Rotondas interiores Ø124 y mini fuente.
  for (const n of nodos.nodos.filter((x) => x.tipo === 'rotonda')) {
    ring(groups.rotondas, 34, 62, 0x33383d, n.x_m, n.z_m, 0.04);
    disc(groups.rotondas, 34, 0x6fae57, n.x_m, n.z_m, 0.045, 36);
    ring(groups.horizontal, 46, 48, 0xffffff, n.x_m, n.z_m, 0.055);
    sign(n.x_m + 72, n.z_m + 20, 0xffffff, 'triangle'); // ceda el paso
    zebra(n.x_m, n.z_m + 86);
  }
  // Superrotonda elevada este: Ø520/300, h 12 m, pilares, 5 brazos ya en el grafo.
  const sup = byId.superrotonda_este;
  if (sup) {
    const deck = new THREE.Mesh(new THREE.RingGeometry(150 * S, 260 * S, 64), mat(0x3d434a, { side: THREE.DoubleSide }));
    deck.rotation.x = -Math.PI / 2; deck.position.copy(P(sup.x_m, sup.z_m, 0.16));
    deck.castShadow = true; groups.rotondas.add(deck);
    ring(groups.horizontal, 202, 205, 0xffffff, sup.x_m, sup.z_m, 0.175);
    disc(groups.terreno, 148, 0x7db35f, sup.x_m, sup.z_m, 0.02, 44);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.16, 8), mat(0xb9bec5));
      pillar.position.copy(P(sup.x_m + Math.cos(a) * 205, sup.z_m + Math.sin(a) * 205, 0.08));
      groups.rotondas.add(pillar);
    }
    sign(sup.x_m - 330, sup.z_m - 40, 0x1e7d46); // preseñalización salida/glorieta
  }
  // Límites y escolar (vertical) en puntos representativos de cada zona.
  const signColor = { 20: 0xffc928, 30: 0xd23b2e, 40: 0xd23b2e, 50: 0xd23b2e, 100: 0x1e7d46 };
  for (const z of zonas.zonas) {
    sign(z.centro_m.x + z.radio_m * 0.55, z.centro_m.z, signColor[z.velocidad_kmh] || 0xd23b2e);
    label(`${z.nombre.split('—')[0].trim()} · ${z.velocidad_kmh}`, z.centro_m.x, z.centro_m.z, z.id === 'superrotonda_este' ? 1.7 : 1.15);
  }
  trafficLight(-160, -160); trafficLight(160, 160); trafficLight(-520, 560); // ola verde + escolar SO
  zebra(-520, 600); yellowBox(-520, 560, 40);
}

function fillZones(zonas, reglas) {
  const el = document.getElementById('zonas');
  el.innerHTML = zonas.zonas.map((z) =>
    `<div class="zona" data-x="${z.centro_m.x}" data-z="${z.centro_m.z}"><strong>${z.nombre}</strong> · ${z.velocidad_kmh} km/h<small>${z.simulacro}</small></div>`).join('')
    + `<p><small>${reglas.reglas.length} reglas DGT provisionales en data/reglas_dgt.json, a reconciliar con tu manual.</small></p>`;
  el.querySelectorAll('.zona').forEach((node) => node.addEventListener('click', () => {
    controls.target.copy(P(+node.dataset.x, +node.dataset.z, 0));
    camera.position.set(+node.dataset.x * S + 7, 9, +node.dataset.z * S + 9);
  }));
}

async function init() {
  const [mundo, zonas, nodos, senalizacion, reglas] = await Promise.all(
    ['mundo', 'zonas', 'nodos', 'senalizacion', 'reglas_dgt'].map(loadJSON));
  console.info('Ruls-dgt', mundo.nombre, mundo.version, nodos.nodos.length, 'nodos',
    nodos.conexiones.length, 'conexiones', senalizacion.vertical.length, 'señales verticales');
  buildTerrain(mundo); buildWater(); buildBuildings(); buildRoads(nodos, zonas); fillZones(zonas, reglas);
}
init().catch((e) => {
  errBox.style.display = 'block';
  errBox.textContent = `No se pudieron cargar los datos (${e.message}). Sirve la carpeta por http(s) o GitHub Pages; abrir index.html como archivo bloquea fetch de data/.`;
});

// Vistas y día/noche.
const btn = (id) => document.getElementById(id);
function setView(top) {
  btn('vIso').classList.toggle('on', !top); btn('vTop').classList.toggle('on', top);
  camera.position.set(top ? 1 : 24, top ? 46 : 26, top ? 0.6 : 30);
  controls.target.set(1, 0, 0.5);
}
btn('vIso').addEventListener('click', () => setView(false));
btn('vTop').addEventListener('click', () => setView(true));
let night = false;
btn('vNight').addEventListener('click', () => {
  night = !night; btn('vNight').classList.toggle('on', night);
  scene.background.set(night ? 0x0d1b2e : 0x9fd3e8);
  scene.fog.color.set(night ? 0x0d1b2e : 0x9fd3e8);
  sun.intensity = night ? 0.55 : 2.6;
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera); });
