import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * The N-light sculpture in real time: an emerald glass N with slowly floating brand objects
 * (sage sphere, champagne ring, forest pebble, eucalyptus leaves) on a deep forest stage.
 * Built from code (no model download). The default camera is also the one used for the still
 * image (src/assets/n-still.jpg), so the still and the live view line up.
 */
export const CAMERA = { fov: 30, position: [3.2, 2.2, 9.2] as const, target: [0, 1.35, 0] as const };
export const STAGE = 0x193d2d;

function letterN() {
  // Same outline as the Blender renders (art/render.py): two stems joined by an equal-width diagonal.
  const W = 2.7, H = 2.4, s = 0.56, k = 0.82;
  const shape = new THREE.Shape();
  const pts: [number, number][] = [[0, 0], [s, 0], [s, H - k], [W - s, 0], [W, 0], [W, H], [W - s, H], [W - s, k], [s, H], [0, H]];
  shape.moveTo(...pts[0]);
  for (const p of pts.slice(1)) shape.lineTo(...p);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.15, bevelSegments: 8, curveSegments: 12 });
  geo.center();
  geo.computeVertexNormals();
  return { geo, height: H + 0.3 };
}

export type Quality = "high" | "low";
export type NScene = {
  reset(): void;
  rotate(dAzimuth: number, dPolar: number): void;
  zoom(factor: number): void;
  /** Pointer position over the stage, -1..1 on each axis. */
  pointer(x: number, y: number): void;
  /** How far the stage has scrolled through the viewport, 0..1. Drives a slow camera move. */
  progress(p: number): void;
  /** Pause rendering while the stage is offscreen. */
  setActive(on: boolean): void;
  dispose(): void;
};

export function mountNScene(container: HTMLElement, { reducedMotion, quality }: { reducedMotion: boolean; quality: Quality }): NScene {
  const renderer = new THREE.WebGLRenderer({ antialias: quality === "high", powerPreference: "high-performance" });
  const maxDpr = quality === "high" ? 2 : 1.25;
  let dpr = Math.min(window.devicePixelRatio, maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = quality === "high";
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  Object.assign(renderer.domElement.style, { display: "block", width: "100%", height: "100%", touchAction: "pan-y" });
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(STAGE);
  scene.fog = new THREE.Fog(STAGE, 11, 24);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 1.0;

  // Warm key from the upper left, cool rim from behind for the glass edges.
  const key = new THREE.DirectionalLight(0xffd9a6, 3.2);
  key.position.set(-4, 6, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 6;
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xcfe8dc, 2.2);
  rim.position.set(3, 3, -5);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xf7f4ec, 0x10291e, 0.45));

  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  // Shadow-only floor: no horizon line against the stage colour.
  const ground = new THREE.Mesh(track(new THREE.CircleGeometry(30, 64)), track(new THREE.ShadowMaterial({ color: 0x0b1f15, opacity: 0.45 })));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const travertine = track(new THREE.MeshStandardMaterial({ color: 0xe8ddc9, roughness: 0.78 }));
  const plinth = new THREE.Mesh(track(new THREE.CylinderGeometry(1.7, 1.7, 0.5, 96)), travertine);
  plinth.position.y = 0.25;
  plinth.castShadow = plinth.receiveShadow = true;
  scene.add(plinth);

  // Warm halo behind the sculpture, like low sun through a window: the glass refracts it.
  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = haloCanvas.height = 256;
  const g = haloCanvas.getContext("2d")!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, "rgba(247,236,210,0.95)");
  grad.addColorStop(0.35, "rgba(197,174,128,0.55)");
  grad.addColorStop(1, "rgba(197,174,128,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const haloTex = track(new THREE.CanvasTexture(haloCanvas));
  haloTex.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Mesh(track(new THREE.PlaneGeometry(13, 13)), track(new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, fog: false })));
  halo.position.set(0, 1.9, -3.6);
  scene.add(halo);

  const { geo, height } = letterN();
  track(geo);
  const glass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf0fbf5,
      roughness: 0.05,
      metalness: 0,
      transmission: 1,
      thickness: 0.9,
      ior: 1.5,
      attenuationColor: new THREE.Color(0x3fbf86),
      attenuationDistance: 2.6,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      specularIntensity: 1,
      envMapIntensity: 1.6,
      // A faint inner glow keeps the emerald readable against the dark stage.
      emissive: new THREE.Color(0x0f4a31),
      emissiveIntensity: 0.55,
    }),
  );
  const n = new THREE.Mesh(geo, glass);
  n.position.y = 0.5 + height / 2;
  n.rotation.y = -0.3;
  n.castShadow = true;
  const sculpture = new THREE.Group();
  sculpture.add(n);
  scene.add(sculpture);

  // Floating brand objects: each bobs on its own phase.
  const floaters: { mesh: THREE.Object3D; base: THREE.Vector3; amp: number; speed: number; phase: number; spin: number }[] = [];
  function float(mesh: THREE.Object3D, pos: [number, number, number], amp: number, speed: number, spin = 0) {
    mesh.position.set(...pos);
    mesh.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    scene.add(mesh);
    floaters.push({ mesh, base: new THREE.Vector3(...pos), amp, speed, phase: Math.random() * Math.PI * 2, spin });
  }
  const sage = track(new THREE.MeshStandardMaterial({ color: 0xa8b5a2, roughness: 0.55 }));
  const champagne = track(new THREE.MeshStandardMaterial({ color: 0xc5ae80, roughness: 0.3, metalness: 1 }));
  const forest = track(new THREE.MeshStandardMaterial({ color: 0x24513c, roughness: 0.4 }));
  const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x7f9a83, roughness: 0.7, side: THREE.DoubleSide }));
  float(new THREE.Mesh(track(new THREE.SphereGeometry(0.42, 48, 32)), sage), [2.35, 2.5, 0.6], 0.16, 0.6);
  const ring = new THREE.Mesh(track(new THREE.TorusGeometry(0.62, 0.05, 24, 96)), champagne);
  ring.rotation.set(0.4, 0.6, 0);
  float(ring, [-2.2, 3.0, -0.6], 0.2, 0.45, 0.25);
  const pebble = new THREE.Mesh(track(new THREE.SphereGeometry(0.26, 32, 24)), forest);
  pebble.scale.set(1.25, 0.7, 1);
  float(pebble, [-1.35, 0.68, 1.0], 0.0, 0, 0);
  const leafGeo = track(new THREE.SphereGeometry(1, 20, 10));
  for (let i = 0; i < 12; i++) {
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.scale.set(0.07, 0.008, 0.17);
    leaf.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    const a = (i / 12) * Math.PI * 2;
    float(leaf, [Math.cos(a) * (2.6 + (i % 3) * 0.4), 1.2 + (i % 4) * 0.7, Math.sin(a) * 1.8 - 0.4], 0.25, 0.3 + (i % 3) * 0.12, 0.35);
  }

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableZoom = false; // the wheel scrolls the page; keyboard + / − still zoom
  controls.enableDamping = !reducedMotion;
  controls.minDistance = 5;
  controls.maxDistance = 13;
  controls.maxPolarAngle = Math.PI / 2 - 0.08;

  function reset() {
    // Flush leftover drag momentum first, otherwise damping keeps turning the view after the reset.
    controls.enableDamping = false;
    controls.update();
    camera.position.set(...CAMERA.position);
    controls.target.set(...CAMERA.target);
    controls.update();
    controls.enableDamping = !reducedMotion;
  }
  reset();

  const offset = new THREE.Vector3();
  const sph = new THREE.Spherical();
  function rotate(dAzimuth: number, dPolar: number) {
    offset.copy(camera.position).sub(controls.target);
    sph.setFromVector3(offset);
    sph.theta += dAzimuth;
    sph.phi = THREE.MathUtils.clamp(sph.phi + dPolar, controls.minPolarAngle + 0.01, controls.maxPolarAngle);
    camera.position.copy(controls.target).add(offset.setFromSpherical(sph));
    controls.update();
  }
  function zoom(factor: number) {
    offset.copy(camera.position).sub(controls.target);
    const d = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
    camera.position.copy(controls.target).add(offset.setLength(d));
    controls.update();
  }

  function resize() {
    const { clientWidth: w, clientHeight: h } = container;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Keep the whole sculpture in frame on narrow (portrait) screens.
    camera.fov = w / h < 0.9 ? 42 : CAMERA.fov;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  // Pointer parallax and scroll progress move the sculpture group, not the camera, so they never
  // fight the user's own drag.
  const look = new THREE.Vector2();
  const lookNow = new THREE.Vector2();
  let scroll = 0;
  let scrollNow = 0;
  const clock = new THREE.Clock();
  let slowFrames = 0;

  function frame() {
    const dt = Math.min(clock.getDelta(), 0.1);
    const t = clock.elapsedTime;
    const ease = reducedMotion ? 1 : 1 - Math.pow(0.001, dt);
    lookNow.lerp(look, ease);
    scrollNow += (scroll - scrollNow) * ease;
    sculpture.rotation.y = lookNow.x * 0.22 + (scrollNow - 0.5) * 0.9;
    sculpture.rotation.x = lookNow.y * 0.06;
    if (!reducedMotion) {
      for (const f of floaters) {
        f.mesh.position.y = f.base.y + Math.sin(t * f.speed + f.phase) * f.amp;
        f.mesh.rotation.y += f.spin * dt;
      }
    }
    controls.update();
    halo.quaternion.copy(camera.quaternion); // always face the viewer
    renderer.render(scene, camera);
    // Dynamic quality: if frames are consistently slow, render fewer pixels.
    if (dt > 1 / 40) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 1);
    if (slowFrames > 45 && dpr > 1) {
      dpr = Math.max(1, dpr - 0.5);
      renderer.setPixelRatio(dpr);
      resize();
      slowFrames = 0;
    }
  }

  let active = false;
  function setActive(on: boolean) {
    if (on === active) return;
    active = on;
    clock.getDelta();
    renderer.setAnimationLoop(on ? frame : null);
  }
  setActive(true);
  frame();

  return {
    reset,
    rotate,
    zoom,
    pointer(x, y) {
      look.set(x, y);
    },
    progress(p) {
      scroll = THREE.MathUtils.clamp(p, 0, 1);
    },
    setActive,
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      for (const d of disposables) d.dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
