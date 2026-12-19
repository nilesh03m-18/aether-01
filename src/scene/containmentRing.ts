import * as THREE from "three/webgpu";
import type { RingAngles } from "./sculptureSnapshot";

export interface ContainmentRing {
  group: THREE.Group;
  getAngles: () => RingAngles;
  getInnerTilt: () => { x: number; z: number };
  setAngles: (angles: RingAngles, frozen?: boolean) => void;
  update: (
    dt: number,
    elapsed: number,
    frozen: boolean,
    dipoleIntensity: number,
    audioBass?: number,
    audioPulse?: number,
  ) => void;
  dispose: () => void;
}

/**
 * Generates a seamless radial brushed-metal grayscale texture for anodized
 * titanium roughness & subtle bump micro-detail.
 */
function createBrushedMetalTexture(size = 1024): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.fillStyle = "#888888";
    ctx.fillRect(0, 0, size, size);

    // Concentric lathe-turned grain streaks (deterministic LCG)
    let seed = 1337;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };

    for (let i = 0; i < 480; i++) {
      const r = (i / 480) * (size * 0.52);
      const lum = Math.round(108 + rand() * 72);
      ctx.strokeStyle = `rgba(${lum},${lum},${lum},${(0.18 + rand() * 0.25).toFixed(3)})`;
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.NoColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * High-anisotropy polar-mapped degree-tick bezel dial texture matching
 * `docs/ref/02-containment-ring-ortho (2).jpg`.
 */
function createDialTickTexture(size = 2048): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const outerR = size * 0.49;

    // Dark anodized titanium satin base
    ctx.fillStyle = "#262a31";
    ctx.fillRect(0, 0, size, size);

    // Subtle concentric machined brushing
    let seed = 4242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    for (let r = size * 0.32; r < outerR; r += 1.8) {
      const shade = Math.round(30 + rand() * 24);
      ctx.strokeStyle = `rgba(${shade + 6},${shade + 9},${shade + 14},0.28)`;
      ctx.lineWidth = 1.0 + rand() * 0.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Precision outer concentric hairline grooves
    const drawGroove = (radius: number, width: number, alpha: number) => {
      ctx.strokeStyle = `rgba(10,12,16,${alpha})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    };
    drawGroove(size * 0.456, 2.2, 0.72);
    drawGroove(size * 0.415, 2.0, 0.65);

    // 4 cardinal crosshairs at 0°, 90°, 180°, 270°
    ctx.strokeStyle = "rgba(18,20,25,0.9)";
    ctx.lineWidth = 5;
    for (let c = 0; c < 4; c++) {
      const a = (c * Math.PI) / 2;
      const r0 = size * 0.398;
      const r1 = size * 0.478;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();

      // Subtle bright engraved edge highlight beside crosshair
      ctx.strokeStyle = "rgba(195,205,220,0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a + 0.004) * r0, cy + Math.sin(a + 0.004) * r0);
      ctx.lineTo(cx + Math.cos(a + 0.004) * r1, cy + Math.sin(a + 0.004) * r1);
      ctx.stroke();
      ctx.strokeStyle = "rgba(18,20,25,0.9)";
      ctx.lineWidth = 5;
    }

    // 4 banks of precision degree ticks centered on cardinal axes
    for (let c = 0; c < 4; c++) {
      const centerAngle = (c * Math.PI) / 2;
      for (let t = -8; t <= 8; t++) {
        if (t === 0) continue;
        const a = centerAngle + t * (Math.PI / 72); // 2.5° intervals
        const isMajor = Math.abs(t) === 4 || Math.abs(t) === 8;
        const r0 = size * (isMajor ? 0.422 : 0.428);
        const r1 = size * (isMajor ? 0.452 : 0.448);
        ctx.strokeStyle = isMajor
          ? "rgba(215,226,240,0.42)"
          : "rgba(16,18,22,0.88)";
        ctx.lineWidth = isMajor ? 2.4 : 3.2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a borderless radial studio vignette floor alpha texture so there
 * is never a hard boxy plane edge in the `#050608` void.
 */
function createFloorVignetteTexture(size = 512): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const grad = ctx.createRadialGradient(cx, cy, size * 0.04, cx, cy, size * 0.48);
    grad.addColorStop(0.0, "rgba(255,255,255,0.52)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.22)");
    grad.addColorStop(0.68, "rgba(255,255,255,0.06)");
    grad.addColorStop(0.95, "rgba(255,255,255,0.0)");
    grad.addColorStop(1.0, "rgba(255,255,255,0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Creates a flush polar-mapped flat ring geometry so radial dial ticks align
 * crisply with the top face of the outer gimbal ring.
 */
function createPolarRingGeometry(
  innerR: number,
  outerR: number,
  segments = 160,
): THREE.RingGeometry {
  const geo = new THREE.RingGeometry(innerR, outerR, segments, 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const uvScale = 0.49 / outerR;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv.setXY(i, 0.5 + x * uvScale, 0.5 + z * uvScale);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Precision dual-gimbal containment ring assembly matching
 * `docs/ref/01-hero-obsidian-ferrofluid.jpg` and
 * `docs/ref/02-containment-ring-ortho (2).jpg`.
 *
 * Calibration micro-markers use crisp icy platinum-white (`#E2F1FF`,
 * `toneMapped: false`) per `AGENTS.md` to harmonize with the Liquid Glass HUD
 * and feed selective MRT bloom.
 */
export function createContainmentRing(): ContainmentRing {
  const group = new THREE.Group();
  group.name = "AetherContainmentRing";

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const brushedTex = trackTex(createBrushedMetalTexture(1024));
  const dialTex = trackTex(createDialTickTexture(2048));
  const vignetteTex = trackTex(createFloorVignetteTexture(512));

  // Shared physical materials
  const outerTitaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#2b3038"),
      metalness: 0.92,
      roughness: 0.24,
      roughnessMap: brushedTex,
      bumpMap: brushedTex,
      bumpScale: 0.008,
    }),
  );

  const dialFaceMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: dialTex,
      metalness: 0.88,
      roughness: 0.26,
      roughnessMap: brushedTex,
      bumpMap: brushedTex,
      bumpScale: 0.006,
    }),
  );

  const innerTitaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#333842"),
      metalness: 0.93,
      roughness: 0.22,
      roughnessMap: brushedTex,
      bumpMap: brushedTex,
      bumpScale: 0.007,
    }),
  );

  const darkRecessMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#0e1116"),
      metalness: 0.8,
      roughness: 0.45,
    }),
  );

  const fastenerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#1f232a"),
      metalness: 0.94,
      roughness: 0.28,
    }),
  );

  const copperCoilMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#c87846"),
      metalness: 0.92,
      roughness: 0.22,
    }),
  );

  // Icy platinum-white emissive calibration markers feeding selective MRT bloom
  const calibrationMarkerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color("#e2f1ff"),
      emissive: new THREE.Color("#e2f1ff"),
      emissiveIntensity: 2.3,
      roughness: 0.15,
      metalness: 0.2,
      toneMapped: false,
    }),
  );

  // -------------------------------------------------------------------------
  // 1. OUTER ANODIZED TITANIUM GIMBAL RING (outerR=2.66, innerR=2.24, h=0.42)
  // -------------------------------------------------------------------------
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
  group.add(outerRingMesh);

  // Flush engraved degree-tick bezel face on top of the outer ring
  const dialRingGeo = trackGeo(createPolarRingGeometry(2.285, 2.59, 160));
  const dialRingMesh = new THREE.Mesh(dialRingGeo, dialFaceMat);
  dialRingMesh.position.y = 0.2115;
  group.add(dialRingMesh);

  // Crisp subtle raised hairline bevel lip inside the dial
  const innerLipGeo = trackGeo(new THREE.TorusGeometry(2.268, 0.016, 14, 160));
  const innerLip = new THREE.Mesh(innerLipGeo, outerTitaniumMat);
  innerLip.rotation.x = Math.PI / 2;
  innerLip.position.y = 0.202;
  group.add(innerLip);

  const outerLipGeo = trackGeo(new THREE.TorusGeometry(2.605, 0.018, 14, 160));
  const outerLip = new THREE.Mesh(outerLipGeo, outerTitaniumMat);
  outerLip.rotation.x = Math.PI / 2;
  outerLip.position.y = 0.20;
  group.add(outerLip);

  // 4 icy platinum-white calibration micro-markers at 45°, 135°, 225°, 315°
  const markerHousingGeo = trackGeo(new THREE.BoxGeometry(0.068, 0.024, 0.28));
  const markerCoreGeo = trackGeo(new THREE.BoxGeometry(0.036, 0.018, 0.23));
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const holder = new THREE.Group();
    holder.rotation.y = angle;

    const housing = new THREE.Mesh(markerHousingGeo, darkRecessMat);
    housing.position.set(0, 0.204, 2.45);
    holder.add(housing);

    const marker = new THREE.Mesh(markerCoreGeo, calibrationMarkerMat);
    marker.position.set(0, 0.212, 2.45);
    holder.add(marker);

    group.add(holder);
  }

  // -------------------------------------------------------------------------
  // 2. GIMBAL TRUNNION AXLES & BEARING COLLARS (0°, 90°, 180°, 270°)
  // -------------------------------------------------------------------------
  const trunnionPinGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 0.22, 24));
  const trunnionCollarGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.055, 28));
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    const pivot = new THREE.Group();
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

  // Outer perimeter recessed Torx-style socket bolts (8 instances)
  const boltHeadGeo = trackGeo(new THREE.CylinderGeometry(0.046, 0.046, 0.028, 16));
  const boltRingGeo = trackGeo(new THREE.TorusGeometry(0.058, 0.011, 10, 20));
  const outerBoltInst = new THREE.InstancedMesh(boltHeadGeo, fastenerMat, 8);
  const outerBoltBezelInst = new THREE.InstancedMesh(boltRingGeo, darkRecessMat, 8);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    dummy.position.set(Math.cos(angle) * 2.662, 0.0, Math.sin(angle) * 2.662);
    dummy.rotation.set(0, -angle, Math.PI / 2);
    dummy.updateMatrix();
    outerBoltInst.setMatrixAt(i, dummy.matrix);

    dummy.rotation.set(0, -angle + Math.PI / 2, 0);
    dummy.updateMatrix();
    outerBoltBezelInst.setMatrixAt(i, dummy.matrix);
  }
  outerBoltInst.instanceMatrix.needsUpdate = true;
  outerBoltBezelInst.instanceMatrix.needsUpdate = true;
  group.add(outerBoltInst, outerBoltBezelInst);

  // -------------------------------------------------------------------------
  // 3. INNER COUNTER-ROTATING GIMBAL RING (outerR=2.08, innerR=1.68, h=0.28)
  // -------------------------------------------------------------------------
  const innerGimbalTilt = new THREE.Group();
  innerGimbalTilt.name = "InnerGimbalTilt";
  group.add(innerGimbalTilt);

  const innerSpinGroup = new THREE.Group();
  innerSpinGroup.name = "InnerGimbalSpin";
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
  innerSpinGroup.add(new THREE.Mesh(innerRingGeo, innerTitaniumMat));

  // Crisp subtle chamfer rings defining the inner flange
  const innerTopLipGeo = trackGeo(new THREE.TorusGeometry(1.71, 0.014, 12, 144));
  const innerTopLip = new THREE.Mesh(innerTopLipGeo, outerTitaniumMat);
  innerTopLip.rotation.x = Math.PI / 2;
  innerTopLip.position.y = 0.135;
  innerSpinGroup.add(innerTopLip);

  const innerOuterLipGeo = trackGeo(new THREE.TorusGeometry(2.055, 0.014, 12, 144));
  const innerOuterLip = new THREE.Mesh(innerOuterLipGeo, outerTitaniumMat);
  innerOuterLip.rotation.x = Math.PI / 2;
  innerOuterLip.position.y = 0.135;
  innerSpinGroup.add(innerOuterLip);

  // 4 curved recessed copper electromagnetic induction coil pods at quadrants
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
      // Gently crown the middle strands for lush specular highlight roll-off
      const arch = Math.sin((s / (coilStrandGeos.length - 1)) * Math.PI);
      strand.position.z = -0.118 - arch * 0.018;
      bayGroup.add(strand);
    }

    // Precision dark-anodized coil bay end caps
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

  // Instanced micro-fasteners on top of inner flange (12 sockets)
  const flangeBoltGeo = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 12));
  const flangeWasherGeo = trackGeo(new THREE.TorusGeometry(0.042, 0.008, 8, 18));
  const innerFasteners = new THREE.InstancedMesh(flangeBoltGeo, fastenerMat, 12);
  const innerWashers = new THREE.InstancedMesh(flangeWasherGeo, darkRecessMat, 12);

  for (let i = 0; i < 12; i++) {
    const angle = (i * Math.PI) / 6;
    const isCoilZone = i % 3 === 1 || i % 3 === 2;
    const radius = isCoilZone ? 1.74 : 1.88;
    dummy.position.set(Math.cos(angle) * radius, 0.143, Math.sin(angle) * radius);
    dummy.rotation.set(0, angle, 0);
    dummy.updateMatrix();
    innerFasteners.setMatrixAt(i, dummy.matrix);

    dummy.rotation.set(Math.PI / 2, 0, angle);
    dummy.position.y = 0.141;
    dummy.updateMatrix();
    innerWashers.setMatrixAt(i, dummy.matrix);
  }
  innerFasteners.instanceMatrix.needsUpdate = true;
  innerWashers.instanceMatrix.needsUpdate = true;
  innerSpinGroup.add(innerFasteners, innerWashers);

  // -------------------------------------------------------------------------
  // 4. BORDERLESS STUDIO VIGNETTE FLOOR BOUNCE
  // -------------------------------------------------------------------------
  const floorGeo = trackGeo(new THREE.CircleGeometry(5.6, 72));
  const floorMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color("#0e131b"),
      alphaMap: vignetteTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = -1.68;
  group.add(floorMesh);

  const wrapAngle = (rad: number): number => {
    if (!Number.isFinite(rad)) return 0;
    return ((((rad + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
  };

  let spinAngle = 0;
  let tiltPhase = 0;
  let angularVelocity = 0.085;
  let outerDrift = 0;
  let outerOffset = 0;
  let lastFrozen = false;

  return {
    group,
    getAngles: () => ({
      outer: group.rotation.y,
      inner: spinAngle,
    }),
    getInnerTilt: () => ({
      x: innerGimbalTilt.rotation.x,
      z: innerGimbalTilt.rotation.z,
    }),
    setAngles: (angles, frozen) => {
      const safeOuter = wrapAngle(angles.outer);
      const safeInner = wrapAngle(angles.inner);
      spinAngle = safeInner;
      innerSpinGroup.rotation.y = -spinAngle;

      if (Math.abs(safeOuter) <= 0.08) {
        outerOffset = 0;
        outerDrift = Math.asin(safeOuter / 0.08);
      } else {
        outerOffset = safeOuter;
        outerDrift = 0;
      }
      group.rotation.y = safeOuter;

      if (frozen ?? lastFrozen) {
        angularVelocity = 0;
        lastFrozen = true;
      }
    },
    update: (
      dt,
      _elapsed,
      frozen,
      dipoleIntensity,
      audioBass = 0,
      audioPulse = 0,
    ) => {
      lastFrozen = frozen;
      const safeDt = Math.min(Math.max(dt, 0), 0.05);
      const targetVel = frozen
        ? 0
        : 0.085 +
          dipoleIntensity * 0.055 +
          audioBass * 0.14 +
          audioPulse * 0.28;
      angularVelocity += (targetVel - angularVelocity) * (1 - Math.exp(-safeDt * 4.5));

      spinAngle += angularVelocity * safeDt;
      innerSpinGroup.rotation.y = -spinAngle;

      if (!frozen) {
        tiltPhase += safeDt * (0.42 + dipoleIntensity * 0.18 + audioBass * 0.16);
        outerDrift += safeDt * 0.025;
      }

      // Serene floating dual-gimbal precession matching hero 3/4 look
      const targetTiltX = Math.sin(tiltPhase) * 0.11;
      const targetTiltZ = Math.cos(tiltPhase * 0.73) * 0.095;
      innerGimbalTilt.rotation.x +=
        (targetTiltX - innerGimbalTilt.rotation.x) * (1 - Math.exp(-safeDt * 3.0));
      innerGimbalTilt.rotation.z +=
        (targetTiltZ - innerGimbalTilt.rotation.z) * (1 - Math.exp(-safeDt * 3.0));

      group.rotation.y = outerOffset + Math.sin(outerDrift) * 0.08;

      // Subtle optical brightness response on the icy platinum-white calibration ticks
      calibrationMarkerMat.emissiveIntensity =
        2.0 + dipoleIntensity * 0.85 + audioBass * 0.45 + audioPulse * 0.9;
    },
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
