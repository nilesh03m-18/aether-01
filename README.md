# AETHER // 01

**Liquid-Metal Ferrofluid & Sound Sculptor** powered by Next.js 16, vanilla Three.js `WebGPURenderer` + `three/tsl`, real-time Web Audio FFT reactivity, CPU `.GLB` mesh baking, and a 4K studio wallpaper compositor.

[![CI](https://github.com/nilesh03m-18/aether-01/actions/workflows/ci.yml/badge.svg)](https://github.com/nilesh03m-18/aether-01/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-e2e8f0.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live_Demo-aether--01.vercel.app-7dd3fc.svg)](https://aether-01.vercel.app)

---

<table>
  <tr>
    <td width="50%">
      <img src="docs/ref/01-hero-obsidian-ferrofluid.jpg" alt="AETHER 01 Obsidian Ferrofluid hero render" />
    </td>
    <td width="50%">
      <img src="docs/ref/06-webapp-hud-mockup.jpg" alt="AETHER 01 Liquid Glass spatial HUD" />
    </td>
  </tr>
</table>

---

## What Makes AETHER // 01 Beyond Realism

- **WebGPU + TSL Ferrofluid Core:** High-tessellation indexed `IcosahedronGeometry(1.0, 72)` driven by multi-octave periodic ridge noise in Three Shading Language (`three/tsl`), producing sharp concave Rosensweig spike crests with **zero external `.glb` / `.hdr` / texture URLs**.
- **Finite-Difference TSL Normals:** Evaluates orthogonal tangent/bitangent neighbor displacements directly on the GPU so liquid-chrome studio reflections slice cleanly across every erupting spike.
- **4 Morphable Impossible Materials (`1–4`):** Smooth ~450ms physical uniform morphing between **Obsidian** (clearcoated black chrome), **Bismuth** (thin-film iridescent teal/violet), **Mercury** (mirror silver with capillary ripples), and **Plasma Glass** (transmissive optical cyan with MRT-blooming caustics).
- **Zero-Allocation Audio Reactivity:** Real-time 3-band logarithmic FFT (`bass`, `mid`, `treble`), spectral-flux transient pulse detector, parabolic peak-Hz tracker, feedback-safe live microphone input, streaming audio file player with global drag-and-drop, and a built-in bidirectional **Magnetic Drone Synthesizer** whose filter cutoff bends with cursor dipole velocity.
- **Watertight `.GLB` Baker & 4K Wallpaper Compositor:** Deterministic `SculptureSnapshot` baking via `mergeVertices` + shared pure-TS `ferroFieldMath.ts` for Blender / Windows 3D Viewer / macOS Quick Look parity (`Core` or `Core + Ring`), alongside on-demand `3840×2160` PNG wallpaper rendering (`Clean 4K` or frosted platinum `Spec Card`).
- **Compact URL Presets & Dynamic `next/og` Cards:** Fixed 50-byte little-endian binary preset codec encoded as `?s=v1_...` (~70 chars) with automatic checksum verification, curated Gallery Presets, and personalized `1200×630` OpenGraph cards generated per shared link via `/api/og`.
- **Detached Liquid Glass Spatial UI:** Smoked-crystal floating capsules (`92%+` open 3D canvas), material-reactive rim tinting, zero red/orange accents, zero bolted headers, and zero opaque cards.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Input["Interactive & Audio Inputs"]
    Ptr["Pointer / Touch Dipole"]
    Mic["Live Mic (FFT Only)"]
    File["Local Audio / Drop"]
    Drone["Magnetic Drone Synth"]
  end

  subgraph Core["Zero-Backend Client Engine"]
    Audio["AetherAudioEngine (Zero-Alloc FFT)"]
    Store["Zustand Store"]
    Scaler["QualityScaler (5s Warmup Grace)"]
    Engine["AetherEngine (three/webgpu)"]
    TSL["TSL FerroField + Finite-Diff Normals"]
    Pipe["RenderPipeline (MRT Selective Bloom)"]
  end

  subgraph Output["Outputs & Sharing"]
    Screen["Live Canvas (WebGPU / WebGL2)"]
    GLB["CPU GLTFExporter (.glb)"]
    PNG["4K Studio Wallpaper (.png)"]
    OG["URL Codec (?s=v1_) + next/og"]
  end

  Mic --> Audio
  File --> Audio
  Drone --> Audio
  Ptr --> Engine
  Audio -->|"uBass / uMid / uTreble / uPulse"| TSL
  Store --> Engine
  Scaler -->|"HIGH / BALANCED / ECO"| Engine
  Engine --> TSL
  TSL --> Pipe
  Pipe --> Screen
  Engine -->|"ECO bypass"| Screen
  Engine -->|"SculptureSnapshot"| GLB
  Engine -->|"3840×2160 sync blit"| PNG
  Engine -->|"50-byte Base64URL"| OG
```

---

## Engineering Deep-Dive

| Decision | Why It Matters |
| --- | --- |
| **Vanilla `three/webgpu` + `RenderPipeline` MRT Bloom** | Avoids R3F beta/dual-module pitfalls and legacy `EffectComposer`. Selective MRT bloom on `emissive` keeps chrome/mercury razor-sharp while only calibration markers and Plasma caustics glow. |
| **Finite-Difference TSL Normals** | Standard vertex normals lag behind sharp procedural displacement. Evaluating tiny orthogonal neighbor samples inside TSL produces razor-edge metallic specular splits on every spike. |
| **Shared `ferroFieldMath.ts` + `mergeVertices`** | Keeps the pure-TS CPU `.glb` baker mathematically synchronized with the GPU shader while welding vertices before displacement—shrinking `.glb` payloads by ~6× and eliminating flat faceting. |
| **Feedback-Safe Mic Routing** | Routes `MediaStreamAudioSourceNode` strictly to `GainNode -> AnalyserNode` and never to `audioContext.destination`. Stops all media tracks cleanly on toggle-off so the browser mic indicator clears immediately. |
| **Sharpness-First Adaptive Quality Scaling** | Ignores FPS dips during the first 5,000ms WebGPU/TSL shader compilation warmup. On sustained lag, `BALANCED` cuts bloom target area 4× while keeping full native DPR; only sustained `< 24 FPS` drops to `ECO` (DPR cap + direct render). |
| **Same-Tick 4K Swapchain Blit** | Renders at `3840×2160` on demand without permanently enabling `preserveDrawingBuffer: true`, blitting `renderer.domElement` synchronously before any `await` and restoring live viewport state in `finally`. |

---

## Controls & Shortcuts

| Action | Control / Shortcut |
| --- | --- |
| Pull Magnetic Dipole | `Move` pointer / touch over canvas |
| Orbit Camera | `Drag` |
| Zoom Camera | `Scroll` |
| Morph Material | `1` Obsidian · `2` Bismuth · `3` Mercury · `4` Plasma |
| Freeze / Unfreeze Sculpture | `Space` |
| Toggle Magnetic Drone Synth | `D` |
| Mute / Unmute Speakers | `M` |
| Sculpt with Audio File | Drag & drop `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a` anywhere |
| Open Export & Quality Sheet | `E` |
| Copy Shareable Preset Link | `S` |
| Reset Camera Framing | `R` or `Double-Click` |
| Controls Overlay | `?` (press `Esc` to close sheets) |
| Force WebGL2 Fallback QA | Append `?renderer=webgl` to URL |

---

## Local Quickstart

Requirements: **Node.js 24+** (LTS) and **pnpm 12+**.

```bash
git clone https://github.com/nilesh03m-18/aether-01.git
cd aether-01
cp .env.example .env.local
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://localhost:3000` in a WebGPU-capable browser (Chrome / Edge / Arc). Add `?renderer=webgl` to test the WebGL2 fallback path.

### Verification Gates

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

---

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fnilesh03m-18%2Faether-01&env=NEXT_PUBLIC_SITE_URL)

Set `NEXT_PUBLIC_SITE_URL` to your deployed origin so `metadataBase`, `robots.txt`, `sitemap.xml`, and dynamic `/api/og?s=v1_...` cards resolve cleanly. Security headers in `next.config.ts` explicitly permit `microphone=(self)` for live mic reactivity.

---

## License

Released under the [MIT License](./LICENSE).
