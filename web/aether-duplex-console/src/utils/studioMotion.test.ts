import { describe, expect, it, vi } from "vitest";
import {
  FpsTelemetryAccumulator,
  clampFrameDelta,
  disposeThreeSceneResources,
  expDampAlpha,
  isEditableEventTarget,
  matchStudioShortcut,
  prefersReducedMotion,
} from "./studioMotion";

describe("Aether Duplex Wave 9 Smoothness, rAF Lifecycle, Disposal & VIP Shortcuts", () => {
  it("clamps dt <= 0.05s and resets cleanly after pause/tab switch", () => {
    expect(clampFrameDelta(1000, 0)).toBe(0);
    expect(clampFrameDelta(1016.67, 1000)).toBeCloseTo(0.01667, 4);
    expect(clampFrameDelta(5000, 1000)).toBe(0.05);
  });

  it("matches exponential damping identically between 60Hz and 120Hz", () => {
    const a60 = expDampAlpha(5.2, 1 / 60);
    const a120 = expDampAlpha(5.2, 1 / 120);
    expect((1 - a120) ** 2).toBeCloseTo(1 - a60, 6);
  });

  it("throttles FPS telemetry updates to 500ms windows", () => {
    const tracker = new FpsTelemetryAccumulator(500);
    expect(tracker.recordFrame(1000)).toBeNull();
    for (let i = 1; i < 30; i += 1) {
      expect(tracker.recordFrame(1000 + i * 16)).toBeNull();
    }
    const sample = tracker.recordFrame(1500);
    expect(sample).not.toBeNull();
    expect(sample!.fps).toBe(60);
    expect(sample!.label).toContain("FPS");
  });

  it("disposes every unique geometry, material, and texture via scene.traverse", () => {
    const geo = { dispose: vi.fn() };
    const tex = { isTexture: true, dispose: vi.fn() };
    const mat = { map: tex, dispose: vi.fn() };
    const mockScene = {
      traverse(cb: (o: unknown) => void) {
        cb({ geometry: geo, material: mat });
        cb({ geometry: geo, material: [mat] });
      },
    };
    expect(disposeThreeSceneResources(mockScene)).toEqual({ geometries: 1, materials: 1, textures: 1 });
    expect(geo.dispose).toHaveBeenCalledTimes(1);
    expect(mat.dispose).toHaveBeenCalledTimes(1);
    expect(tex.dispose).toHaveBeenCalledTimes(1);
  });

  it("maps studio shortcuts and guards against editable inputs", () => {
    expect(matchStudioShortcut({ key: "1" }, 5)).toEqual({ type: "tab", index: 0 });
    expect(matchStudioShortcut({ key: "4" }, 5)).toEqual({ type: "tab", index: 3 });
    expect(matchStudioShortcut({ key: "5" }, 5)).toEqual({ type: "tab", index: 4 });
    expect(matchStudioShortcut({ key: " ", code: "Space" }, 5)).toEqual({ type: "togglePlay" });
    expect(matchStudioShortcut({ key: "r" }, 5)).toEqual({ type: "resetCamera" });
    expect(matchStudioShortcut({ key: "l" }, 5)).toEqual({ type: "toggleLocale" });
    expect(matchStudioShortcut({ key: "?" }, 5)).toEqual({ type: "toggleShortcuts" });
    expect(matchStudioShortcut({ key: "Escape" }, 5)).toEqual({ type: "closeShortcuts" });

    const input = { tagName: "INPUT" } as unknown as EventTarget;
    expect(isEditableEventTarget(input)).toBe(true);
    expect(matchStudioShortcut({ key: " ", target: input }, 5)).toBeNull();
    expect(prefersReducedMotion()).toBe(false);
  });
});
