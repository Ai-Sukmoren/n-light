import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

/**
 * Original sculpture for the homepage: a rounded, translucent-glass letter N standing on
 * an ivory surface in warm side light. Built from code, so there is no model file to download.
 *
 * The default camera below is also the one used to render the still image
 * (src/assets/n-still.jpg), so the still and the interactive view match.
 */
export const CAMERA = { fov: 30, position: [3.4, 2.6, 8.8] as const, target: [0, 1.3, 0] as const };
export const IVORY = 0xf3ecdf;

function letterN() {
  // N outline: two stems joined by a diagonal of the same width.
  const W = 2.7, H = 2.4, s = 0.56, k = 0.82;
  const shape = new THREE.Shape();
  const pts: [number, number][] = [
    [0, 0], [s, 0], [s, H - k], [W - s, 0], [W, 0], [W, H], [W - s, H], [W - s, k], [s, H], [0, H],
  ];
  shape.moveTo(...pts[0]);
  for (const p of pts.slice(1)) shape.lineTo(...p);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.5,
    bevelEnabled: true,
    bevelThickness: 0.22,
    bevelSize: 0.17,
    bevelSegments: 10,
    curveSegments: 12,
  });
  geo.center();
  geo.computeVertexNormals();
  return { geo, height: H + 0.32 };
}

export type NScene = { reset(): void; rotate(dAzimuth: number, dPolar: number): void; zoom(factor: number): void; dispose(): void };

export function mountNScene(container: HTMLElement, { reducedMotion }: { reducedMotion: boolean }): NScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(IVORY);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  // Fade the floor into the backdrop so there is no horizon line.
  scene.fog = new THREE.Fog(IVORY, 10, 22);

  // Warm late-afternoon key light from the left, soft fill from the sky.
  const sun = new THREE.DirectionalLight(0xffcf8f, 3.6);
  sun.position.set(-4, 6, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 6;
  sun.shadow.camera.left = -4;
  sun.shadow.camera.right = 4;
  sun.shadow.camera.top = 4;
  sun.shadow.camera.bottom = -4;
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0xfff6e6, 0xcdbb9a, 0.35));

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshStandardMaterial({ color: IVORY, roughness: 0.95, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const { geo, height } = letterN();
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xe3f0e6,
    roughness: 0.08,
    metalness: 0,
    transmission: 1,
    thickness: 0.9,
    ior: 1.47,
    attenuationColor: new THREE.Color(0x6f9e7f),
    attenuationDistance: 1.6,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.2,
  });
  const n = new THREE.Mesh(geo, glass);
  n.position.y = height / 2;
  n.rotation.y = -0.32;
  n.castShadow = true;
  scene.add(n);

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = !reducedMotion;
  controls.minDistance = 4.5;
  controls.maxDistance = 12;
  controls.maxPolarAngle = Math.PI / 2 - 0.08; // stay above the surface

  function reset() {
    // Flush any leftover drag momentum first, otherwise damping keeps turning the view after the reset.
    controls.enableDamping = false;
    controls.update();
    camera.position.set(...CAMERA.position);
    controls.target.set(...CAMERA.target);
    controls.update();
    controls.enableDamping = !reducedMotion;
  }
  reset();

  /** Keyboard rotation: turns the camera around the sculpture within the same limits as dragging. */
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
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    reset,
    rotate,
    zoom,
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      controls.dispose();
      geo.dispose();
      glass.dispose();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
