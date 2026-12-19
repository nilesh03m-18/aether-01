import * as THREE from "three/webgpu";
import {
  abs,
  clamp,
  color,
  cos,
  dot,
  float,
  mix,
  normalView,
  normalize,
  positionViewDirection,
  pow,
  select,
  sin,
  smoothstep,
  transformNormalToView,
  uniform,
  vec3,
} from "three/tsl";
import type { FerroFieldGraph } from "./ferroField";
import type { MaterialParams } from "./materialPresets";

export interface FerroMaterialController {
  material: THREE.MeshPhysicalNodeMaterial;
  applyParams: (params: MaterialParams) => void;
  dispose: () => void;
}

/**
 * Single morphable `MeshPhysicalNodeMaterial` driven by TSL uniforms so
 * switching Obsidian ↔ Bismuth ↔ Mercury ↔ Plasma interpolates smoothly over
 * 450ms with zero shader recompile hitches and zero per-frame allocations.
 */
export function createFerroMaterial(
  field: FerroFieldGraph,
  initialParams: MaterialParams,
): FerroMaterialController {
  const { uTime, uFreezeTime, uFrozen, uTreble, uPulse, uAudioEnergy } =
    field.uniforms;
  const effTime = select(uFrozen.greaterThan(0.5), uFreezeTime, uTime);

  const uBaseColor = uniform(
    new THREE.Color().setRGB(
      initialParams.color[0],
      initialParams.color[1],
      initialParams.color[2],
      THREE.SRGBColorSpace,
    ),
  );
  const uMetalness = uniform(initialParams.metalness);
  const uRoughness = uniform(initialParams.roughness);
  const uClearcoat = uniform(initialParams.clearcoat);
  const uClearcoatRoughness = uniform(initialParams.clearcoatRoughness);
  const uIridescence = uniform(initialParams.iridescence);
  const uIridescenceIOR = uniform(initialParams.iridescenceIOR);
  const uIridescenceMin = uniform(initialParams.iridescenceThicknessMin);
  const uIridescenceMax = uniform(initialParams.iridescenceThicknessMax);
  const uTransmission = uniform(initialParams.transmission);
  const uThickness = uniform(initialParams.thickness);
  const uIor = uniform(initialParams.ior);
  const uDispersion = uniform(initialParams.dispersion);

  const uBismuthWeight = uniform(initialParams.bismuthWeight);
  const uCapillaryWeight = uniform(initialParams.capillaryWeight);
  const uPlasmaWeight = uniform(initialParams.plasmaWeight);

  // View-angle Fresnel term for optical films & Plasma internal glow
  const ndv = clamp(abs(dot(normalize(normalView), normalize(positionViewDirection))), 0.0, 1.0);
  const fresnel = pow(float(1.0).sub(ndv), 2.4);

  // -------------------------------------------------------------------------
  // 1. FINITE-DIFFERENCE NORMAL + MERCURY CAPILLARY RIPPLE MICRO-DETAIL
  // -------------------------------------------------------------------------
  const localDir = normalize(field.vLocalDir);
  const baseNormal = normalize(field.vFerroNormal);
  const rippleT = effTime.mul(2.15);
  const rx = sin(localDir.y.mul(34.0).add(rippleT)).mul(
    cos(localDir.z.mul(29.0).sub(rippleT.mul(0.8))),
  );
  const ry = sin(localDir.z.mul(32.0).sub(rippleT.mul(0.9))).mul(
    cos(localDir.x.mul(31.0).add(rippleT)),
  );
  const rz = sin(localDir.x.mul(35.0).add(rippleT.mul(0.75))).mul(
    cos(localDir.y.mul(28.0).sub(rippleT.mul(1.1))),
  );
  const capillaryAmp = uCapillaryWeight
    .mul(0.032)
    .add(uTreble.mul(float(0.022).add(uCapillaryWeight.mul(0.028))));
  const capillaryPerturb = vec3(rx, ry, rz).mul(capillaryAmp);
  const localNormalShaded = normalize(baseNormal.add(capillaryPerturb));
  const viewNormalNode = transformNormalToView(localNormalShaded);

  // -------------------------------------------------------------------------
  // 2. BISMUTH THIN-FILM IRIDESCENCE (180nm – 580nm, GOLD → VIOLET → TEAL)
  // -------------------------------------------------------------------------
  const filmWave = sin(
    field.vSpikeHeight
      .mul(5.2)
      .add(fresnel.mul(4.1))
      .add(effTime.mul(0.28)),
  )
    .mul(0.5)
    .add(0.5);
  const iridThicknessNode = mix(uIridescenceMin, uIridescenceMax, filmWave);

  // Subtle metallic spectral reflection tint for Bismuth matching ref 03
  const bismuthGold = color("#d6b26f");
  const bismuthViolet = color("#8f78d8");
  const bismuthTeal = color("#48c9c2");
  const bismuthBand1 = mix(
    bismuthGold,
    bismuthViolet,
    smoothstep(0.18, 0.56, field.vSpikeHeight.mul(0.75).add(fresnel.mul(0.45))),
  );
  const bismuthTint = mix(
    bismuthBand1,
    bismuthTeal,
    smoothstep(0.48, 0.92, field.vSpikeHeight.mul(0.95).add(fresnel.mul(0.25))),
  );
  const finalColorNode = mix(
    uBaseColor,
    bismuthTint.mul(0.95),
    uBismuthWeight.mul(0.62),
  );

  // -------------------------------------------------------------------------
  // 3. PLASMA GLASS INTERNAL CAUSTIC FILAMENTS (SELECTIVE MRT BLOOM)
  // -------------------------------------------------------------------------
  const valleyBand = smoothstep(0.32, 0.88, field.vValleyFactor);
  const filamentPattern = pow(
    clamp(
      sin(
        field.vValleyFactor
          .mul(18.0)
          .add(localDir.x.mul(9.0))
          .sub(effTime.mul(0.9)),
      )
        .mul(0.5)
        .add(0.5),
      0.0,
      1.0,
    ),
    6.0,
  );
  const causticPulse = float(0.82).add(
    sin(effTime.mul(1.7).add(localDir.y.mul(4.0))).mul(0.18),
  );
  const plasmaCyan = color("#38d9ff");
  const plasmaAmber = color("#ffb86c");
  const causticMix = smoothstep(
    0.25,
    0.85,
    sin(localDir.x.mul(3.8).sub(localDir.z.mul(3.2)).add(effTime.mul(0.55)))
      .mul(0.5)
      .add(0.5),
  );
  const causticHue = mix(plasmaCyan, plasmaAmber, causticMix.mul(0.46));

  // Crisp luminous filaments concentrated in spike roots & Fresnel grazing edges
  const audioCausticBoost = float(1.0)
    .add(uAudioEnergy.mul(0.45))
    .add(uPulse.mul(0.25));
  const plasmaCore = valleyBand
    .mul(filamentPattern.mul(1.65).add(0.22))
    .add(fresnel.mul(0.42))
    .mul(causticPulse)
    .mul(audioCausticBoost);
  const plasmaEmissiveNode = causticHue.mul(plasmaCore).mul(uPlasmaWeight.mul(1.55));

  const material = new THREE.MeshPhysicalNodeMaterial({
    color: 0xffffff,
    metalness: 1.0,
    roughness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    iridescence: 1.0,
    iridescenceIOR: 1.65,
    transmission: 0.0,
    thickness: 1.0,
    ior: 1.5,
    dispersion: 0.0,
  });

  material.positionNode = field.positionNode;
  material.normalNode = viewNormalNode;
  material.colorNode = finalColorNode;
  material.metalnessNode = uMetalness;
  material.roughnessNode = uRoughness;
  material.clearcoatNode = uClearcoat;
  material.clearcoatRoughnessNode = uClearcoatRoughness;
  material.iridescenceNode = uIridescence;
  material.iridescenceIORNode = uIridescenceIOR;
  material.iridescenceThicknessNode = iridThicknessNode;
  material.transmissionNode = uTransmission;
  material.thicknessNode = uThickness;
  material.iorNode = uIor;
  material.dispersionNode = uDispersion;
  material.emissiveNode = plasmaEmissiveNode;

  return {
    material,
    applyParams: (params: MaterialParams) => {
      uBaseColor.value.setRGB(
        params.color[0],
        params.color[1],
        params.color[2],
        THREE.SRGBColorSpace,
      );
      uMetalness.value = params.metalness;
      uRoughness.value = params.roughness;
      uClearcoat.value = params.clearcoat;
      uClearcoatRoughness.value = params.clearcoatRoughness;
      uIridescence.value = params.iridescence;
      uIridescenceIOR.value = params.iridescenceIOR;
      uIridescenceMin.value = params.iridescenceThicknessMin;
      uIridescenceMax.value = params.iridescenceThicknessMax;
      uTransmission.value = params.transmission;
      uThickness.value = params.thickness;
      uIor.value = params.ior;
      uDispersion.value = params.dispersion;
      uBismuthWeight.value = params.bismuthWeight;
      uCapillaryWeight.value = params.capillaryWeight;
      uPlasmaWeight.value = params.plasmaWeight;
    },
    dispose: () => {
      material.dispose();
    },
  };
}
