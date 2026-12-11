import { describe, expect, it } from "vitest";
import { getRoomAt, semiDetachedHouse } from "./definition";

describe("semi-detached house definition", () => {
  it("defines furnished floor areas and individually addressable openings", () => {
    expect(semiDetachedHouse.rooms.filter((room) => room.floor === "ground")).toHaveLength(5);
    expect(semiDetachedHouse.rooms.filter((room) => room.floor === "first")).toHaveLength(5);
    expect(new Set(semiDetachedHouse.openings.map((opening) => opening.id)).size).toBe(
      semiDetachedHouse.openings.length,
    );
    expect(semiDetachedHouse.openings.some((opening) => opening.id === "front-door")).toBe(true);
    expect(
      semiDetachedHouse.openings.filter(
        (opening) => opening.floor === "first" && opening.kind === "door",
      ),
    ).toHaveLength(4);
  });

  it("resolves room context by floor and measured plan coordinates", () => {
    expect(getRoomAt(semiDetachedHouse, "ground", -3.5, -1)?.name).toBe("Living room");
    expect(getRoomAt(semiDetachedHouse, "first", -3.5, -1)?.name).toBe("Bedroom three");
    expect(getRoomAt(semiDetachedHouse, "ground", -3.5, -1)).not.toBe(
      getRoomAt(semiDetachedHouse, "first", -3.5, -1),
    );
    expect(getRoomAt(semiDetachedHouse, "ground", 20, 20)).toBeUndefined();
  });
});
