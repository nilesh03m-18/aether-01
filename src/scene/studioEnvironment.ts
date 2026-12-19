import * as THREE from "three/webgpu";

export interface StudioEnvironment {
  envMap: THREE.Texture;
  dispose: () => void;
}

interface SoftboxSpec {
  width: number;
  height: number;
  position: [number, number, number];
  lookAt: [number, number, number];
  rgb: [number, number, number];
}

function addSoftboxPanel(
  scene: THREE.Scene,
  geometries: THREE.BufferGeometry[],
  materials: THREE.Material[],
  spec: SoftboxSpec,
): void {
  const geo = new THREE.PlaneGeometry(spec.width, spec.height);
  const color = new THREE.Color().setRGB(spec.rgb[0], spec.rgb[1], spec.rgb[2]);
  const mat = new THREE.MeshBasicMaterial({
    color,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(spec.position[0], spec.position[1], spec.position[2]);
  mesh.lookAt(spec.lookAt[0], spec.lookAt[1], spec.lookAt[2]);
  scene.add(mesh);
  geometries.push(geo);
  materials.push(mat);
}

/**
 * Builds a high-contrast procedural studio softbox environment captured via
 * `PMREMGenerator.fromScene()` (imported strictly from `three/webgpu`).
 * Zero external HDRs or image assets.
 */
export function createStudioEnvironment(
  renderer: THREE.WebGPURenderer,
): StudioEnvironment {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color("#020305");

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // Deep obsidian enclosing dome so valleys hold razor-dark contrast
  const domeGeo = new THREE.SphereGeometry(28, 32, 24);
  const domeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color("#020305"),
    side: THREE.BackSide,
    toneMapped: false,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  geometries.push(domeGeo);
  materials.push(domeMat);

  // Studio softbox architecture matching the crisp wrap in 01/03/04/05 refs
  const panels: SoftboxSpec[] = [
    // Primary overhead razor softbox strip
    {
      width: 14,
      height: 2.8,
      position: [0, 12.5, 1.5],
      lookAt: [0, 0, 0],
      rgb: [4.2, 4.4, 4.8],
    },
    // Secondary crisp upper-front highlight blade
    {
      width: 11,
      height: 1.4,
      position: [0, 7.8, 10.5],
      lookAt: [0, 0, 0],
      rgb: [3.2, 3.35, 3.7],
    },
    // Left tall vertical rim softbox (cool crisp platinum)
    {
      width: 2.6,
      height: 13.5,
      position: [-12.5, 2.2, 3.5],
      lookAt: [0, 0, 0],
      rgb: [3.1, 3.35, 3.85],
    },
    // Right tall vertical rim softbox (slightly warmer silver-white)
    {
      width: 2.8,
      height: 13.0,
      position: [12.5, 2.0, 2.8],
      lookAt: [0, 0, 0],
      rgb: [2.7, 2.65, 2.85],
    },
    // Rear-left icy optical accent strip (sharpens spike silhouettes & Plasma)
    {
      width: 8.5,
      height: 1.8,
      position: [-7.5, 6.2, -10.5],
      lookAt: [0, 0, 0],
      rgb: [2.1, 2.75, 3.5],
    },
    // Rear-right faint champagne-silver accent strip (enriches Bismuth & copper coils)
    {
      width: 8.0,
      height: 1.6,
      position: [7.8, 5.8, -10.0],
      lookAt: [0, 0, 0],
      rgb: [2.4, 2.05, 1.68],
    },
    // Front-lower subtle curved reflection ribbon for titanium outer bezel chamfer
    {
      width: 16,
      height: 1.2,
      position: [0, -1.8, 13.0],
      lookAt: [0, 0, 0],
      rgb: [1.15, 1.22, 1.32],
    },
    // Low-intensity studio floor bounce so underside chamfers stay legible
    {
      width: 20,
      height: 20,
      position: [0, -11.5, 0],
      lookAt: [0, 0, 0],
      rgb: [0.32, 0.36, 0.42],
    },
    // Narrow zenith kicker strip for needle-tip glints
    {
      width: 3.4,
      height: 12.0,
      position: [3.2, 13.0, -2.5],
      lookAt: [0, 0, 0],
      rgb: [2.8, 2.95, 3.3],
    },
  ];

  for (const panel of panels) {
    addSoftboxPanel(envScene, geometries, materials, panel);
  }

  // Overhead circular halo ring reflection for smooth radial specular sweeps
  const haloGeo = new THREE.TorusGeometry(6.8, 0.28, 16, 96);
  const haloMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(2.6, 2.8, 3.2),
    toneMapped: false,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.rotation.x = Math.PI / 2;
  haloMesh.position.set(0, 10.6, 0);
  envScene.add(haloMesh);
  geometries.push(haloGeo);
  materials.push(haloMat);

  // Mid-level horizontal studio horizon ribbon for crisp brushed-titanium reflections
  const horizonGeo = new THREE.TorusGeometry(14.5, 0.34, 12, 96);
  const horizonMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color().setRGB(0.85, 0.92, 1.05),
    toneMapped: false,
  });
  const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
  horizonMesh.rotation.x = Math.PI / 2;
  horizonMesh.position.set(0, 2.4, 0);
  envScene.add(horizonMesh);
  geometries.push(horizonGeo);
  materials.push(horizonMat);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(envScene, 0.02);

  // Clean up temporary environment scene and generator immediately
  for (const g of geometries) g.dispose();
  for (const m of materials) m.dispose();
  pmrem.dispose();

  return {
    envMap: envTarget.texture,
    dispose: () => {
      envTarget.dispose();
    },
  };
}
