import * as THREE from "three/webgpu";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import {
  Fn,
  Loop,
  abs,
  clamp,
  cos,
  cross,
  dot,
  float,
  floor,
  fract,
  int,
  length,
  max,
  min,
  mix,
  normalize,
  positionLocal,
  pow,
  select,
  sin,
  uniform,
  varyingProperty,
  vec3,
} from "three/tsl";
import { FERRO_FIELD_CONFIG } from "./ferroFieldMath";

const TAU = Math.PI * 2;

export interface FerroUniforms {
  uTime: THREE.UniformNode<"float", number>;
  uFreezeTime: THREE.UniformNode<"float", number>;
  uFrozen: THREE.UniformNode<"float", number>;
  uDipoleDir: THREE.UniformNode<"vec3", THREE.Vector3>;
  uDipoleVel: THREE.UniformNode<"vec3", THREE.Vector3>;
  uDipoleStrength: THREE.UniformNode<"float", number>;
  uBass: THREE.UniformNode<"float", number>;
  uMid: THREE.UniformNode<"float", number>;
  uTreble: THREE.UniformNode<"float", number>;
  uPulse: THREE.UniformNode<"float", number>;
  uAudioEnergy: THREE.UniformNode<"float", number>;
}

export interface FerroFieldGraph {
  uniforms: FerroUniforms;
  positionNode: THREE.Node;
  vFerroNormal: ReturnType<typeof varyingProperty<"vec3">>;
  vSpikeHeight: ReturnType<typeof varyingProperty<"float">>;
  vValleyFactor: ReturnType<typeof varyingProperty<"float">>;
  vDipoleAlign: ReturnType<typeof varyingProperty<"float">>;
  vLocalDir: ReturnType<typeof varyingProperty<"vec3">>;
}

/**
 * Builds a high-tessellation, watertight, indexed `IcosahedronGeometry` with
 * uniform spike density and zero polar pinching.
 * Removing `uv` before `mergeVertices` eliminates seam splits across the mesh.
 */
export function createFerroGeometry(detail = 72): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1.0, detail);
  raw.deleteAttribute("uv");
  const indexed = mergeVertices(raw, 1e-4);
  raw.dispose();
  indexed.computeVertexNormals();
  return indexed;
}

/**
 * Creates the modular TSL ferrofluid displacement and finite-difference normal
 * graph matching `src/scene/ferroFieldMath.ts`.
 */
export function createFerroFieldGraph(): FerroFieldGraph {
  const C = FERRO_FIELD_CONFIG;

  const uTime = uniform(0.0);
  const uFreezeTime = uniform(0.0);
  const uFrozen = uniform(0.0);
  const uDipoleDir = uniform(new THREE.Vector3(0, 0.85, 0.52).normalize());
  const uDipoleVel = uniform(new THREE.Vector3(0, 0, 0));
  const uDipoleStrength = uniform(0.42);
  const uBass = uniform(0.0);
  const uMid = uniform(0.0);
  const uTreble = uniform(0.0);
  const uPulse = uniform(0.0);
  const uAudioEnergy = uniform(0.0);

  // Vertex-to-fragment varyings for razor-sharp PBR shading and effects
  const vFerroNormal = varyingProperty("vec3", "vFerroNormal");
  const vSpikeHeight = varyingProperty("float", "vSpikeHeight");
  const vValleyFactor = varyingProperty("float", "vValleyFactor");
  const vDipoleAlign = varyingProperty("float", "vDipoleAlign");
  const vLocalDir = varyingProperty("vec3", "vLocalDir");

  // Deterministic trig-free hash33 matching ferroFieldMath.ts
  const hash33TSL = Fn(([pIn]: [THREE.Node<"vec3">]) => {
    const p = fract(pIn.mul(vec3(0.1031, 0.103, 0.0973))).toVar();
    const d = dot(p, p.yxz.add(33.33));
    p.addAssign(d);
    return fract(p.xxy.add(p.yxx).mul(p.zyx));
  });

  // Polynomial smooth-min for C2-smooth specular valleys
  const smoothMinTSL = Fn(
    ([a, b, k]: [THREE.Node<"float">, THREE.Node<"float">, THREE.Node<"float">]) => {
      const h = clamp(float(0.5).add(float(0.5).mul(b.sub(a)).div(k)), 0.0, 1.0);
      return mix(b, a, h).sub(k.mul(h).mul(float(1.0).sub(h)));
    },
  );

  // Effective animation clock (respects Freeze mode cleanly)
  const effectiveTime = () => select(uFrozen.greaterThan(0.5), uFreezeTime, uTime);

  // Evaluates displaced position and scalar metadata for a unit sphere direction
  const evaluatePointTSL = Fn(
    ([dirIn, tIn, dipDirIn]: [
      THREE.Node<"vec3">,
      THREE.Node<"float">,
      THREE.Node<"vec3">,
    ]) => {
      const q = dirIn.mul(C.cellFreq);
      const baseCell = floor(q);
      const orbitT = tIn.mul(C.orbitRate);

      const dMin = float(4.0).toVar();

      Loop(
        { start: int(-1), end: int(1), type: "int", condition: "<=" },
        ({ i: oz }) => {
          Loop(
            { start: int(-1), end: int(1), type: "int", condition: "<=" },
            ({ i: oy }) => {
              Loop(
                { start: int(-1), end: int(1), type: "int", condition: "<=" },
                ({ i: ox }) => {
                  const cell = baseCell.add(
                    vec3(float(ox), float(oy), float(oz)),
                  );
                  const h = hash33TSL(cell);
                  const jitter = vec3(
                    sin(h.x.mul(TAU).add(orbitT)),
                    sin(h.y.mul(TAU).add(orbitT.mul(1.13))),
                    sin(h.z.mul(TAU).add(orbitT.mul(0.91))),
                  ).mul(C.cellJitter);
                  const featurePos = cell.add(0.5).add(jitter);
                  const dist = length(q.sub(featurePos));
                  dMin.assign(smoothMinTSL(dMin, dist, float(C.smoothK)));
                },
              );
            },
          );
        },
      );

      // Concave Rosensweig needle profile
      const prox = clamp(float(1.0).sub(dMin.div(C.proxDivisor)), 0.0, 1.0);
      const baseSpike = float(0.52)
        .mul(pow(prox, 2.8))
        .add(float(0.48).mul(pow(prox, 6.2)));

      // Subtle harmonic ridge modulation (audio-reactive mid/treble hooks)
      const ridgeFreq = float(9.0);
      const ridgeWave = sin(dirIn.x.mul(ridgeFreq).add(tIn.mul(1.1)))
        .mul(cos(dirIn.y.mul(ridgeFreq).sub(tIn.mul(0.85))))
        .mul(sin(dirIn.z.mul(ridgeFreq).add(tIn.mul(0.7))));
      const ridgeFactor = float(1.0)
        .add(uMid.mul(0.95))
        .add(uTreble.mul(1.15));
      const ridge = pow(abs(ridgeWave), 1.5).mul(C.ridgeAmp).mul(ridgeFactor);

      // Magnetic dipole eruption + secondary counter-pole pull
      const dotDip = dot(dirIn, dipDirIn);
      const align = max(dotDip, 0.0);
      const counter = max(dotDip.negate(), 0.0);
      const dipoleFactor = float(1.0).add(
        uDipoleStrength.mul(
          float(C.dipoleBoost)
            .mul(pow(align, 1.6))
            .add(float(C.counterPoleBoost).mul(pow(counter, 2.0))),
        ),
      );

      // Audio-reactive radial spike boost & core volumetric breathing
      const audioSpikeBoost = float(1.0)
        .add(uBass.mul(0.42))
        .add(uPulse.mul(0.32));
      const coreRadius = float(C.baseRadius)
        .add(uBass.mul(0.085))
        .add(uPulse.mul(0.055))
        .add(sin(tIn.mul(1.4)).mul(0.012));

      const displacedRadius = min(
        coreRadius.add(
          baseSpike
            .mul(C.spikeHeight)
            .mul(audioSpikeBoost)
            .add(ridge.mul(baseSpike.add(0.35)))
            .mul(dipoleFactor),
        ),
        float(C.maxSafeRadius),
      );

      // Tangential tip lean toward dipole + inertial drag from dipole velocity
      const leanWeight = baseSpike.mul(uDipoleStrength);
      const tanDip = dipDirIn.sub(dirIn.mul(dotDip));
      const vDotN = dot(uDipoleVel, dirIn);
      const tanVel = uDipoleVel.sub(dirIn.mul(vDotN));

      const rawPos = dirIn
        .mul(displacedRadius)
        .add(tanDip.mul(leanWeight.mul(C.dipoleLean)))
        .sub(tanVel.mul(baseSpike.mul(C.dipoleInertia)));

      const rLen = max(length(rawPos), float(1e-5));
      const safeScale = min(float(C.maxSafeRadius).div(rLen), float(1.0));
      return rawPos.mul(safeScale);
    },
  );

  // Computes scalar metadata at the center vertex (reuses exact profile)
  const evaluateMetaTSL = Fn(
    ([dirIn, tIn, dipDirIn]: [
      THREE.Node<"vec3">,
      THREE.Node<"float">,
      THREE.Node<"vec3">,
    ]) => {
      const q = dirIn.mul(C.cellFreq);
      const baseCell = floor(q);
      const orbitT = tIn.mul(C.orbitRate);
      const dMin = float(4.0).toVar();

      Loop(
        { start: int(-1), end: int(1), type: "int", condition: "<=" },
        ({ i: oz }) => {
          Loop(
            { start: int(-1), end: int(1), type: "int", condition: "<=" },
            ({ i: oy }) => {
              Loop(
                { start: int(-1), end: int(1), type: "int", condition: "<=" },
                ({ i: ox }) => {
                  const cell = baseCell.add(
                    vec3(float(ox), float(oy), float(oz)),
                  );
                  const h = hash33TSL(cell);
                  const jitter = vec3(
                    sin(h.x.mul(TAU).add(orbitT)),
                    sin(h.y.mul(TAU).add(orbitT.mul(1.13))),
                    sin(h.z.mul(TAU).add(orbitT.mul(0.91))),
                  ).mul(C.cellJitter);
                  const featurePos = cell.add(0.5).add(jitter);
                  const dist = length(q.sub(featurePos));
                  dMin.assign(smoothMinTSL(dMin, dist, float(C.smoothK)));
                },
              );
            },
          );
        },
      );

      const prox = clamp(float(1.0).sub(dMin.div(C.proxDivisor)), 0.0, 1.0);
      const baseSpike = float(0.52)
        .mul(pow(prox, 2.8))
        .add(float(0.48).mul(pow(prox, 6.2)));
      const dotDip = dot(dirIn, dipDirIn);
      const align = max(dotDip, 0.0);
      const counter = max(dotDip.negate(), 0.0);
      const dipoleFactor = float(1.0).add(
        uDipoleStrength.mul(
          float(C.dipoleBoost)
            .mul(pow(align, 1.6))
            .add(float(C.counterPoleBoost).mul(pow(counter, 2.0))),
        ),
      );
      const audioSpikeBoost = float(1.0)
        .add(uBass.mul(0.42))
        .add(uPulse.mul(0.32));
      return vec3(
        clamp(baseSpike.mul(audioSpikeBoost).mul(dipoleFactor), 0.0, 1.5),
        clamp(float(1.0).sub(prox), 0.0, 1.0),
        align,
      );
    },
  );

  // Vertex positionNode with exact finite-difference local normal recomputation
  const positionNodeFn = Fn(() => {
    const n0 = normalize(positionLocal);
    const tVal = effectiveTime();
    const dipDir = normalize(uDipoleDir);

    // Singularity-free right-handed orthonormal frame (cross(t1, t2) = n0)
    const refUp = select(
      abs(n0.y).lessThan(0.99),
      vec3(0.0, 1.0, 0.0),
      vec3(1.0, 0.0, 0.0),
    );
    const t1 = normalize(cross(refUp, n0));
    const t2 = cross(n0, t1);

    const eps = float(C.finiteDiffEps);
    const d1 = normalize(n0.add(t1.mul(eps)));
    const d2 = normalize(n0.add(t2.mul(eps)));

    const p0 = evaluatePointTSL(n0, tVal, dipDir);
    const p1 = evaluatePointTSL(d1, tVal, dipDir);
    const p2 = evaluatePointTSL(d2, tVal, dipDir);

    const computedNormal = normalize(cross(p1.sub(p0), p2.sub(p0)));
    const meta = evaluateMetaTSL(n0, tVal, dipDir);

    vFerroNormal.assign(computedNormal);
    vSpikeHeight.assign(meta.x);
    vValleyFactor.assign(meta.y);
    vDipoleAlign.assign(meta.z);
    vLocalDir.assign(n0);

    return p0;
  });

  return {
    uniforms: {
      uTime,
      uFreezeTime,
      uFrozen,
      uDipoleDir,
      uDipoleVel,
      uDipoleStrength,
      uBass,
      uMid,
      uTreble,
      uPulse,
      uAudioEnergy,
    },
    positionNode: positionNodeFn() as unknown as THREE.Node,
    vFerroNormal,
    vSpikeHeight,
    vValleyFactor,
    vDipoleAlign,
    vLocalDir,
  };
}
