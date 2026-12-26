import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

// The sofra as a real 3D scene (WebGL / Three.js), rebuilt to match the
// reference video: a huge diagonal carpet roll unrolls across a dark void
// revealing the patterned red carpet behind it, the seven named trays fly
// in with sparks and settle as metal-rimmed bodies with contact shadows,
// category selection flies the camera along the carpet to that category's
// region of dishes (the rest dimmed), and tapping a dish pushes the camera
// in while the dish spins up steaming on one side of the screen.
// Dish names/prices are HTML labels projected from the 3D positions every
// frame, so they stay crisp, readable and tappable.

// Only the seven named trays sit on a metal tray. Every other dish is
// served in the vessel that suits it: a ceramic rice plate, a fatta/soup
// bowl, a clay tagine, the deep fakhara pot, an iron pan, or parchment
// for sandwiches and breads.
export type VesselKind = "tray" | "plate" | "bowl" | "clay" | "pot" | "pan" | "parchment";

export type SceneItem = {
  id: number;
  name: string;
  price: number;
  img: string;
  available: boolean;
  vessel?: VesselKind;
  size?: "center" | "main" | "small";
};

type Props = {
  trays: SceneItem[];
  categoryItems: SceneItem[] | null; // null = full sofra (trays only)
  categoryId: number | null;
  selected: SceneItem | null;
  detailImg: string | null;
  reduced: boolean;
  skipSignal: number;
  // The carpet-roll intro is the loading overlay in App; the 3D scene
  // starts already spread with every dish landed underneath it.
  externalIntro?: boolean;
  onSelectItem: (id: number) => void;
  onPrefetchItem?: (id: number) => void;
  onIntroDone: () => void;
  onFallback: () => void;
};

const num = (n: number) => n.toLocaleString("ar-EG-u-nu-latn");
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t: number) => {
  const c = 1.35;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
};

// ---------- canvas textures: carpet field, heritage band, roll, sprites ----------
function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function carpetFieldTexture() {
  return canvasTexture(512, 512, (g) => {
    g.fillStyle = "#a30d1a";
    g.fillRect(0, 0, 512, 512);
    // woven noise
    for (let i = 0; i < 9000; i++) {
      g.fillStyle = Math.random() > 0.5 ? "rgba(255,170,150,.05)" : "rgba(60,0,8,.07)";
      g.fillRect(Math.random() * 512, Math.random() * 512, 2, 1);
    }
    // subtle diamond lattice
    g.strokeStyle = "rgba(255,190,160,.16)";
    g.lineWidth = 1.4;
    const s = 64;
    for (let y = -1; y < 9; y++) for (let x = -1; x < 9; x++) {
      const cx = x * s + (y % 2 ? s / 2 : 0), cy = y * s;
      g.beginPath();
      g.moveTo(cx, cy - s / 2); g.lineTo(cx + s / 2, cy); g.lineTo(cx, cy + s / 2); g.lineTo(cx - s / 2, cy);
      g.closePath(); g.stroke();
    }
  });
}

function drawBand(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = "#1c0708";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#e8761e";
  g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
  const step = h * 1.15;
  for (let x = step / 2; x < w + step; x += step) {
    const cy = h / 2, r = h * 0.34;
    // cream diamond with red/gold core, triangles between
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(x, cy - r); g.lineTo(x + r, cy); g.lineTo(x, cy + r); g.lineTo(x - r, cy);
    g.closePath(); g.fill();
    g.fillStyle = "#e8761e";
    g.beginPath();
    g.moveTo(x, cy - r * 0.55); g.lineTo(x + r * 0.55, cy); g.lineTo(x, cy + r * 0.55); g.lineTo(x - r * 0.55, cy);
    g.closePath(); g.fill();
    g.fillStyle = "#170607";
    g.beginPath(); g.arc(x, cy, r * 0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#e8761e";
    const tx = x + step / 2;
    g.beginPath();
    g.moveTo(tx - r * 0.5, cy - r * 0.8); g.lineTo(tx + r * 0.5, cy - r * 0.8); g.lineTo(tx, cy);
    g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(tx - r * 0.5, cy + r * 0.8); g.lineTo(tx + r * 0.8 * 0.625, cy + r * 0.8); g.lineTo(tx, cy);
    g.closePath(); g.fill();
  }
}

function bandTexture() {
  const tex = canvasTexture(1024, 96, (g) => drawBand(g, 1024, 96));
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function rollSideTexture() {
  // u = around the roll, v = along its length: red field, heritage bands
  // near both ends like the reference roll.
  return canvasTexture(512, 1024, (g) => {
    g.fillStyle = "#a30d1a";
    g.fillRect(0, 0, 512, 1024);
    for (let i = 0; i < 7000; i++) {
      g.fillStyle = Math.random() > 0.5 ? "rgba(255,180,150,.05)" : "rgba(40,0,5,.08)";
      g.fillRect(Math.random() * 512, Math.random() * 1024, 2, 1);
    }
    g.strokeStyle = "rgba(255,241,207,.18)";
    g.lineWidth = 1.4;
    const s = 64;
    for (let y = -1; y < 17; y++) for (let x = -1; x < 9; x++) {
      const cx = x * s + (y % 2 ? s / 2 : 0), cy = y * s;
      g.beginPath();
      g.moveTo(cx, cy - s / 2); g.lineTo(cx + s / 2, cy); g.lineTo(cx, cy + s / 2); g.lineTo(cx - s / 2, cy);
      g.closePath(); g.stroke();
    }
    const band = document.createElement("canvas");
    band.width = 512; band.height = 72;
    const bg = band.getContext("2d");
    if (bg) {
      // rotate the horizontal band so diamonds run around the roll
      bg.save();
      bg.translate(256, 36); bg.rotate(0); bg.translate(-256, -36);
      drawBand(bg, 512, 72);
      bg.restore();
    }
    g.drawImage(band, 0, 46);
    g.drawImage(band, 0, 1024 - 118);
    g.drawImage(band, 0, 1024 - 330);
  });
}

function rollCapTexture() {
  return canvasTexture(512, 512, (g) => {
    g.fillStyle = "#a30d1a";
    g.fillRect(0, 0, 512, 512);
    // spiral of rolled cloth with heritage diamond rings, like the
    // reference roll end facing the camera
    for (let r = 248; r > 18; r -= 17) {
      g.strokeStyle = r % 34 < 17 ? "#b51222" : "#7d0a16";
      g.lineWidth = 15;
      g.beginPath(); g.arc(256, 256, r, 0, Math.PI * 2); g.stroke();
    }
    for (const ringR of [228, 168]) {
      g.strokeStyle = "#170607"; g.lineWidth = 34;
      g.beginPath(); g.arc(256, 256, ringR, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = "#ffd51e"; g.lineWidth = 3;
      g.beginPath(); g.arc(256, 256, ringR - 18, 0, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(256, 256, ringR + 18, 0, Math.PI * 2); g.stroke();
      const n = ringR > 200 ? 18 : 14;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const cx = 256 + Math.cos(a) * ringR, cy = 256 + Math.sin(a) * ringR;
        g.save(); g.translate(cx, cy); g.rotate(a + Math.PI / 4);
        g.fillStyle = i % 2 ? "#fff1cf" : "#ffd51e";
        g.fillRect(-9, -9, 18, 18);
        g.fillStyle = "#b51222"; g.fillRect(-4.5, -4.5, 9, 9);
        g.restore();
      }
    }
    // diamond medallion at the core, like the reference roll end
    const diamond = (r: number, fill: string) => {
      g.fillStyle = fill;
      g.beginPath();
      g.moveTo(256, 256 - r); g.lineTo(256 + r, 256); g.lineTo(256, 256 + r); g.lineTo(256 - r, 256);
      g.closePath(); g.fill();
    };
    diamond(120, "#fff1cf");
    diamond(88, "#a30d1a");
    diamond(52, "#ffd51e");
    diamond(26, "#7d0a16");
  });
}

function radialSprite(inner: string, outer: string) {
  return canvasTexture(128, 128, (g) => {
    const rad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    rad.addColorStop(0, inner);
    rad.addColorStop(1, outer);
    g.fillStyle = rad;
    g.fillRect(0, 0, 128, 128);
  });
}

type DishObj = {
  key: string;
  item: SceneItem;
  kind: "tray" | "cat";
  group: THREE.Group;
  spin: THREE.Group;
  foodMat: THREE.MeshBasicMaterial;
  baseMat: THREE.MeshStandardMaterial;
  blob: THREE.Mesh;
  blobMat: THREE.MeshBasicMaterial;
  aoMat: THREE.MeshBasicMaterial;
  nameMat: THREE.MeshStandardMaterial;
  plateMat: THREE.MeshStandardMaterial;
  trimMat: THREE.MeshStandardMaterial | null;
  vessel: VesselKind;
  foodScale: number;
  basePos: THREE.Vector3;
  R: number;
  flyAt: number; // scene-time when the drop starts
  flyDur: number;
  landed: boolean;
  dim: number; // current dim factor 1 = lit
  dimTarget: number;
  labelEl: HTMLButtonElement | null;
};

type SceneApi = {
  sync: () => void;
  skipIntro: () => void;
  panBy: (dyPx: number) => void;
  dispose: () => void;
};

export function Scene3D(props: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef(new Map<string, HTMLButtonElement>());
  const apiRef = useRef<SceneApi | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [fallback, setFallback] = useState(false);
  const [introRunning, setIntroRunning] = useState(!props.reduced && !props.externalIntro);
  const [panned, setPanned] = useState(false);
  const dragRef = useRef<{ y: number; moved: number } | null>(null);
  const suppressClickRef = useRef(false);

  const mode = props.selected ? "detail" : props.categoryItems ? "category" : "full";
  const labelItems: { key: string; item: SceneItem; kind: "tray" | "cat" }[] = [
    ...props.trays.map((item) => ({ key: `tray-${item.id}`, item, kind: "tray" as const })),
    ...(props.categoryItems ?? []).map((item) => ({ key: `cat-${item.id}`, item, kind: "cat" as const })),
  ];

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let api: SceneApi | null = null;
    try {
      api = buildScene(host, propsRef, labelRefs.current, {
        onIntroDone: () => { setIntroRunning(false); propsRef.current.onIntroDone(); },
      });
    } catch {
      setFallback(true);
      propsRef.current.onFallback();
      return;
    }
    apiRef.current = api;
    api.sync();
    if (propsRef.current.reduced) setIntroRunning(false);
    return () => { api?.dispose(); apiRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const traysKey = props.trays.map((t) => t.id).join(",");
  const catKey = props.categoryItems ? props.categoryItems.map((t) => t.id).join(",") : "full";
  useEffect(() => { apiRef.current?.sync(); },
    [traysKey, catKey, props.categoryId, props.selected?.id, props.detailImg]);
  useEffect(() => {
    if (props.skipSignal > 0) { apiRef.current?.skipIntro(); setIntroRunning(false); }
  }, [props.skipSignal]);
  useEffect(() => {
    // Card heights are measured and cached; re-measure once the Arabic
    // font arrives so wrapping changes never leave a stale height.
    let live = true;
    document.fonts?.ready.then(() => {
      if (!live) return;
      for (const el of labelRefs.current.values()) { delete el.dataset.w; delete el.dataset.h; }
    }).catch(() => { /* measurement cache stays as-is */ });
    return () => { live = false; };
  }, []);

  if (fallback) {
    const items = props.categoryItems ?? props.trays;
    return (
      <div className="carpet-cloth absolute inset-0 overflow-y-auto px-4 pt-5 pb-6">
        <div className="mx-auto grid max-w-sm grid-cols-2 gap-x-3 gap-y-6">
          {items.map((item) => (
            <button key={item.id} type="button" disabled={!item.available}
              onClick={() => props.onSelectItem(item.id)}
              aria-label={`${item.name} — ${num(item.price)} ج.م`}
              className="flex min-w-0 flex-col items-center">
              <img src={item.img} alt="" loading="lazy" decoding="async" className="dish-cutout aspect-square w-full object-contain" />
              {!item.available && <span className="mt-1 rounded-full bg-[#1c0708]/72 px-2.5 py-0.5 text-[11px] font-black text-[#ffd51e]">غير متوفر</span>}
            </button>
          ))}
        </div>
      </div>
    );
  }

  const panEnabled = mode === "full" || (mode === "category" && (props.categoryItems?.length ?? 0) > 6);
  return (
    <div
      ref={hostRef}
      className="absolute inset-0 overflow-hidden"
      style={{ touchAction: panEnabled ? "none" : "pan-y" }}
      onPointerDown={(e) => {
        if (!panEnabled) return;
        dragRef.current = { y: e.clientY, moved: 0 };
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current;
        if (!drag || !panEnabled) return;
        const dy = e.clientY - drag.y;
        drag.y = e.clientY;
        drag.moved += Math.abs(dy);
        if (drag.moved > 6) { suppressClickRef.current = true; setPanned(true); }
        apiRef.current?.panBy(dy);
      }}
      onPointerUp={() => {
        dragRef.current = null;
        window.setTimeout(() => { suppressClickRef.current = false; }, 60);
      }}
      onPointerCancel={() => { dragRef.current = null; }}
      onWheel={(e) => { if (mode === "category" && panEnabled) { apiRef.current?.panBy(-e.deltaY * 0.6); setPanned(true); } }}
      onClickCapture={(e) => {
        if (suppressClickRef.current) { e.preventDefault(); e.stopPropagation(); return; }
        if (introRunning && (e.target as HTMLElement).tagName === "CANVAS") {
          apiRef.current?.skipIntro(); setIntroRunning(false);
        }
      }}
    >
      {labelItems.map(({ key, item, kind }) => (
        <button
          key={key}
          ref={(el) => {
            if (el) labelRefs.current.set(key, el);
            else labelRefs.current.delete(key);
          }}
          type="button"
          disabled={!item.available}
          onPointerDown={() => props.onPrefetchItem?.(item.id)}
          onClick={() => props.onSelectItem(item.id)}
          aria-label={`${item.name} — ${num(item.price)} ج.م${item.available ? " — دوس للتفاصيل" : " — غير متوفر حاليًا"}`}
          className="absolute top-0 left-0 z-10 flex flex-col items-center justify-end rounded-full will-change-transform focus-visible:outline-2 focus-visible:outline-[var(--gold)]"
          style={{ opacity: 0, pointerEvents: "none" }}
        >
          {/* No name/price on the carpet: details appear only when the
              dish/tray is tapped. The button is just the tap target over
              the dish (aria-label still names it for screen readers);
              only an unavailable dish keeps a small badge. */}
          <span className="block w-full px-0.5 text-center">
            {!item.available && (
              <span className="inline-block rounded-full bg-[#1c0708]/72 px-2.5 py-0.5 text-[11px] font-black text-[#ffd51e] backdrop-blur">غير متوفر</span>
            )}
          </span>
        </button>
      ))}
      {introRunning && (
        <button type="button"
          onClick={() => { apiRef.current?.skipIntro(); setIntroRunning(false); }}
          className="absolute bottom-14 left-3 z-20 rounded-md bg-[#1c0708]/60 px-3 py-1.5 text-xs font-bold text-[#fff1cf] backdrop-blur">
          تخطي الافتتاحية
        </button>
      )}
      {panEnabled && !panned && mode === "category" && (
        <p className="pointer-events-none absolute bottom-[92px] left-1/2 z-20 -translate-x-1/2 rounded-full bg-[#1c0708]/60 px-3.5 py-1.5 text-[11.5px] font-black whitespace-nowrap text-[var(--gold)] backdrop-blur">
          اسحب لفوق وتحت عشان تمشي على السجادة وتشوف باقي الأصناف
        </p>
      )}
    </div>
  );
}

// ---------- the scene itself ----------
function buildScene(
  host: HTMLDivElement,
  propsRef: React.RefObject<Props>,
  labelRefs: Map<string, HTMLButtonElement>,
  hooks: { onIntroDone: () => void },
): SceneApi {
  const reduced = propsRef.current.reduced;
  const externalIntro = Boolean(propsRef.current.externalIntro);
  const nav = navigator as Navigator & { deviceMemory?: number };
  // Software WebGL (audit/old devices) gets the light path: no shadows,
  // pixel ratio 1 — the scene still renders, just cheaper.
  let softwareGL = false;
  try {
    const test = document.createElement("canvas").getContext("webgl2");
    const ext = test?.getExtension("WEBGL_debug_renderer_info");
    const rendererName = ext && test ? String(test.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    softwareGL = /swiftshader|llvmpipe|software/i.test(rendererName);
    test?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { softwareGL = false; }
  const weak = softwareGL || (navigator.hardwareConcurrency ?? 4) <= 2 || (nav.deviceMemory ?? 4) <= 2;

  const renderer = new THREE.WebGLRenderer({ antialias: !weak, powerPreference: "high-performance" });
  // Render at (near) native resolution: capping at 1.6 on a DPR-2.6
  // phone upscaled the whole canvas and made every tray pixelated.
  renderer.setPixelRatio(weak || reduced ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = !weak;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  // one palette, close to the reference: vivid red carpet, near-black
  // floor, cream/white text, bright yellow accents, silver trays
  renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;filter:saturate(1.12) contrast(1.04)";
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x170607);
  scene.fog = new THREE.Fog(0x170607, 58, 130);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 190);

  const pmrem = weak ? null : new THREE.PMREMGenerator(renderer);
  if (pmrem) scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  // lights: a bright side key so the deep silver tray walls, rolled rims
  // and heaped food throw a readable shadow across the red cloth; a white
  // back-rim separates the metal edge from the carpet
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x5c0a12, 0.42));
  const key = new THREE.DirectionalLight(0xfff1d6, 2.05);
  key.position.set(10, 11, 6);
  key.castShadow = !weak;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.camera.left = -26; key.shadow.camera.right = 26;
  key.shadow.camera.top = 16; key.shadow.camera.bottom = -16;
  key.shadow.camera.near = 2; key.shadow.camera.far = 50;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.target.position.set(2, 0, 0);
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xffffff, 0.55);
  rim.position.set(-10, 7, -13);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0xfff6e6, 0.3);
  fill.position.set(-4, 8, 16);
  scene.add(fill);
  const glow = new THREE.PointLight(0xffd51e, 7, 40, 1.8);
  glow.position.set(0, 6.5, 3);
  scene.add(glow);

  // dark floor fading into the void
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(70, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x1c0708, roughness: 1, metalness: 0 }),
  );
  floor.position.y = -0.04;
  floor.receiveShadow = true;
  scene.add(floor);

  // The patterned red carpet fills the whole frame like the reference:
  // a vivid red field with heritage diamond bands framing its edges.
  // The field runs far along +x so category regions live on the same
  // cloth; the bands are repositioned per mode/aspect in frame() so the
  // frame always sits at the visible carpet edge.
  const clipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -100);
  const carpetMats: THREE.Material[] = [];
  const fieldTex = carpetFieldTexture();
  fieldTex.wrapS = fieldTex.wrapT = THREE.RepeatWrapping;
  fieldTex.repeat.set(20, 9);
  const fieldMat = new THREE.MeshStandardMaterial({
    map: fieldTex, emissive: 0xffffff, emissiveMap: fieldTex, emissiveIntensity: 0.24,
    roughness: 0.96, metalness: 0, envMapIntensity: 0.22, clippingPlanes: [clipPlane], clipShadows: true,
  });
  carpetMats.push(fieldMat);
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), fieldMat);
  carpet.position.set(0, 0, 0);
  carpet.receiveShadow = true;
  scene.add(carpet);

  const bandTex = bandTexture();
  const bandGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const mkBand = (rotated: boolean) => {
    const tex = bandTex.clone();
    tex.needsUpdate = true;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (rotated) { tex.center.set(0.5, 0.5); tex.rotation = Math.PI / 2; }
    const mat = new THREE.MeshStandardMaterial({
      map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.22,
      roughness: 0.92, metalness: 0, envMapIntensity: 0.22, clippingPlanes: [clipPlane], clipShadows: true,
    });
    carpetMats.push(mat);
    const mesh = new THREE.Mesh(bandGeo, mat);
    mesh.position.y = 0.012;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return { mesh, tex };
  };
  const bandFront = mkBand(false);
  const bandBack = mkBand(false);
  const bandLeft = mkBand(true);
  const bandRight = mkBand(true);
  // cloth thickness under the front edge
  const skirtMat = new THREE.MeshStandardMaterial({
    color: 0x4d060e, roughness: 1, metalness: 0, clippingPlanes: [clipPlane], clipShadows: true,
  });
  carpetMats.push(skirtMat);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), skirtMat);
  scene.add(skirt);
  // The carpet is a long narrow runner (سجادة طويلة وعرضها قصير على قد
  // الصواني): its width only just fits one big tray between the heritage
  // bands, and its length runs far down the screen with the dark floor
  // showing on both sides. Category dishes live on a second stretch of
  // the same runner further along its length (centre z = 40).
  const RUNNER_HALF_W = 2.6; // field half-width; bands sit just outside
  const CAT_Z = 40;
  function layoutCarpetFrame(mode: string, _aspect: number) {
    const fullFrame = mode === "full"
      || (mode === "detail" && detail !== null && detail.startPos.z < 20);
    const centerZ = fullFrame ? 0 : CAT_Z;
    const halfD = fullFrame ? 15.9 : Math.max(8.5, (gridRows * 2.9) / 2 + 2.0);
    const width = RUNNER_HALF_W * 2 + 0.66;
    const len = halfD * 2 + 0.66;
    const bandX = RUNNER_HALF_W + 0.33;
    carpet.position.set(0, 0, centerZ);
    carpet.scale.set(width, 1, len);
    fieldTex.repeat.set(width / 2.6, len / 2.6);
    bandFront.mesh.position.set(0, 0.012, centerZ + halfD + 0.33);
    bandFront.mesh.scale.set(width, 1, 0.66);
    bandFront.tex.repeat.set(width / 2.2, 1);
    bandBack.mesh.position.set(0, 0.012, centerZ - halfD - 0.33);
    bandBack.mesh.scale.set(width, 1, 0.66);
    bandBack.tex.repeat.set(width / 2.2, 1);
    bandLeft.mesh.position.set(-bandX, 0.012, centerZ);
    bandLeft.mesh.scale.set(0.66, 1, len);
    bandLeft.tex.repeat.set(len / 2.2, 1);
    bandRight.mesh.position.set(bandX, 0.012, centerZ);
    bandRight.mesh.scale.set(0.66, 1, len);
    bandRight.tex.repeat.set(len / 2.2, 1);
    skirt.position.set(0, -0.08, centerZ + halfD + 0.7);
    skirt.scale.set(width, 0.16, 0.12);
  }

  // The opening, exactly like the reference: one huge diagonal roll
  // (axis running top-left to bottom-right, medallion end facing the
  // camera at the bottom-right) travels toward the top-right corner,
  // thinning as it goes, and the carpet spreads out behind its seam
  // until it fills the frame. Then the dishes fly in and land.
  const rollGroup = new THREE.Group();
  rollGroup.rotation.y = Math.PI / 2; // roll axis across the runner (x)
  const rollSpin = new THREE.Group();
  rollGroup.add(rollSpin);
  const rollSide = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 1, 31, 56, 1, true).rotateX(Math.PI / 2),
    (() => {
      const t = rollSideTexture(); t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1);
      return new THREE.MeshStandardMaterial({
        map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22,
        roughness: 0.92, metalness: 0, envMapIntensity: 0.25,
      });
    })(),
  );
  rollSide.castShadow = true;
  rollSpin.add(rollSide);
  const capTex = rollCapTexture();
  for (const side of [1, -1]) {
    const cap = new THREE.Mesh(
      new THREE.CircleGeometry(1, 48),
      new THREE.MeshStandardMaterial({
        map: capTex, emissive: 0xffffff, emissiveMap: capTex, emissiveIntensity: 0.22,
        roughness: 0.92, metalness: 0, envMapIntensity: 0.25,
      }),
    );
    cap.position.z = side * 15.5;
    if (side < 0) cap.rotation.y = Math.PI;
    rollSpin.add(cap);
  }
  scene.add(rollGroup);

  // The named trays sit ON golden serving trays with a THIN elegant
  // engraved rim (داير دهبي رفيع): the food fills the tray almost to
  // the edge and is the hero; the golden band is a narrow complete
  // circle around it — never a wide pale frame eating the food.
  const profile = [
    [0.0, 0.015], [0.92, 0.015], [1.1, 0.04], [1.2, 0.1],
    [1.24, 0.15], [1.205, 0.165], [1.14, 0.12], [0.96, 0.07], [0.0, 0.06],
  ].map(([x, y]) => new THREE.Vector2(x ?? 0, y ?? 0));
  const trayGeo = new THREE.LatheGeometry(profile, 72);
  const rimGeo = new THREE.TorusGeometry(1.225, 0.02, 14, 80).rotateX(Math.PI / 2);
  const footGeo = new THREE.TorusGeometry(0.62, 0.024, 10, 56).rotateX(Math.PI / 2);
  // brushed gold: fine concentric streaks so the golden wall catches
  // light in bands instead of reading as a flat yellow disc
  const metalTex = canvasTexture(512, 256, (g) => {
    g.fillStyle = "#c08a2d";
    g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 900; i++) {
      const y = Math.random() * 256;
      g.strokeStyle = Math.random() > 0.5 ? "rgba(255,226,150,.24)" : "rgba(105,64,6,.26)";
      g.lineWidth = Math.random() * 1.6 + 0.4;
      g.beginPath(); g.moveTo(0, y); g.lineTo(512, y + (Math.random() - 0.5) * 3); g.stroke();
    }
  });
  metalTex.wrapS = metalTex.wrapT = THREE.RepeatWrapping;
  metalTex.repeat.set(6, 2);
  // Vessels for category dishes — the picture already shows the dish in
  // its own plate/pot, so these lathe bodies tuck just under it and give
  // it a real side wall, foot and shadow instead of a metal tray.
  const lathe = (pts: [number, number][]) =>
    new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 52);
  const plateGeo2 = lathe([[0, .02], [.42, .02], [.5, .05], [.78, .07], [.93, .13], [.97, .17], [.93, .19], [.84, .15], [.55, .11], [0, .11]]);
  const bowlGeo = lathe([[0, .03], [.38, .03], [.45, .08], [.72, .16], [.88, .32], [.92, .4], [.88, .42], [.8, .34], [.5, .26], [0, .26]]);
  const clayGeo = lathe([[0, .03], [.5, .03], [.62, .08], [.85, .2], [.94, .36], [.96, .42], [.9, .44], [.82, .36], [.5, .3], [0, .3]]);
  const potGeo = lathe([[0, .03], [.4, .03], [.6, .14], [.71, .38], [.69, .62], [.6, .78], [.62, .86], [.55, .88], [.51, .8], [.44, .66], [0, .66]]);
  const panGeo = lathe([[0, .03], [.55, .03], [.8, .08], [.95, .2], [.98, .26], [.92, .27], [.8, .18], [.4, .14], [0, .14]]);
  const panHandleGeo = new THREE.BoxGeometry(0.58, 0.055, 0.17);
  const parchmentGeo = new THREE.CylinderGeometry(0.97, 1.0, 0.035, 44);
  const VESSELS: Record<VesselKind, {
    geo: THREE.BufferGeometry; color: number; roughness: number; metalness: number;
    env: number; foodY: number; foodScale: number; aoY: number;
  }> = {
    tray:      { geo: trayGeo,      color: 0xd9a441, roughness: 0.3,  metalness: 0.85, env: 1.0,  foodY: 0.15,  foodScale: 1.0,  aoY: 0.105 },
    plate:     { geo: plateGeo2,    color: 0xfffaf2, roughness: 0.42, metalness: 0,    env: 0.3,  foodY: 0.17, foodScale: 1,    aoY: 0.165 },
    bowl:      { geo: bowlGeo,      color: 0xf3e6d0, roughness: 0.5,  metalness: 0,    env: 0.3,  foodY: 0.36, foodScale: 0.97, aoY: 0.35 },
    clay:      { geo: clayGeo,      color: 0x96502f, roughness: 0.85, metalness: 0,    env: 0.22, foodY: 0.42, foodScale: 1.0,  aoY: 0.37 },
    pot:       { geo: potGeo,       color: 0x96502f, roughness: 0.85, metalness: 0,    env: 0.22, foodY: 0.74, foodScale: 0.8,  aoY: 0.7 },
    pan:       { geo: panGeo,       color: 0x2e2320, roughness: 0.55, metalness: 0.6,  env: 0.5,  foodY: 0.22, foodScale: 0.98, aoY: 0.21 },
    parchment: { geo: parchmentGeo, color: 0xe3d0aa, roughness: 0.92, metalness: 0,    env: 0.2,  foodY: 0.07, foodScale: 1,    aoY: 0.06 },
  };
  const aoGeo = new THREE.RingGeometry(0.76, 0.98, 48).rotateX(-Math.PI / 2);
  // the food surface is a shallow dome, heaped above the rim, so side
  // light shades across it and the mound reads with volume
  const foodGeo = new THREE.PlaneGeometry(1, 1, 26, 26).rotateX(-Math.PI / 2);
  {
    const pos = foodGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r2 = (x * x + z * z) / 0.25;
      pos.setY(i, 0.3 * Math.pow(Math.max(0, 1 - r2), 0.75));
    }
    foodGeo.computeVertexNormals();
  }
  // Non-tray dishes: the picture already shows the dish in its correct
  // vessel (clay fakhara jar, clay tagine, plain plate, bowl, iron pan,
  // parchment), so it lies flat and unwarped on the carpet with only its
  // contact shadow — never a second 3D vessel under it (no fakhara in a
  // plate, no tagine in a bowl).
  const flatGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  // trays: the food is HEAPED in a tall mound rising well above the
  // iron tray's rim (الأكل بارز ومكوّم طالع من الصينية), never flat or
  // sunken inside it
  const trayFoodGeo = new THREE.PlaneGeometry(1, 1, 26, 26).rotateX(-Math.PI / 2);
  {
    const pos = trayFoodGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r2 = (x * x + z * z) / 0.25;
      pos.setY(i, 0.34 * Math.pow(Math.max(0, 1 - r2), 1.1));
    }
    trayFoodGeo.computeVertexNormals();
  }
  // contact shadow: dense core under the foot, soft falloff on the cloth
  const blobTex = canvasTexture(256, 256, (g) => {
    const rad = g.createRadialGradient(128, 128, 8, 128, 128, 126);
    rad.addColorStop(0, "rgba(0,0,0,.34)");
    rad.addColorStop(0.52, "rgba(0,0,0,.16)");
    rad.addColorStop(0.8, "rgba(0,0,0,.09)");
    rad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rad;
    g.fillRect(0, 0, 256, 256);
  });
  const blobGeo = new THREE.PlaneGeometry(3.15, 3.15).rotateX(-Math.PI / 2);
  // «حضرموت عنتر» engraved on the THIN golden rim: a narrow deep-gold
  // annulus (inner r 1.09 of outer 1.22) with a fine diamond row and
  // the shop name cut dark four times around, front copy upright.
  // Complete and unbroken, but slim — the food stays the hero.
  const nameTex = canvasTexture(1024, 1024, (g) => {
    g.clearRect(0, 0, 1024, 1024);
    const gold = g.createRadialGradient(512, 512, 455, 512, 512, 512);
    gold.addColorStop(0, "#a8741c");
    gold.addColorStop(0.45, "#e3b959");
    gold.addColorStop(0.8, "#c9962e");
    gold.addColorStop(1, "#7d5510");
    g.beginPath();
    g.arc(512, 512, 510, 0, Math.PI * 2);
    g.arc(512, 512, 480, 0, Math.PI * 2, true);
    g.fillStyle = gold;
    g.fill();
    const ring = (r: number, style: string, width: number) => {
      g.beginPath(); g.arc(512, 512, r, 0, Math.PI * 2);
      g.strokeStyle = style; g.lineWidth = width; g.stroke();
    };
    ring(507, "rgba(90,55,5,.9)", 4);
    ring(495, "rgba(255,240,190,.65)", 2);
    ring(484, "rgba(90,55,5,.8)", 3.5);
    // fine engraved diamond row along the slim band
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * Math.PI * 2;
      const x = 512 + Math.cos(a) * 495, y = 512 + Math.sin(a) * 495;
      g.save(); g.translate(x, y); g.rotate(a + Math.PI / 4);
      g.fillStyle = "rgba(90,55,5,.8)";
      g.fillRect(-3, -3, 6, 6);
      g.fillStyle = "#e3b959";
      g.fillRect(-1.5, -1.5, 3, 3);
      g.restore();
    }
    g.font = '700 25px "Aref Ruqaa", "Cairo", serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 2 + (k * Math.PI) / 2;
      const x = 512 + Math.cos(a) * 495, y = 512 + Math.sin(a) * 495;
      g.save();
      g.translate(x, y);
      g.rotate(a - Math.PI / 2);
      g.fillStyle = "rgba(255,244,200,.85)";
      g.fillText("✦ حضرموت عنتر ✦", 0, 2);
      g.fillStyle = "#5e3c05";
      g.fillText("✦ حضرموت عنتر ✦", 0, 0);
      g.restore();
    }
  });
  const nameGeo = new THREE.RingGeometry(1.16, 1.235, 80).rotateX(-Math.PI / 2);
  // a readable nameplate on the tray's front rim (the ring engraving alone
  // is too small to read at sofra size): bronze pill, gold shop name
  const plateTex = canvasTexture(640, 150, (g) => {
    g.clearRect(0, 0, 640, 150);
    const grad = g.createLinearGradient(0, 0, 0, 150);
    grad.addColorStop(0, "#b51222");
    grad.addColorStop(0.5, "#650812");
    grad.addColorStop(1, "#3d050b");
    g.beginPath();
    g.roundRect(6, 6, 628, 138, 69);
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = "#ffd51e";
    g.lineWidth = 6;
    g.stroke();
    g.font = '700 68px "Aref Ruqaa", "Cairo", serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "rgba(0,0,0,.85)";
    g.fillText("✦ حضرموت عنتر ✦", 320, 80);
    g.fillStyle = "#ffd51e";
    g.fillText("✦ حضرموت عنتر ✦", 320, 76);
  });
  const plateGeo = new THREE.PlaneGeometry(0.98, 0.23);
  let needsRender = true;
  const texCache = new Map<string, THREE.Texture>();

  // Tray pictures load at high priority so the seven trays are on the
  // carpet immediately; category dishes load low so they never compete
  // with the trays for bandwidth on first paint.
  function loadFoodTexture(url: string, dish: DishObj, priority: "high" | "low" = "low") {
    const apply = (tex: THREE.Texture) => {
      dish.foodMat.map = tex;
      dish.foodMat.color.set(0xffffff);
      dish.foodMat.needsUpdate = true;
      needsRender = true;
      const img = tex.image as { width?: number; height?: number } | undefined;
      const aspect = img?.width && img?.height ? img.width / img.height : 1;
      const food = dish.spin.children.find((c) => c.name === "food");
      // tray food spans almost the whole tray (visible r ~1.12 of the
      // 1.22 rim); other dishes keep their picture size
      const baseW = dish.vessel === "tray" ? 2.58 : 1.94;
      if (food) food.scale.set(baseW * dish.foodScale, 1,
        clamp(baseW / aspect, 1.12, dish.vessel === "tray" ? 3.0 : 2.3) * dish.foodScale);
    };
    const cached = texCache.get(url);
    if (cached) { apply(cached); return; }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.fetchPriority = priority;
    img.onload = () => {
      // Tray pictures are clipped to a clean ellipse inside the golden
      // frame: the source cutouts have straight eaten chords at the
      // sides, and the round mask hides them under the frame's inner
      // edge so the rim reads complete all the way around.
      let source: HTMLImageElement | HTMLCanvasElement = img;
      if (dish.vessel === "tray") {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const g = c.getContext("2d");
        if (g) {
          g.drawImage(img, 0, 0);
          g.globalCompositeOperation = "destination-in";
          g.save();
          g.translate(c.width / 2, c.height * 0.47);
          g.scale(1, c.height / c.width);
          const grad = g.createRadialGradient(0, 0, c.width * 0.425, 0, 0, c.width * 0.452);
          grad.addColorStop(0, "rgba(0,0,0,1)");
          grad.addColorStop(1, "rgba(0,0,0,0)");
          g.fillStyle = grad;
          g.beginPath(); g.arc(0, 0, c.width * 0.452, 0, Math.PI * 2); g.fill();
          g.restore();
          source = c;
        }
      }
      const tex = new THREE.Texture(source);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      tex.needsUpdate = true;
      texCache.set(url, tex);
      apply(tex);
    };
    let retried = false;
    img.onerror = () => {
      // one retry: a tray must never stay an empty brown disc because a
      // single request hiccuped on a slow connection
      if (retried) return;
      retried = true;
      window.setTimeout(() => { img.src = `${url}${url.includes("?") ? "&" : "?"}retry=1`; }, 600);
    };
    img.src = url;
  }

  function makeDish(item: SceneItem, kind: "tray" | "cat", img: string, priority?: "high" | "low", tiltFood = kind === "cat"): DishObj {
    const group = new THREE.Group();
    const spin = new THREE.Group();
    group.add(spin);
    // The metal tray (rolled rim + engraved shop name) belongs to the
    // seven named trays only; every other dish gets its own vessel.
    const vessel: VesselKind = item.vessel ?? "plate";
    const spec = VESSELS[vessel];
    const baseMat = new THREE.MeshStandardMaterial({
      color: spec.color, roughness: spec.roughness, metalness: spec.metalness,
      envMapIntensity: spec.env, transparent: true,
      ...(vessel === "tray" ? { map: metalTex, bumpMap: metalTex, bumpScale: 0.25 } : {}),
    });
    const base = new THREE.Mesh(spec.geo, baseMat);
    if (vessel === "parchment") base.position.y = 0.018;
    base.castShadow = true;
    base.receiveShadow = true;
    // Only iron trays get a 3D body; every other dish's picture carries
    // its own vessel, so a 3D plate/pot under it would double the vessel.
    base.visible = vessel === "tray";
    spin.add(base);
    let trimMat: THREE.MeshStandardMaterial | null = null;
    if (vessel === "tray") {
      // short rolled rim + low foot ring: a flat serving tray
      const rimRing = new THREE.Mesh(rimGeo, baseMat);
      rimRing.position.y = 0.145;
      rimRing.castShadow = true;
      spin.add(rimRing);
      const foot = new THREE.Mesh(footGeo, baseMat);
      foot.position.y = 0.02;
      foot.castShadow = true;
      spin.add(foot);
    } else if (vessel === "pan" && false) {
      const handle = new THREE.Mesh(panHandleGeo, baseMat);
      handle.position.set(1.22, 0.24, 0);
      handle.rotation.z = 0.1;
      handle.castShadow = true;
      spin.add(handle);
    }
    // engraved shop name on the rim flange — trays only, never plates
    const nameMat = new THREE.MeshStandardMaterial({
      map: nameTex, transparent: true, roughness: 0.32, metalness: 0.8,
      envMapIntensity: 0.9, depthWrite: false,
    });
    const nameRing = new THREE.Mesh(nameGeo, nameMat);
    nameRing.position.y = 0.163;
    nameRing.renderOrder = 2;
    nameRing.visible = vessel === "tray";
    spin.add(nameRing);
    const plateMat = new THREE.MeshStandardMaterial({
      map: plateTex, transparent: true, roughness: 0.4, metalness: 0.45,
      envMapIntensity: 0.6, side: THREE.DoubleSide, depthWrite: false,
    });
    // No front nameplate pill on the 3D tray: it covered the rolled rim
    // and made the tray read as a labelled plate. The engraved name on
    // the silver flange stays; the builder tray keeps its nameplate.
    void plateGeo;
    // ambient occlusion ring where the food meets the vessel wall
    const aoMat = new THREE.MeshBasicMaterial({
      color: 0x1a0503, transparent: true, opacity: 0.3, depthWrite: false,
    });
    const ao = new THREE.Mesh(aoGeo, aoMat);
    ao.position.y = spec.aoY;
    ao.scale.setScalar(vessel === "pot" ? 0.72 : vessel === "tray" ? 0.8 : 1);
    ao.renderOrder = 1;
    ao.visible = vessel === "tray";
    spin.add(ao);
    // The food picture renders unlit with tone mapping off, so its
    // colours are exactly the picture's own — the same vivid colours
    // the identical images show as plain <img> in «شكّل صنيتك» below.
    // Scene lights washed the grilled meat/rice pale; the metal tray
    // body, rim and shadows stay fully lit 3D around it. Dimming still
    // works through the material colour multiplier.
    const foodMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0, alphaTest: 0.12,
      side: THREE.DoubleSide, toneMapped: false, fog: false,
    });
    const food = new THREE.Mesh(vessel === "tray" ? trayFoodGeo : flatGeo, foodMat);
    food.name = "food";
    // Category dishes tilt up toward the camera so the picture keeps its
    // natural proportions instead of being squashed flat by the carpet's
    // perspective; the near edge stays resting on the cloth.
    if (tiltFood && vessel !== "tray") {
      food.rotation.x = 0.52;
      food.position.y = 0.38;
    } else {
      food.position.y = vessel === "tray" ? spec.foodY : 0.03;
    }
    const picScale = vessel === "tray" ? spec.foodScale : 1;
    const picW = vessel === "tray" ? 2.58 : 1.94;
    food.scale.set(picW * picScale, 1, picW * picScale);
    // No cast shadow from the flat picture plane (it threw a big dark
    // shape across the cloth); the small soft blob below is the shadow.
    food.castShadow = false;
    food.receiveShadow = false;
    spin.add(food);
    const blobMat = new THREE.MeshBasicMaterial({
      map: blobTex, transparent: true, depthWrite: false,
    });
    const blob = new THREE.Mesh(blobGeo, blobMat);
    // shadow falls away from the side key, slightly elliptical
    blob.position.set(-0.1, 0.015, -0.06);
    blob.scale.set(0.42, 1, 0.36);
    blob.renderOrder = 1;
    group.add(blob);
    scene.add(group);
    const dish: DishObj = {
      key: `${kind}-${item.id}`, item, kind, group, spin, foodMat, baseMat,
      blob, blobMat, aoMat, nameMat, plateMat, trimMat, vessel, foodScale: vessel === "tray" ? spec.foodScale : 1,
      basePos: new THREE.Vector3(), R: 1, flyAt: 0, flyDur: 0.9, landed: false,
      dim: 1, dimTarget: 1, labelEl: null,
    };
    loadFoodTexture(img, dish, priority ?? (kind === "tray" || vessel === "tray" ? "high" : "low"));
    return dish;
  }
  function disposeDish(dish: DishObj) {
    scene.remove(dish.group);
    dish.foodMat.dispose();
    dish.baseMat.dispose();
    dish.nameMat.dispose();
    dish.plateMat.dispose();
    dish.trimMat?.dispose();
    dish.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.name === "" && m.material instanceof THREE.MeshBasicMaterial) m.material.dispose();
    });
  }

  // steam sprites for the focused dish
  const steamTex = radialSprite("rgba(255,252,245,.85)", "rgba(255,252,245,0)");
  const steam: THREE.Sprite[] = [];
  for (let i = 0; i < 16; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: steamTex, transparent: true, opacity: 0, depthWrite: false,
    }));
    sp.visible = false;
    sp.renderOrder = 6;
    scene.add(sp);
    steam.push(sp);
  }

  // ---- state ----
  const trays = new Map<number, DishObj>();
  const catDishes = new Map<number, DishObj>();
  let detail: { dish: DishObj; startPos: THREE.Vector3; startR: number; t: number; img: string } | null = null;
  let time = 0;
  const UNROLL = 1.15;
  let introDone = reduced || externalIntro;
  let introNotified = false;
  let lastCategoryId: number | null = null;
  let panZ = 0, panTargetZ = 0, panMinZ = -7, panMaxZ = 7;
  let gridRows = 1;
  let lastMode = "full";
  const camPos = new THREE.Vector3(0, 16, 22);
  const camTarget = new THREE.Vector3(0, 0, 2);
  let camInit = false;
  let viewW = 1, viewH = 1;

  // The full sofra on the runner: one huge tray in the middle, the
  // other big trays/feasts in single file above and below it along the
  // carpet's length (slightly staggered, never a square grid), and
  // pairs of small bowls flanking the runner between them. The width
  // only just fits the trays; drag to walk along the carpet.
  type Slot = { x: number; z: number; R: number };
  function sofraLayout(_aspect: number): { slots: Slot[]; halfW: number; halfD: number } {
    const mains: Slot[] = [
      { x: 0.32, z: -4.15, R: 1.42 }, { x: -0.32, z: -7.55, R: 1.42 },
      { x: 0.32, z: -10.95, R: 1.38 }, { x: -0.3, z: -14.2, R: 1.34 },
      { x: -0.32, z: 4.15, R: 1.42 }, { x: 0.32, z: 7.55, R: 1.42 },
      { x: -0.32, z: 10.95, R: 1.38 }, { x: 0.3, z: 14.2, R: 1.34 },
    ];
    const smallZ = [-2.35, 2.35, -5.9, 5.9, -9.3, 9.3];
    const small: Slot[] = smallZ.flatMap((z) => [
      { x: -1.82, z, R: 0.56 }, { x: 1.82, z, R: 0.56 },
    ]);
    return { slots: [{ x: 0, z: 0, R: 1.92 }, ...mains, ...small], halfW: 2.6, halfD: 15.9 };
  }

  function layoutCategory(items: SceneItem[]) {
    const count = items.length;
    // Two dishes across the narrow runner, rows running down its
    // length; longer categories pan along the carpet instead of
    // shrinking or clipping.
    const cols = 2;
    const pitchZ = 2.9;
    const R = count <= 2 ? 1.28 : 1.06;
    const rows = Math.max(1, Math.ceil(count / cols));
    gridRows = rows;
    items.forEach((item, i) => {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const inRow = Math.min(cols, count - row * cols);
      // first item top-right (RTL), then left, then down the runner
      const x = inRow === 1 ? 0 : col === 0 ? 1.3 : -1.3;
      const z = CAT_Z + (row - (rows - 1) / 2) * pitchZ;
      let dish = catDishes.get(item.id);
      if (!dish) {
        dish = makeDish(item, "cat", item.img, "high");
        // Near-instant appearance: a long staggered fly-in reads as
        // "the pictures take two seconds to load" even when cached.
        dish.flyAt = reduced ? -1 : time + Math.min(i, 8) * 0.02;
        dish.flyDur = 0.45;
        dish.group.position.set(x, 6, z);
        catDishes.set(item.id, dish);
      }
      dish.item = item;
      const dishR = /صينية|أفراد/.test(item.name) ? R * 1.24 : R;
      dish.R = dishR;
      dish.basePos.set(x, 0, z);
      dish.group.scale.setScalar(dishR);
    });
    for (const [id, dish] of [...catDishes]) {
      if (!items.some((i) => i.id === id)) { disposeDish(dish); catDishes.delete(id); }
    }
    const range = Math.max(0, (rows * pitchZ) / 2 - 5.6);
    panMinZ = CAT_Z - range;
    panMaxZ = CAT_Z + range;
    if (lastCategoryId !== propsRef.current.categoryId) {
      panTargetZ = panMinZ;
      panZ = panMinZ;
    }
    panTargetZ = clamp(panTargetZ, panMinZ, panMaxZ);
  }

  function sync() {
    needsRender = true;
    const p = propsRef.current;
    // trays (full sofra)
    const lay = sofraLayout(viewW / Math.max(1, viewH));
    p.trays.forEach((item, i) => {
      const slot = lay.slots[i] ?? { x: 0, z: 2, R: 1.2 };
      let dish = trays.get(item.id);
      if (!dish) {
        dish = makeDish(item, "tray", item.img, "high");
        // centre tray lands first, then the big dishes around it, then
        // the small bowls — the reference fly-in order
        dish.flyAt = reduced || externalIntro ? -1
          : item.size === "center" ? UNROLL * 0.42
          : item.size === "main" ? UNROLL * 0.5 + (i - 1) * 0.05
          : UNROLL * 0.72 + (i - 9) * 0.035;
        dish.flyDur = 0.65;
        trays.set(item.id, dish);
      }
      dish.item = item;
      dish.R = slot.R;
      dish.basePos.set(slot.x, 0, slot.z);
      dish.group.scale.setScalar(slot.R);
      if (reduced || introDone) dish.group.position.copy(dish.basePos);
    });
    for (const [id, dish] of [...trays]) {
      if (!p.trays.some((t) => t.id === id)) { disposeDish(dish); trays.delete(id); }
    }
    // category region
    if (p.categoryItems) layoutCategory(p.categoryItems);
    else {
      for (const dish of catDishes.values()) disposeDish(dish);
      catDishes.clear();
    }
    lastCategoryId = p.categoryId;
    // detail dish
    const sel = p.selected;
    if (!sel) {
      if (detail) { disposeDish(detail.dish); detail = null; }
    } else if (!detail || detail.dish.item.id !== sel.id) {
      if (detail) disposeDish(detail.dish);
      const source = trays.get(sel.id) ?? catDishes.get(sel.id);
      const dish = makeDish(sel, "cat", p.detailImg ?? sel.img, "high", false);
      dish.landed = true;
      dish.blob.visible = false; // it floats tilted; no cloth shadow under it
      const startPos = source ? source.group.position.clone() : new THREE.Vector3(0, 0.4, 2);
      const startR = source ? source.R : 1.2;
      dish.group.position.copy(startPos);
      dish.group.scale.setScalar(startR);
      detail = { dish, startPos, startR, t: reduced ? 1 : 0, img: p.detailImg ?? sel.img };
    } else {
      const img = p.detailImg ?? sel.img;
      if (detail.img !== img) { detail.img = img; loadFoodTexture(img, detail.dish, "high"); }
      detail.dish.item = sel;
    }
    // dim targets: the rest of the sofra dims behind category / detail
    const mode = sel ? "detail" : p.categoryItems ? "category" : "full";
    if (mode === "full") { panMinZ = -7.5; panMaxZ = 7.5; }
    if (mode !== lastMode) {
      if (mode === "full") { panTargetZ = 0; panZ = 0; }
      lastMode = mode;
    }
    for (const dish of trays.values()) dish.dimTarget = mode === "full" ? 1 : mode === "category" ? 0.16 : 0.04;
    for (const dish of catDishes.values()) dish.dimTarget = mode === "detail" ? 0.04 : 1;
  }

  function skipIntro() {
    if (introDone) return;
    introDone = true;
    rollGroup.visible = false;
    clipPlane.constant = 1000;
    for (const dish of trays.values()) {
      dish.landed = true;
      dish.group.position.copy(dish.basePos);
      dish.spin.rotation.y = 0;
      dish.group.rotation.x = 0;
    }
    if (!introNotified) { introNotified = true; hooks.onIntroDone(); }
  }
  if (reduced || externalIntro) { rollGroup.visible = false; clipPlane.constant = 1000; }

  function desiredCamera() {
    const p = propsRef.current;
    const aspect = viewW / Math.max(1, viewH);
    const portrait = aspect < 0.85;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const fit = (width: number, halfH: number) =>
      Math.max(width / 2 / (tanHalf * aspect), halfH / tanHalf);
    let target: THREE.Vector3, dist: number, elevDeg: number;
    if (p.selected && detail) {
      const srcZ = detail.startPos.z < 20 ? -0.4 : CAT_Z - 0.4;
      target = new THREE.Vector3(0, 0.55, srcZ);
      dist = fit(9.4, portrait ? 5.4 : 4.4);
      elevDeg = 52;
    } else if (p.categoryItems) {
      target = new THREE.Vector3(0, 0, panZ);
      dist = fit(8.3, portrait ? 6.4 : 5.2);
      elevDeg = 58;
    } else {
      // The narrow runner fills most of the width with dark floor on
      // both sides; its length runs off the top and bottom of the
      // screen and the visitor drags to walk along it.
      target = new THREE.Vector3(0, 0, panZ);
      dist = fit(8.3, portrait ? 6.6 : 5.4);
      elevDeg = 60;
      if (!introDone) {
        const t = easeInOut(clamp(time / (UNROLL + 0.7), 0, 1));
        const introTarget = new THREE.Vector3(0, 0.6, -5.5);
        target.lerpVectors(introTarget, target, t);
        dist = lerp(dist * 0.72, dist, t);
        elevDeg = lerp(44, elevDeg, t);
      }
    }
    const elev = THREE.MathUtils.degToRad(elevDeg);
    const pos = new THREE.Vector3(
      target.x, target.y + Math.sin(elev) * dist, target.z + Math.cos(elev) * dist,
    );
    return { pos, target, dist, aspect, tanHalf };
  }

  const projV = new THREE.Vector3();
  function project(x: number, y: number, z: number) {
    projV.set(x, y, z).project(camera);
    return {
      x: ((projV.x + 1) / 2) * viewW,
      y: ((1 - projV.y) / 2) * viewH,
      behind: projV.z > 1,
    };
  }

  function updateDish(dish: DishObj, dt: number, mode: string) {
    const p = clamp((time - dish.flyAt) / dish.flyDur, 0, 1);
    if (p <= 0 && !reduced) {
      dish.group.visible = false;
    } else {
      dish.group.visible = true;
      if (p < 1 && !reduced) {
        const e = easeOut(p);
        dish.group.position.set(
          dish.basePos.x + (1 - e) * Math.sign(dish.basePos.x || 1) * 1.7,
          Math.max(-0.04, (1 - easeOutBack(p)) * 6.2),
          dish.basePos.z - (1 - e) * 1.4,
        );
        dish.spin.rotation.y = (1 - e) * 2.6;
        dish.group.rotation.x = (1 - p) * 0.45;
      } else {
        dish.landed = true;
        const k = reduced ? 1 : 1 - Math.exp(-dt * 5);
        dish.group.position.lerp(dish.basePos, k);
        dish.spin.rotation.y *= Math.exp(-dt * 6);
        dish.group.rotation.x *= Math.exp(-dt * 6);
      }
    }
    // dimming
    dish.dim += (dish.dimTarget - dish.dim) * (reduced ? 1 : 1 - Math.exp(-dt * 4));
    const avail = dish.item.available ? 1 : 0.55;
    const lit = dish.dim * avail;
    if (dish.foodMat.map) dish.foodMat.color.setScalar(Math.max(0.06, lit));
    dish.foodMat.opacity = dish.foodMat.map ? clamp(dish.dim * 1.25, 0.07, 1) : 0;
    dish.baseMat.opacity = clamp(dish.dim * 1.25, 0.07, 1);
    const ghost = dish.dim < 0.6;
    dish.foodMat.depthWrite = !ghost;
    dish.baseMat.depthWrite = !ghost;
    dish.aoMat.opacity = 0.3 * clamp(dish.dim * 1.25, 0.07, 1);
    dish.nameMat.opacity = clamp(dish.dim * 1.25, 0.07, 1);
    dish.plateMat.opacity = clamp(dish.dim * 1.25, 0.07, 1);
    if (dish.trimMat) dish.trimMat.opacity = clamp(dish.dim * 1.25, 0.07, 1);
    // contact shadow stays glued to the cloth while the tray flies in:
    // counter the group's height, spread and fade as it rises
    const hgt = Math.max(0, dish.group.position.y);
    const gs = Math.max(0.2, dish.group.scale.x);
    dish.blob.position.y = (0.015 - hgt) / gs;
    const spread = 1 + Math.min(0.55, hgt * 0.09);
    // Small, soft contact shadow hugging the dish — never a big dark
    // halo spreading across the carpet.
    dish.blob.scale.set(0.42 * spread, 1, 0.36 * spread);
    dish.blobMat.opacity = 0.22 * clamp(dish.dim * 1.25, 0.07, 1) / (1 + hgt * 0.55);
    // HTML label projected from the dish
    const el = labelRefs.get(dish.key);
    if (!el) return;
    const kindVisible = (dish.kind === "tray" && mode === "full") || (dish.kind === "cat" && mode === "category");
    const fade = kindVisible ? clamp((p - 0.15) / 0.45, 0, 1) : 0;
    if (fade <= 0 || !dish.group.visible) {
      if (el.style.opacity !== "0") { el.style.opacity = "0"; el.style.pointerEvents = "none"; }
      return;
    }
    const pos = dish.group.position;
    const center = project(pos.x, 0.3, pos.z);
    const edge = project(pos.x + dish.R, 0.1, pos.z);
    // Category pictures are shallower than their full radius; project
    // the picture's own front edge so the card hugs the dish.
    const depthR = dish.kind === "cat" ? dish.R * 0.8 : dish.R;
    const front = project(pos.x, 0.1, pos.z + depthR);
    const back = project(pos.x, 0.1, pos.z - depthR);
    // The name+price plate is wider than the dish so long names wrap in
    // a few balanced lines, but capped so neighbouring plates never
    // touch; its height is estimated from the wrapped line count so the
    // plate sits fully in the gap under the dish, never over the next.
    const wide = viewW > 700;
    // Plate width follows the dish's own projected diameter, so the
    // back row's plates are narrower than the front row's and no two
    // neighbouring plates ever touch or overlap. Category cards run
    // wider than the dish so long names wrap in fewer lines.
    const diamPx = Math.abs(edge.x - center.x) * 2;
    const widthPx = clamp(
      diamPx * (dish.item.size === "small" ? 1.3 : 1.18),
      52, dish.item.size === "small" ? 86 : dish.kind === "tray" ? (wide ? 170 : 128) : (wide ? 140 : 108));
    const dishH = Math.abs(front.y - back.y);
    // Measure the real card height at this width (cached per width):
    // estimating wrapped Arabic lines under-counted, so tall cards
    // grew upward over the food. With the true height the card sits
    // fully under the dish, never on top of it.
    el.style.width = `${widthPx.toFixed(0)}px`;
    const widthKey = widthPx.toFixed(0);
    let labelH = Number(el.dataset.h ?? 0);
    if (el.dataset.w !== widthKey || el.dataset.h === undefined) {
      const card = el.firstElementChild as HTMLElement | null;
      labelH = card ? card.offsetHeight : 44;
      el.dataset.w = widthKey;
      el.dataset.h = String(labelH);
    }
    const h = dishH + labelH;
    const cx = clamp(center.x, widthPx / 2 + 2, Math.max(widthPx / 2 + 2, viewW - widthPx / 2 - 2));
    // Category card top sits just under the dish's front edge; tray
    // cards keep their tuned offset. Either way the whole card stays
    // inside the scene — never clipped by a band or the strip below.
    let topY = front.y + 2 - dishH;
    topY = Math.min(topY, viewH - 4 - h);
    // offscreen uses the unclamped centre, so dishes panned out of view
    // hide their plates instead of piling them up on the screen edge
    const offscreen = center.behind || center.x < -30 || center.x > viewW + 30 || topY < -160 || topY > viewH + 70;
    const transform = `translate(${(cx - widthPx / 2).toFixed(1)}px, ${topY.toFixed(1)}px)`;
    if (el.dataset.t !== transform) {
      el.dataset.t = transform;
      el.style.height = `${h.toFixed(0)}px`;
      el.style.transform = transform;
    }
    const opacity = offscreen ? "0" : fade.toFixed(2);
    if (el.style.opacity !== opacity) el.style.opacity = opacity;
    const pointer = !offscreen && fade > 0.6 && dish.item.available ? "auto" : "none";
    if (el.style.pointerEvents !== pointer) el.style.pointerEvents = pointer;
  }

  let raf = 0;
  let last = performance.now();
  let onScreen = true;
  const io = new IntersectionObserver((entries) => {
    onScreen = entries.some((e) => e.isIntersecting);
  });
  io.observe(host);
  const ro = new ResizeObserver(() => {
    const r = host.getBoundingClientRect();
    viewW = Math.max(1, r.width); viewH = Math.max(1, r.height);
    renderer.setSize(viewW, viewH, false);
    camera.aspect = viewW / viewH;
    camera.updateProjectionMatrix();
    needsRender = true;
  });
  ro.observe(host);

  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = clamp((now - last) / 1000, 0, 0.5);
    last = now;
    if (!onScreen || document.hidden) return;
    time += dt;
    const p = propsRef.current;
    const mode = p.selected ? "detail" : p.categoryItems ? "category" : "full";

    // intro: the roll travels down the runner's length, thinning,
    // cloth spreading behind its seam until the carpet is laid
    if (!introDone) {
      const t = clamp(time / UNROLL, 0, 1);
      const e = easeInOut(t);
      const lay = sofraLayout(viewW / Math.max(1, viewH));
      const seamZ = lerp(-lay.halfD - 1.5, lay.halfD + 2.0, e);
      const radius = lerp(2.5, 1.05, e);
      rollGroup.position.set(0, radius * 0.92, seamZ + radius * 0.55);
      rollSpin.scale.set(radius, radius, (RUNNER_HALF_W * 2 + 1.0) / 31);
      rollSpin.rotation.z = (e * (lay.halfD * 2 + 3.5)) / Math.max(1.0, radius) * 0.85;
      clipPlane.normal.set(0, 0, -1);
      clipPlane.constant = seamZ - 0.2;
      if (t >= 1) {
        rollGroup.visible = false;
        clipPlane.constant = 1000;
        introDone = true;
      }
    }
    if (introDone && !introNotified) {
      const lastFly = UNROLL * 0.72 + 11 * 0.035 + 0.65;
      if (reduced || time >= lastFly || mode !== "full") {
        introNotified = true;
        hooks.onIntroDone();
      }
    }

    // pan smoothing
    panZ += (panTargetZ - panZ) * (reduced ? 1 : 1 - Math.exp(-dt * 6));

    // camera
    const want = desiredCamera();
    if (!camInit || reduced) {
      camPos.copy(want.pos); camTarget.copy(want.target); camInit = true;
    } else {
      const k = 1 - Math.exp(-dt * (introDone ? 4.2 : 5));
      camPos.lerp(want.pos, k);
      camTarget.lerp(want.target, k);
    }
    camera.position.copy(camPos);
    camera.lookAt(camTarget);
    glow.position.set(camTarget.x, 6.5, camTarget.z + 1);

    // Settled scene: nothing moving, nothing new to draw — skip the
    // per-dish updates and the render entirely (no idle lag/battery).
    if (introDone && mode !== "detail" && !needsRender
      && Math.abs(panTargetZ - panZ) <= 0.01
      && camPos.distanceTo(want.pos) <= 0.015
      && camTarget.distanceTo(want.target) <= 0.015
      && [...trays.values(), ...catDishes.values()].every((d) =>
        time >= d.flyAt + d.flyDur
        && Math.abs(d.dim - d.dimTarget) <= 0.01
        && d.group.position.distanceTo(d.basePos) <= 0.02)) {
      return;
    }

    layoutCarpetFrame(mode, want.aspect);
    const layNow = sofraLayout(want.aspect);
    [...trays.values()].forEach((dish, i) => {
      const slot = layNow.slots[i];
      if (!slot) return;
      dish.basePos.set(slot.x, 0, slot.z);
      dish.R = slot.R;
      const cur = dish.group.scale.x;
      dish.group.scale.setScalar(reduced ? dish.R : cur + (dish.R - cur) * (1 - Math.exp(-dt * 5)));
    });
    for (const dish of trays.values()) updateDish(dish, dt, mode);
    for (const dish of catDishes.values()) updateDish(dish, dt, mode);

    // detail dish: spins up to its side of the screen, steaming
    if (detail) {
      const d = detail;
      // Fast settle (~0.55s): a slow spin reads as the picture loading.
      d.t = clamp(d.t + dt / 0.55, 0, 1);
      const e = easeInOut(d.t);
      const halfW = want.tanHalf * want.aspect * want.dist;
      // Size the focused dish from the visible width so the WHOLE tray
      // (rim included) stays inside its half of the screen — never
      // clipped at the left edge — and lift it clear of the carpet so
      // its lower rim never sinks into the cloth and gets cut off.
      const radiusFactor = d.dish.vessel === "tray" ? 1.24 : 1.02;
      // The tray is the hero: it fills ~47% of the screen width,
      // centred at ~28% from the left so the whole rim clears the
      // left edge and the smaller price/components panel beside it
      // (right ~44%) never covers the food.
      // the tray is the hero, centred on top like the reference frame,
      // complete rim inside the screen, name/price below it
      const endScale = clamp((halfW * 0.66) / radiusFactor, 0.9, 3.1);
      const endR = endScale * radiusFactor;
      const anchorY = clamp(endR * 0.5 + 0.3, 1.1, 2.0);
      const anchor = new THREE.Vector3(want.target.x, anchorY, want.target.z - 1.7);
      const pos = d.startPos.clone().lerp(anchor, e);
      pos.y += Math.sin(e * Math.PI) * 1.15;
      if (d.t >= 1 && !reduced) pos.y += Math.sin(time * 1.4) * 0.05;
      d.dish.group.position.copy(pos);
      d.dish.group.scale.setScalar(lerp(d.startR, endScale, e));
      d.dish.group.rotation.x = e * 0.38 + (d.t >= 1 && !reduced ? Math.sin(time * 0.9) * 0.03 : 0);
      d.dish.spin.rotation.y = e * Math.PI * 2 + (d.t >= 1 && !reduced ? Math.sin(time * 0.7) * 0.16 : 0);
      d.dish.dim = 1;
      if (d.dish.foodMat.map) d.dish.foodMat.color.setScalar(1);
      d.dish.foodMat.opacity = d.dish.foodMat.map ? 1 : 0;
      d.dish.baseMat.opacity = 1;
      d.dish.aoMat.opacity = 0.3;
      d.dish.nameMat.opacity = 1;
      d.dish.plateMat.opacity = 1;
      if (d.dish.trimMat) d.dish.trimMat.opacity = 1;
      // steam
      steam.forEach((sp, i) => {
        const cycle = reduced ? 0 : (time * 0.32 + i / steam.length) % 1;
        sp.visible = !reduced && d.t > 0.55;
        if (!sp.visible) return;
        const a = (i * 2.399) % (Math.PI * 2);
        sp.position.set(
          pos.x + Math.cos(a) * 0.85 + Math.sin(time * 1.3 + i) * 0.22 * cycle,
          pos.y + 0.75 + cycle * 2.5,
          pos.z + Math.sin(a) * 0.5,
        );
        const s = 0.55 + cycle * 1.25;
        sp.scale.set(s, s * 1.25, 1);
        (sp.material as THREE.SpriteMaterial).opacity = 0.18 * Math.sin(cycle * Math.PI) * clamp((d.t - 0.55) / 0.45, 0, 1);
      });
    } else {
      for (const sp of steam) sp.visible = false;
    }

    const camMoving = camPos.distanceTo(want.pos) > 0.015 || camTarget.distanceTo(want.target) > 0.015;
    const dishesMoving = [...trays.values(), ...catDishes.values()].some((d) =>
      (time - d.flyAt) / d.flyDur < 1 || Math.abs(d.dim - d.dimTarget) > 0.01
      || d.group.position.distanceTo(d.basePos) > 0.02);
    if (needsRender || !introDone || mode === "detail"
      || camMoving || dishesMoving || Math.abs(panTargetZ - panZ) > 0.01) {
      renderer.render(scene, camera);
      needsRender = false;
    }
  }
  raf = requestAnimationFrame(frame);

  return {
    sync,
    skipIntro,
    panBy(dyPx: number) {
      panTargetZ = clamp(panTargetZ - dyPx * 0.022, panMinZ, panMaxZ);
      needsRender = true;
    },
    dispose() {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        const shared: THREE.BufferGeometry[] = [trayGeo, foodGeo, blobGeo, rimGeo, aoGeo, nameGeo, plateGeo,
          plateGeo2, bowlGeo, clayGeo, potGeo, panGeo, panHandleGeo, parchmentGeo];
        if (m.geometry && !shared.includes(m.geometry)) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose();
      });
      [trayGeo, foodGeo, blobGeo, rimGeo, aoGeo, nameGeo, plateGeo, plateGeo2,
        bowlGeo, clayGeo, potGeo, panGeo, panHandleGeo, parchmentGeo]
        .forEach((g) => g.dispose());
      for (const tex of texCache.values()) tex.dispose();
      pmrem?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
