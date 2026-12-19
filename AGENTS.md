# AETHER // 01 — Engineering & Craft Standards

These rules are non-negotiable across every phase of **AETHER // 01**.

## 1. Engine Architecture
- Use **vanilla `three/webgpu`** (`WebGPURenderer`, `PMREMGenerator`, `RenderPipeline`, `MeshPhysicalNodeMaterial`, `MeshStandardNodeMaterial`) + **`three/tsl`** inside a cleanly encapsulated client controller class: `src/scene/AetherEngine.ts`.
- Mount `AetherEngine` inside a `"use client"` Next.js component (`src/components/AetherExperience.tsx`) via dynamic `import("@/scene/AetherEngine")` inside `useEffect` so `three/webgpu` and `three/tsl` are never evaluated during SSR.
- **Strictly forbidden:** `@react-three/fiber` (v10 beta or otherwise), `@react-three/drei`, legacy `EffectComposer`, and deprecated `THREE.PostProcessing`.
- Always guard async `renderer.init()` against React StrictMode double-mount disposal.

## 2. Import Safety
- **ALWAYS** import `WebGPURenderer`, `PMREMGenerator`, `RenderPipeline`, `Scene`, `PerspectiveCamera`, geometries, and node materials from `"three/webgpu"`, **NEVER** from `"three"` (mixing entrypoints causes runtime `buffers` crashes and dual-module bugs).
- Import TSL helpers (`pass`, `mrt`, `output`, `emissive`, `Fn`, `Loop`, `uniform`, `varyingProperty`, `transformNormalToView`, etc.) from `"three/tsl"`.
- Import selective bloom via `bloom` from `"three/addons/tsl/display/BloomNode.js"`.
- Use `THREE.RenderPipeline` with `pass(scene, camera)` + `mrt({ output, emissive })` + `bloom(emissivePass, ...)` added onto `output` so chrome/mercury stay razor sharp while only emissive markers and Plasma core caustics bloom.

## 3. Zero External Assets
- **ZERO** external `.glb`, `.hdr`, `.exr`, `.png`, or texture URLs.
- Build procedural studio softbox geometry baked through `PMREMGenerator.fromScene(envScene, 0.02)` (imported from `"three/webgpu"`) for sharp metallic reflections (`src/scene/studioEnvironment.ts`).
- Build brushed titanium, engraved degree dial, and floor vignette textures procedurally via offscreen `CanvasTexture`.

## 4. Sharpness, DPR & Zero-GC Loop Rules
- Honor native `Math.min(window.devicePixelRatio || 1, 2)` on mount.
- Enforce a mandatory **5-second (`5000ms`) startup warmup grace period** before any adaptive DPR downgrade may occur.
- **Never** allocate geometries, vectors, matrices, colors, or materials inside the animation loop (`animate()` / `tick()`). Pre-allocate scratch objects and update uniforms in place.
- Dispose every GPU resource (`BufferGeometry`, `Material`, `Texture`, `RenderTarget`, `RenderPipeline`, `OrbitControls`, `WebGPURenderer`) cleanly on unmount.

## 5. Pure-TS Shader Math Parity
- Keep `src/scene/ferroFieldMath.ts` (zero Three.js imports) synchronized with the TSL node graph in `src/scene/ferroField.ts` so unit tests and Phase 3 CPU `.glb` baking produce faithful geometry.

## 6. Design Aesthetic — Liquid Glass Spatial UI
Match `docs/ref/06-webapp-hud-mockup.jpg` strictly:
- **ZERO** red/orange accents anywhere in the UI or 3D calibration markers (containment ring calibration micro-markers use icy platinum-white `#E2F1FF`, `toneMapped: false`). Recessed satin copper induction coil windings inside the inner gimbal ring remain machined hardware detail matching the studio reference pack (`docs/ref/01-hero-obsidian-ferrofluid.jpg` and `docs/ref/02-containment-ring-ortho (2).jpg`).
- **ZERO** bolted full-width header bars.
- **ZERO** flat opaque SaaS cards or backdrop boxes behind HUD telemetry.
- Keep **92%+** of the viewport pure open 3D canvas (`pointer-events-none` HUD root, `pointer-events-auto` strictly on detached floating capsules).
- Every HUD control is a detached floating `rounded-full` Liquid Glass capsule:
  - Translucent smoked-crystal surface: `bg-[#12161D]/40 backdrop-blur-2xl backdrop-saturate-[180%]`
  - Hairline edge: `border border-white/[0.14]` (modulated by material-reactive rim tint)
  - Layered directional specular inset shadow: `shadow-[inset_0_1px_0_0_rgba(255,255,255,0.30),inset_0_-1px_0_0_rgba(255,255,255,0.06),0_12px_40px_rgba(0,0,0,0.50)]`
  - Subtle top-edge curved refractive sheen via `::before` pseudo-element
- Typography: geometric sans-serif (`Inter` + system SF-style stack) paired with `tabular-nums` for live telemetry.
- **Material-reactive rim tint:**
  - `OBSIDIAN`: neutral platinum chrome
  - `BISMUTH`: whisper-faint iridescent teal/violet edge
  - `MERCURY`: crisp mirror silver
  - `PLASMA`: cool optical cyan glow

## 7. Verification Rule
- **Do NOT** use the built-in automated browser tool for WebGPU/shader QA.
- Verify every change through all four automated gates:
  1. `pnpm typecheck`
  2. `pnpm lint`
  3. `pnpm test`
  4. `pnpm build`
- Visual 3D rendering, reflections, bloom, and live FPS are inspected directly in local Chrome.

## 8. Reference Pack
Studio look-dev references live in `docs/ref/` (leave untouched):
- `docs/ref/01-hero-obsidian-ferrofluid.jpg`
- `docs/ref/02-containment-ring-ortho (2).jpg`
- `docs/ref/03-material-bismuth (2).jpg`
- `docs/ref/04-material-mercury.jpg`
- `docs/ref/05-material-plasma-glass.jpg`
- `docs/ref/06-webapp-hud-mockup.jpg`

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
