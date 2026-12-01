#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, relative, resolve, sep } from "node:path";

const MAX_EMBED_BYTES = 50 * 1024 * 1024;
const THREE_VERSION = "0.160.0";

function fail(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = { embed: false, autorotate: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--glb" || arg === "--out" || arg === "--title" || arg === "--background") {
      if (i + 1 >= argv.length) fail(`Missing value for ${arg}.`);
      args[arg.slice(2)] = argv[i + 1];
      i += 1;
    } else if (arg === "--embed") {
      args.embed = true;
    } else if (arg === "--no-autorotate") {
      args.autorotate = false;
    } else {
      fail(`Unknown argument: ${arg}.`);
    }
  }
  return args;
}

function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const args = parseArgs(process.argv.slice(2));
if (!args.glb) fail("Missing required --glb <path> to a .glb file.");
if (!args.background) args.background = "#111318";
if (!/^#[0-9a-fA-F]{6}$/.test(args.background)) {
  fail(`Invalid --background value "${args.background}". Use a hex colour like #111318.`);
}

const glbPath = resolve(args.glb);
let glbBuffer;
try {
  glbBuffer = readFileSync(glbPath);
} catch {
  fail(`GLB file not found: ${glbPath}`);
}
if (glbBuffer.length < 12 || glbBuffer.toString("ascii", 0, 4) !== "glTF") {
  fail(`Not a GLB file: ${glbPath} does not start with the glTF magic bytes.`);
}
const glbVersion = glbBuffer.readUInt32LE(4);
if (glbVersion !== 2) {
  fail(`Unsupported glTF version ${glbVersion} in ${glbPath}. This viewer expects version 2.`);
}

const title = args.title || basename(glbPath, extname(glbPath));
const outPath = resolve(args.out || `${dirname(glbPath)}/${basename(glbPath, extname(glbPath))}-viewer.html`);

let modelUrl;
if (args.embed) {
  if (glbBuffer.length > MAX_EMBED_BYTES) {
    fail(
      `GLB is ${(glbBuffer.length / 1024 / 1024).toFixed(1)} MB, over the 50 MB embed limit. ` +
        "Run again without --embed and keep the GLB file next to the viewer HTML."
    );
  }
  modelUrl = `data:model/gltf-binary;base64,${glbBuffer.toString("base64")}`;
} else {
  modelUrl = relative(dirname(outPath), glbPath).split(sep).join("/");
  if (!modelUrl.startsWith(".")) modelUrl = `./${modelUrl}`;
}

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  html, body { margin: 0; height: 100%; overflow: hidden; background: ${args.background}; }
  #app { position: fixed; inset: 0; }
  canvas { display: block; }
  #caption {
    position: fixed; left: 16px; bottom: 14px; color: #fff;
    font: 16px/1.4 system-ui, sans-serif; text-shadow: 0 1px 4px rgba(0,0,0,0.7);
    pointer-events: none;
  }
  #toggle {
    position: fixed; right: 16px; bottom: 14px; padding: 8px 14px;
    font: 14px system-ui, sans-serif; color: #fff;
    background: rgba(255,255,255,0.15); border: 1px solid rgba(255,255,255,0.4);
    border-radius: 6px; cursor: pointer;
  }
  #loading, #error {
    position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%);
    font: 16px system-ui, sans-serif; color: #fff; text-align: center;
    background: rgba(0,0,0,0.6); padding: 12px 20px; border-radius: 8px;
  }
  #error { display: none; color: #ffb4b4; max-width: 80vw; }
</style>
<script type="importmap">
{
  "imports": {
    "three": "https://unpkg.com/three@${THREE_VERSION}/build/three.module.js",
    "three/addons/": "https://unpkg.com/three@${THREE_VERSION}/examples/jsm/"
  }
}
</script>
</head>
<body>
<div id="app"></div>
<div id="caption">${escapeHtml(title)}</div>
<button id="toggle" type="button">Pause rotation</button>
<div id="loading">Loading model&hellip;</div>
<div id="error"></div>
<script type="module">
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";

const MODEL_URL = ${JSON.stringify(modelUrl)};
const AUTO_ROTATE = ${JSON.stringify(args.autorotate)};
const BACKGROUND = ${JSON.stringify(args.background)};

const loadingEl = document.getElementById("loading");
const errorEl = document.getElementById("error");
const toggleEl = document.getElementById("toggle");

function showError(message) {
  loadingEl.style.display = "none";
  errorEl.textContent = message;
  errorEl.style.display = "block";
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.getElementById("app").appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(BACKGROUND);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 1000);
camera.position.set(3, 2, 5);

const controls = new OrbitControls(camera, renderer.domElement);
controls.autoRotate = AUTO_ROTATE;
controls.enableDamping = true;

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const sun = new THREE.DirectionalLight(0xffffff, 1.5);
sun.position.set(5, 10, 7);
scene.add(sun);

function setRotating(on) {
  controls.autoRotate = on;
  toggleEl.textContent = on ? "Pause rotation" : "Resume rotation";
}
toggleEl.addEventListener("click", () => setRotating(!controls.autoRotate));
setRotating(AUTO_ROTATE);

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let model = null;
renderer.domElement.addEventListener("click", (event) => {
  if (!model) return;
  pointer.set((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  if (raycaster.intersectObject(model, true).length > 0) setRotating(!controls.autoRotate);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const draco = new DRACOLoader();
draco.setDecoderPath("https://unpkg.com/three@${THREE_VERSION}/examples/jsm/libs/draco/");
const loader = new GLTFLoader();
loader.setDRACOLoader(draco);
loader.load(
  MODEL_URL,
  (gltf) => {
    model = gltf.scene;
    scene.add(model);
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    controls.target.copy(center);
    camera.position.set(center.x + size.length(), center.y + size.length() * 0.6, center.z + size.length());
    loadingEl.style.display = "none";
    renderer.setAnimationLoop(() => {
      controls.update();
      renderer.render(scene, camera);
    });
  },
  undefined,
  () => showError("Could not load the model. Check the GLB file is next to this page (or embedded) and try again.")
);
</script>
</body>
</html>
`;

writeFileSync(outPath, html, "utf8");
console.log(`GLB: ${glbPath} (${(glbBuffer.length / 1024).toFixed(1)} KB)`);
console.log(`Viewer written to: ${outPath}`);
