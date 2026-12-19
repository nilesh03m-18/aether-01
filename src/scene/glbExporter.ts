import * as THREE from "three/webgpu";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { evaluateFerroDisplacement, FERRO_FIELD_CONFIG } from "./ferroFieldMath";
import type { MaterialId } from "./materialPresets";
import {
  snapshotToFerroFieldParams,
  type SculptureSnapshot,
} from "./sculptureSnapshot";

export type GlbExportScope = "core" | "core-ring";

export interface GlbExportOptions {
  scope: GlbExportScope;
  detail?: number;
  innerTilt?: { x: number; z: number };
  timestamp?: Date;
}

export interface GlbExportResult {
  buffer: ArrayBuffer;
  filename: string;
  triangleCount: number;
  vertexCount: number;
  byteLength: number;
}

const MIN_CORE_DETAIL = 16;
const MAX_CORE_DETAIL = 56;
const DEFAULT_CORE_DETAIL = 48;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatExportTimestamp(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = pad2(date.getMonth() + 1);
  const dd = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const min = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `${yyyy}${mm}${dd}-${hh}${min}${ss}`;
}

/**
 * Formats a deterministic `.glb` download filename:
 * `aether-01-<material>-<YYYYMMDD-HHMMSS>.glb`
 */
export function formatGlbFilename(
  material: MaterialId,
  date: Date = new Date(),
): string {
  return `aether-01-${material}-${formatExportTimestamp(date)}.glb`;
}

/**
 * Bakes the displaced ferrofluid core mesh on the CPU using the pure-TS math
 * mirror (`evaluateFerroDisplacement`) so exported geometry matches the live
 * TSL vertex displacement graph.
 */
export function bakeFerroCoreGeometry(
  snapshot: SculptureSnapshot,
  detail: number = DEFAULT_CORE_DETAIL,
): THREE.BufferGeometry {
  const safeDetail = Number.isFinite(detail) ? Math.round(detail) : DEFAULT_CORE_DETAIL;
  const clampedDetail = Math.min(MAX_CORE_DETAIL, Math.max(MIN_CORE_DETAIL, safeDetail));

  const raw = new THREE.IcosahedronGeometry(1.0, clampedDetail);
  // Strip per-face attributes before welding so shared corners merge cleanly (~6x reduction).
  raw.deleteAttribute("uv");
  raw.deleteAttribute("normal");

  const geometry = mergeVertices(raw, 1e-4);
  raw.dispose();

  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const vertexCount = position.count;
  const params = snapshotToFerroFieldParams(snapshot);

  // Store unit outward directions so any degenerate vertex normal has a clean fallback.
  const outwardDirs = new Float32Array(vertexCount * 3);

  for (let i = 0; i < vertexCount; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const rawLen = Math.hypot(x, y, z);
    const ox = rawLen > 1e-8 ? x / rawLen : 0;
    const oy = rawLen > 1e-8 ? y / rawLen : 1;
    const oz = rawLen > 1e-8 ? z / rawLen : 0;

    const base = i * 3;
    outwardDirs[base] = ox;
    outwardDirs[base + 1] = oy;
    outwardDirs[base + 2] = oz;

    const sample = evaluateFerroDisplacement([ox, oy, oz], params);
    const px = sample.position[0];
    const py = sample.position[1];
    const pz = sample.position[2];

    if (Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz)) {
      position.setXYZ(i, px, py, pz);
    } else {
      const r = FERRO_FIELD_CONFIG.baseRadius;
      position.setXYZ(i, ox * r, oy * r, oz * r);
    }
  }
  position.needsUpdate = true;

  geometry.computeVertexNormals();

  const normal = geometry.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < vertexCount; i++) {
    const nx = normal.getX(i);
    const ny = normal.getY(i);
    const nz = normal.getZ(i);
    const nLen = Math.hypot(nx, ny, nz);

    if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz) && nLen > 1e-6) {
      const inv = 1 / nLen;
      normal.setXYZ(i, nx * inv, ny * inv, nz * inv);
    } else {
      const base = i * 3;
      normal.setXYZ(
        i,
        outwardDirs[base] ?? 0,
        outwardDirs[base + 1] ?? 1,
        outwardDirs[base + 2] ?? 0,
      );
    }
  }
  normal.needsUpdate = true;

  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  return geometry;
}

function createCoreExportMaterial(materialId: MaterialId): THREE.MeshPhysicalMaterial {
  switch (materialId) {
    case "obsidian":
      return new THREE.MeshPhysicalMaterial({
        name: "AetherCore_Obsidian",
        color: 0x07080a,
        metalness: 0.96,
        roughness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
      });
    case "bismuth":
      return new THREE.MeshPhysicalMaterial({
        name: "AetherCore_Bismuth",
        color: 0x181620,
        metalness: 1.0,
        roughness: 0.12,
        clearcoat: 0.65,
        clearcoatRoughness: 0.08,
        iridescence: 1.0,
        iridescenceIOR: 1.65,
        iridescenceThicknessMinimum: 180,
        iridescenceThicknessMaximum: 620,
      });
    case "mercury":
      return new THREE.MeshPhysicalMaterial({
        name: "AetherCore_Mercury",
        color: 0xe8edf2,
        metalness: 1.0,
        roughness: 0.03,
        clearcoat: 0.35,
        clearcoatRoughness: 0.02,
      });
    case "plasma":
      return new THREE.MeshPhysicalMaterial({
        name: "AetherCore_Plasma",
        color: 0xeaf6ff,
        metalness: 0.0,
        roughness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        transmission: 1.0,
        thickness: 1.8,
        ior: 1.52,
        dispersion: 0.85,
        emissive: 0x1e90b8,
        emissiveIntensity: 0.38,
      });
  }
}

interface ExportAssembly {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * Builds a glTF-safe dual-gimbal containment ring matching `src/scene/containmentRing.ts`
 * dimensions with standard `Mesh` nodes only (zero `InstancedMesh`, zero `CanvasTexture`,
 * zero floor vignette plane).
 */
function buildExportContainmentRing(
  snapshot: SculptureSnapshot,
  innerTilt?: { x: number; z: number },
): ExportAssembly {
  const group = new THREE.Group();
  group.name = "AetherContainmentRing";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const outerTitaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: "Ring_OuterTitanium",
      color: 0x2b3038,
      metalness: 0.92,
      roughness: 0.24,
    }),
  );

  const innerTitaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: "Ring_InnerTitanium",
      color: 0x333842,
      metalness: 0.93,
      roughness: 0.22,
    }),
  );

  const darkRecessMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: "Ring_DarkRecess",
      color: 0x0e1116,
      metalness: 0.8,
      roughness: 0.45,
    }),
  );

  const fastenerMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: "Ring_Fastener",
      color: 0x1f232a,
      metalness: 0.94,
      roughness: 0.28,
    }),
  );

  const copperCoilMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: "Ring_CopperCoil",
      color: 0xc87846,
      metalness: 0.92,
      roughness: 0.22,
    }),
  );

  const calibrationMarkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      name: "Ring_CalibrationMarker",
      color: 0xe2f1ff,
      emissive: 0xe2f1ff,
      emissiveIntensity: 2.3,
      roughness: 0.15,
      metalness: 0.2,
      toneMapped: false,
    }),
  );

  // 1. Outer anodized titanium gimbal ring (outerR=2.66, innerR=2.24, h=0.42)
  const outerProfile: THREE.Vector2[] = [
    new THREE.Vector2(2.28, -0.21),
    new THREE.Vector2(2.60, -0.21),
    new THREE.Vector2(2.66, -0.14),
    new THREE.Vector2(2.66, 0.14),
    new THREE.Vector2(2.60, 0.205),
    new THREE.Vector2(2.56, 0.21),
    new THREE.Vector2(2.30, 0.21),
    new THREE.Vector2(2.26, 0.185),
    new THREE.Vector2(2.24, 0.14),
    new THREE.Vector2(2.24, -0.15),
    new THREE.Vector2(2.28, -0.21),
  ];
  const outerRingGeo = trackGeo(new THREE.LatheGeometry(outerProfile, 160));
  outerRingGeo.computeVertexNormals();
  const outerRingMesh = new THREE.Mesh(outerRingGeo, outerTitaniumMat);
  outerRingMesh.name = "OuterGimbalRing";
  group.add(outerRingMesh);

  const innerLipGeo = trackGeo(new THREE.TorusGeometry(2.268, 0.016, 14, 160));
  const innerLip = new THREE.Mesh(innerLipGeo, outerTitaniumMat);
  innerLip.name = "OuterInnerLip";
  innerLip.rotation.x = Math.PI / 2;
  innerLip.position.y = 0.202;
  group.add(innerLip);

  const outerLipGeo = trackGeo(new THREE.TorusGeometry(2.605, 0.018, 14, 160));
  const outerLip = new THREE.Mesh(outerLipGeo, outerTitaniumMat);
  outerLip.name = "OuterOuterLip";
  outerLip.rotation.x = Math.PI / 2;
  outerLip.position.y = 0.20;
  group.add(outerLip);

  // 4 icy platinum-white calibration micro-markers at 45°, 135°, 225°, 315°
  const markerHousingGeo = trackGeo(new THREE.BoxGeometry(0.068, 0.024, 0.28));
  const markerCoreGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.018, 0.23));
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const holder = new THREE.Group();
    holder.name = `CalibrationMarker_${i}`;
    holder.rotation.y = angle;

    const housing = new THREE.Mesh(markerHousingGeo, darkRecessMat);
    housing.position.set(0, 0.204, 2.45);
    holder.add(housing);

    const marker = new THREE.Mesh(markerCoreGeo, calibrationMarkerMat);
    marker.position.set(0, 0.212, 2.45);
    holder.add(marker);

    group.add(holder);
  }

  // 2. Gimbal trunnion axles & bearing collars (0°, 90°, 180°, 270°)
  const trunnionPinGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 24));
  const trunnionCollarGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.055, 28));
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const pivot = new THREE.Group();
    pivot.name = `Trunnion_${i}`;
    pivot.rotation.y = angle;

    const pin = new THREE.Mesh(trunnionPinGeo, innerTitaniumMat);
    pin.rotation.z = Math.PI / 2;
    pin.position.set(2.155, 0, 0);
    pivot.add(pin);

    const outerCollar = new THREE.Mesh(trunnionCollarGeo, darkRecessMat);
    outerCollar.rotation.z = Math.PI / 2;
    outerCollar.position.set(2.235, 0, 0);
    pivot.add(outerCollar);

    const innerCollar = new THREE.Mesh(trunnionCollarGeo, outerTitaniumMat);
    innerCollar.rotation.z = Math.PI / 2;
    innerCollar.position.set(2.075, 0, 0);
    pivot.add(innerCollar);

    group.add(pivot);
  }

  // 8 outer perimeter socket bolts expanded as individual Mesh nodes (glTF-safe)
  const boltHeadGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.028, 16));
  const boltRingGeo = trackGeo(new THREE.TorusGeometry(0.058, 0.011, 10, 20));
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const bx = Math.cos(angle) * 2.662;
    const bz = Math.sin(angle) * 2.662;

    const bolt = new THREE.Mesh(boltHeadGeo, fastenerMat);
    bolt.name = `OuterBolt_${i}`;
    bolt.position.set(bx, 0.0, bz);
    bolt.rotation.set(0, -angle, Math.PI / 2);
    group.add(bolt);

    const bezel = new THREE.Mesh(boltRingGeo, darkRecessMat);
    bezel.name = `OuterBoltBezel_${i}`;
    bezel.position.set(bx, 0.0, bz);
    bezel.rotation.set(0, -angle + Math.PI / 2, 0);
    group.add(bezel);
  }

  // 3. Inner counter-rotating gimbal ring (outerR=2.08, innerR=1.68, h=0.28)
  const innerGimbalTilt = new THREE.Group();
  innerGimbalTilt.name = "InnerGimbalTilt";
  const resolvedTiltX =
    innerTilt && Number.isFinite(innerTilt.x)
      ? innerTilt.x
      : Math.sin(snapshot.ringAngles.inner) * 0.11;
  const resolvedTiltZ =
    innerTilt && Number.isFinite(innerTilt.z)
      ? innerTilt.z
      : Math.cos(snapshot.ringAngles.inner * 0.73) * 0.095;
  innerGimbalTilt.rotation.x = resolvedTiltX;
  innerGimbalTilt.rotation.z = resolvedTiltZ;
  group.add(innerGimbalTilt);

  const innerSpinGroup = new THREE.Group();
  innerSpinGroup.name = "InnerGimbalSpin";
  innerSpinGroup.rotation.y = -snapshot.ringAngles.inner;
  innerGimbalTilt.add(innerSpinGroup);

  const innerProfile: THREE.Vector2[] = [
    new THREE.Vector2(1.72, -0.14),
    new THREE.Vector2(2.04, -0.14),
    new THREE.Vector2(2.08, -0.095),
    new THREE.Vector2(2.08, 0.095),
    new THREE.Vector2(2.04, 0.14),
    new THREE.Vector2(1.72, 0.14),
    new THREE.Vector2(1.68, 0.095),
    new THREE.Vector2(1.68, -0.095),
    new THREE.Vector2(1.72, -0.14),
  ];
  const innerRingGeo = trackGeo(new THREE.LatheGeometry(innerProfile, 144));
  innerRingGeo.computeVertexNormals();
  const innerRingMesh = new THREE.Mesh(innerRingGeo, innerTitaniumMat);
  innerRingMesh.name = "InnerGimbalRing";
  innerSpinGroup.add(innerRingMesh);

  const innerTopLipGeo = trackGeo(new THREE.TorusGeometry(1.71, 0.014, 12, 144));
  const innerTopLip = new THREE.Mesh(innerTopLipGeo, outerTitaniumMat);
  innerTopLip.name = "InnerTopLip";
  innerTopLip.rotation.x = Math.PI / 2;
  innerTopLip.position.y = 0.135;
  innerSpinGroup.add(innerTopLip);

  const innerOuterLipGeo = trackGeo(new THREE.TorusGeometry(2.055, 0.014, 12, 144));
  const innerOuterLip = new THREE.Mesh(innerOuterLipGeo, outerTitaniumMat);
  innerOuterLip.name = "InnerOuterLip";
  innerOuterLip.rotation.x = Math.PI / 2;
  innerOuterLip.position.y = 0.135;
  innerSpinGroup.add(innerOuterLip);

  // 4 curved recessed satin copper 6-strand induction coil bays
  const coilArcSpan = Math.PI * 0.27;
  const bayBackingGeo = trackGeo(
    new THREE.TorusGeometry(1.88, 0.095, 10, 48, coilArcSpan),
  );
  const coilStrandGeos: THREE.TorusGeometry[] = [];
  for (let s = 0; s < 6; s++) {
    const r = 1.815 + s * 0.026;
    coilStrandGeos.push(
      trackGeo(new THREE.TorusGeometry(r, 0.0115, 12, 48, coilArcSpan - 0.03)),
    );
  }
  const endCapGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.042, 0.042));

  for (let q = 0; q < 4; q++) {
    const startAngle = Math.PI / 4 + (q * Math.PI) / 2 - coilArcSpan / 2;
    const bayGroup = new THREE.Group();
    bayGroup.name = `CopperCoilBay_${q}`;
    bayGroup.rotation.x = Math.PI / 2;

    const backing = new THREE.Mesh(bayBackingGeo, darkRecessMat);
    backing.rotation.z = startAngle;
    backing.position.z = -0.068;
    bayGroup.add(backing);

    for (let s = 0; s < coilStrandGeos.length; s++) {
      const strandGeo = coilStrandGeos[s];
      if (!strandGeo) continue;
      const strand = new THREE.Mesh(strandGeo, copperCoilMat);
      strand.rotation.z = startAngle + 0.015;
      const arch = Math.sin((s / (coilStrandGeos.length - 1)) * Math.PI);
      strand.position.z = -0.118 - arch * 0.018;
      bayGroup.add(strand);
    }

    for (const endAngle of [startAngle, startAngle + coilArcSpan]) {
      const cap = new THREE.Mesh(endCapGeo, darkRecessMat);
      cap.position.set(
        Math.cos(endAngle) * 1.88,
        Math.sin(endAngle) * 1.88,
        -0.125,
      );
      cap.rotation.z = endAngle;
      bayGroup.add(cap);
    }

    innerSpinGroup.add(bayGroup);
  }

  // 12 inner flange fasteners + washers expanded as individual Mesh nodes (glTF-safe)
  const flangeBoltGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 12));
  const flangeWasherGeo = trackGeo(new THREE.TorusGeometry(0.042, 0.008, 8, 18));
  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6;
    const isCoilZone = i % 3 === 1 || i % 3 === 2;
    const radius = isCoilZone ? 1.74 : 1.88;
    const fx = Math.cos(angle) * radius;
    const fz = Math.sin(angle) * radius;

    const fastener = new THREE.Mesh(flangeBoltGeo, fastenerMat);
    fastener.name = `InnerFastener_${i}`;
    fastener.position.set(fx, 0.143, fz);
    fastener.rotation.set(0, angle, 0);
    innerSpinGroup.add(fastener);

    const washer = new THREE.Mesh(flangeWasherGeo, darkRecessMat);
    washer.name = `InnerWasher_${i}`;
    washer.position.set(fx, 0.141, fz);
    washer.rotation.set(Math.PI / 2, 0, angle);
    innerSpinGroup.add(washer);
  }

  group.rotation.y = snapshot.ringAngles.outer;

  return {
    root: group,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

function countMeshStats(root: THREE.Object3D): {
  triangleCount: number;
  vertexCount: number;
} {
  let triangleCount = 0;
  let vertexCount = 0;

  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const geo = obj.geometry;
      const pos = geo.getAttribute("position");
      if (pos) {
        vertexCount += pos.count;
        triangleCount += geo.index ? geo.index.count / 3 : pos.count / 3;
      }
    }
  });

  return {
    triangleCount: Math.round(triangleCount),
    vertexCount,
  };
}

/**
 * Exports the captured sculpture snapshot as a binary glTF 2.0 (`.glb`) asset.
 */
export async function exportSculptureGlb(
  snapshot: SculptureSnapshot,
  options: GlbExportOptions,
): Promise<GlbExportResult> {
  const exportRoot = new THREE.Group();
  exportRoot.name = "Aether01Export";

  const coreGeometry = bakeFerroCoreGeometry(snapshot, options.detail);
  const coreMaterial = createCoreExportMaterial(snapshot.material);
  let ringAssembly: ExportAssembly | null = null;

  try {
    const coreMesh = new THREE.Mesh(coreGeometry, coreMaterial);
    coreMesh.name = `AetherCore_${snapshot.material}`;
    exportRoot.add(coreMesh);

    if (options.scope === "core-ring") {
      ringAssembly = buildExportContainmentRing(snapshot, options.innerTilt);
      exportRoot.add(ringAssembly.root);
    }

    const { triangleCount, vertexCount } = countMeshStats(exportRoot);
    const exporter = new GLTFExporter();
    const parsed = await exporter.parseAsync(exportRoot, {
      binary: true,
      onlyVisible: true,
      trs: true,
    });

    if (!(parsed instanceof ArrayBuffer)) {
      throw new Error("GLTFExporter did not return a binary ArrayBuffer.");
    }

    return {
      buffer: parsed,
      filename: formatGlbFilename(snapshot.material, options.timestamp),
      triangleCount,
      vertexCount,
      byteLength: parsed.byteLength,
    };
  } finally {
    coreGeometry.dispose();
    coreMaterial.dispose();
    if (ringAssembly) {
      ringAssembly.dispose();
    }
  }
}

/**
 * Triggers a browser file download for an exported `.glb` buffer and revokes
 * its temporary object URL immediately.
 */
export function downloadGlbResult(result: GlbExportResult): void {
  const blob = new Blob([result.buffer], { type: "model/gltf-binary" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = result.filename;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }
}
