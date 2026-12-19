import * as THREE from "three/webgpu";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  bakeFerroCoreGeometry,
  exportSculptureGlb,
  formatGlbFilename,
  type GlbExportScope,
} from "@/scene/glbExporter";
import { MATERIAL_ORDER, type MaterialId } from "@/scene/materialPresets";
import type { SculptureSnapshot } from "@/scene/sculptureSnapshot";

interface GlbJsonChunk {
  asset: { version: string };
  extensionsUsed?: string[];
  materials?: Array<{
    name?: string;
    extensions?: Record<string, unknown>;
  }>;
  nodes?: Array<{ name?: string; extensions?: Record<string, unknown> }>;
  meshes?: Array<{ name?: string }>;
}

const GLB_MAGIC_GLTF = 0x46546c67; // "glTF" little-endian
const GLB_CHUNK_JSON = 0x4e4f534a; // "JSON" little-endian

function makeSnapshot(material: MaterialId): SculptureSnapshot {
  return {
    material,
    frozen: true,
    time: 2.35,
    dipoleDir: [0.24, 0.88, 0.41],
    dipoleStrength: 0.72,
    dipoleVel: [0.15, -0.05, 0.1],
    audio: {
      bass: 0.25,
      mid: 0.18,
      treble: 0.12,
      pulse: 0.1,
      audioEnergy: 0.2,
      peakHz: 112,
    },
    ringAngles: {
      outer: 0.04,
      inner: 0.48,
    },
    cameraPose: {
      position: [0, 3.2, 6.2],
      target: [0, 0, 0],
    },
    reactivityGain: 1.0,
  };
}

function parseGlbJsonChunk(buffer: ArrayBuffer): GlbJsonChunk {
  const view = new DataView(buffer);
  const magic = view.getUint32(0, true);
  const version = view.getUint32(4, true);
  const totalLength = view.getUint32(8, true);

  expect(magic).toBe(GLB_MAGIC_GLTF);
  expect(version).toBe(2);
  expect(totalLength).toBe(buffer.byteLength);

  const jsonByteLength = view.getUint32(12, true);
  const jsonChunkType = view.getUint32(16, true);
  expect(jsonChunkType).toBe(GLB_CHUNK_JSON);

  const jsonBytes = new Uint8Array(buffer, 20, jsonByteLength);
  const jsonText = new TextDecoder().decode(jsonBytes).trim();
  return JSON.parse(jsonText) as GlbJsonChunk;
}

class NodeFileReaderShim {
  result: ArrayBuffer | string | null = null;
  onloadend: ((ev: ProgressEvent<FileReader>) => void) | null = null;
  onerror: ((ev: ProgressEvent<FileReader>) => void) | null = null;

  readAsArrayBuffer(blob: Blob): void {
    void blob.arrayBuffer().then(
      (buffer) => {
        this.result = buffer;
        this.onloadend?.({} as ProgressEvent<FileReader>);
      },
      () => {
        this.onerror?.({} as ProgressEvent<FileReader>);
      },
    );
  }

  readAsDataURL(blob: Blob): void {
    void blob.arrayBuffer().then(
      (buffer) => {
        const base64 = Buffer.from(buffer).toString("base64");
        this.result = `data:${blob.type || "application/octet-stream"};base64,${base64}`;
        this.onloadend?.({} as ProgressEvent<FileReader>);
      },
      () => {
        this.onerror?.({} as ProgressEvent<FileReader>);
      },
    );
  }
}

describe("glbExporter", () => {
  const originalFileReader = globalThis.FileReader;

  beforeAll(() => {
    globalThis.FileReader = NodeFileReaderShim as unknown as typeof FileReader;
  });

  afterAll(() => {
    globalThis.FileReader = originalFileReader;
  });

  it("formats deterministic glb filenames", () => {
    const date = new Date(2026, 11, 19, 8, 5, 3);
    expect(formatGlbFilename("bismuth", date)).toBe(
      "aether-01-bismuth-20261219-080503.glb",
    );
  });

  it("welds shared vertices and produces finite unit-length normals", () => {
    const detail = 16;
    const raw = new THREE.IcosahedronGeometry(1.0, detail);
    const rawVertexCount = (raw.getAttribute("position") as THREE.BufferAttribute).count;
    raw.dispose();

    const baked = bakeFerroCoreGeometry(makeSnapshot("obsidian"), detail);
    try {
      const pos = baked.getAttribute("position") as THREE.BufferAttribute;
      const norm = baked.getAttribute("normal") as THREE.BufferAttribute;

      expect(pos.count).toBeLessThan(rawVertexCount);
      expect(pos.count).toBeGreaterThan(0);
      expect(baked.index).not.toBeNull();

      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        expect(Number.isFinite(px)).toBe(true);
        expect(Number.isFinite(py)).toBe(true);
        expect(Number.isFinite(pz)).toBe(true);

        const nx = norm.getX(i);
        const ny = norm.getY(i);
        const nz = norm.getZ(i);
        expect(Number.isFinite(nx)).toBe(true);
        expect(Number.isFinite(ny)).toBe(true);
        expect(Number.isFinite(nz)).toBe(true);

        const nLen = Math.hypot(nx, ny, nz);
        expect(nLen).toBeCloseTo(1, 4);
      }
    } finally {
      baked.dispose();
    }
  });

  it("exports valid binary glTF 2.0 files for all materials and scopes", async () => {
    const scopes: GlbExportScope[] = ["core", "core-ring"];
    const fixedDate = new Date(2026, 11, 19, 14, 30, 45);

    for (const material of MATERIAL_ORDER) {
      for (const scope of scopes) {
        const result = await exportSculptureGlb(makeSnapshot(material), {
          scope,
          detail: 16,
          timestamp: fixedDate,
        });

        expect(result.filename).toBe(
          `aether-01-${material}-20261219-143045.glb`,
        );
        expect(result.byteLength).toBe(result.buffer.byteLength);
        expect(result.byteLength).toBeGreaterThan(20);
        expect(result.triangleCount).toBeGreaterThan(0);
        expect(result.vertexCount).toBeGreaterThan(0);

        const json = parseGlbJsonChunk(result.buffer);
        expect(json.asset.version).toBe("2.0");

        const extensionsUsed = json.extensionsUsed ?? [];
        expect(extensionsUsed).not.toContain("EXT_mesh_gpu_instancing");

        if (material === "obsidian") {
          expect(extensionsUsed).toContain("KHR_materials_clearcoat");
        }
        if (material === "bismuth") {
          expect(extensionsUsed).toContain("KHR_materials_iridescence");
        }
        if (material === "plasma") {
          expect(extensionsUsed).toContain("KHR_materials_transmission");
          expect(extensionsUsed).toContain("KHR_materials_ior");
        }

        if (scope === "core-ring") {
          const nodeNames = (json.nodes ?? []).map((n) => n.name ?? "");
          expect(nodeNames).toContain("AetherContainmentRing");
          expect(nodeNames).toContain("InnerGimbalSpin");
          expect(nodeNames).toContain("OuterBolt_0");
          expect(nodeNames).toContain("InnerFastener_0");
          for (const node of json.nodes ?? []) {
            expect(node.extensions?.EXT_mesh_gpu_instancing).toBeUndefined();
          }
        }
      }
    }
  });
});
