import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { PointerLockControls } from "three/examples/jsm/controls/PointerLockControls.js";
import { getRoomAt, semiDetachedHouse } from "../building/definition";
import { resolvePlanarMovement, updateStairHeight } from "../building/navigation";

export type ObservationMode = "orbit" | "walk" | "cutaway" | "plan";

interface HouseCanvasProps {
  mode: ObservationMode;
  onInteraction: (label: string, open: boolean) => void;
  onRoomChange: (room: string) => void;
}

type OpeningObject = THREE.Object3D & {
  userData: { openingId?: string; openingLabel?: string; openingOpen?: boolean };
};

const wallHeight = semiDetachedHouse.storeyHeight;
const floorOffset = wallHeight + 0.15;

function texturedMaterial(
  base: string,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void,
  repeat: [number, number],
): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (context) draw(context, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat);
  return new THREE.MeshStandardMaterial({ color: base, map: texture, roughness: 0.92 });
}

function createMaterials() {
  const brick = texturedMaterial("#a64c38", (ctx, width, height) => {
    ctx.fillStyle = "#9e4938";
    ctx.fillRect(0, 0, width, height);
    for (let row = 0; row < 20; row += 1) {
      const offset = row % 2 ? 48 : 0;
      for (let col = -1; col < 9; col += 1) {
        const x = col * 64 + offset;
        const y = row * 26;
        ctx.fillStyle = ["#a95540", "#8e4032", "#b25a43", "#9d4937"][(row + col + 20) % 4];
        ctx.fillRect(x + 2, y + 2, 60, 22);
        ctx.fillStyle = "rgba(255,230,200,.12)";
        ctx.fillRect(x + 4, y + 3, 54, 2);
      }
    }
  }, [2.4, 1.3]);
  const roof = texturedMaterial("#443b36", (ctx, width) => {
    ctx.fillStyle = "#49423d";
    ctx.fillRect(0, 0, width, 512);
    for (let row = 0; row < 18; row += 1) {
      for (let col = -1; col < 9; col += 1) {
        const x = col * 64 + (row % 2) * 32;
        const y = row * 30;
        ctx.fillStyle = ["#65574d", "#554b44", "#726257", "#514841"][(row + col + 20) % 4];
        ctx.beginPath();
        ctx.roundRect(x + 2, y + 1, 61, 29, 7);
        ctx.fill();
        ctx.strokeStyle = "rgba(20,18,17,.42)";
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,.1)";
        ctx.fillRect(x + 5, y + 3, 48, 2);
      }
    }
  }, [2.4, 1.7]);
  const plaster = new THREE.MeshStandardMaterial({ color: "#e5e0d6", roughness: 0.94 });
  const trim = new THREE.MeshStandardMaterial({ color: "#f6f5ee", roughness: 0.56 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: "#b9d1d6",
    roughness: 0.12,
    metalness: 0.04,
    transmission: 0.18,
    transparent: true,
    opacity: 0.52,
  });
  const wood = new THREE.MeshStandardMaterial({ color: "#76513a", roughness: 0.68 });
  const darkWood = new THREE.MeshStandardMaterial({ color: "#49372e", roughness: 0.72 });
  const carpet = new THREE.MeshStandardMaterial({ color: "#8a7563", roughness: 0.99 });
  const tile = new THREE.MeshStandardMaterial({ color: "#77736d", roughness: 0.78 });
  const metal = new THREE.MeshStandardMaterial({ color: "#9da5a5", roughness: 0.34, metalness: 0.65 });
  const black = new THREE.MeshStandardMaterial({ color: "#202427", roughness: 0.44 });
  const fabric = new THREE.MeshStandardMaterial({ color: "#64766e", roughness: 0.96 });
  const upholstery = new THREE.MeshStandardMaterial({ color: "#aa8166", roughness: 0.95 });
  const green = new THREE.MeshStandardMaterial({ color: "#536e50", roughness: 0.96 });
  const white = new THREE.MeshStandardMaterial({ color: "#f2f0e9", roughness: 0.52 });
  return { brick, roof, plaster, trim, glass, wood, darkWood, carpet, tile, metal, black, fabric, upholstery, green, white };
}

function box(
  parent: THREE.Object3D,
  materials: THREE.Material | THREE.Material[],
  position: [number, number, number],
  size: [number, number, number],
  castShadow = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), materials);
  mesh.position.set(...position);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function cylinder(
  parent: THREE.Object3D,
  material: THREE.Material,
  position: [number, number, number],
  radiusTop: number,
  radiusBottom: number,
  height: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 12), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function makeFurniture(root: THREE.Group, materials: ReturnType<typeof createMaterials>) {
  const { wood, darkWood, carpet, black, fabric, upholstery, green, white, metal, plaster } = materials;

  // Soft furnishings and living-room electronics.
  box(root, carpet, [-3.7, 0.035, -1.55], [4.1, 0.07, 2.6], false);
  box(root, fabric, [-4.25, 0.42, -1.0], [2.35, 0.72, 0.92]);
  box(root, fabric, [-4.25, 0.94, -1.37], [2.45, 0.44, 0.2]);
  for (const x of [-5.25, -4.25, -3.25]) box(root, upholstery, [x, 0.78, -1.04], [0.83, 0.24, 0.72]);
  box(root, upholstery, [-2.3, 0.42, -2.55], [1.2, 0.65, 0.84]);
  box(root, wood, [-4.05, 0.36, 0.3], [1.1, 0.16, 0.62]);
  box(root, black, [-5.4, 1.15, -2.8], [1.45, 0.83, 0.12]);
  box(root, darkWood, [-5.4, 0.5, -2.8], [1.75, 0.92, 0.3]);
  for (const x of [-5.55, -3.75]) {
    box(root, white, [x, 1.05, 4.32], [0.08, 1.2, 0.12]);
    box(root, upholstery, [x + 0.22, 1.05, 4.3], [0.32, 1.2, 0.1]);
  }
  box(root, metal, [-2.6, 0.72, 4.28], [1.05, 0.17, 0.14]);

  // Dining set, with individually modelled chair backs and legs.
  box(root, wood, [2.25, 0.84, -1.45], [2.1, 0.14, 1.1]);
  for (const [x, z] of [[1.3, -2.2], [3.15, -2.2], [1.3, -0.7], [3.15, -0.7]] as const) {
    box(root, darkWood, [x, 0.48, z], [0.68, 0.12, 0.64]);
    box(root, wood, [x, 0.88, z - 0.23], [0.66, 0.72, 0.12]);
    for (const dx of [-0.24, 0.24]) for (const dz of [-0.23, 0.23]) {
      box(root, darkWood, [x + dx, 0.24, z + dz], [0.07, 0.48, 0.07]);
    }
  }

  // Kitchen run, worktop, sink, hob, oven and tall appliance.
  for (const x of [0.65, 1.55, 2.45, 3.35, 4.25]) {
    box(root, white, [x, 0.46, 1.23], [0.84, 0.86, 0.76]);
    box(root, wood, [x, 0.48, 0.83], [0.77, 0.76, 0.035]);
    box(root, metal, [x, 1.02, 1.2], [0.9, 0.08, 0.9]);
  }
  box(root, white, [5.0, 1.05, 2.55], [0.9, 2.1, 0.92]);
  box(root, black, [2.65, 1.09, 1.2], [0.66, 0.025, 0.56]);
  for (const [x, z] of [[2.5, 1.08], [2.8, 1.08], [2.5, 1.32], [2.8, 1.32]] as const) {
    cylinder(root, black, [x, 1.12, z], 0.08, 0.08, 0.025);
  }
  box(root, metal, [1.0, 1.1, 1.2], [0.55, 0.08, 0.42]);
  box(root, black, [1.0, 1.145, 1.2], [0.4, 0.012, 0.28]);
  box(root, white, [3.8, 2.12, 4.18], [2.8, 0.08, 0.12]);
  box(root, white, [3.8, 2.42, 4.18], [2.8, 0.48, 0.12]);

  // Stair flight and handrail. Treads form a climbable, visible route between levels.
  for (let step = 0; step < 12; step += 1) {
    const z = 2.25 - step * 0.34;
    const y = 0.13 + step * 0.245;
    box(root, wood, [0.25, y, z], [1.08, 0.16, 0.42]);
    box(root, white, [0.25, y - 0.11, z], [1.08, 0.055, 0.4]);
    box(root, darkWood, [-0.29, y + 0.12, z], [0.055, 0.24, 0.055]);
    box(root, darkWood, [0.79, y + 0.12, z], [0.055, 0.24, 0.055]);
  }
  const handrail = box(root, darkWood, [0.82, 1.82, 0.3], [0.12, 0.12, 4.4]);
  handrail.rotation.x = -0.57;

  // First-floor bedrooms: beds, pillows, wardrobes, bedside units and curtains.
  const bedrooms = [
    { x: -3.2, z: 2.15, color: fabric },
    { x: 3.1, z: 2.15, color: upholstery },
    { x: -3.2, z: -2.05, color: green },
  ];
  bedrooms.forEach(({ x, z, color }) => {
    const y = floorOffset;
    box(root, carpet, [x, y + 0.025, z], [4.5, 0.05, 2.8], false);
    box(root, darkWood, [x, y + 0.36, z - 0.2], [2.35, 0.5, 1.65]);
    box(root, white, [x, y + 0.66, z - 0.2], [2.25, 0.18, 1.58]);
    box(root, color, [x, y + 0.79, z - 0.02], [2.2, 0.12, 1.1]);
    box(root, white, [x - 0.64, y + 0.82, z - 0.9], [0.68, 0.18, 0.42]);
    box(root, white, [x + 0.1, y + 0.82, z - 0.9], [0.68, 0.18, 0.42]);
    box(root, wood, [x - 1.8, y + 0.48, z + 0.72], [0.78, 0.88, 0.68]);
    box(root, wood, [x + 1.8, y + 1.0, z - 1.25], [0.85, 2.0, 0.75]);
    box(root, white, [x, y + 1.35, z + 1.51], [2.3, 1.25, 0.08]);
    box(root, upholstery, [x - 0.95, y + 1.35, z + 1.43], [0.32, 1.25, 0.12]);
    box(root, upholstery, [x + 0.95, y + 1.35, z + 1.43], [0.32, 1.25, 0.12]);
  });

  // Bathroom suite, with bath, basin, toilet and wall mirror.
  box(root, carpet, [3.1, floorOffset + 0.025, -2.0], [4.5, 0.05, 2.6], false);
  box(root, white, [4.55, floorOffset + 0.34, -2.9], [1.35, 0.62, 1.0]);
  box(root, white, [4.65, floorOffset + 0.65, -2.9], [1.4, 0.1, 0.92]);
  cylinder(root, white, [1.55, floorOffset + 0.28, -2.75], 0.28, 0.38, 0.56);
  box(root, white, [1.55, floorOffset + 0.58, -2.75], [0.48, 0.13, 0.5]);
  box(root, white, [3.0, floorOffset + 0.92, -3.05], [0.9, 0.12, 0.4]);
  box(root, plaster, [3.0, floorOffset + 1.55, -4.35], [0.95, 1.1, 0.06]);

  // Ceiling fittings, radiators, wall artwork and loft hatch.
  for (const [x, z, y] of [[-3.6, 1.3, floorOffset + 2.72], [3.2, 0.4, floorOffset + 2.72], [-3.6, -2, floorOffset + 2.72], [3.3, -2, floorOffset + 2.72], [-3.6, 1.3, 2.7], [3.2, 0.4, 2.7]] as const) {
    cylinder(root, white, [x, y, z], 0.16, 0.16, 0.04);
    const glow = new THREE.PointLight("#fff1d2", 0.22, 4);
    glow.position.set(x, y - 0.1, z);
    root.add(glow);
  }
  for (const [x, z, y] of [[-1.3, 3.1, 1], [4.6, 3.1, 1], [-1.4, 3.1, 4], [4.6, 3.1, 4]] as const) {
    box(root, white, [x, y, z], [0.8, 0.72, 0.12]);
    for (let rib = 0; rib < 6; rib += 1) {
      box(root, metal, [x - 0.32 + rib * 0.13, y, z - 0.07], [0.025, 0.58, 0.05]);
    }
  }
  box(root, wood, [1.55, floorOffset + 2.74, 3.55], [0.72, 0.05, 0.7]);
}

function makeWindowFrame(root: THREE.Group, materials: ReturnType<typeof createMaterials>, x: number, y: number, z: number, width: number, height: number, wall: string) {
  const horizontal = wall === "front" || wall === "rear";
  const depth = 0.1;
  const group = new THREE.Group();
  group.position.set(x, y, z);
  const pane = box(group, materials.glass, [0, 0, 0], horizontal ? [width - 0.15, height - 0.15, 0.045] : [0.045, height - 0.15, width - 0.15], false);
  pane.material = materials.glass;
  const axis = horizontal ? "z" : "x";
  const shape = horizontal ? [width, height, depth] : [depth, height, width];
  for (const xOff of [-width / 2, width / 2]) {
    box(group, materials.trim, horizontal ? [xOff, 0, 0] : [0, 0, xOff], horizontal ? [0.09, height, depth] : [depth, height, 0.09]);
  }
  for (const yOff of [-height / 2, height / 2]) {
    box(group, materials.trim, [0, yOff, 0], [shape[0], 0.09, shape[2]]);
  }
  box(group, materials.trim, [0, 0, 0], horizontal ? [0.055, height - 0.06, depth * 1.05] : [depth * 1.05, height - 0.06, 0.055]);
  const sash = new THREE.Group();
  sash.position.set(horizontal ? -width / 2 : 0, 0, horizontal ? 0 : -width / 2);
  box(sash, materials.glass, horizontal ? [width / 4, 0, 0.012] : [0.012, 0, width / 4], horizontal ? [width / 2 - 0.1, height - 0.14, 0.03] : [0.03, height - 0.14, width / 2 - 0.1], false);
  sash.traverse((object) => {
    object.userData.openingSash = true;
  });
  group.add(sash);
  group.userData.sash = sash;
  group.userData.windowAxis = axis;
  root.add(group);
  return group;
}

function addOpeningWall(
  root: THREE.Group,
  materials: ReturnType<typeof createMaterials>,
  floor: "ground" | "first",
  wall: "front" | "rear",
) {
  const yBase = floor === "ground" ? 0 : floorOffset;
  const yTop = yBase + wallHeight;
  const z = wall === "front" ? 4.5 : -4.5;
  const openings = semiDetachedHouse.openings
    .filter((opening) => opening.floor === floor && opening.wall === wall)
    .map((opening) => {
      const centerY = opening.kind === "door"
        ? yBase + opening.height / 2
        : opening.position[1];
      return { x: opening.position[0], y: centerY, width: opening.width, height: opening.height, kind: opening.kind, definition: opening };
    })
    .sort((a, b) => a.x - b.x);
  let cursor = -semiDetachedHouse.width / 2;
  for (const opening of openings) {
    const left = opening.x - opening.width / 2;
    if (left > cursor) box(root, materials.brick, [(cursor + left) / 2, (yBase + yTop) / 2, z], [left - cursor, wallHeight, 0.32]);
    const bottom = opening.y - opening.height / 2;
    const top = opening.y + opening.height / 2;
    if (bottom > yBase) box(root, materials.brick, [opening.x, (yBase + bottom) / 2, z], [opening.width, bottom - yBase, 0.32]);
    if (top < yTop) box(root, materials.brick, [opening.x, (top + yTop) / 2, z], [opening.width, yTop - top, 0.32]);
    if (opening.kind === "door") {
      const pivot = new THREE.Group() as OpeningObject;
      pivot.position.set(opening.x - opening.width / 2, yBase, z - 0.02);
      pivot.userData.openingId = opening.definition.id;
      pivot.userData.openingLabel = opening.definition.label;
      pivot.userData.openingOpen = false;
      const leaf = box(pivot, materials.wood, [opening.width / 2, opening.height / 2, 0], [opening.width - 0.08, opening.height - 0.05, 0.08]);
      leaf.userData.interactive = true;
      const panel = box(pivot, materials.darkWood, [opening.width / 2, opening.height / 2, 0.052], [opening.width - 0.22, opening.height - 0.34, 0.012], false);
      panel.userData.interactive = true;
      const handle = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), materials.metal);
      handle.position.set(opening.width - 0.16, opening.height / 2, 0.08);
      handle.userData.interactive = true;
      pivot.add(handle);
      root.add(pivot);
    } else {
      makeWindowFrame(root, materials, opening.x, opening.y, z, opening.width, opening.height, wall);
      const windowGroup = root.children[root.children.length - 1] as OpeningObject;
      windowGroup.userData.openingId = opening.definition.id;
      windowGroup.userData.openingLabel = opening.definition.label;
      windowGroup.userData.openingOpen = false;
      windowGroup.traverse((child) => {
        child.userData.interactive = true;
      });
    }
    cursor = opening.x + opening.width / 2;
  }
  if (cursor < semiDetachedHouse.width / 2) box(root, materials.brick, [(cursor + semiDetachedHouse.width / 2) / 2, (yBase + yTop) / 2, z], [semiDetachedHouse.width / 2 - cursor, wallHeight, 0.32]);
}

function addPartitionDoorGap(
  root: THREE.Group,
  material: THREE.Material,
  x: number,
  y: number,
  zMin: number,
  zMax: number,
  doorZ: number,
  doorWidth: number,
) {
  const gapMin = doorZ - doorWidth / 2;
  const gapMax = doorZ + doorWidth / 2;
  if (gapMin > zMin) {
    box(root, material, [x, y, (zMin + gapMin) / 2], [0.14, wallHeight, gapMin - zMin]);
  }
  if (gapMax < zMax) {
    box(root, material, [x, y, (gapMax + zMax) / 2], [0.14, wallHeight, zMax - gapMax]);
  }
}

function createHouse(root: THREE.Group, materials: ReturnType<typeof createMaterials>, openingObjects: OpeningObject[]) {
  const house = new THREE.Group();
  root.add(house);

  // The actual plan definition drives room floors and opening locations.
  for (const room of semiDetachedHouse.rooms) {
    const y = room.floor === "ground" ? 0 : floorOffset;
    const roomMaterial = room.finish === "kitchen" || room.finish === "bathroom" ? materials.tile : materials.carpet;
    const floor = box(house, roomMaterial, [room.center[0], y + 0.02, room.center[1]], [room.size[0], 0.08, room.size[1]], false);
    floor.userData.roomId = room.id;
  }

  for (const z of [-4.5, 4.5]) {
    const wall = z > 0 ? "front" : "rear";
    addOpeningWall(house, materials, "ground", wall);
    addOpeningWall(house, materials, "first", wall);
  }
  for (const x of [-6, 6]) {
    box(house, materials.brick, [x, wallHeight / 2, 0], [0.32, wallHeight, 9.3]);
    box(house, materials.brick, [x, floorOffset + wallHeight / 2, 0], [0.32, wallHeight, 9.3]);
  }

  // Internal partitions are aligned with the defined room zones; door openings remain navigable.
  const partitionMat = materials.plaster;
  box(house, partitionMat, [-0.2, wallHeight / 2, -3.1], [0.14, wallHeight, 2.8]);
  box(house, partitionMat, [-0.2, wallHeight / 2, 3.3], [0.14, wallHeight, 2.4]);
  box(house, partitionMat, [0.15, wallHeight / 2, 0.1], [1.0, wallHeight, 0.14]);
  box(house, partitionMat, [2.0, wallHeight / 2, 0.1], [7.6, wallHeight, 0.14]);
  const bedroomDoors = semiDetachedHouse.openings.filter(
    (opening) => opening.floor === "first" && opening.kind === "door" && opening.orientation === "x",
  );
  for (const partitionX of [-1.25, 1.25]) {
    for (const wall of [
      { min: -4.5, max: -1.7 },
      { min: 2.1, max: 4.5 },
    ]) {
      const door = bedroomDoors.find(
        (opening) => opening.position[0] === partitionX &&
          opening.position[2] >= wall.min && opening.position[2] <= wall.max,
      );
      if (door) {
        addPartitionDoorGap(
          house,
          partitionMat,
          partitionX,
          floorOffset + wallHeight / 2,
          wall.min,
          wall.max,
          door.position[2],
          door.width,
        );
      } else {
        box(house, partitionMat, [partitionX, floorOffset + wallHeight / 2, (wall.min + wall.max) / 2], [0.14, wallHeight, wall.max - wall.min]);
      }
    }
  }
  box(house, partitionMat, [-3.625, floorOffset + wallHeight / 2, 0.25], [4.55, wallHeight, 0.14]);
  box(house, partitionMat, [3.625, floorOffset + wallHeight / 2, 0.25], [4.55, wallHeight, 0.14]);

  // Interior door leaves, doors and windows share an interactive object registry.
  for (const opening of semiDetachedHouse.openings) {
    if (opening.kind === "door" && opening.wall === "internal") {
      const floorBase = opening.floor === "ground" ? 0 : floorOffset;
      const pivot = new THREE.Group() as OpeningObject;
      if (opening.orientation === "x") {
        pivot.position.set(opening.position[0], floorBase, opening.position[2] - opening.width / 2);
        pivot.rotation.y = Math.PI / 2;
      } else {
        pivot.position.set(opening.position[0] - opening.width / 2, floorBase, opening.position[2]);
      }
      pivot.userData.openingId = opening.id;
      pivot.userData.openingLabel = opening.label;
      pivot.userData.openingOpen = false;
      const doorLeaf = box(pivot, materials.wood, [opening.width / 2, opening.height / 2, 0], [opening.width - 0.06, opening.height - 0.05, 0.08]);
      doorLeaf.userData.interactive = true;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), materials.metal);
      knob.position.set(opening.width - 0.12, opening.height / 2, 0.08);
      knob.userData.interactive = true;
      pivot.add(knob);
      house.add(pivot);
    }
  }

  // Ground-floor ceiling and first-floor ceiling lift away together in observation modes.
  const ceilings = new THREE.Group();
  ceilings.name = "ceilings";
  box(ceilings, materials.plaster, [0, wallHeight + 0.08, 0], [12.1, 0.16, 9.15], false);
  box(ceilings, materials.plaster, [0, floorOffset + wallHeight + 0.08, 0], [12.1, 0.16, 9.15], false);
  house.add(ceilings);

  // Pitched roof planes with a ridge and tiled surface texture.
  const roofGroup = new THREE.Group();
  roofGroup.name = "roof";
  for (const side of [-1, 1]) {
    const plane = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.16, 10.1), materials.roof);
    plane.position.set(side * 1.65, 6.76, 0);
    plane.rotation.z = side * 0.48;
    plane.castShadow = true;
    plane.receiveShadow = true;
    roofGroup.add(plane);
  }
  const ridge = box(roofGroup, materials.darkWood, [0, 8.32, 0], [0.25, 0.2, 10.2]);
  ridge.material = materials.roof;
  house.add(roofGroup);

  makeFurniture(house, materials);
  house.traverse((object) => {
    if (object.userData.openingId && object.userData.openingLabel) openingObjects.push(object as OpeningObject);
  });
}

function createExterior(scene: THREE.Scene, materials: ReturnType<typeof createMaterials>) {
  const groundMaterial = texturedMaterial("#60785b", (ctx, width, height) => {
    ctx.fillStyle = "#60785b";
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < 1800; i += 1) {
      const x = Math.random() * width;
      const y = Math.random() * height;
      ctx.fillStyle = i % 2 ? "rgba(195,190,115,.23)" : "rgba(31,67,39,.2)";
      ctx.fillRect(x, y, 2, 5);
    }
  }, [15, 15]);
  box(scene, groundMaterial, [0, -0.24, 0], [100, 0.35, 100], false);
  box(scene, materials.black, [0, -0.03, 12], [100, 0.06, 6], false);
  box(scene, materials.plaster, [0, -0.015, 8.4], [100, 0.03, 0.18], false);
  box(scene, materials.tile, [-4.1, -0.03, 7], [4.2, 0.07, 8], false);
  box(scene, materials.tile, [3.1, -0.03, 7], [3.2, 0.07, 8], false);

  // Front path, short garden wall and timber fence returns.
  box(scene, materials.white, [0, 0.12, 6.0], [1.35, 0.12, 3.0], false);
  for (const side of [-1, 1]) {
    box(scene, materials.wood, [side * 7.2, 0.55, 1.4], [0.12, 1.1, 11], false);
    for (let post = 0; post < 20; post += 1) {
      box(scene, materials.wood, [side * 7.2, 0.55, -3.9 + post * 0.55], [0.08, 1.08, 0.06], false);
    }
    box(scene, materials.wood, [side * 7.2, 0.95, 1.4], [0.12, 0.08, 11], false);
    box(scene, materials.wood, [side * 7.2, 0.24, 1.4], [0.12, 0.08, 11], false);
    for (let shrub = 0; shrub < 5; shrub += 1) {
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.48 + Math.random() * 0.2, 2), materials.green);
      bush.position.set(side * (6.6 + Math.random() * 0.4), 0.35, 3.5 - shrub * 1.6);
      bush.scale.y = 0.72;
      bush.castShadow = true;
      scene.add(bush);
    }
  }

  // Adjacent semi-detached neighbour as part of a continuous British streetscape.
  box(scene, materials.brick, [-12.6, 2.9, 0], [12.8, 5.8, 9], false);
  box(scene, materials.roof, [-12.6, 6.15, 0], [13.7, 0.35, 10], false);
  for (const x of [-16.4, -10.2]) {
    box(scene, materials.trim, [x, 1.45, 4.56], [1.7, 1.55, 0.12]);
    box(scene, materials.glass, [x, 1.48, 4.48], [1.4, 1.24, 0.06], false);
    box(scene, materials.trim, [x, 4.2, 4.56], [1.7, 1.25, 0.12]);
    box(scene, materials.glass, [x, 4.2, 4.48], [1.4, 0.96, 0.06], false);
  }
  for (const [x, z] of [[8.9, -4.5], [10.5, -5.3], [-9.0, -6.2]] as const) {
    cylinder(scene, materials.darkWood, [x, 1.05, z], 0.08, 0.14, 2.1);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(1.0, 2.4, 8), materials.green);
    crown.position.set(x, 2.65, z);
    crown.castShadow = true;
    scene.add(crown);
  }
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(180, 32, 16),
    new THREE.MeshBasicMaterial({ color: "#a9c5d5", side: THREE.BackSide }),
  );
  scene.add(sky);
  const sunlight = new THREE.DirectionalLight("#ffe7c0", 3.0);
  sunlight.position.set(-12, 20, 10);
  sunlight.castShadow = true;
  sunlight.shadow.mapSize.set(1024, 1024);
  sunlight.shadow.camera.left = -22;
  sunlight.shadow.camera.right = 22;
  sunlight.shadow.camera.top = 22;
  sunlight.shadow.camera.bottom = -22;
  scene.add(sunlight);
  scene.add(new THREE.HemisphereLight("#d9e8f4", "#596349", 1.9));
}

function makePlanOverlay(scene: THREE.Scene) {
  const plan = new THREE.Group();
  plan.name = "planOverlay";
  const line = new THREE.LineBasicMaterial({ color: "#10191b" });
  for (const room of semiDetachedHouse.rooms.filter((item) => item.floor === "ground")) {
    const points = [
      new THREE.Vector3(room.center[0] - room.size[0] / 2, 0.14, room.center[1] - room.size[1] / 2),
      new THREE.Vector3(room.center[0] + room.size[0] / 2, 0.14, room.center[1] - room.size[1] / 2),
      new THREE.Vector3(room.center[0] + room.size[0] / 2, 0.14, room.center[1] + room.size[1] / 2),
      new THREE.Vector3(room.center[0] - room.size[0] / 2, 0.14, room.center[1] + room.size[1] / 2),
      new THREE.Vector3(room.center[0] - room.size[0] / 2, 0.14, room.center[1] - room.size[1] / 2),
    ];
    const outline = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), line);
    plan.add(outline);
  }
  scene.add(plan);
  return plan;
}

export function HouseCanvas({ mode, onInteraction, onRoomChange }: HouseCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef(mode);
  const interactionRef = useRef(onInteraction);
  const roomChangeRef = useRef(onRoomChange);
  modeRef.current = mode;
  interactionRef.current = onInteraction;
  roomChangeRef.current = onRoomChange;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#a9c5d5");
    scene.fog = new THREE.Fog("#b6c7cb", 30, 95);
    const camera = new THREE.PerspectiveCamera(56, host.clientWidth / host.clientHeight, 0.1, 240);
    camera.position.set(17, 11, 19);
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.className = "house-canvas";
    renderer.domElement.setAttribute("aria-label", "Interactive three-dimensional semi-detached house");
    host.appendChild(renderer.domElement);

    const materials = createMaterials();
    const openings: OpeningObject[] = [];
    createExterior(scene, materials);
    const house = new THREE.Group();
    createHouse(house, materials, openings);
    scene.add(house);
    makePlanOverlay(scene);

    const orbit = new OrbitControls(camera, renderer.domElement);
    orbit.enableDamping = true;
    orbit.dampingFactor = 0.075;
    orbit.target.set(0, 3.1, 0);
    orbit.minDistance = 5;
    orbit.maxDistance = 42;
    orbit.maxPolarAngle = Math.PI * 0.49;
    const walk = new PointerLockControls(camera, renderer.domElement);
    const walkPosition = new THREE.Vector3(-3.2, 1.68, 3.25);
    const direction = new THREE.Vector3();
    const raycaster = new THREE.Raycaster();
    const keys = new Set<string>();
    let activeRoom = "";
    let activeMode: ObservationMode | undefined;
    let onFirstFloor = false;

    const floorOf = (position: THREE.Vector3): "ground" | "first" => position.y >= floorOffset ? "first" : "ground";
    const setMode = () => {
      const current = modeRef.current;
      if (current === activeMode) return;
      activeMode = current;
      orbit.enabled = current === "orbit" || current === "cutaway" || current === "plan";
      if (current !== "walk" && walk.isLocked) walk.unlock();
      house.children.forEach((child) => {
        if (child.name === "ceilings") child.visible = current === "orbit";
        if (child.name === "roof") child.visible = current !== "cutaway" && current !== "plan";
      });
      for (const mesh of house.children) {
        if (mesh instanceof THREE.Mesh && mesh.material === materials.brick) {
          mesh.visible = current !== "cutaway" && current !== "plan";
        }
      }
      scene.getObjectByName("planOverlay")!.visible = current === "plan";
      if (current === "plan") {
        camera.position.set(0, 24, 0.2);
        orbit.target.set(0, 1.6, 0);
        orbit.maxPolarAngle = Math.PI / 2;
      } else {
        orbit.maxPolarAngle = Math.PI * 0.49;
        if (current === "walk") {
          camera.position.copy(walkPosition);
          camera.rotation.set(0, 0, 0);
          camera.lookAt(walkPosition.x, walkPosition.y, walkPosition.z - 1);
        } else if (current === "cutaway") {
          camera.position.set(14, 10, 16);
          orbit.target.set(0, 3.0, 0);
        } else if (current === "orbit") {
          camera.position.set(17, 11, 19);
          orbit.target.set(0, 3.1, 0);
        }
      }
      orbit.update();
    };

    const move = (event: KeyboardEvent, pressed: boolean) => {
      if (pressed) keys.add(event.code);
      else keys.delete(event.code);
      if (pressed && ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) event.preventDefault();
    };
    const onKeyDown = (event: KeyboardEvent) => move(event, true);
    const onKeyUp = (event: KeyboardEvent) => move(event, false);
    const onCanvasClick = (event: MouseEvent) => {
      if (modeRef.current === "walk" && !walk.isLocked) {
        walk.lock();
        return;
      }
      const rect = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(
        new THREE.Vector2(
          ((event as MouseEvent).clientX - rect.left) / rect.width * 2 - 1,
          -((event as MouseEvent).clientY - rect.top) / rect.height * 2 + 1,
        ),
        camera,
      );
      const hit = raycaster.intersectObjects(openings, true).find((intersection) => {
        let current: THREE.Object3D | null = intersection.object;
        while (current) {
          if (current.userData.openingId) return true;
          current = current.parent;
        }
        return false;
      });
      if (!hit) return;
      let target: THREE.Object3D | null = hit.object;
      while (target && !target.userData.openingId) target = target.parent;
      if (!target) return;
      const opening = target as OpeningObject;
      const open = !opening.userData.openingOpen;
      opening.userData.openingOpen = open;
      if (opening.userData.sash instanceof THREE.Object3D) {
        const sash = opening.userData.sash as THREE.Object3D;
        sash.rotation.y = open ? -0.45 : 0;
      } else {
        opening.rotation.y = open ? -Math.PI * 0.48 : 0;
      }
      interactionRef.current(opening.userData.openingLabel ?? "Opening", open);
    };
    const onLockedChange = () => {
      if (!walk.isLocked) keys.clear();
    };
    renderer.domElement.addEventListener("click", onCanvasClick);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    walk.addEventListener("unlock", onLockedChange);

    const resizeObserver = new ResizeObserver(() => {
      if (!host.clientWidth || !host.clientHeight) return;
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    });
    resizeObserver.observe(host);
    let previousTime = performance.now();
    let frame = 0;
    const animate = (now: number) => {
      frame = requestAnimationFrame(animate);
      const delta = Math.min((now - previousTime) / 1000, 0.04);
      previousTime = now;
      setMode();
      if (modeRef.current === "walk" && walk.isLocked) {
        direction.set(0, 0, 0);
        if (keys.has("KeyW") || keys.has("ArrowUp")) direction.z -= 1;
        if (keys.has("KeyS") || keys.has("ArrowDown")) direction.z += 1;
        if (keys.has("KeyA") || keys.has("ArrowLeft")) direction.x -= 1;
        if (keys.has("KeyD") || keys.has("ArrowRight")) direction.x += 1;
        if (direction.lengthSq()) {
          direction.applyQuaternion(camera.quaternion);
          direction.y = 0;
          direction.normalize();
          const previous = { x: walkPosition.x, z: walkPosition.z };
          const openDoorIds = new Set(
            openings
              .flatMap((opening) =>
                opening.userData.openingOpen && opening.userData.openingId
                  ? [opening.userData.openingId]
                  : [],
              ),
          );
          const next = resolvePlanarMovement(
            previous,
            {
              x: walkPosition.x + direction.x * delta * 3.2,
              z: walkPosition.z + direction.z * delta * 3.2,
            },
            floorOf(walkPosition),
            openDoorIds,
          );
          walkPosition.x = next.x;
          walkPosition.z = next.z;
          const height = updateStairHeight(next.x, next.z, onFirstFloor);
          onFirstFloor = height.onFirstFloor;
          walkPosition.y = THREE.MathUtils.damp(walkPosition.y, height.y, 8, delta);
          camera.position.copy(walkPosition);
        }
        const room = getRoomAt(semiDetachedHouse, floorOf(walkPosition), walkPosition.x, walkPosition.z)?.name ??
          (Math.abs(walkPosition.x) > 6 || Math.abs(walkPosition.z) > 4.5 ? "Exterior" : "Hallway");
        if (room !== activeRoom) {
          activeRoom = room;
          roomChangeRef.current(room);
        }
      }
      if (modeRef.current !== "walk") orbit.update();
      renderer.render(scene, camera);
    };
    frame = requestAnimationFrame(animate);
    setMode();

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("click", onCanvasClick);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      walk.removeEventListener("unlock", onLockedChange);
      orbit.dispose();
      walk.dispose();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh) {
          object.geometry.dispose();
          const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
          meshMaterials.forEach((material) => material.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return <div className="scene-host" ref={hostRef} />;
}
