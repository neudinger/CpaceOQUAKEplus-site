import * as THREE from "./vendor/three.module.min.js";
import { createSoftwareRenderer } from "./board-software.mjs";

const colors = {
  deck: 0x333638,
  deckEdge: 0x4a4e52,
  grid: 0x7d858a,
  enamel: 0x38414b,
  graphite: 0x192329,
  metal: 0x53626b,
  client: 0x55dfbf,
  server: 0xb49bff,
  record: 0xf3b665,
  match: 0x66e990,
};
const point = (x, y, z) => new THREE.Vector3(x, y, z);
const standard = (color, settings = {}) => new THREE.MeshStandardMaterial({
  color, roughness: 0.64, metalness: 0.08, ...settings,
});
const softMetal = standard(colors.metal, { roughness: 0.36, metalness: 0.3 });
const enamel = standard(colors.enamel);
const graphite = standard(colors.graphite);

const bevelCache = new Map();
function beveledBox(width, height, depth) {
  const key = [width, height, depth].join("/");
  if (bevelCache.has(key)) return bevelCache.get(key);
  const bevel = Math.min(0.085, width * 0.22, height * 0.22, depth * 0.22);
  const x = width / 2 - bevel;
  const y = height / 2 - bevel;
  const z = depth - 2 * bevel;
  const shape = new THREE.Shape();
  shape.moveTo(-x, -y);
  shape.lineTo(x, -y);
  shape.lineTo(x, y);
  shape.lineTo(-x, y);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: z, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, steps: 1,
  });
  geometry.translate(0, 0, -z / 2);
  bevelCache.set(key, geometry);
  return geometry;
}

function mesh(parent, geometry, material, x, y, z, shadows = true) {
  const node = new THREE.Mesh(geometry, material);
  node.position.set(x, y, z);
  node.castShadow = shadows;
  node.receiveShadow = shadows;
  parent.add(node);
  return node;
}

function box(parent, width, height, depth, material, x, y, z, shadows = true) {
  return mesh(parent, beveledBox(width, height, depth), material, x, y, z, shadows);
}

function signal(color, emissiveIntensity = 0.4) {
  return standard(color, { emissive: color, emissiveIntensity, roughness: 0.34 });
}

function addDeck(scene) {
  const floor = mesh(scene, new THREE.PlaneGeometry(70, 70), new THREE.ShadowMaterial({ opacity: 0.4 }), 0, -0.38, 0);
  floor.castShadow = false;
  floor.rotation.x = -Math.PI / 2;
  box(scene, 12.9, 0.18, 6.7, standard(colors.deckEdge), 0, -0.25, 0);
  box(scene, 12.7, 0.2, 6.5, standard(colors.deck), 0, -0.1, 0);

  const grid = [];
  for (let x = -6; x <= 6; x += 0.5) grid.push(x, 0.01, -3, x, 0.01, 3);
  for (let z = -3; z <= 3; z += 0.5) grid.push(-6, 0.01, z, 6, 0.01, z);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(grid, 3));
  scene.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({
    color: colors.grid, transparent: true, opacity: 0.26, toneMapped: false,
  })));

  const screw = new THREE.CylinderGeometry(0.061, 0.068, 0.039, 10);
  for (const x of [-6.03, 6.03]) {
    for (const z of [-2.95, 2.95]) mesh(scene, screw, softMetal, x, 0.019, z, false);
  }
  return floor;
}

function addClient(scene) {
  const laptop = new THREE.Group();
  laptop.position.set(-3.86, 0.14, 0.94);
  scene.add(laptop);
  box(laptop, 3.31, 0.14, 2.42, standard(0x294347), 0, -0.072, 0);
  box(laptop, 2.77, 0.2, 1.84, enamel, 0, 0.11, 0.04);
  box(laptop, 2.52, 0.035, 0.76, graphite, 0, 0.219, -0.12, false);
  box(laptop, 0.9, 0.021, 0.4, standard(0x46525c), 0, 0.22, 0.55, false);
  const key = new THREE.BoxGeometry(0.173, 0.027, 0.138);
  const keys = new THREE.InstancedMesh(key, softMetal, 40);
  const transform = new THREE.Matrix4();
  for (let i = 0; i < keys.count; i++) {
    transform.makeTranslation((i % 10 - 4.5) * 0.224, 0.253, (Math.floor(i / 10) - 1.5) * 0.175 - 0.12);
    keys.setMatrixAt(i, transform);
  }
  laptop.add(keys);

  const lid = new THREE.Group();
  lid.position.set(0, 0.19, -0.72);
  lid.rotation.x = -0.24;
  laptop.add(lid);
  box(lid, 2.75, 1.67, 0.16, enamel, 0, 0.81, 0);
  box(lid, 2.47, 1.42, 0.045, graphite, 0, 0.82, 0.092);
  const glow = signal(colors.client, 0.21);
  const screenLine = signal(0x5caeaa, 0.2);
  for (let i = 0; i < 4; i++) {
    box(lid, 0.87 - i * 0.09, 0.027, 0.018, screenLine, -0.56 - i * 0.045, 1.19 - i * 0.18, 0.121, false);
  }
  const bars = [0.22, 0.41, 0.31, 0.53, 0.38, 0.46].map((height, index) => ({
    node: box(lid, 0.071, height, 0.018, glow, 0.19 + index * 0.145, 0.42 + height / 2, 0.121, false),
    height,
  }));
  box(laptop, 0.17, 0.095, 0.34, softMetal, 1.42, 0.135, 0.22);
  box(laptop, 0.024, 0.043, 0.21, glow, 1.507, 0.136, 0.22, false);
  return { glow, bars };
}

function addServer(scene) {
  const rack = new THREE.Group();
  rack.position.set(3.65, 0.14, -0.96);
  scene.add(rack);
  box(rack, 2.36, 0.14, 1.99, standard(0x373341), 0, -0.072, 0);
  box(rack, 1.88, 2.48, 1.56, enamel, 0, 1.26, 0);
  box(rack, 1.63, 2.2, 0.10, graphite, 0, 1.26, 0.792);
  const glow = signal(colors.server, 0.18);
  const vent = new THREE.BoxGeometry(0.032, 0.17, 0.025);
  const transform = new THREE.Matrix4();
  const trays = [];
  for (let i = 0; i < 4; i++) {
    const tray = new THREE.Group();
    tray.position.set(0, 0.48 + i * 0.51, 0);
    rack.add(tray);
    trays.push(tray);
    box(tray, 1.42, 0.39, 0.14, graphite, 0, 0, 0.871, false);
    box(tray, 0.36, 0.095, 0.029, glow, 0.39, 0.021, 0.948, false);
    box(tray, 0.27, 0.026, 0.026, softMetal, 0.42, -0.068, 0.951, false);
    const vents = new THREE.InstancedMesh(vent, softMetal, 10);
    for (let k = 0; k < 10; k++) {
      transform.makeTranslation(-0.58 + k * 0.076, 0, 0.952);
      vents.setMatrixAt(k, transform);
    }
    tray.add(vents);
  }
  box(rack, 0.91, 0.07, 0.69, softMetal, 0, 2.54, -0.04);
  for (let i = 0; i < 5; i++) {
    box(rack, 0.71, 0.028, 0.039, graphite, 0, 2.582, -0.32 + i * 0.135, false);
  }
  box(rack, 0.16, 0.32, 0.31, softMetal, -1.026, 0.22, 0.26);
  box(rack, 0.026, 0.18, 0.186, glow, -1.111, 0.22, 0.26, false);
  return { glow, trays };
}

function addStore(scene) {
  const vault = new THREE.Group();
  vault.position.set(4.23, 0, 1.66);
  scene.add(vault);
  const tier = new THREE.CylinderGeometry(0.57, 0.6, 0.196, 36);
  const channel = new THREE.CylinderGeometry(0.565, 0.565, 0.037, 36);
  const amber = signal(colors.record, 0.09);
  box(vault, 1.56, 0.13, 1.51, standard(0x473d2e), 0, 0.068, 0);
  for (let index = 0; index < 3; index++) {
    const y = 0.25 + index * 0.212;
    mesh(vault, tier, enamel, 0, y, 0);
    mesh(vault, channel, amber, 0, y - 0.08, 0, false);
  }
  const lid = new THREE.Group();
  lid.position.y = 0.792;
  vault.add(lid);
  mesh(lid, new THREE.CylinderGeometry(0.36, 0.37, 0.035, 36), amber, 0, 0, 0, false);
  box(lid, 0.32, 0.014, 0.046, softMetal, 0, 0.025, 0, false);
  return { glow: amber, lid };
}

function tube(scene, path, thickness, material, segments = 44) {
  const geometry = new THREE.TubeGeometry(path, segments, thickness, 8, false);
  return mesh(scene, geometry, material, 0, 0, 0, false);
}

function addRail(scene, left, right) {
  const floorCurve = new THREE.CatmullRomCurve3([
    point(left.x, 0.055, left.z),
    point(-1.8, 0.055, left.z),
    point(-0.6, 0.055, 0.12),
    point(0.8, 0.055, 0.12),
    point(1.78, 0.055, right.z),
    point(right.x, 0.055, right.z),
  ]);
  const storeCurve = new THREE.CatmullRomCurve3([
    point(3.52, 0.055, 0.08), point(3.58, 0.055, 0.61), point(4.23, 0.055, 0.94),
  ]);
  tube(scene, floorCurve, 0.057, softMetal);
  tube(scene, floorCurve, 0.017, signal(0x688fa5, 0.2)).position.y = 0.062;
  tube(scene, storeCurve, 0.037, softMetal, 20);
}

function addPacket(scene) {
  const form = new THREE.Group();
  scene.add(form);
  const shell = standard(colors.client, { metalness: 0.32, roughness: 0.22 });
  const light = signal(colors.client, 0.7);
  const stripe = standard(0xecf5fd, { roughness: 0.31 });
  box(form, 0.92, 0.085, 0.58, shell, 0, -0.074, 0, false);
  box(form, 0.87, 0.045, 0.535, light, 0, 0, 0, false);
  box(form, 0.92, 0.083, 0.58, shell, 0, 0.064, 0, false);
  box(form, 0.46, 0.017, 0.08, stripe, -0.079, 0.112, 0.09, false);
  box(form, 0.31, 0.017, 0.06, stripe, -0.153, 0.112, -0.075, false);

  const trail = new THREE.Group();
  scene.add(trail);
  const spark = new THREE.SphereGeometry(0.06, 8, 6);
  for (let i = 0; i < 12; i++) mesh(trail, spark, light, 0, 0, 0, false);

  const ringMaterial = new THREE.MeshBasicMaterial({ color: colors.client, transparent: true, depthWrite: false });
  const ring = mesh(scene, new THREE.RingGeometry(0.90, 1, 54), ringMaterial, 0, 0.061, 0, false);
  ring.rotation.x = -Math.PI / 2;
  const shadow = mesh(scene, new THREE.PlaneGeometry(1.5, 0.96), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `varying vec2 spot;
      void main() {
        spot = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `varying vec2 spot;
      void main() {
        float density = 1.0 - smoothstep(0.0, 1.0, length(spot));
        gl_FragColor = vec4(0.0, 0.0, 0.0, density * 0.28);
      }`,
  }), 0, 0.044, 0, false);
  shadow.rotation.x = -Math.PI / 2;
  return { form, trail, shell, light, ring, shadow };
}

function addGuide(scene, path) {
  const guide = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(path.getPoints(72)),
    new THREE.LineDashedMaterial({ dashSize: 0.14, gapSize: 0.12, transparent: true, opacity: 0.58 }),
  );
  guide.computeLineDistances();
  scene.add(guide);
  return guide;
}

function createWebGLRenderer(canvas) {
  try {
    const context = canvas.getContext("webgl2", { alpha: false, antialias: true });
    if (!context) return null;
    const renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    return renderer;
  } catch {
    return null;
  }
}

function lightScene(scene) {
  scene.add(new THREE.HemisphereLight(0xd8e2eb, 0x454c54, 1.42));
  const key = new THREE.DirectionalLight(0xf0f0eb, 2.25);
  key.position.set(-6, 11, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 8, bottom: -8, near: 0.1, far: 30 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.013;
  key.shadow.radius = 3;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xacbdcd, 0.77);
  fill.position.set(4, 7, -5);
  scene.add(fill);
}

const clamp = THREE.MathUtils.clamp;
const fraction = (value) => Number.isFinite(value) ? clamp(value, 0, 1) : 0;
const defaultYaw = -0.10;
const defaultPitch = 0.56;
const trayByStep = { start: 0, LoginStart: 1, msg1: 1, msg2: 2, msg3: 3, msg4: 0, msg5: 1 };

export function mountBoard(board) {
  const canvas = board.querySelector("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  // Keep the visible canvas and pointer capture stable across context loss.
  const webglCanvas = board.ownerDocument.createElement("canvas");
  const renderer = context ? createWebGLRenderer(webglCanvas) : null;
  let useWebGL = Boolean(renderer);
  let software;

  const label = board.querySelector(".scene-packet");
  const clientLabel = board.querySelector(".scene-client");
  const serverLabel = board.querySelector(".scene-server");
  const storeLabel = board.querySelector(".scene-store");
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(getComputedStyle(board).backgroundColor);
  if (renderer) lightScene(scene);
  const left = point(-2.29, 0.38, 1.16);
  const right = point(2.49, 0.46, -0.7);
  const store = point(4.23, 1.02, 1.66);
  const exchangePath = new THREE.CubicBezierCurve3(left, point(-1.3, 1.75, 1.3), point(1.15, 1.9, -0.55), right);
  const recordPath = new THREE.CatmullRomCurve3([
    left, point(-1.2, 1.18, 1), point(0.5, 1.36, 0.25), right, point(3.45, 0.75, 0.15), store,
  ]);
  const floor = addDeck(scene);
  addRail(scene, left, right);
  const client = addClient(scene);
  const server = addServer(scene);
  const verifier = addStore(scene);
  const exchangeGuide = addGuide(scene, exchangePath);
  const recordGuide = addGuide(scene, recordPath);
  const packet = addPacket(scene);
  const camera = new THREE.OrthographicCamera(-8, 8, 4, -4, 0.1, 75);
  const projected = point(0, 0, 0);
  const labelAnchor = point(0, 0, 0);
  const clientAnchor = point(-4.13, 2.1, 0.28);
  const serverAnchor = point(3.65, 3.05, -0.94);
  const storeAnchor = point(4.32, 1.15, 1.7);
  let yaw = defaultYaw;
  let pitch = defaultPitch;
  let width = 1;
  let height = 1;
  let pending;
  let state = { step: null, progress: 0, registered: false, verified: false };
  let pointer;

  function project(element, world, align = -1.15) {
    if (!element || element.hidden) return;
    projected.copy(world).project(camera);
    const halfWidth = element.offsetWidth / 2;
    const labelHeight = element.offsetHeight;
    const safe = Math.min(halfWidth + 4, width / 2);
    const x = clamp((projected.x + 1) * width / 2, safe, width - safe);
    const y = clamp((1 - projected.y) * height / 2 + labelHeight * align, 4, Math.max(4, height - labelHeight - 4));
    element.style.transform = `translate3d(${(x - halfWidth).toFixed(1)}px,${y.toFixed(1)}px,0)`;
  }

  function drawScene() {
    if (!context || context.isContextLost?.()) {
      canvas.dataset.renderer = "unavailable";
      return;
    }
    if (useWebGL && !renderer.getContext().isContextLost()) {
      try {
        renderer.render(scene, camera);
        context.drawImage(webglCanvas, 0, 0);
        canvas.dataset.renderer = "webgl2";
        return;
      } catch {
        useWebGL = false;
      }
    }
    software ??= createSoftwareRenderer(context, scene, floor, packet.shadow);
    software.render(camera);
    canvas.dataset.renderer = "canvas2d";
  }

  function draw() {
    pending = undefined;
    if (width < 2 || height < 2) return;
    const { step, progress, registered, verified } = state;
    const active = step && progress < 1;
    const record = step?.id === "registration";
    const fromServer = step?.direction === "server";
    const sign = fromServer ? -1 : 1;
    const sweep = active ? Math.sin(progress * Math.PI) : 0;
    const focus = active ? sign * 0.54 * sweep * (2 * progress - 1) : 0;
    const angle = yaw + sign * 0.12 * sweep;
    const elevation = Math.sin(pitch);
    const r = 19 * Math.cos(pitch);
    camera.position.set(focus + r * Math.sin(angle), 0.43 + 19 * elevation, r * Math.cos(angle));
    camera.lookAt(focus, 0.43, 0);
    const aspect = width / height;
    const footprint = Math.abs(Math.sin(angle)) * 6.45 + Math.abs(Math.cos(angle)) * 3.35;
    const visibleHeight = footprint * elevation + 0.78 * Math.cos(pitch) + 0.14;
    const span = Math.max(3.5, 7.8 / aspect, visibleHeight);
    Object.assign(camera, { left: -span * aspect, right: span * aspect, top: span, bottom: -span });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    packet.form.visible = Boolean(step);
    packet.shadow.visible = Boolean(step);
    packet.trail.visible = Boolean(active);
    packet.ring.visible = Boolean(active && progress >= 0.73);
    recordGuide.visible = record;
    exchangeGuide.visible = Boolean(step && !record);
    client.glow.emissiveIntensity = verified ? 1.18 : active ? 0.25 + 0.67 * sweep : 0.24;
    server.glow.emissiveIntensity = verified ? 1.18 : active ? 0.25 + 0.67 * sweep : 0.24;
    client.glow.color.setHex(verified ? colors.match : colors.client);
    server.glow.color.setHex(verified ? colors.match : colors.server);
    client.glow.emissive.copy(client.glow.color);
    server.glow.emissive.copy(server.glow.color);
    verifier.glow.emissiveIntensity = registered ? 0.78 : 0.09;
    for (const [index, {node, height}] of client.bars.entries()) {
      const scale = 1 + sweep * 0.31 * Math.sin(index * 1.18 + progress * 13);
      node.scale.y = scale;
      node.position.y = 0.42 + height * scale / 2;
    }
    const processing = active ? Math.sin(Math.PI * (fromServer ? Math.sqrt(progress) : progress ** 2)) : 0;
    const trayIndex = trayByStep[step?.id] ?? 0;
    for (const [index, tray] of server.trays.entries()) tray.position.z = index === trayIndex ? processing * 0.17 : 0;
    const docking = record && active ? THREE.MathUtils.smoothstep(progress, 0.66, 1) : 0;
    verifier.lid.position.y = 0.792 + 0.24 * Math.sin(Math.PI * docking);
    verifier.lid.rotation.y = registered ? Math.PI : docking * Math.PI;

    if (step) {
      const travel = record ? recordPath : exchangePath;
      const t = progress * progress * (3 - 2 * progress);
      const parameter = fromServer ? 1 - t : t;
      const hue = record ? colors.record : fromServer ? colors.server : colors.client;
      (record ? recordGuide : exchangeGuide).material.color.setHex(hue);
      const destination = record ? store : fromServer ? left : right;
      packet.shell.color.setHex(hue);
      packet.light.color.setHex(hue);
      packet.light.emissive.setHex(hue);
      travel.getPointAt(parameter, packet.form.position);
      packet.shadow.position.set(packet.form.position.x, 0.044, packet.form.position.z);
      packet.shadow.scale.setScalar(0.9 + 0.22 * packet.form.position.y);
      packet.form.rotation.set(0.12 * sweep, 0.19 + sign * t * 1.55, -0.12 * sign * sweep);
      const size = Number.isFinite(step.bytes) ? Math.max(1, step.bytes) : 1;
      packet.form.scale.setScalar(0.78 + Math.log2(size) / 35);
      for (const [index, spark] of packet.trail.children.entries()) {
        const lag = t - (index + 1) * 0.013;
        spark.visible = lag >= 0;
        travel.getPointAt(clamp(fromServer ? 1 - lag : lag, 0, 1), spark.position);
        spark.scale.setScalar(1.22 - index * 0.082);
      }
      const arrival = clamp((progress - 0.73) / 0.27, 0, 1);
      packet.ring.position.set(destination.x, 0.072, destination.z);
      packet.ring.scale.setScalar(0.2 + 0.91 * arrival);
      packet.ring.material.color.setHex(hue);
      packet.ring.material.opacity = 0.75 * (1 - arrival);
      labelAnchor.copy(packet.form.position);
      labelAnchor.y += active ? 0.37 : 0.49;
      project(label, labelAnchor);
    }
    project(clientLabel, clientAnchor);
    project(serverLabel, serverAnchor);
    project(storeLabel, storeAnchor, 0.05);
    drawScene();
  }

  function schedule() {
    if (pending === undefined) pending = requestAnimationFrame(draw);
  }

  function orbit(horizontal, vertical = 0) {
    yaw = clamp(yaw + horizontal, -0.77, 0.93);
    pitch = clamp(pitch + vertical, 0.38, 0.96);
    schedule();
  }

  function resetView() {
    yaw = defaultYaw;
    pitch = defaultPitch;
    schedule();
  }

  function update({ step = null, progress = 0, registered = false, verified = false }) {
    state = { step, progress: fraction(progress), registered, verified };
    schedule();
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    canvas.dataset.dragging = "true";
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!pointer || pointer.id !== event.pointerId) return;
    orbit((pointer.x - event.clientX) * 0.006, (event.clientY - pointer.y) * 0.005);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  });
  canvas.addEventListener("lostpointercapture", () => {
    pointer = undefined;
    canvas.dataset.dragging = "false";
  });
  webglCanvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    useWebGL = false;
    resize();
  });
  webglCanvas.addEventListener("webglcontextrestored", () => {
    useWebGL = Boolean(renderer);
    if (renderer) renderer.shadowMap.needsUpdate = true;
    resize();
  });
  canvas.addEventListener("contextlost", schedule);
  canvas.addEventListener("contextrestored", resize);

  function resize() {
    width = board.clientWidth;
    height = board.clientHeight;
    if (width < 2 || height < 2) return;
    const maximumRatio = useWebGL ? 1.6 : 1.25;
    const ratio = Math.min(globalThis.devicePixelRatio || 1, maximumRatio);
    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    if (useWebGL && (webglCanvas.width !== pixelWidth || webglCanvas.height !== pixelHeight)) {
      renderer.setSize(pixelWidth, pixelHeight, false);
    }
    schedule();
  }

  new ResizeObserver(resize).observe(board);
  resize();
  return { update, orbit, resetView };
}
