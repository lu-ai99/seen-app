import {
  AmbientLight, CanvasTexture, DirectionalLight, ExtrudeGeometry, Group, Mesh, MeshLambertMaterial, PCFShadowMap, PerspectiveCamera, Scene, ShapeGeometry,
  Shape, SphereGeometry, SRGBColorSpace, WebGLRenderer,
} from "three";

// The 3D cover of the first page: papers from five countries, all over the place, settle into one tidy file.
// three.js is large. Only Cover.tsx may import this file, and only with import(), so no other screen downloads it.

type Place = { x: number; y: number; z: number; rx: number; ry: number; rz: number };
type Paper = { title: string; place: string; color: string; rtl?: true; from: Place };

/** Back to front. The colours are the ones each kind of record has in the app. */
const PAPERS: Paper[] = [
  { title: "Impfpass", place: "Berlin 2019", color: "#e3e7ee", from: { x: -0.7, y: 2.0, z: -1.4, rx: 0.3, ry: 0.6, rz: 0.4 } },
  { title: "Échographie", place: "Paris 2022", color: "#c6a4e8", from: { x: 2.3, y: 1.8, z: -0.6, rx: -0.4, ry: -0.6, rz: -0.35 } },
  { title: "أشعة", place: "القاهرة 2023", color: "#b9e769", rtl: true, from: { x: 2.5, y: -1.3, z: 0.2, rx: 0.5, ry: -0.4, rz: 0.5 } },
  { title: "Συνταγή", place: "Αθήνα 2024", color: "#ccf3ed", from: { x: -2.5, y: 0.75, z: 0.5, rx: -0.4, ry: 0.5, rz: -0.5 } },
  { title: "Blood test", place: "London 2026", color: "#00c4a7", from: { x: 0.1, y: 0.45, z: 1.6, rx: 0.3, ry: 0.25, rz: 0.2 } },
];
const W = 2.7, H = 1.75, STEP = 0.46;
const HOLD = 0.5, FLIGHT = 1.1, STAGGER = 0.14;
/** Seconds until the last paper is in its place. */
export const LENGTH = HOLD + FLIGHT + STAGGER * (PAPERS.length - 1);

const tidy = (i: number): Place => ({ x: 0, y: (PAPERS.length - 1 - i) * STEP, z: (i - PAPERS.length + 1) * 0.42, rx: 0, ry: 0, rz: 0 });
/** Goes a little past the end and comes back, like paper pushed into a file. */
const settle = (t: number) => { const s = 1.2, u = t - 1; return t <= 0 ? 0 : t >= 1 ? 1 : 1 + (s + 1) * u * u * u + s * u * u; };

function sheet() {
  const r = 0.16, x = -W / 2, y = -H / 2, s = new Shape();
  s.moveTo(x + r, y); s.lineTo(x + W - r, y); s.quadraticCurveTo(x + W, y, x + W, y + r); s.lineTo(x + W, y + H - r); s.quadraticCurveTo(x + W, y + H, x + W - r, y + H);
  s.lineTo(x + r, y + H); s.quadraticCurveTo(x, y + H, x, y + H - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function print(p: Paper) {
  const c = document.createElement("canvas"); c.width = 1080; c.height = 700;
  const g = c.getContext("2d")!, edge = p.rtl ? 1000 : 80;
  g.fillStyle = p.color; g.fillRect(0, 0, 1080, 700);
  g.fillStyle = "#101b35"; g.direction = p.rtl ? "rtl" : "ltr"; g.textAlign = p.rtl ? "right" : "left"; g.textBaseline = "alphabetic";
  const font = '"Plus Jakarta Sans Variable", "Noto Sans Arabic", system-ui, sans-serif';
  g.font = `700 84px ${font}`; g.fillText(p.title, edge, 128);
  g.font = `600 44px ${font}`; g.fillText(p.place, edge, 236);
  // The rest of the paper, too small to read
  g.globalAlpha = 0.22;
  [[620, 330], [820, 410], [540, 490], [740, 570]].forEach(([w, y]) => { g.beginPath(); g.roundRect(p.rtl ? edge - w : edge, y, w, 28, 14); g.fill(); });
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  return t;
}

function leaf(size: number, color: string) {
  // The same leaf as in the logo
  const s = new Shape(); s.moveTo(1, 1); s.bezierCurveTo(1, 0.45, 0.55, 0, 0, 0); s.bezierCurveTo(0, 0.55, 0.45, 1, 1, 1);
  const shape = new ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.04, bevelSegments: 4, curveSegments: 32 });
  shape.translate(-0.5, -0.5, 0);
  const m = new Mesh(shape, new MeshLambertMaterial({ color }));
  m.scale.setScalar(size); m.receiveShadow = true;
  return m;
}

export type CoverScene = { draw: (seconds: number, tilt: { x: number; y: number }) => void; resize: () => void; end: () => void };

export async function openScene(canvas: HTMLCanvasElement): Promise<CoverScene> {
  // The letters are painted on the papers, so their fonts must be here first
  await Promise.all([document.fonts.load('700 84px "Plus Jakarta Sans Variable"', "Blood"), document.fonts.load('700 84px "Noto Sans Arabic"', "أشعة")]).catch(() => {});

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.1, 50), all = new Group();
  scene.add(all, new AmbientLight("#ffffff", 2.1));
  const sun = new DirectionalLight("#ffffff", 1.5);
  sun.position.set(-2.5, 4, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 6; sun.shadow.bias = -0.0008;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 16 });
  scene.add(sun);

  const big = leaf(3.1, "#00c4a7"), small = leaf(1.75, "#c6a4e8"), dot = new Mesh(new SphereGeometry(0.25, 32, 24), new MeshLambertMaterial({ color: "#b9e769" }));
  all.add(big, small, dot);

  const body = new ExtrudeGeometry(sheet(), { depth: 0.08, bevelEnabled: false, curveSegments: 10 }), face = new ShapeGeometry(sheet(), 10);
  const at = face.attributes.position, uv = face.attributes.uv;
  for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / W + 0.5, at.getY(i) / H + 0.5);
  const papers = PAPERS.map((p) => {
    const one = new Group(), back = new Mesh(body, new MeshLambertMaterial({ color: p.color }));
    const front = new Mesh(face, new MeshLambertMaterial({ map: print(p) }));
    front.position.z = 0.082; back.castShadow = back.receiveShadow = front.receiveShadow = true;
    one.add(back, front);
    return one;
  });
  const file = new Group(); file.add(...papers); all.add(file);

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.position.set(0, 0, 9.4); camera.updateProjectionMatrix();
    // Half of what the camera sees, so the leaves stay in their corner on a phone and on a wide screen
    const half = Math.tan((15 * Math.PI) / 180) * 9.4 * camera.aspect;
    big.position.set(half - 0.75, 1.35, -3); small.position.set(half - 0.1, -1.7, -1.4); dot.position.set(0.55 - half, 0.35, -0.6);
    file.position.set(Math.min(half * 0.2, 0.8), -0.58, 0); file.scale.setScalar(0.95);
  }

  function draw(seconds: number, tilt: { x: number; y: number }) {
    papers.forEach((one, i) => {
      const a = PAPERS[i].from, b = tidy(i), t = settle((seconds - HOLD - i * STAGGER) / FLIGHT), go = (k: keyof Place) => a[k] + (b[k] - a[k]) * t;
      one.position.set(go("x"), go("y"), go("z")); one.rotation.set(go("rx"), go("ry"), go("rz"));
    });
    all.rotation.set(0.2 + tilt.y * 0.16, -0.36 + tilt.x * 0.34, 0);
    renderer.render(scene, camera);
  }

  function end() {
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      const m = o.material as MeshLambertMaterial; m.map?.dispose(); m.dispose();
    });
    renderer.dispose();
  }

  resize();
  return { draw, resize, end };
}
