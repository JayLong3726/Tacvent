import { describe, expect, it } from "vitest";
import { resolvePlanarMovement, updateStairHeight } from "./navigation";

describe("first-person plan movement", () => {
  it("blocks exterior doorways until the corresponding door is open", () => {
    const inside = { x: 0, z: 4.2 };
    const outside = { x: 0, z: 4.8 };

    expect(resolvePlanarMovement(inside, outside, "ground", new Set())).toEqual(inside);
    expect(resolvePlanarMovement(inside, outside, "ground", new Set(["front-door"]))).toEqual(outside);
  });

  it("requires the hall-to-living-room door to be open", () => {
    const hall = { x: -3.1, z: 0.5 };
    const living = { x: -3.1, z: 0.1 };

    expect(resolvePlanarMovement(hall, living, "ground", new Set())).toEqual(hall);
    expect(resolvePlanarMovement(hall, living, "ground", new Set(["hall-living"]))).toEqual(living);
  });

  it("uses the bedroom opening on the first floor instead of allowing passage through its wall", () => {
    const landing = { x: -1.1, z: 3.2 };
    const bedroom = { x: -1.4, z: 3.2 };

    expect(resolvePlanarMovement(landing, bedroom, "first", new Set())).toEqual(landing);
    expect(
      resolvePlanarMovement(landing, bedroom, "first", new Set(["master-bedroom-door"])),
    ).toEqual(bedroom);
  });

  it("keeps the side walls solid and preserves the defined kitchen passage", () => {
    expect(
      resolvePlanarMovement({ x: 5.9, z: 0 }, { x: 6.1, z: 0 }, "ground", new Set()).x,
    ).toBe(5.9);
    expect(
      resolvePlanarMovement({ x: 1.2, z: 0 }, { x: 1.2, z: 0.2 }, "ground", new Set()).z,
    ).toBe(0.2);
    expect(
      resolvePlanarMovement({ x: 3, z: 0 }, { x: 3, z: 0.2 }, "ground", new Set()).z,
    ).toBe(0);
    expect(
      resolvePlanarMovement({ x: 0.4, z: 0 }, { x: 0.4, z: 0.2 }, "ground", new Set()).z,
    ).toBe(0);
  });

  it("raises the player through the stair flight and keeps the landing level off the stairs", () => {
    const topStep = updateStairHeight(0.25, -1.5, false);
    expect(topStep.onFirstFloor).toBe(true);
    expect(topStep.y).toBeCloseTo(4.68);

    const landing = updateStairHeight(-0.8, 1.0, topStep.onFirstFloor);
    expect(landing.onFirstFloor).toBe(true);
    expect(landing.y).toBeCloseTo(topStep.y);

    const ground = updateStairHeight(0.25, 2.25, true);
    expect(ground.onFirstFloor).toBe(false);
    expect(ground.y).toBeCloseTo(1.68);
  });

  it("does not mistake the ground-floor room behind the stairs for an upper landing", () => {
    expect(updateStairHeight(-3.2, -2.0, false)).toEqual({ y: 1.68, onFirstFloor: false });
  });
});
