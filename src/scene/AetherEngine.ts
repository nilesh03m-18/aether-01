import * as THREE from "three/webgpu";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { emissive, mrt, output, pass } from "three/tsl";
import type { AetherAudioEngine } from "@/audio/audioEngine";
import { createEmptyAudioFeatures, type AudioFeatures } from "@/audio/fftMath";
import { useAetherStore } from "@/store/useAetherStore";
import { createContainmentRing, type ContainmentRing } from "./containmentRing";
import { createFerroFieldGraph, createFerroGeometry } from "./ferroField";
import {
  createInitialDipoleState,
  stepDipoleSpring,
  type Vec3Tuple,
} from "./ferroFieldMath";
import {
  createFerroMaterial,
  type FerroMaterialController,
} from "./ferroMaterial";
import {
  MATERIAL_MORPH_DURATION_MS,
  MATERIAL_PRESETS,
  cloneMaterialParams,
  easeInOutCubic,
  lerpMaterialParamsInto,
  type MaterialId,
  type MaterialParams,
} from "./materialPresets";
import {
  QualityScaler,
  detectInitialQualityTier,
  resolveQualitySettings,
  type QualityMode,
  type QualityRenderSettings,
} from "./qualityScaler";
import {
  DEFAULT_CAMERA_POS,
  DEFAULT_CAMERA_TARGET,
  computeDipoleTesla,
  sanitizeSculptureSnapshot,
  type SculptureSnapshot,
} from "./sculptureSnapshot";
import {
  createStudioEnvironment,
  type StudioEnvironment,
} from "./studioEnvironment";
import {
  DEFAULT_WALLPAPER_HEIGHT,
  DEFAULT_WALLPAPER_WIDTH,
  resolveWallpaperDimensions,
  type CapturedFrameResult,
} from "./wallpaperExporter";

const TELEMETRY_INTERVAL_MS = 84;

interface BloomNodeHandle {
  strength: { value: number };
  radius: { value: number };
  setResolutionScale?: (scale: number) => unknown;
}

interface BackendShape {
  isWebGPUBackend?: boolean;
  device?: {
    limits?: {
      maxTextureDimension2D?: number;
    };
    lost?: Promise<{
      message?: string;
      reason?: string;
    }>;
  };
  gl?: {
    MAX_TEXTURE_SIZE?: number;
    getParameter?: (pname: number) => unknown;
  };
}

function getDeviceHints(): {
  isCoarsePointer: boolean;
  viewportMinDim: number;
  hardwareConcurrency?: number;
  deviceMemory?: number;
} {
  const isCoarsePointer =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : false;
  const viewportMinDim = Math.min(window.innerWidth || 0, window.innerHeight || 0);
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    isCoarsePointer,
    viewportMinDim,
    hardwareConcurrency:
      typeof nav.hardwareConcurrency === "number"
        ? nav.hardwareConcurrency
        : undefined,
    deviceMemory:
      typeof nav.deviceMemory === "number" ? nav.deviceMemory : undefined,
  };
}

function hasWebGL2Support(): boolean {
  try {
    const testCanvas = document.createElement("canvas");
    return Boolean(testCanvas.getContext("webgl2"));
  } catch {
    return false;
  }
}

/**
 * Self-contained vanilla `three/webgpu` + `three/tsl` controller for
 * AETHER // 01. Mounted strictly inside a `"use client"` component via
 * dynamic import inside `useEffect`.
 */
export class AetherEngine {
  private readonly container: HTMLElement;
  private readonly audioEngine: AetherAudioEngine | null;
  private disposed = false;

  private renderer: THREE.WebGPURenderer | null = null;
  private pipeline: THREE.RenderPipeline | null = null;
  private bloomPass: BloomNodeHandle | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private controls: OrbitControls | null = null;
  private studioEnv: StudioEnvironment | null = null;
  private ring: ContainmentRing | null = null;
  private ferroGeo: THREE.BufferGeometry | null = null;
  private ferroMat: FerroMaterialController | null = null;
  private ferroUniforms: ReturnType<typeof createFerroFieldGraph>["uniforms"] | null =
    null;

  private resizeObserver: ResizeObserver | null = null;
  private unsubscribeStore: (() => void) | null = null;

  // Animation & timing state
  private lastFrameMs = 0;
  private elapsed = 0;
  private frozen = false;
  private freezeTimestamp = 0;

  // Rolling FPS & sharpness-first adaptive quality scaler (5s warmup grace)
  private frameCounter = 0;
  private fpsSampleAccum = 0;
  private smoothedFps = 60;
  private nativeDpr = 1;
  private lastTelemetryMs = 0;
  private qualityScaler: QualityScaler | null = null;
  private activeQualityMode: QualityMode;
  private useBloomPipeline = true;

  // Smooth 450ms material morph state (zero-allocation buffers)
  private currentMatParams: MaterialParams;
  private fromMatParams: MaterialParams;
  private toMatParams: MaterialParams;
  private morphStartMs = 0;
  private isMorphing = false;
  private activeMaterial: MaterialId;

  // Pre-allocated camera reset lerp targets
  private cameraResetActive = false;
  private readonly resetCamGoal = new THREE.Vector3(...DEFAULT_CAMERA_POS);
  private readonly resetTargetGoal = new THREE.Vector3(...DEFAULT_CAMERA_TARGET);
  private applyingSnapshot = false;

  // Pre-allocated magnetic dipole pointer raycasting state (ZERO GC in loop)
  private readonly dipoleState = createInitialDipoleState();
  private readonly liveAudio: AudioFeatures = createEmptyAudioFeatures();
  private readonly frozenAudio: AudioFeatures = createEmptyAudioFeatures();
  private readonly pointerNdc = new THREE.Vector2(0, 0);
  private readonly raycaster = new THREE.Raycaster();
  private readonly dipolePlane = new THREE.Plane();
  private readonly planeNormal = new THREE.Vector3();
  private readonly planeOrigin = new THREE.Vector3(0, 0, 0);
  private readonly rayHit = new THREE.Vector3();
  private readonly targetDipoleDir: Vec3Tuple = [0, 0.85, 0.52];
  private targetDipoleStrength = 0.42;
  private pointerActive = false;
  private lastResetToken = 0;

  constructor(container: HTMLElement, audioEngine: AetherAudioEngine | null = null) {
    this.container = container;
    this.audioEngine = audioEngine;
    const state = useAetherStore.getState();
    this.activeMaterial = state.activeMaterial;
    this.activeQualityMode = state.qualityMode;
    this.frozen = state.frozen;
    this.lastResetToken = state.cameraResetToken;

    const initialPreset = MATERIAL_PRESETS[this.activeMaterial];
    this.currentMatParams = cloneMaterialParams(initialPreset);
    this.fromMatParams = cloneMaterialParams(initialPreset);
    this.toMatParams = cloneMaterialParams(initialPreset);
  }

  public async init(options?: { forceWebGL?: boolean }): Promise<void> {
    if (this.disposed) return;

    const forceWebGL = options?.forceWebGL === true;
    const store = useAetherStore.getState();
    store.setRendererError(null);

    const hasWebGPU =
      !forceWebGL && typeof navigator !== "undefined" && "gpu" in navigator;
    if (!hasWebGPU && !hasWebGL2Support()) {
      store.setRendererError({
        reason: "unsupported",
        title: "Graphics Engine Unavailable",
        message:
          "AETHER // 01 requires WebGPU or WebGL2 with hardware acceleration enabled.",
      });
      return;
    }

    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);

    this.nativeDpr = Math.min(window.devicePixelRatio || 1, 2);
    const hints = getDeviceHints();
    const isSmallMobile = hints.isCoarsePointer && hints.viewportMinDim <= 768;
    const initialTier = detectInitialQualityTier(hints);
    const initialSettings = resolveQualitySettings(
      this.activeQualityMode === "HIGH"
        ? "HIGH"
        : this.activeQualityMode === "ECO"
          ? "ECO"
          : initialTier,
      this.nativeDpr,
      isSmallMobile,
    );

    const renderer = new THREE.WebGPURenderer({
      antialias: true,
      powerPreference: "high-performance",
      forceWebGL,
    });
    renderer.setPixelRatio(initialSettings.dpr);
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.outline = "none";
    renderer.domElement.style.touchAction = "none";

    try {
      await renderer.init();
    } catch (err) {
      renderer.dispose();
      if (!this.disposed) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : "Unable to initialize the WebGPU/WebGL2 graphics backend.";
        useAetherStore.getState().setRendererError({
          reason: "init-failed",
          title: "Renderer Initialization Failed",
          message,
        });
      }
      return;
    }

    // React StrictMode double-mount safety check
    if (this.disposed) {
      renderer.dispose();
      return;
    }

    this.renderer = renderer;
    this.container.appendChild(renderer.domElement);

    // Detect live rendering backend safely
    const backend = renderer.backend as BackendShape | undefined;
    const isWebGPU = backend?.isWebGPUBackend === true;
    useAetherStore.getState().setBackend(isWebGPU ? "webgpu" : "webgl2");

    // Monitor WebGPU device loss cleanly
    if (backend?.device?.lost) {
      void backend.device.lost.then((info) => {
        if (this.disposed) return;
        this.renderer?.setAnimationLoop(null);
        useAetherStore.getState().setRendererError({
          reason: "context-lost",
          title: "WebGPU Device Lost",
          message:
            info?.message ||
            "The GPU device was reset. Reload to restore the sculpture.",
        });
      });
    }

    // Scene & Camera
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#050608");
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 60);
    camera.position.set(...DEFAULT_CAMERA_POS);
    this.camera = camera;

    // Damped OrbitControls keeping the camera safely outside the ferrofluid ring
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 3.6;
    controls.maxDistance = 9.5;
    controls.maxPolarAngle = Math.PI * 0.85;
    controls.minPolarAngle = 0.08;
    controls.target.set(...DEFAULT_CAMERA_TARGET);
    controls.update();
    this.controls = controls;

    // Procedural Studio Softbox PMREM (zero external HDR assets)
    const studioEnv = createStudioEnvironment(renderer);
    this.studioEnv = studioEnv;
    scene.environment = studioEnv.envMap;
    scene.environmentIntensity = 1.18;

    // Precision Dual-Gimbal Containment Ring
    const ring = createContainmentRing();
    this.ring = ring;
    scene.add(ring.group);

    // High-tessellation indexed TSL Ferrofluid Core
    const ferroGeo = createFerroGeometry(72);
    this.ferroGeo = ferroGeo;

    const fieldGraph = createFerroFieldGraph();
    this.ferroUniforms = fieldGraph.uniforms;

    const ferroMat = createFerroMaterial(fieldGraph, this.currentMatParams);
    this.ferroMat = ferroMat;

    const ferroMesh = new THREE.Mesh(ferroGeo, ferroMat.material);
    ferroMesh.name = "AetherFerrofluidCore";
    // Displaced spikes exceed unit sphere bounds — disable frustum culling
    ferroMesh.frustumCulled = false;
    scene.add(ferroMesh);

    // Subtle key/rim physical lights complementing PMREM reflections
    const keyLight = new THREE.DirectionalLight("#f2f6ff", 0.9);
    keyLight.position.set(2.5, 6.0, 4.5);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight("#a8d5ff", 0.45);
    rimLight.position.set(-4.5, 3.0, -5.0);
    scene.add(rimLight);

    // Selective MRT Bloom via THREE.RenderPipeline
    const pipeline = new THREE.RenderPipeline(renderer);
    const scenePass = pass(scene, camera);
    scenePass.setMRT(mrt({ output, emissive }));

    const scenePassColor = scenePass.getTextureNode("output");
    const emissivePass = scenePass.getTextureNode("emissive");
    const bloomPass = bloom(emissivePass, 0.55, 0.35, 0.15);
    this.bloomPass = bloomPass as unknown as BloomNodeHandle;
    pipeline.outputNode = scenePassColor.add(bloomPass);
    this.pipeline = pipeline;

    // Wire store subscriptions & DOM events
    this.bindEvents(renderer.domElement);
    this.subscribeStore();

    // Start the 5-second warmup grace once rendering actually begins
    const now = performance.now();
    this.qualityScaler = new QualityScaler({
      nativeDpr: this.nativeDpr,
      isSmallMobile,
      initialTier,
      mode: this.activeQualityMode,
      startMs: now,
    });
    this.applyQualitySettings(this.qualityScaler.getSettings());

    this.lastFrameMs = now;
    this.lastTelemetryMs = now;

    useAetherStore.getState().setTelemetry({
      dipoleTesla: this.dipoleState.dipoleTesla,
      peakHz: 0,
      fps: 60,
      dpr: Number(renderer.getPixelRatio().toFixed(2)),
    });

    renderer.setAnimationLoop(this.tick);
  }

  private bindEvents(dom: HTMLCanvasElement): void {
    dom.addEventListener("pointermove", this.handlePointerMove);
    dom.addEventListener("pointerdown", this.handlePointerDown);
    dom.addEventListener("pointerleave", this.handlePointerLeave);
    dom.addEventListener("dblclick", this.handleDoubleClick);
    dom.addEventListener("webglcontextlost", this.handleContextLost);

    const resizeObserver = new ResizeObserver(() => {
      this.handleResize();
    });
    resizeObserver.observe(this.container);
    this.resizeObserver = resizeObserver;
  }

  public getSculptureSnapshot(): SculptureSnapshot {
    const storeState = useAetherStore.getState();
    const audioSource = this.frozen ? this.frozenAudio : this.liveAudio;
    const camera = this.camera;
    const controls = this.controls;
    const ring = this.ring;

    return {
      material: this.activeMaterial,
      frozen: this.frozen,
      time: this.frozen ? this.freezeTimestamp : this.elapsed,
      dipoleDir: [
        this.dipoleState.dir[0],
        this.dipoleState.dir[1],
        this.dipoleState.dir[2],
      ],
      dipoleStrength: this.dipoleState.strength,
      dipoleVel: [
        this.dipoleState.vel[0],
        this.dipoleState.vel[1],
        this.dipoleState.vel[2],
      ],
      audio: {
        bass: audioSource.bass,
        mid: audioSource.mid,
        treble: audioSource.treble,
        pulse: audioSource.pulse,
        audioEnergy: audioSource.energy,
        peakHz: audioSource.peakHz,
      },
      ringAngles: ring ? ring.getAngles() : { outer: 0, inner: 0 },
      cameraPose: {
        position: camera
          ? [camera.position.x, camera.position.y, camera.position.z]
          : [DEFAULT_CAMERA_POS[0], DEFAULT_CAMERA_POS[1], DEFAULT_CAMERA_POS[2]],
        target: controls
          ? [controls.target.x, controls.target.y, controls.target.z]
          : [
              DEFAULT_CAMERA_TARGET[0],
              DEFAULT_CAMERA_TARGET[1],
              DEFAULT_CAMERA_TARGET[2],
            ],
      },
      reactivityGain: storeState.reactivityGain,
    };
  }

  public getRingInnerTilt(): { x: number; z: number } {
    return this.ring ? this.ring.getInnerTilt() : { x: 0, z: 0 };
  }

  public applySculptureSnapshot(
    snapshot: SculptureSnapshot,
    options?: { instantMaterial?: boolean },
  ): void {
    const s = sanitizeSculptureSnapshot(snapshot);
    const instantMaterial = options?.instantMaterial ?? false;

    if (instantMaterial) {
      this.activeMaterial = s.material;
      const preset = MATERIAL_PRESETS[s.material];
      this.currentMatParams = cloneMaterialParams(preset);
      this.fromMatParams = cloneMaterialParams(preset);
      this.toMatParams = cloneMaterialParams(preset);
      this.isMorphing = false;
      this.ferroMat?.applyParams(this.currentMatParams);
    } else if (s.material !== this.activeMaterial) {
      this.beginMaterialMorph(s.material);
    }

    this.frozen = s.frozen;
    this.elapsed = s.time;
    this.freezeTimestamp = s.frozen ? s.time : 0;

    this.dipoleState.dir[0] = s.dipoleDir[0];
    this.dipoleState.dir[1] = s.dipoleDir[1];
    this.dipoleState.dir[2] = s.dipoleDir[2];
    this.dipoleState.vel[0] = s.dipoleVel[0];
    this.dipoleState.vel[1] = s.dipoleVel[1];
    this.dipoleState.vel[2] = s.dipoleVel[2];
    this.dipoleState.strength = s.dipoleStrength;
    this.dipoleState.dipoleTesla = computeDipoleTesla(
      s.dipoleStrength,
      s.dipoleVel,
    );

    this.targetDipoleDir[0] = s.dipoleDir[0];
    this.targetDipoleDir[1] = s.dipoleDir[1];
    this.targetDipoleDir[2] = s.dipoleDir[2];
    this.targetDipoleStrength = s.dipoleStrength;
    this.pointerActive = false;

    const audioTarget = s.frozen ? this.frozenAudio : this.liveAudio;
    audioTarget.bass = s.audio.bass;
    audioTarget.mid = s.audio.mid;
    audioTarget.treble = s.audio.treble;
    audioTarget.pulse = s.audio.pulse;
    audioTarget.energy = s.audio.audioEnergy;
    audioTarget.peakHz = s.audio.peakHz;

    if (this.ferroUniforms) {
      this.ferroUniforms.uFrozen.value = s.frozen ? 1.0 : 0.0;
      this.ferroUniforms.uFreezeTime.value = s.time;
      this.ferroUniforms.uTime.value = s.time;
      this.ferroUniforms.uDipoleDir.value.set(
        s.dipoleDir[0],
        s.dipoleDir[1],
        s.dipoleDir[2],
      );
      this.ferroUniforms.uDipoleVel.value.set(
        s.dipoleVel[0],
        s.dipoleVel[1],
        s.dipoleVel[2],
      );
      this.ferroUniforms.uDipoleStrength.value = s.dipoleStrength;
      this.ferroUniforms.uBass.value = s.audio.bass;
      this.ferroUniforms.uMid.value = s.audio.mid;
      this.ferroUniforms.uTreble.value = s.audio.treble;
      this.ferroUniforms.uPulse.value = s.audio.pulse;
      this.ferroUniforms.uAudioEnergy.value = s.audio.audioEnergy;
    }

    this.ring?.setAngles(s.ringAngles, s.frozen);

    this.cameraResetActive = false;
    if (this.camera && this.controls) {
      this.camera.position.set(
        s.cameraPose.position[0],
        s.cameraPose.position[1],
        s.cameraPose.position[2],
      );
      this.controls.target.set(
        s.cameraPose.target[0],
        s.cameraPose.target[1],
        s.cameraPose.target[2],
      );
      this.controls.update();
    }

    this.applyingSnapshot = true;
    try {
      const store = useAetherStore.getState();
      store.setMaterial(s.material);
      store.setFrozen(s.frozen);
      store.setReactivityGain(s.reactivityGain);
      store.setFrozenAudioSnapshot(
        s.frozen
          ? {
              time: s.time,
              bass: s.audio.bass,
              mid: s.audio.mid,
              treble: s.audio.treble,
              pulse: s.audio.pulse,
              energy: s.audio.audioEnergy,
            }
          : null,
      );
      store.setTelemetry({
        dipoleTesla: this.dipoleState.dipoleTesla,
        peakHz: Math.round(s.audio.peakHz),
        fps: Math.max(1, Math.round(this.smoothedFps)),
        dpr: Number(
          (this.renderer ? this.renderer.getPixelRatio() : this.nativeDpr).toFixed(2),
        ),
      });
    } finally {
      this.applyingSnapshot = false;
    }
  }

  public async captureHighResFrame(options?: {
    width?: number;
    height?: number;
  }): Promise<CapturedFrameResult> {
    const renderer = this.renderer;
    const pipeline = this.pipeline;
    const camera = this.camera;
    if (!renderer || !pipeline || !camera || this.disposed) {
      throw new Error("AETHER // 01 renderer is not ready for capture.");
    }

    const backend = renderer.backend as BackendShape | undefined;
    let maxTexSize = 4096;
    const webgpuLimit = backend?.device?.limits?.maxTextureDimension2D;
    if (
      typeof webgpuLimit === "number" &&
      Number.isFinite(webgpuLimit) &&
      webgpuLimit > 0
    ) {
      maxTexSize = webgpuLimit;
    } else if (
      backend?.gl?.getParameter &&
      typeof backend.gl.MAX_TEXTURE_SIZE === "number"
    ) {
      const glLimit = backend.gl.getParameter(backend.gl.MAX_TEXTURE_SIZE);
      if (
        typeof glLimit === "number" &&
        Number.isFinite(glLimit) &&
        glLimit > 0
      ) {
        maxTexSize = glLimit;
      }
    }

    const primaryDims = resolveWallpaperDimensions(
      options?.width ?? DEFAULT_WALLPAPER_WIDTH,
      options?.height ?? DEFAULT_WALLPAPER_HEIGHT,
      maxTexSize,
    );

    const savedW = Math.max(this.container.clientWidth, 1);
    const savedH = Math.max(this.container.clientHeight, 1);
    const savedSettings = this.qualityScaler?.getSettings() ?? null;
    const savedDpr = renderer.getPixelRatio();
    const savedAspect = camera.aspect;
    const scene = this.scene;

    const applyHighBloom = () => {
      this.bloomPass?.setResolutionScale?.(0.5);
      if (this.bloomPass) {
        this.bloomPass.strength.value = 0.55;
        this.bloomPass.radius.value = 0.35;
      }
    };

    const restoreBloom = () => {
      if (!this.bloomPass || !savedSettings) return;
      this.bloomPass.setResolutionScale?.(savedSettings.bloomResolutionScale);
      this.bloomPass.strength.value = savedSettings.bloomStrength;
      this.bloomPass.radius.value = savedSettings.bloomRadius;
    };

    const renderAndBlit = (w: number, h: number): HTMLCanvasElement => {
      applyHighBloom();
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      pipeline.render();

      const out = document.createElement("canvas");
      out.width = w;
      out.height = h;
      const ctx = out.getContext("2d");
      if (!ctx) {
        throw new Error("Could not acquire 2D context for wallpaper capture.");
      }
      // Synchronous blit immediately after render BEFORE any await so the
      // WebGPU swapchain buffer never clears before capture.
      ctx.drawImage(renderer.domElement, 0, 0, w, h);
      return out;
    };

    renderer.setAnimationLoop(null);
    try {
      try {
        const canvas = renderAndBlit(primaryDims.width, primaryDims.height);
        return {
          canvas,
          width: primaryDims.width,
          height: primaryDims.height,
          downgraded: primaryDims.downgraded,
        };
      } catch (err) {
        if (primaryDims.width > 2560 || primaryDims.height > 1440) {
          const fallbackDims = resolveWallpaperDimensions(2560, 1440, maxTexSize);
          const canvas = renderAndBlit(fallbackDims.width, fallbackDims.height);
          return {
            canvas,
            width: fallbackDims.width,
            height: fallbackDims.height,
            downgraded: true,
          };
        }
        throw err;
      }
    } finally {
      if (!this.disposed) {
        restoreBloom();
        renderer.setPixelRatio(savedSettings ? savedSettings.dpr : savedDpr);
        renderer.setSize(savedW, savedH, false);
        camera.aspect = savedAspect;
        camera.updateProjectionMatrix();
        if (this.useBloomPipeline || !scene) {
          pipeline.render();
        } else {
          renderer.render(scene, camera);
        }
        this.lastFrameMs = performance.now();
        renderer.setAnimationLoop(this.tick);
      }
    }
  }

  private subscribeStore(): void {
    this.unsubscribeStore = useAetherStore.subscribe((state) => {
      if (this.applyingSnapshot) return;

      if (state.activeMaterial !== this.activeMaterial) {
        this.beginMaterialMorph(state.activeMaterial);
      }

      if (state.frozen !== this.frozen) {
        this.frozen = state.frozen;
        if (this.frozen) {
          this.freezeTimestamp = this.elapsed;
          this.frozenAudio.bass = this.liveAudio.bass;
          this.frozenAudio.mid = this.liveAudio.mid;
          this.frozenAudio.treble = this.liveAudio.treble;
          this.frozenAudio.pulse = this.liveAudio.pulse;
          this.frozenAudio.energy = this.liveAudio.energy;
          this.frozenAudio.peakHz = this.liveAudio.peakHz;
          this.frozenAudio.rms = this.liveAudio.rms;

          if (this.ferroUniforms) {
            this.ferroUniforms.uFrozen.value = 1.0;
            this.ferroUniforms.uFreezeTime.value = this.freezeTimestamp;
            this.ferroUniforms.uBass.value = this.frozenAudio.bass;
            this.ferroUniforms.uMid.value = this.frozenAudio.mid;
            this.ferroUniforms.uTreble.value = this.frozenAudio.treble;
            this.ferroUniforms.uPulse.value = this.frozenAudio.pulse;
            this.ferroUniforms.uAudioEnergy.value = this.frozenAudio.energy;
          }

          useAetherStore.getState().setFrozenAudioSnapshot({
            time: this.freezeTimestamp,
            bass: this.frozenAudio.bass,
            mid: this.frozenAudio.mid,
            treble: this.frozenAudio.treble,
            pulse: this.frozenAudio.pulse,
            energy: this.frozenAudio.energy,
          });
        } else {
          if (this.ferroUniforms) {
            this.ferroUniforms.uFrozen.value = 0.0;
          }
          useAetherStore.getState().setFrozenAudioSnapshot(null);
        }
      }

      if (state.cameraResetToken !== this.lastResetToken) {
        this.lastResetToken = state.cameraResetToken;
        this.cameraResetActive = true;
      }

      if (state.qualityMode !== this.activeQualityMode) {
        this.activeQualityMode = state.qualityMode;
        if (this.qualityScaler) {
          this.qualityScaler.setMode(state.qualityMode);
          this.applyQualitySettings(this.qualityScaler.getSettings());
        }
      }
    });
  }

  private beginMaterialMorph(nextId: MaterialId): void {
    this.activeMaterial = nextId;
    this.fromMatParams = cloneMaterialParams(this.currentMatParams);
    this.toMatParams = cloneMaterialParams(MATERIAL_PRESETS[nextId]);
    this.morphStartMs = performance.now();
    this.isMorphing = true;
  }

  private updateDipoleTargetFromPointer(clientX: number, clientY: number): void {
    const camera = this.camera;
    const renderer = this.renderer;
    if (!camera || !renderer) return;

    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.pointerNdc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -(((clientY - rect.top) / rect.height) * 2 - 1),
    );

    this.raycaster.setFromCamera(this.pointerNdc, camera);
    this.planeNormal.copy(camera.position).normalize();
    this.dipolePlane.setFromNormalAndCoplanarPoint(
      this.planeNormal,
      this.planeOrigin,
    );

    if (this.raycaster.ray.intersectPlane(this.dipolePlane, this.rayHit)) {
      const dist = this.rayHit.length();
      // Gently bias pull vector slightly toward the viewer for tactile eruption
      const biasX = this.rayHit.x + this.planeNormal.x * 0.85;
      const biasY = this.rayHit.y + this.planeNormal.y * 0.85;
      const biasZ = this.rayHit.z + this.planeNormal.z * 0.85;
      const inv = 1 / Math.max(Math.hypot(biasX, biasY, biasZ), 1e-5);
      this.targetDipoleDir[0] = biasX * inv;
      this.targetDipoleDir[1] = biasY * inv;
      this.targetDipoleDir[2] = biasZ * inv;
      this.targetDipoleStrength = Math.min(1.0, 0.45 + Math.min(dist, 2.5) * 0.24);
      this.pointerActive = true;
    }
  }

  private readonly handlePointerMove = (e: PointerEvent): void => {
    this.updateDipoleTargetFromPointer(e.clientX, e.clientY);
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    // Cancel animated reset as soon as user grabs the orbit controls
    this.cameraResetActive = false;
    this.updateDipoleTargetFromPointer(e.clientX, e.clientY);
  };

  private readonly handlePointerLeave = (): void => {
    this.pointerActive = false;
    this.targetDipoleStrength = 0.42;
  };

  private readonly handleDoubleClick = (): void => {
    this.cameraResetActive = true;
  };

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    if (this.disposed) return;
    this.renderer?.setAnimationLoop(null);
    useAetherStore.getState().setRendererError({
      reason: "context-lost",
      title: "Graphics Context Interrupted",
      message:
        "The browser reclaimed the GPU context. Reload to restore the ferrofluid sculpture.",
    });
  };

  private applyQualitySettings(settings: QualityRenderSettings): void {
    this.useBloomPipeline = settings.useBloomPipeline;

    if (this.bloomPass) {
      this.bloomPass.setResolutionScale?.(settings.bloomResolutionScale);
      this.bloomPass.strength.value = settings.bloomStrength;
      this.bloomPass.radius.value = settings.bloomRadius;
    }

    const renderer = this.renderer;
    if (renderer && Math.abs(renderer.getPixelRatio() - settings.dpr) > 1e-4) {
      renderer.setPixelRatio(settings.dpr);
      const width = Math.max(this.container.clientWidth, 1);
      const height = Math.max(this.container.clientHeight, 1);
      renderer.setSize(width, height, false);
    }

    const store = useAetherStore.getState();
    if (store.qualityTier !== settings.tier) {
      store.setQualityTier(settings.tier);
    }
  }

  private handleResize(): void {
    const renderer = this.renderer;
    const camera = this.camera;
    if (!renderer || !camera || this.disposed) return;

    this.nativeDpr = Math.min(window.devicePixelRatio || 1, 2);
    const hints = getDeviceHints();
    const isSmallMobile = hints.isCoarsePointer && hints.viewportMinDim <= 768;
    if (this.qualityScaler?.setNativeProfile(this.nativeDpr, isSmallMobile)) {
      renderer.setPixelRatio(this.qualityScaler.getSettings().dpr);
    }

    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  private readonly tick = (): void => {
    if (this.disposed) return;
    const pipeline = this.pipeline;
    const controls = this.controls;
    const camera = this.camera;
    const ferroUniforms = this.ferroUniforms;
    const ferroMat = this.ferroMat;
    const ring = this.ring;

    if (!pipeline || !controls || !camera || !ferroUniforms || !ferroMat || !ring) {
      return;
    }

    const nowMs = performance.now();
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    // Accumulate FPS sample
    this.frameCounter += 1;
    this.fpsSampleAccum += rawDt > 0 ? rawDt : dt;
    if (this.fpsSampleAccum >= 0.25) {
      const sampleFps = this.frameCounter / this.fpsSampleAccum;
      this.smoothedFps += (sampleFps - this.smoothedFps) * 0.35;
      this.frameCounter = 0;
      this.fpsSampleAccum = 0;
    }

    // Zero-allocation live audio FFT sampling (always active for telemetry)
    const storeState = useAetherStore.getState();
    this.audioEngine?.sampleInto(dt, storeState.reactivityGain, this.liveAudio);

    // Advance core sculpture clock when unfrozen
    if (!this.frozen) {
      this.elapsed += dt;
      ferroUniforms.uTime.value = this.elapsed;

      // Gentle serene idle dipole orbit when cursor is away
      if (!this.pointerActive) {
        const idleAngle = this.elapsed * 0.32;
        this.targetDipoleDir[0] = Math.sin(idleAngle) * 0.42;
        this.targetDipoleDir[1] = 0.78 + Math.cos(idleAngle * 0.6) * 0.1;
        this.targetDipoleDir[2] = 0.46 + Math.cos(idleAngle) * 0.22;
        this.targetDipoleStrength = 0.42;
      }

      stepDipoleSpring(
        this.dipoleState,
        this.targetDipoleDir,
        this.targetDipoleStrength,
        dt,
      );

      ferroUniforms.uDipoleDir.value.set(
        this.dipoleState.dir[0],
        this.dipoleState.dir[1],
        this.dipoleState.dir[2],
      );
      ferroUniforms.uDipoleVel.value.set(
        this.dipoleState.vel[0],
        this.dipoleState.vel[1],
        this.dipoleState.vel[2],
      );
      ferroUniforms.uDipoleStrength.value = this.dipoleState.strength;
      ferroUniforms.uBass.value = this.liveAudio.bass;
      ferroUniforms.uMid.value = this.liveAudio.mid;
      ferroUniforms.uTreble.value = this.liveAudio.treble;
      ferroUniforms.uPulse.value = this.liveAudio.pulse;
      ferroUniforms.uAudioEnergy.value = this.liveAudio.energy;
    }

    // Bidirectional magnetic drone modulation (works while frozen too)
    const dVx = this.dipoleState.vel[0];
    const dVy = this.dipoleState.vel[1];
    const dVz = this.dipoleState.vel[2];
    const dipoleSpeed = Math.min(1, Math.hypot(dVx, dVy, dVz) / 6.5);
    this.audioEngine?.modulateDrone(
      this.dipoleState.strength,
      dipoleSpeed,
      this.activeMaterial,
      storeState.droneIntensity,
    );

    // Smooth 450ms material morph (works even while sculpture is frozen!)
    if (this.isMorphing) {
      const rawProgress = (nowMs - this.morphStartMs) / MATERIAL_MORPH_DURATION_MS;
      const eased = easeInOutCubic(rawProgress);
      lerpMaterialParamsInto(
        this.currentMatParams,
        this.fromMatParams,
        this.toMatParams,
        eased,
      );
      ferroMat.applyParams(this.currentMatParams);
      if (rawProgress >= 1) {
        this.isMorphing = false;
      }
    }

    // Update dual-gimbal containment ring with subtle audio surge
    const ringBass = this.frozen ? this.frozenAudio.bass : this.liveAudio.bass;
    const ringPulse = this.frozen ? this.frozenAudio.pulse : this.liveAudio.pulse;
    ring.update(dt, this.elapsed, this.frozen, this.dipoleState.strength, ringBass, ringPulse);

    // Smooth animated camera reset on double-click or `R`
    if (this.cameraResetActive) {
      const alpha = 1 - Math.exp(-dt * 7.5);
      camera.position.lerp(this.resetCamGoal, alpha);
      controls.target.lerp(this.resetTargetGoal, alpha);
      if (
        camera.position.distanceTo(this.resetCamGoal) < 0.015 &&
        controls.target.distanceTo(this.resetTargetGoal) < 0.015
      ) {
        camera.position.copy(this.resetCamGoal);
        controls.target.copy(this.resetTargetGoal);
        this.cameraResetActive = false;
      }
    }

    controls.update();

    // Sharpness-first adaptive quality check (strictly gated by 5s warmup grace)
    const dtMs = Math.min(Math.max(rawDt * 1000, 1), 100);
    if (this.qualityScaler?.update(nowMs, dtMs, this.smoothedFps)) {
      this.applyQualitySettings(this.qualityScaler.getSettings());
    }

    // Throttled Zustand telemetry update (~12Hz)
    if (nowMs - this.lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
      this.lastTelemetryMs = nowMs;
      const peakHz = this.frozen ? this.frozenAudio.peakHz : this.liveAudio.peakHz;
      const liveDpr = this.renderer
        ? this.renderer.getPixelRatio()
        : this.nativeDpr;
      useAetherStore.getState().setTelemetry({
        dipoleTesla: this.dipoleState.dipoleTesla,
        peakHz: Math.round(peakHz),
        fps: Math.max(1, Math.round(this.smoothedFps)),
        dpr: Number(liveDpr.toFixed(2)),
      });
    }

    if (this.useBloomPipeline || !this.renderer || !this.scene) {
      pipeline.render();
    } else {
      this.renderer.render(this.scene, camera);
    }
  };

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    this.unsubscribeStore?.();
    this.unsubscribeStore = null;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const renderer = this.renderer;
    if (renderer) {
      renderer.setAnimationLoop(null);
      const dom = renderer.domElement;
      dom.removeEventListener("pointermove", this.handlePointerMove);
      dom.removeEventListener("pointerdown", this.handlePointerDown);
      dom.removeEventListener("pointerleave", this.handlePointerLeave);
      dom.removeEventListener("dblclick", this.handleDoubleClick);
      dom.removeEventListener("webglcontextlost", this.handleContextLost);
      if (dom.parentElement === this.container) {
        this.container.removeChild(dom);
      }
    }

    this.controls?.dispose();
    this.controls = null;

    this.pipeline?.dispose();
    this.pipeline = null;
    this.bloomPass = null;
    this.qualityScaler = null;

    this.ring?.dispose();
    this.ring = null;

    this.ferroGeo?.dispose();
    this.ferroGeo = null;

    this.ferroMat?.dispose();
    this.ferroMat = null;

    this.studioEnv?.dispose();
    this.studioEnv = null;

    if (this.renderer) {
      this.renderer.dispose();
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
    this.ferroUniforms = null;
  }
}
