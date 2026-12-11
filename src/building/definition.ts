export type FloorId = "ground" | "first";

export interface RoomDefinition {
  id: string;
  name: string;
  floor: FloorId;
  center: [number, number];
  size: [number, number];
  finish: string;
}

export interface OpeningDefinition {
  id: string;
  label: string;
  kind: "door" | "window";
  floor: FloorId;
  position: [number, number, number];
  width: number;
  height: number;
  wall: "front" | "rear" | "left" | "right" | "internal";
  orientation?: "x" | "z";
}

export interface BuildingDefinition {
  id: string;
  name: string;
  width: number;
  depth: number;
  storeyHeight: number;
  rooms: RoomDefinition[];
  openings: OpeningDefinition[];
}

export const semiDetachedHouse: BuildingDefinition = {
  id: "uk-semi-01",
  name: "Three-bedroom semi-detached",
  width: 12,
  depth: 9,
  storeyHeight: 2.85,
  rooms: [
    { id: "hall", name: "Entrance hall", floor: "ground", center: [-3.8, 2.7], size: [3.8, 5.4], finish: "hall" },
    { id: "living", name: "Living room", floor: "ground", center: [-3.6, -1.35], size: [4.6, 3.3], finish: "living" },
    { id: "dining", name: "Dining room", floor: "ground", center: [2.4, -1.25], size: [5.1, 3.5], finish: "dining" },
    { id: "kitchen", name: "Kitchen", floor: "ground", center: [2.6, 2.15], size: [4.8, 3.1], finish: "kitchen" },
    { id: "cupboard", name: "Understairs cupboard", floor: "ground", center: [-0.5, 2.7], size: [1.4, 1.4], finish: "hall" },
    { id: "landing", name: "First-floor landing", floor: "first", center: [0, 0.1], size: [2.5, 8.1], finish: "landing" },
    { id: "master", name: "Master bedroom", floor: "first", center: [-3.15, 2.25], size: [5.3, 3.2], finish: "bedroom" },
    { id: "bedroom-two", name: "Bedroom two", floor: "first", center: [3.05, 2.25], size: [5.3, 3.2], finish: "bedroom" },
    { id: "bedroom-three", name: "Bedroom three", floor: "first", center: [-3.15, -2.05], size: [5.3, 3], finish: "bedroom" },
    { id: "bathroom", name: "Bathroom", floor: "first", center: [3.05, -2.05], size: [5.3, 3], finish: "bathroom" },
  ],
  openings: [
    { id: "front-door", label: "Front entrance door", kind: "door", floor: "ground", position: [0, 0, 4.52], width: 1.05, height: 2.12, wall: "front" },
    { id: "rear-door", label: "Rear kitchen door", kind: "door", floor: "ground", position: [3.7, 0, -4.52], width: 0.95, height: 2.05, wall: "rear" },
    { id: "hall-living", label: "Hall to living room", kind: "door", floor: "ground", position: [-3.1, 0, 0.25], width: 0.88, height: 2.04, wall: "internal" },
    { id: "hall-cupboard", label: "Understairs cupboard door", kind: "door", floor: "ground", position: [-0.55, 0, 2.08], width: 0.72, height: 1.9, wall: "internal" },
    { id: "master-bedroom-door", label: "Master bedroom door", kind: "door", floor: "first", position: [-1.25, 0, 3.2], width: 0.82, height: 2.04, wall: "internal", orientation: "x" },
    { id: "bedroom-two-door", label: "Bedroom two door", kind: "door", floor: "first", position: [1.25, 0, 3.2], width: 0.82, height: 2.04, wall: "internal", orientation: "x" },
    { id: "bedroom-three-door", label: "Bedroom three door", kind: "door", floor: "first", position: [-1.25, 0, -2.8], width: 0.82, height: 2.04, wall: "internal", orientation: "x" },
    { id: "bathroom-door", label: "Bathroom door", kind: "door", floor: "first", position: [1.25, 0, -2.8], width: 0.82, height: 2.04, wall: "internal", orientation: "x" },
    { id: "front-living-window", label: "Living room window", kind: "window", floor: "ground", position: [-3.55, 0.83, 4.52], width: 2.15, height: 1.25, wall: "front" },
    { id: "front-dining-window", label: "Dining room window", kind: "window", floor: "ground", position: [3.45, 0.83, 4.52], width: 1.9, height: 1.25, wall: "front" },
    { id: "rear-kitchen-window", label: "Kitchen window", kind: "window", floor: "ground", position: [1.8, 0.9, -4.52], width: 1.55, height: 1.15, wall: "rear" },
    { id: "master-window", label: "Master bedroom window", kind: "window", floor: "first", position: [-3.5, 3.83, 4.52], width: 2.15, height: 1.28, wall: "front" },
    { id: "bedroom-two-window", label: "Bedroom two window", kind: "window", floor: "first", position: [3.45, 3.83, 4.52], width: 2.05, height: 1.28, wall: "front" },
    { id: "bedroom-three-window", label: "Bedroom three window", kind: "window", floor: "first", position: [-3.5, 3.83, -4.52], width: 1.9, height: 1.28, wall: "rear" },
    { id: "bathroom-window", label: "Bathroom window", kind: "window", floor: "first", position: [3.45, 3.83, -4.52], width: 1.45, height: 1.05, wall: "rear" },
  ],
};

export function getRoomAt(
  building: BuildingDefinition,
  floor: FloorId,
  x: number,
  z: number,
): RoomDefinition | undefined {
  return building.rooms.find((room) => {
    if (room.floor !== floor) return false;
    const [centerX, centerZ] = room.center;
    const [width, depth] = room.size;
    return Math.abs(x - centerX) <= width / 2 && Math.abs(z - centerZ) <= depth / 2;
  });
}
