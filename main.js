/* Flowscope website: 3-D car in moving air, title drop, 3-D rocket engine with a volumetric plume,
   F1 tunnel, and the zoom from the plume into the tunnel. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const DPR = Math.min(window.devicePixelRatio || 1, 2);
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

if ("scrollRestoration" in history) history.scrollRestoration = "manual";
window.scrollTo(0, 0);

/* ------------------------------------------------------------ fullscreen shader helper */
const NOISE = `
float hash(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x), mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; mat2 m=mat2(1.6,1.2,-1.2,1.6);
  for(int i=0;i<5;i++){ v+=a*noise(p); p=m*p; a*=.5; } return v; }
`;
function makeGL(canvas, fragBody, scale) {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const sh = (type, src) => {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }"));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, "precision highp float;\n" + NOISE + fragBody));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a");
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const locs = {};
  const api = {
    scale,
    resize() {
      const w = Math.max(1, Math.round(canvas.clientWidth * DPR * api.scale));
      const h = Math.max(1, Math.round(canvas.clientHeight * DPR * api.scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
    },
    set(name, ...v) {
      const l = name in locs ? locs[name] : (locs[name] = gl.getUniformLocation(prog, name));
      if (v.length === 1) gl.uniform1f(l, v[0]); else if (v.length === 2) gl.uniform2f(l, v[0], v[1]);
      else gl.uniform3f(l, v[0], v[1], v[2]);
    },
    draw() { gl.drawArrays(gl.TRIANGLES, 0, 3); },
    get w() { return canvas.width; }, get h() { return canvas.height; },
  };
  api.resize();
  return api;
}

function studioEnv(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  return tex;
}

/* ===================================================================== HERO */
const hero = $(".hero");
let W = 1, H = 1;

const clouds = makeGL($("#clouds"), `
uniform vec2 u_res; uniform float u_time;
void main(){
  vec2 uv = gl_FragCoord.xy / u_res.y;
  float y = gl_FragCoord.y / u_res.y;
  float t = u_time * .012;
  vec2 q = vec2(fbm(uv*1.1 + vec2(t, 0.)), fbm(uv*1.1 + vec2(5.2, 1.3) - t));
  float n = fbm(uv*1.4 + 1.6*q + vec2(t*2.5, 0.));
  float m = fbm(uv*3.2 - q + vec2(-t*4., t));
  float c = mix(.77, .885, smoothstep(0., 1., y));
  c += (n - .5) * .085 + (m - .5) * .025;
  c -= smoothstep(.3, 0., y) * .07;
  c += (hash(gl_FragCoord.xy + fract(u_time)) - .5) * .012;
  gl_FragColor = vec4(c*.982, c*.988, c*1.0, 1.);
}`, 0.5);

/* ---- the car: a real 3-D model, lit by a studio environment, with a translucent body ---- */
const car3d = { renderer: null, scene: null, cam: null, model: null, len: 4.6, halfW: 1, dirty: true };
{
  const canvas = $("#car3d");
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  r.setPixelRatio(DPR);
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.95;
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.environment = studioEnv(r);
  const cam = new THREE.PerspectiveCamera(17, 1, 0.1, 300);

  const key = new THREE.DirectionalLight(0xffffff, 1.6);
  key.position.set(-1.5, 9, 3.5); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 3, bottom: -3, near: 1, far: 20 });
  key.shadow.bias = -0.0004;
  scene.add(key, new THREE.HemisphereLight(0xf2f4f8, 0x5a5d63, 0.55));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.38 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

  Object.assign(car3d, { renderer: r, scene, cam });

  const paint = new THREE.MeshPhysicalMaterial({
    color: 0x4c5158, metalness: 0.62, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05,
    transparent: true, opacity: 0.36, depthWrite: false, envMapIntensity: 1.15,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x14171b, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.22, depthWrite: false, envMapIntensity: 1.6,
  });
  const interior = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.75, transparent: true, opacity: 0.32, depthWrite: false });

  new GLTFLoader().load("assets/models/CarConcept.glb", (g) => {
    const m = g.scene;
    m.traverse((o) => {
      if (!o.isMesh) return;
      const n = (o.material && o.material.name) || "";
      if (/License/.test(n) || /License/.test(o.name)) { o.visible = false; return; }
      if (/Paint|Panel Sides/.test(n)) o.material = paint;
      else if (/Glass/.test(n) || /Window|Windshield/.test(o.name)) o.material = glass;
      else if (/Interior|Floormat|Dashboard/.test(n)) o.material = interior;
      else {                                   // wheels, tyres, lights and trim: see-through like the body
        const mm = o.material.clone(); mm.transparent = true; mm.opacity = 0.42; mm.depthWrite = false; o.material = mm;
      }
      o.castShadow = o.visible;
    });
    // orient: length along x, nose towards +x (screen right)
    const pivot = new THREE.Group(); pivot.add(m);
    let box = new THREE.Box3().setFromObject(m);
    let size = box.getSize(new THREE.Vector3());
    if (size.z > size.x) m.rotation.y = Math.PI / 2;
    m.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(m);
    const head = m.getObjectByName("BodyHeadlights");
    if (head) {
      const hc = new THREE.Box3().setFromObject(head).getCenter(new THREE.Vector3());
      if (hc.x < box.getCenter(new THREE.Vector3()).x) m.rotation.y += Math.PI;
    }
    m.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(m); size = box.getSize(new THREE.Vector3());
    const s = car3d.len / size.x;
    m.scale.multiplyScalar(s); m.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(m);
    const c = box.getCenter(new THREE.Vector3());
    m.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
    pivot.rotation.y = -0.07;                       // a touch of the front three-quarter
    scene.add(pivot);
    pivot.updateMatrixWorld(true);
    car3d.halfW = new THREE.Box3().setFromObject(pivot).getSize(new THREE.Vector3()).z / 2;
    car3d.model = pivot;
    layoutCar(); renderCar(); measureCar();
    canvas.classList.add("ready");
  }, undefined, (e) => console.error("Car model failed to load", e));
}

function layoutCar() {
  const { renderer: r, cam } = car3d;
  r.setSize(W, H, false);
  const asp = W / H, fill = W < 700 ? 0.96 : 0.7;
  const visW = car3d.len / fill, visH = visW / asp;
  const D = (visH / 2) / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  cam.aspect = asp;
  cam.position.set(0.15, visH / 2, D + car3d.halfW);   // ground on the near side sits on the floor line
  cam.lookAt(0.15, visH / 2, 0);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  if (car3d.model) {
    // rest the near tyres exactly on the floor line (the bottom of the hero)
    const v = new THREE.Vector3(); let maxSy = 0;
    car3d.model.updateMatrixWorld(true);
    car3d.model.traverse((o) => {
      if (!o.isMesh || !o.visible || !/Wheel|Tire|Tyre/i.test(o.name + (o.parent ? o.parent.name : ""))) return;
      const pos = o.geometry.attributes.position, step = Math.max(1, Math.floor(pos.count / 4000));
      for (let i = 0; i < pos.count; i += step) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).project(cam); maxSy = Math.max(maxSy, (1 - v.y) / 2 * H); }
    });
    if (maxSy > 0) {
      const dy = (H - 1 - maxSy) * visH / H;
      cam.position.y += dy; cam.lookAt(0.15, cam.position.y, 0); cam.updateMatrixWorld();
    }
  }
  car3d.dirty = true;
}
function renderCar() { if (car3d.model) { car3d.renderer.render(car3d.scene, car3d.cam); car3d.dirty = false; } }

/* ---- stream lines ---- */
const sCan = $("#streams"), gCan = $("#streams-glow");
const sCtx = sCan.getContext("2d"), gCtx = gCan.getContext("2d");
const COL = 4;
let profile = new Float32Array(1), profileT = new Float32Array(1), carTop = 160, tailX = 0;
let lines = [];
const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999, s: 0, last: -1e9 };

function sizeCanvas(c, ctx, scale) {
  c.width = Math.round(W * DPR * scale); c.height = Math.round(H * DPR * scale);
  ctx.setTransform(DPR * scale, 0, 0, DPR * scale, 0, 0);
}

/* silhouette height per screen column, from the projected model vertices */
function measureCar() {
  const n = Math.ceil(W / COL) + 2;
  const raw = new Float32Array(n);
  if (car3d.model) {
    const v = new THREE.Vector3();
    let minX = 1e9;
    car3d.model.updateMatrixWorld(true);
    car3d.model.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      const pos = o.geometry.attributes.position;
      const step = Math.max(1, Math.floor(pos.count / 2500));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).project(car3d.cam);
        const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H;
        const col = Math.round(sx / COL);
        if (col >= 0 && col < n) { raw[col] = Math.max(raw[col], H - sy); minX = Math.min(minX, sx); }
      }
    });
    tailX = minX;
  }
  for (let i = 1; i < n - 1; i++) raw[i] = Math.max(raw[i], Math.min(raw[i - 1], raw[i + 1]));
  const a = Float32Array.from(raw);
  for (let i = 1; i < n; i++) a[i] = Math.max(a[i], a[i - 1] * 0.955);       // lifts ahead of the nose
  for (let i = n - 2; i >= 0; i--) a[i] = Math.max(a[i], a[i + 1] * 0.989);  // slow fall in the wake
  const out = new Float32Array(n), R = 12; let ks = 0; const ker = [];
  for (let k = -R; k <= R; k++) { const w = Math.exp(-(k * k) / 50); ker.push(w); ks += w; }
  for (let i = 0; i < n; i++) { let s = 0; for (let k = -R; k <= R; k++) s += a[clamp(i + k, 0, n - 1)] * ker[k + R]; out[i] = s / ks; }
  if (profile.length !== n) profile = new Float32Array(n);
  profileT = out;
  const top = Math.max(...raw);
  if (top > 0) carTop = top;
}
const profileAt = (x) => {
  const f = x / COL, i = Math.floor(f);
  if (i < 0 || i >= profile.length - 1) return 0;
  return profile[i] + (profile[i + 1] - profile[i]) * (f - i);
};

function buildLines() {
  const N = W < 700 ? 4 : 5;
  carTop = Math.max(carTop, W * (W < 700 ? 0.96 : 0.7) * 0.27);
  lines = [];
  for (let k = 0; k < N; k++) {
    const u = (k + 0.3 + Math.random() * 0.4) / N;
    const hs = 18 + Math.pow(u, 1.35) * H * 0.66;
    const strands = 2 + Math.floor(Math.random() * 3);
    lines.push({
      hs, strands, spread: 3 + Math.random() * 5,
      ph: Math.random(), speed: 0.16 + Math.random() * 0.12,
      a: 0.4 + 0.25 * Math.exp(-hs / (carTop * 1.6)),
      w: 0.93 + Math.random() * 0.14, wob: Math.random() * 6.283, seed: Math.random() * 1000,
      flow: 230 + Math.random() * 120,               // px per second the smoke travels
    });
  }
}

/* lumpy smoke sprites: many soft blobs inside an ellipse, so overlapping puffs read as a cloudy band */
const SMOKE = [];
for (let s = 0; s < 5; s++) {
  const c = document.createElement("canvas"); c.width = 192; c.height = 96;
  const x = c.getContext("2d");
  for (let i = 0; i < 18; i++) {
    const ang = Math.random() * 6.283, rr = Math.sqrt(Math.random());
    const bx = 96 + Math.cos(ang) * rr * 54, by = 48 + Math.sin(ang) * rr * 20, br = 12 + Math.random() * 22;
    const g = x.createRadialGradient(bx, by, 0, bx, by, br);
    const a = 0.16 + Math.random() * 0.22;
    // a firm body with a quick fall-off gives each blob a rounded, billowing edge
    g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.6, `rgba(255,255,255,${a * 0.75})`); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 192, 96);
  }
  SMOKE.push(c);
}
const rnd = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

/* travelling brightness pulse along a line, 0..1 at screen fraction u (bright head, long tail upstream) */
function pulseAt(L, t, u) {
  const c1 = 1 - ((L.ph + t * L.speed) % 1), c2 = 1 - ((L.ph + 0.47 + t * L.speed * 0.83) % 1);
  let v = 0;
  for (const c of [c1, c2]) for (const k of [-1, 0, 1]) {
    const d = u - (c + k);
    v = Math.max(v, d < 0 ? Math.exp(-(d * d) / 0.0016) : Math.exp(-(d * d) / 0.03));
  }
  return v;
}

const STEP = 10;
function drawStreams(t) {
  for (let i = 0; i < profile.length; i++) profile[i] += ((profileT[i] || 0) - profile[i]) * 0.035;
  mouse.x += (mouse.tx - mouse.x) * 0.08; mouse.y += (mouse.ty - mouse.y) * 0.08;
  mouse.s += ((t - mouse.last < 1.6 ? 1 : 0.3) - mouse.s) * 0.04;

  sCtx.clearRect(0, 0, W, H); gCtx.clearRect(0, 0, W, H);
  sCtx.lineCap = gCtx.lineCap = "round";
  const thick = W < 700 ? 0.7 : 1;
  for (const L of lines) {
    const pts = [];
    for (let x = W + 80; x >= -80; x -= STEP) {
      const hc = profileAt(x);
      let h = Math.sqrt(L.hs * L.hs + hc * hc * 1.1);
      const behind = x < tailX ? smooth(0, W * 0.25, tailX - x) : 0;
      const wake = behind * 18 * Math.exp(-L.hs / (carTop * 1.2));
      h += wake * Math.sin(x * 0.016 + t * 3.6 + L.wob) * (0.6 + 0.4 * Math.sin(t * 1.1 + L.wob));
      h += 11 * Math.sin(x * 0.0035 + t * 0.7 + L.wob);
      let y = H - h;
      const dx = x - mouse.x, dy = y - mouse.y;
      y += (dy >= 0 ? 1 : -1) * Math.exp(-(dx * dx) / 45000 - (dy * dy) / 18000) * 60 * mouse.s;
      pts.push(x, Math.min(y, H - 3), behind);
    }
    const at = (x) => {                                // y and wake factor at any x
      const f = (W + 80 - x) / STEP, i = clamp(Math.floor(f), 0, pts.length / 3 - 2), k = f - i;
      const a = i * 3, b = a + 3;
      return [pts[a + 1] + (pts[b + 1] - pts[a + 1]) * k, pts[a + 2] + (pts[b + 2] - pts[a + 2]) * k];
    };
    const centre = new Path2D();
    for (let i = 0; i < pts.length; i += 3) i ? centre.lineTo(pts[i], pts[i + 1]) : centre.moveTo(pts[i], pts[i + 1]);

    // 1. a wide, very soft fill on the blurred canvas, so the cloud never breaks up along its length
    gCtx.strokeStyle = `rgba(255,255,255,${L.a * 0.08})`; gCtx.lineWidth = 120 * L.w * thick; gCtx.stroke(centre);
    gCtx.strokeStyle = `rgba(255,255,255,${L.a * 0.14})`; gCtx.lineWidth = 70 * L.w * thick; gCtx.stroke(centre);

    // 2. smoke puffs travelling downstream along the line; they swell and loosen as they go
    const span = W + 240, gap = 19, n = Math.ceil(span / gap);
    const shift = (t * L.flow) % gap, k0 = Math.floor(t * L.flow / gap);
    for (let i = 0; i < n; i++) {
      const id = k0 + i, x = -120 + i * gap - shift;      // air runs right to left past the car
      if (x < -120 || x > W + 120) continue;
      const r1 = rnd(id + L.seed), r2 = rnd(id * 1.7 + L.seed), r3 = rnd(id * 2.3 + L.seed);
      const [y0, behind] = at(x);
      const down = clamp((W - x) / W, 0, 1);             // 0 at the right edge, 1 at the left
      const size = (60 + 10 * r1) * L.w * thick * (0.95 + 0.18 * down + 0.45 * behind);
      const y = y0 + (r2 - 0.5) * (8 + 26 * behind) * L.w + Math.sin(t * 1.7 + id * 0.9) * 3 * (0.4 + behind);
      const edge = smooth(-120, 40, x) * smooth(W + 120, W - 40, x);
      const glow = 0.82 + 0.3 * pulseAt(L, t, x / W);
      // only a slight swell and thinning along the band, so its thickness stays nearly even
      const clump = 0.5 + 0.5 * Math.sin(id * 0.29 + L.seed) * Math.sin(id * 0.11 + L.seed * 0.3);
      const a = L.a * (0.72 + 0.28 * r3) * (0.86 + 0.14 * clump) * edge * glow;
      const spr = SMOKE[(id + Math.floor(L.seed)) % SMOKE.length];
      const sz = size * (0.92 + 0.16 * clump);
      gCtx.globalAlpha = Math.min(1, a * 0.5);
      gCtx.drawImage(spr, x - sz * 1.6, y - sz * 0.9, sz * 3.2, sz * 1.8);
      sCtx.globalAlpha = Math.min(1, a * 0.4);    // a crisper, smaller layer gives the cloud its lumpy texture
      sCtx.drawImage(spr, x - sz * 1.1, y - sz * 0.6 + (r1 - 0.5) * 12, sz * 2.2, sz * 1.2);
    }
    gCtx.globalAlpha = sCtx.globalAlpha = 1;
  }
}
hero.addEventListener("pointermove", (e) => {
  const r = hero.getBoundingClientRect();
  mouse.tx = e.clientX - r.left; mouse.ty = e.clientY - r.top; mouse.last = performance.now() / 1000;
  if (mouse.x < -1000) { mouse.x = mouse.tx; mouse.y = mouse.ty; }
});
hero.addEventListener("pointerleave", () => { mouse.last = -1e9; });

/* ---- title drop and dust ---- */
const root = document.documentElement;
const title = $("#title");
const dCan = $("#dust"), dCtx = dCan.getContext("2d");
let dropped = false, dust = [], afterUnlock = null;
const puff = document.createElement("canvas");
puff.width = puff.height = 64;
{
  const c = puff.getContext("2d"), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(246,246,247,1)"); g.addColorStop(0.45, "rgba(236,236,239,.6)"); g.addColorStop(1, "rgba(230,230,234,0)");
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
}
function spawnDust() {
  const hr = hero.getBoundingClientRect();
  const range = document.createRange(); range.selectNodeContents(title);
  const tr = range.getBoundingClientRect();
  const x0 = tr.left - hr.left, span = tr.width;
  for (let i = 0, n = W < 700 ? 160 : 320; i < n; i++) {
    const u = Math.random(), side = u < 0.5 ? -1 : 1, edge = Math.abs(u - 0.5) * 2;
    const sp = (20 + Math.random() * 120) * (0.6 + edge);
    dust.push({ x: x0 + u * span, y: H - Math.random() * 6, vx: (Math.random() < 0.75 ? side : -side) * sp,
      vy: -(Math.random() ** 2 * 70 + 8), r: 8 + Math.random() * 22, gr: 20 + Math.random() * 50,
      life: 0, max: 1.6 + Math.random() * 1.8, a: 0.3 + Math.random() * 0.4, grit: false });
  }
  for (let i = 0; i < 90; i++) {
    dust.push({ x: x0 + Math.random() * span, y: H - 2, vx: (Math.random() - 0.5) * 260, vy: -(60 + Math.random() * 220),
      r: 0.8 + Math.random() * 1.6, gr: 0, life: 0, max: 1.2, a: 0.7, grit: true });
  }
}
function drawDust(dt) {
  if (!dust.length) return;
  dCtx.clearRect(0, 0, W, H);
  const keep = [];
  for (const p of dust) {
    p.life += dt;
    if (p.life > p.max) continue;
    if (p.grit) {
      p.vy += 900 * dt; p.vx *= Math.exp(-dt * 0.8); p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.y > H - 1) continue;
      dCtx.fillStyle = `rgba(110,112,118,${p.a * (1 - p.life / p.max)})`;
      dCtx.beginPath(); dCtx.arc(p.x, p.y, p.r, 0, 6.283); dCtx.fill();
    } else {
      p.vx *= Math.exp(-dt * 2.0); p.vy *= Math.exp(-dt * 2.4); p.vy -= 6 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.gr * dt;
      const k = p.life / p.max;
      dCtx.globalAlpha = p.a * Math.min(1, k * 8) * (1 - k) * (1 - k);
      dCtx.drawImage(puff, p.x - p.r, p.y - p.r * 0.75, p.r * 2, p.r * 1.5);
    }
    keep.push(p);
  }
  dCtx.globalAlpha = 1;
  dust = keep;
  if (!dust.length) dCtx.clearRect(0, 0, W, H);
}
function drop() {
  if (dropped) return;
  dropped = true;
  title.classList.add("falling");
  setTimeout(() => {
    title.classList.remove("falling"); title.classList.add("landed");
    hero.classList.add("shake"); spawnDust();
    setTimeout(() => hero.classList.remove("shake"), 450);
  }, 720);
  setTimeout(() => {
    root.classList.remove("locked");
    if (afterUnlock) { const f = afterUnlock; afterUnlock = null; f(); }
  }, 1500);
}
window.addEventListener("wheel", (e) => { if (!root.classList.contains("locked")) return; e.preventDefault(); if (e.deltaY > 2) drop(); }, { passive: false });
let touchY = null;
window.addEventListener("touchstart", (e) => { touchY = e.touches[0].clientY; }, { passive: true });
window.addEventListener("touchmove", (e) => {
  if (!root.classList.contains("locked")) return;
  e.preventDefault();
  if (touchY !== null && touchY - e.touches[0].clientY > 18) drop();
}, { passive: false });
window.addEventListener("keydown", (e) => {
  if (!root.classList.contains("locked")) return;
  if ([" ", "ArrowDown", "PageDown", "End"].includes(e.key)) { e.preventDefault(); drop(); }
});
$("#scroll-cue").addEventListener("click", () => { if (root.classList.contains("locked")) drop(); else goTo("features"); });

const wrap = $("#zoom-wrap");
function goTo(id) {
  const top = wrap.offsetTop;
  window.scrollTo({ top: id === "download" ? top + wrap.offsetHeight - innerHeight : top, behavior: "smooth" });
}
document.querySelectorAll('.nav a[href^="#"]').forEach((a) => a.addEventListener("click", (e) => {
  const id = a.getAttribute("href").slice(1);
  e.preventDefault();
  if (id === "top") { window.scrollTo({ top: 0, behavior: "smooth" }); return; }
  if (root.classList.contains("locked")) { afterUnlock = () => goTo(id); drop(); } else goTo(id);
}));

/* ===================================================================== ENGINE */
const engSec = $(".engine-sec");
const eng = { renderer: null, scene: null, cam: null, lights: {}, mats: {}, exit: { x: 0, y: 0, R: 1 } };
const BELL = { throatX: 1.75, exitX: 3.2, rt: 1.13, re: 1.28 };   // a short, nearly straight exhaust nozzle, like a jet engine's
const bellR = (x) => { const t = clamp((x - BELL.throatX) / (BELL.exitX - BELL.throatX), 0, 1); return BELL.rt + (BELL.re - BELL.rt) * (1 - Math.pow(1 - t, 2.2)); };

function canvasTex(w, h, draw, srgb) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; return t;
}
{
  const canvas = $("#engine3d");
  const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  r.setPixelRatio(DPR); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  r.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.environment = studioEnv(r);
  const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

  // regenerative cooling tubes: a normal map of ~150 round tubes running along the nozzle
  const tubes = canvasTex(2048, 8, (c, w, h) => {
    const img = c.createImageData(w, h), N = 96;
    for (let x = 0; x < w; x++) {
      const ph = ((x / w) * N) % 1, nx = (ph - 0.5) * 1.8, nz = Math.sqrt(Math.max(0, 1 - nx * nx * 0.8));
      for (let y = 0; y < h; y++) { const i = (y * w + x) * 4; img.data[i] = (nx * 0.5 + 0.5) * 255; img.data[i + 1] = 128; img.data[i + 2] = nz * 255; img.data[i + 3] = 255; }
    }
    c.putImageData(img, 0, 0);
  });
  // tube seams collect soot: slightly rougher, darker
  const rough = canvasTex(2048, 8, (c, w) => {
    for (let x = 0; x < w; x++) { const ph = ((x / w) * 96) % 1; const v = 0.32 + 0.35 * Math.pow(Math.abs(ph - 0.5) * 2, 6); c.fillStyle = `rgb(${v * 255},${v * 255},${v * 255})`; c.fillRect(x, 0, 1, 8); }
  });
  // the exhaust nozzle: a ring of flaps (ribbed), unheated
  const lathePts = [];
  const profile = [];
  tubes.repeat.set(0.4, 1); rough.repeat.set(0.4, 1);
  for (let i = 0; i <= 30; i++) { const x = BELL.throatX + (i / 30) * (BELL.exitX - BELL.throatX); profile.push([bellR(x), x]); }
  for (const [rr, x] of profile) lathePts.push(new THREE.Vector2(rr, x));
  const bellGeo = new THREE.LatheGeometry(lathePts, 160);
  bellGeo.rotateZ(-Math.PI / 2);                    // nozzle axis along +x
  const bellMat = new THREE.MeshPhysicalMaterial({
    color: 0x8e9096, metalness: 1, roughness: 0.36, roughnessMap: rough, normalMap: tubes, normalScale: new THREE.Vector2(0.65, 0.65),
    emissive: 0x000000, side: THREE.DoubleSide, envMapIntensity: 0.9, clearcoat: 0.15,
  });
  scene.add(new THREE.Mesh(bellGeo, bellMat));

  // ---- the engine body behind the nozzle: a thick, stepped casing with panels, flanges and bolts
  const panels = canvasTex(1024, 1024, (c, w, h) => {
    c.fillStyle = "#808080"; c.fillRect(0, 0, w, h);
    c.strokeStyle = "#3a3a3a"; c.lineWidth = 4;
    for (let i = 0; i <= 16; i++) { c.beginPath(); c.moveTo(i * w / 16, 0); c.lineTo(i * w / 16, h); c.stroke(); }   // seams around
    for (let j = 0; j <= 6; j++) { c.beginPath(); c.moveTo(0, j * h / 6); c.lineTo(w, j * h / 6); c.stroke(); }       // seams along
    c.fillStyle = "#c8c8c8";
    for (let i = 0; i < 16; i++) for (let j = 0; j <= 6; j++) for (let k = 1; k < 8; k++) {   // rivet rows beside the seams
      c.beginPath(); c.arc(i * w / 16 + 9, j * h / 6 + k * h / 48, 2.6, 0, 6.283); c.fill();
    }
  });
  panels.repeat.set(2, 1);
  const casingMat = new THREE.MeshPhysicalMaterial({
    color: 0x5d6067, metalness: 0.92, roughness: 0.42, bumpMap: panels, bumpScale: 0.02, envMapIntensity: 0.85, clearcoat: 0.2,
  });
  const steel = new THREE.MeshPhysicalMaterial({ color: 0xb4b7bd, metalness: 1, roughness: 0.24, envMapIntensity: 0.8 });
  const darkSteel = new THREE.MeshPhysicalMaterial({ color: 0x3e4046, metalness: 1, roughness: 0.4, envMapIntensity: 0.6 });
  const titanium = new THREE.MeshPhysicalMaterial({ color: 0x8a8d93, metalness: 1, roughness: 0.3, envMapIntensity: 0.75 });
  const harness = new THREE.MeshStandardMaterial({ color: 0x1e1f23, roughness: 0.75 });

  // casing profile as (radius, x): long body on the left, steps at each flange, then a cone over the throat
  const casing = [[1.5, -14], [1.5, -6.4], [1.64, -6.4], [1.64, -6.05], [1.53, -6.05], [1.53, -3.9], [1.62, -3.9], [1.62, -3.6],
    [1.49, -3.6], [1.49, -1.9], [1.6, -1.9], [1.6, -1.62], [1.46, -1.62], [1.46, 0.4], [1.54, 0.4], [1.54, 0.72], [1.42, 0.72],
    [1.36, 1.45], [1.22, 1.72], [1.13, 1.76]];
  const casingGeo = new THREE.LatheGeometry(casing.map(([rr, x]) => new THREE.Vector2(rr, x)), 160);
  casingGeo.rotateZ(-Math.PI / 2);
  scene.add(new THREE.Mesh(casingGeo, casingMat));

  const ring = (x, rad, tube, mat) => { const g = new THREE.TorusGeometry(rad, tube, 20, 140); g.rotateY(Math.PI / 2); const m = new THREE.Mesh(g, mat); m.position.x = x; scene.add(m); };
  ring(BELL.exitX - 0.03, BELL.re + 0.012, 0.032, steel);   // exit stiffener
  ring(2.45, bellR(2.45) + 0.02, 0.03, darkSteel);
  ring(1.78, 1.17, 0.06, steel);                             // where the nozzle leaves the casing
  ring(-0.55, 1.5, 0.075, titanium);                         // fuel manifold
  ring(-1.2, 1.5, 0.05, steel);
  // tail cone inside the nozzle
  { const g = new THREE.ConeGeometry(0.55, 1.3, 64); g.rotateZ(-Math.PI / 2); const m = new THREE.Mesh(g, darkSteel); m.position.x = 1.9; scene.add(m); }

  // bolts round each flange
  const boltGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.07, 10);
  const flangeX = [-6.22, -3.75, -1.76], perRing = 56;
  const bolts = new THREE.InstancedMesh(boltGeo, steel, flangeX.length * perRing * 2);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  let bi = 0;
  for (const fx of flangeX) for (const side of [-1, 1]) for (let k = 0; k < perRing; k++) {
    const a = (k / perRing) * 6.283, rr = (fx === -6.22 ? 1.64 : fx === -3.75 ? 1.62 : 1.6) - 0.02;
    const dir = new THREE.Vector3(0, Math.sin(a), Math.cos(a));
    q.setFromUnitVectors(up, dir);
    m4.compose(new THREE.Vector3(fx + side * 0.1, dir.y * rr, dir.z * rr), q, new THREE.Vector3(1, 1, 1));
    bolts.setMatrixAt(bi++, m4);
  }
  scene.add(bolts);

  // pipes along the casing: angle around the axis (0 = facing the camera side, +z), stand-off, radius, material
  const at = (x, a, rr) => new THREE.Vector3(x, Math.sin(a) * rr, Math.cos(a) * rr);
  const tube = (pts, rad, mat) => scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, rad, 16), mat));
  const pipes = [[0.95, 0.16, 0.075, steel], [0.55, 0.13, 0.05, titanium], [0.2, 0.2, 0.095, darkSteel], [-0.25, 0.14, 0.05, steel],
    [-0.6, 0.18, 0.07, titanium], [-1.0, 0.12, 0.04, steel], [1.35, 0.12, 0.045, titanium], [1.75, 0.2, 0.085, steel],
    [2.3, 0.15, 0.06, darkSteel], [-1.5, 0.15, 0.06, titanium]];
  for (const [a, off, rad, mat] of pipes) {
    const R0 = 1.53 + off;
    tube([at(-14, a, R0), at(-6.6, a, R0), at(-6.25, a, 1.64 + off), at(-5.9, a, R0), at(-4.0, a, R0), at(-3.75, a, 1.62 + off),
      at(-3.4, a, R0 - 0.02), at(-2.0, a, R0 - 0.03), at(-1.76, a, 1.6 + off), at(-1.4, a, 1.46 + off * 0.8), at(-0.5, a + 0.03, 1.46 + off * 0.7), at(0.3, a + 0.05, 1.5 + off * 0.5)], rad, mat);
    // clamps
    for (const cx of [-12.5, -10, -8, -5, -2.7]) {
      const cl = new THREE.Mesh(new THREE.TorusGeometry(rad + 0.018, 0.016, 8, 24), darkSteel);
      cl.position.copy(at(cx, a, R0)); cl.rotation.y = Math.PI / 2; scene.add(cl);
    }
  }
  // wiring harness: thinner dark bundles snaking between the pipes
  for (const a of [0.38, -0.42, 1.15]) {
    const pts = [];
    for (let x = -14; x <= -1.9; x += 0.6) pts.push(at(x, a + 0.05 * Math.sin(x * 1.7), 1.57 + 0.03 * Math.sin(x * 2.3)));
    pts.push(at(-1.5, a, 1.52), at(-0.6, a + 0.1, 1.5));
    tube(pts, 0.03, harness);
  }

  // nozzle actuators: rods from the last flange out onto the nozzle
  const rod = (p0, p1, r0, mat) => {
    const d = new THREE.Vector3().subVectors(p1, p0), len = d.length();
    const g = new THREE.CylinderGeometry(r0, r0, len, 16); const m = new THREE.Mesh(g, mat);
    m.position.copy(p0).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(up, d.normalize()); scene.add(m);
  };
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * 6.283 + 0.2;
    const p0 = at(0.56, a, 1.66), p1 = at(2.55, a, bellR(2.55) + 0.09), mid = p0.clone().lerp(p1, 0.48);
    rod(p0, mid, 0.075, titanium);                      // cylinder
    rod(mid, p1, 0.035, steel);                          // piston rod
    const lug = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), darkSteel); lug.position.copy(p1); scene.add(lug);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.22), darkSteel); base.position.copy(p0); scene.add(base);
  }

  // accessory units on the casing: gearbox, pumps, a valve body
  const box = (x, a, rr, sx, sy, sz, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.copy(at(x, a, rr)); m.rotation.x = Math.PI / 2 - a; scene.add(m);   // local y points away from the axis
  };
  const can = (x, a, rr, rad, len, mat) => {
    const g = new THREE.CylinderGeometry(rad, rad, len, 40); g.rotateZ(Math.PI / 2);
    const m = new THREE.Mesh(g, mat); m.position.copy(at(x, a, rr)); scene.add(m);
  };
  box(-4.9, 2.6, 1.8, 2.4, 0.42, 0.9, darkSteel);      // gearbox under the body
  can(-4.6, 2.2, 1.95, 0.32, 1.3, titanium);
  can(-2.8, 1.05, 1.82, 0.24, 0.95, steel);
  can(-8.2, 0.75, 1.82, 0.26, 1.4, titanium);
  box(-2.7, -0.15, 1.7, 0.6, 0.32, 0.42, darkSteel);   // valve body on the visible side
  can(-2.7, -0.15, 1.92, 0.12, 0.7, steel);
  box(-9.5, -0.7, 1.68, 1.6, 0.3, 0.5, darkSteel);

  const L = {
    plume: new THREE.PointLight(0xc9d0ff, 30, 0, 2),
    inner: new THREE.PointLight(0xe4e8ff, 14, 0, 2),
    warm: new THREE.PointLight(0xff9a66, 22, 0, 2),
    rim: new THREE.DirectionalLight(0x9aa1b2, 1.1),
    key: new THREE.DirectionalLight(0xb4b8d0, 1.0),
    spill: new THREE.DirectionalLight(0xffd6c8, 1.4),
  };
  L.plume.position.set(BELL.exitX + 0.7, 0, 0.8);
  L.inner.position.set(BELL.exitX - 0.35, 0, 0);
  L.warm.position.set(BELL.exitX + 3.5, 0.2, 1.5);
  L.rim.position.set(4, -3, -4); L.key.position.set(-3, 5, 6); L.spill.position.set(9, 2.5, 5);
  scene.add(...Object.values(L));
  Object.assign(eng, { renderer: r, scene, cam, lights: L, mats: { bell: bellMat } });
}

/* place the camera so the exit lands at a chosen point and size on screen */
function layoutEngine() {
  const w = engSec.offsetWidth, h = engSec.offsetHeight;
  const { renderer: r, cam } = eng;
  r.setSize(w, h, false);
  cam.aspect = w / h;
  const narrow = w < 820;
  const target = { x: w * (narrow ? 0.2 : 0.2), y: h * (narrow ? 0.66 : 0.62), R: Math.min(h * (narrow ? 0.08 : 0.115), w * 0.14) };
  const look = new THREE.Vector3(1.4, 0, 0), dir = new THREE.Vector3(0.2, 0.1, 1).normalize();   // mostly side-on, so the engine body shows
  const exitC = new THREE.Vector3(BELL.exitX, 0, 0), exitT = new THREE.Vector3(BELL.exitX, BELL.re, 0);
  const project = (v) => { const p = v.clone().project(cam); return { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h }; };
  let dist = 14;
  cam.clearViewOffset();
  for (let i = 0; i < 3; i++) {
    cam.position.copy(look).addScaledVector(dir, dist); cam.lookAt(look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const a = project(exitC), b = project(exitT);
    dist *= Math.hypot(a.x - b.x, a.y - b.y) / target.R;
  }
  cam.position.copy(look).addScaledVector(dir, dist); cam.lookAt(look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const a = project(exitC);
  cam.setViewOffset(w, h, a.x - target.x, a.y - target.y, w, h);
  eng.exit = target;
}

const plume = makeGL($("#plume"), `
uniform vec2 u_res; uniform float u_time; uniform vec2 u_origin; uniform float u_R; uniform float u_flick;
// colour by temperature: violet smoke, magenta, salmon, peach, white-hot
vec3 ramp(float T){
  vec3 c = mix(vec3(.16,.07,.24), vec3(.6,.25,.58), smoothstep(.04,.28,T));
  c = mix(c, vec3(1.,.48,.42), smoothstep(.28,.48,T));
  c = mix(c, vec3(1.,.76,.6), smoothstep(.48,.68,T));
  return mix(c, vec3(1.,.97,.94), smoothstep(.68,.92,T));
}
void main(){
  vec2 p = (gl_FragCoord.xy - u_origin) / u_R;      // units of the nozzle radius, x along the flow
  float s = p.x, t = u_time, sp = max(s, 0.);
  float grow = smoothstep(0., 5., sp);
  // advected, domain-warped turbulence, stretched along the flow so it reads as fast gas
  vec2 q = vec2(sp*.38 - t*3.4, p.y*1.1);
  vec2 wv = vec2(fbm(q), fbm(q + vec2(5.2, 1.3)));
  float y = p.y + (wv.y - .5)*.9*grow;               // the whole body sways and bulges
  float n = fbm(vec2(sp*.6 - t*6., y*1.9) + wv*1.1);
  float f = fbm(vec2(sp*1.5 - t*12., y*5.5) + wv*.6);   // fine streaks
  // the flame leaves the nozzle at full width and slowly spreads; its edge is ragged
  float w = 1.0 + .055*sp + (n - .5)*1.3*grow + (f - .5)*.35*grow;
  float r = abs(y) / max(w, .25);
  float start = smoothstep(-.12, .12, s);
  float fade = smoothstep(30., 9., sp + (n - .5)*8.);
  float body = smoothstep(1.05, .3, r) * start * fade;
  float T = exp(-sp*.06)*(1.08 - .8*r*r) + (n - .5)*.6 + (f - .5)*.3;
  vec3 col = ramp(clamp(T, 0., 1.)) * body * (.45 + 1.2*n) * (.8 + .4*f);
  // blue-violet root right at the nozzle, where the gas is hottest and thinnest
  col += vec3(.5,.58,1.) * exp(-sp*1.1) * smoothstep(1.05, .2, r) * start * .9;
  // white-hot core, broken up by the turbulence rather than a smooth cone
  col += vec3(1.,.96,.92) * smoothstep(.65, .0, r) * exp(-sp*.055) * start * (.25 + .9*f*n) * .8;
  // smoke around the flame
  float halo = exp(-pow(abs(p.y)/(w*1.6), 2.)) * smoothstep(-.3, 3., s) * smoothstep(34., 8., sp);
  col += vec3(.2,.11,.26) * halo * (.25 + .75*n) * .55;
  col *= u_flick;
  col = 1. - exp(-col*1.3);
  gl_FragColor = vec4(col, clamp(max(col.r, max(col.g, col.b)), 0., 1.));
}`, 0.6);

/* ===================================================================== TUNNEL */
const tunSec = $(".tunnel-sec");
const tunnel = makeGL($("#tunnel"), `
uniform vec2 u_res; uniform float u_time;
void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  float asp = u_res.x / u_res.y;
  float x = uv.x*asp, y = uv.y, T = u_time;
  float S = T*16.;                 // walls; the road is nearer, so it runs faster still
  float nW  = fbm(vec2((x+S)*.16, y*16.));
  float nW2 = fbm(vec2((x+S)*.5, y*52.) + 3.);
  float blot = fbm(vec2((x+S)*.12, y*2.5) + 7.);
  vec3 wall = vec3(.74,.69,.61) * (.72 + .24*nW + .07*nW2 + .3*(blot - .5));
  wall *= 1. - .06*pow(.5 + .5*cos((x+S)*3.1416), 8.);
  wall *= .7 + .42*exp(-pow((y-.55)/.3, 2.));
  vec3 ceil = vec3(.27,.25,.23) * (.8 + .3*fbm(vec2((x+S)*.3, y*9.)));
  vec3 col = mix(wall, ceil, smoothstep(.86, .9, y));
  col += vec3(1.,.92,.8) * .28 * exp(-pow((y-.855)/.03, 2.)) * (.55 + .45*smoothstep(.2, .9, .5 + .5*sin((x+S)*1.6)));
  col += vec3(1.,.9,.76) * .08 * exp(-pow((y-.78)/.09, 2.));
  float R = T*32.;
  float nR = fbm(vec2((x+R)*.1, y*80.));
  vec3 road = vec3(.13,.125,.12) * (.75 + .5*nR);
  road += vec3(.75,.72,.66) * .12 * exp(-pow((y-.045)/.008, 2.)) * (.5 + .5*sin((x+R)*1.3));
  road += wall * .12 * smoothstep(0., .13, y);
  col = mix(col, vec3(.22,.2,.18) * (.85 + .3*nW), smoothstep(.18, .145, y));
  col = mix(col, road, smoothstep(.134, .126, y));
  vec2 vc = uv - .5;
  col *= 1. - .4*dot(vc*vec2(.9, 1.5), vc*vec2(.9, 1.5));
  col += (hash(gl_FragCoord.xy + fract(T)) - .5) * .02;
  gl_FragColor = vec4(col, 1.);
}`, 0.6);

/* ---- the F1 front wheel: tyre and rim turn together inside the tyre's fixed outline.
   Only the surface detail turns; the blurred lighting stays still, as it would under real lights. ---- */
const wheel = (() => {
  const canvas = $("#f1-wheel");
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const SIZE = 356, HUB = [178, 178], ELL_C = [170.3, 171.4], ELL_R = [158, 144.5], R0 = 106;
  const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o);
    if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(o)); return o; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, "attribute vec2 a; void main(){ gl_Position = vec4(a,0.,1.); }"));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `precision highp float;
uniform sampler2D u_tex, u_blur; uniform vec2 u_res; uniform float u_ang, u_step;
const float SIZE = ${SIZE.toFixed(1)}, R0 = ${R0.toFixed(1)};
const vec2 HUB = vec2(${HUB[0].toFixed(1)}, ${HUB[1].toFixed(1)}), EC = vec2(${ELL_C[0]}, ${ELL_C[1]}), ER = vec2(${ELL_R[0].toFixed(1)}, ${ELL_R[1]});
float edgeR(vec2 d){                       // distance from the hub to the tyre outline along direction d
  vec2 o = (HUB - EC) / ER, k = d / ER;
  float a = dot(k, k), b = 2. * dot(o, k), c = dot(o, o) - 1.;
  return (-b + sqrt(max(b*b - 4.*a*c, 0.))) / (2.*a);
}
void main(){
  vec2 pix = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y) / u_res * SIZE;
  vec2 v = pix - HUB; float r = length(v);
  float R = edgeR(v / max(r, 1e-4));
  float inside = smoothstep(R + 1., R - 2., r);
  if (inside <= 0.) { gl_FragColor = vec4(0.); return; }
  float th = atan(v.y, v.x), u = (r - R0) / (R - R0);
  vec3 acc = vec3(0.), accB = vec3(0.);
  for (int i = 0; i < 12; i++) {           // motion blur over this frame's turn
    float th2 = th - u_ang + float(i) * u_step;
    vec2 d2 = vec2(cos(th2), sin(th2));
    float r2 = r <= R0 ? r : R0 + u * (edgeR(d2) - R0);   // the tyre band stretches to fit the outline
    vec2 sp = (HUB + d2 * r2) / SIZE;
    acc += texture2D(u_tex, sp).rgb; accB += texture2D(u_blur, sp).rgb;
  }
  vec3 still = texture2D(u_blur, pix / SIZE).rgb;
  // rim: turned as it is; tyre band: detail turns while its lighting (the blurred copy) stays still
  vec3 col = mix(acc / 12., clamp(acc / 12. - accB / 12. + still, 0., 1.), smoothstep(R0 - 2., R0 + 5., r));
  gl_FragColor = vec4(col * inside, inside);
}`));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);
  let ready = 0;
  const tex = (url, unit, name) => {
    const t = gl.createTexture(), img = new Image();
    img.onload = () => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(U(name), unit); ready++;
    };
    img.src = url;
  };
  tex("assets/f1/f1-wheel.png", 0, "u_tex"); tex("assets/f1/f1-wheel-blur.png", 1, "u_blur");
  return {
    draw(ang, step) {
      if (ready < 2) return;
      const w = Math.max(1, Math.round(canvas.clientWidth * DPR)), h = Math.max(1, Math.round(canvas.clientHeight * DPR));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(U("u_res"), w, h); gl.uniform1f(U("u_ang"), ang); gl.uniform1f(U("u_step"), step);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
})();
const WHEEL_SPEED = 6.283 / 0.17;          // radians per second: one turn every 0.17 s
let wheelAng = 0;

/* ===================================================================== zoom 2 -> 3, eased in the frame loop */
const flash = $("#flash");
let zoomP = 0, zoomE = 0;
function zoomTarget() {
  const span = wrap.offsetHeight - innerHeight;
  return clamp(-wrap.getBoundingClientRect().top / span, 0, 1);
}
function applyZoom(dt) {
  const target = zoomTarget();
  zoomP += (target - zoomP) * (1 - Math.exp(-dt * 9));
  if (Math.abs(target - zoomP) < 1e-4) zoomP = target;
  const e = smooth(0.08, 0.92, zoomP);
  zoomE = e;
  const ox = eng.exit.x + eng.exit.R * 2.2, oy = eng.exit.y;
  engSec.style.transformOrigin = `${ox}px ${oy}px`;
  engSec.style.transform = `scale(${1 + Math.pow(e / 0.6, 2.2) * 5})`;
  engSec.style.opacity = String(1 - smooth(0.45, 0.62, e));
  engSec.style.visibility = e > 0.7 ? "hidden" : "visible";
  flash.style.setProperty("--fx", `${ox}px`); flash.style.setProperty("--fy", `${oy}px`);
  flash.style.opacity = String(0.8 * smooth(0.35, 0.55, e) * (1 - smooth(0.55, 0.78, e)));
  tunSec.style.transform = `scale(${1.14 - 0.14 * smooth(0.5, 1, e)})`;
  tunSec.style.opacity = String(smooth(0.5, 0.72, e));
  // the tunnel sits on top of the engine section; let clicks and text selection through until it shows
  tunSec.style.pointerEvents = e > 0.5 ? "auto" : "none";
  engSec.style.pointerEvents = e > 0.5 ? "none" : "auto";
}

/* ===================================================================== resize and frame loop */
function resizeAll() {
  const r = hero.getBoundingClientRect();
  W = r.width; H = r.height;
  sizeCanvas(sCan, sCtx, 1); sizeCanvas(gCan, gCtx, 0.5); sizeCanvas(dCan, dCtx, 1);
  if (clouds) clouds.resize();
  layoutCar(); renderCar(); measureCar(); buildLines();
  if (profile.length !== profileT.length) profile = Float32Array.from(profileT);
  layoutEngine(); if (plume) plume.resize();
  if (tunnel) tunnel.resize();
}
let resizeT = 0;
window.addEventListener("resize", () => { clearTimeout(resizeT); resizeT = setTimeout(resizeAll, 80); });
(document.fonts ? document.fonts.ready : Promise.resolve()).then(resizeAll);
resizeAll();
profile = new Float32Array(profileT.length);

let last = performance.now() / 1000, flick = 1;
function frame(nowMs) {
  const t = nowMs / 1000, dt = Math.min(0.05, t - last); last = t;
  const y = window.scrollY, vh = innerHeight;

  if (y < H) {
    if (clouds) { clouds.set("u_res", clouds.w, clouds.h); clouds.set("u_time", t % 3600); clouds.draw(); }
    drawStreams(REDUCED ? 0 : t);
    if (car3d.dirty) renderCar();
  }
  drawDust(dt);

  applyZoom(dt);
  const stageOn = y + vh > wrap.offsetTop && y < wrap.offsetTop + wrap.offsetHeight;
  if (stageOn && zoomE < 0.7) {
    const target = 1 + 0.06 * Math.sin(t * 31) + 0.04 * Math.sin(t * 57 + 1.3) + (Math.random() - 0.5) * 0.08;
    flick += (target - flick) * 0.5;
    const L = eng.lights;
    L.plume.intensity = 30 * flick * flick; L.spill.intensity = 1.4 * flick; L.inner.intensity = 14 * flick; L.warm.intensity = 22 * flick;
    eng.renderer.render(eng.scene, eng.cam);
    if (plume) {
      const k = plume.w / engSec.offsetWidth;
      plume.set("u_res", plume.w, plume.h); plume.set("u_time", t % 300);
      plume.set("u_origin", eng.exit.x * k, plume.h - eng.exit.y * k); plume.set("u_R", eng.exit.R * k);
      plume.set("u_flick", flick); plume.draw();
    }
  }
  if (stageOn && zoomE > 0.4 && tunnel) { tunnel.set("u_res", tunnel.w, tunnel.h); tunnel.set("u_time", t % 900); tunnel.draw(); }
  if (stageOn && zoomE > 0.4 && wheel) {
    if (!REDUCED) wheelAng = (wheelAng + dt * WHEEL_SPEED) % 6.283;
    wheel.draw(wheelAng, REDUCED ? 0 : Math.min(dt * WHEEL_SPEED, 0.8) / 12);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

