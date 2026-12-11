import type { FloorId } from "./definition";
import { semiDetachedHouse } from "./definition";

const groundEyeHeight = 1.68;
const firstFloorY = semiDetachedHouse.storeyHeight + 0.15;
const stairBottom = 2.25;
const stairTop = -1.49;
const stairRise = 3.0;

export interface PlanPosition {
  x: number;
  z: number;
}

export interface WalkingHeight {
  y: number;
  onFirstFloor: boolean;
}

function crosses(previous: number, next: number, boundary: number): boolean {
  return previous < boundary && next >= boundary || previous > boundary && next <= boundary;
}

export function resolvePlanarMovement(
  previous: PlanPosition,
  desired: PlanPosition,
  floor: FloorId,
  openDoorIds: ReadonlySet<string>,
): PlanPosition {
  let x = Math.max(-25, Math.min(25, desired.x));
  let z = Math.max(-18, Math.min(22, desired.z));
  const canPassDoor = (id: string, horizontalPosition: number) => {
    const opening = semiDetachedHouse.openings.find((item) => item.id === id);
    const openingPosition = opening?.orientation === "x" ? opening.position[2] : opening?.position[0];
    return Boolean(
      opening &&
      openDoorIds.has(id) &&
      openingPosition !== undefined &&
      Math.abs(horizontalPosition - openingPosition) <= opening.width / 2 - 0.23,
    );
  };

  if (crosses(previous.x, x, -6) || crosses(previous.x, x, 6)) x = previous.x;
  if (crosses(previous.z, z, 4.5) && !canPassDoor("front-door", x)) z = previous.z;
  if (crosses(previous.z, z, -4.5) && !canPassDoor("rear-door", x)) z = previous.z;

  if (crosses(previous.z, z, 0.3) && !canPassDoor("hall-living", x)) z = previous.z;

  if (floor === "ground" && crosses(previous.x, x, -0.2) && (z < -1.6 || z > 2.1)) {
    x = previous.x;
  }
  if (floor === "first") {
    for (const partitionX of [-1.25, 1.25]) {
      if (!crosses(previous.x, x, partitionX) || z >= -1.7 && z <= 2.1) continue;
      const doorId = partitionX < 0
        ? z < -1.7 ? "bedroom-three-door" : "master-bedroom-door"
        : z < -1.7 ? "bathroom-door" : "bedroom-two-door";
      if (!canPassDoor(doorId, z)) x = previous.x;
    }
    if (crosses(previous.z, z, 0.25) && (x < -1.25 || x > 1.25)) z = previous.z;
  }

  const crossesGroundWall =
    (x > 0.15 && x < 0.65) ||
    (x > 2.0 && x < 5.8);
  if (floor === "ground" && crosses(previous.z, z, 0.1) && crossesGroundWall) {
    z = previous.z;
  }

  return { x, z };
}

export function updateStairHeight(x: number, z: number, onFirstFloor: boolean): WalkingHeight {
  const onStairFlight = Math.abs(x - 0.25) < 0.9 && z > stairTop - 0.1 && z < stairBottom + 0.1;
  if (!onStairFlight) {
    return { y: onFirstFloor ? firstFloorY + groundEyeHeight : groundEyeHeight, onFirstFloor };
  }

  const rise = Math.max(0, Math.min(stairRise, ((stairBottom - z) / (stairBottom - stairTop)) * stairRise));
  if (!onFirstFloor) {
    const reachedLanding = rise >= stairRise - 0.05;
    return { y: rise + groundEyeHeight, onFirstFloor: reachedLanding };
  }

  const reachedGround = rise <= 0.05;
  return {
    y: reachedGround ? groundEyeHeight : rise + groundEyeHeight,
    onFirstFloor: !reachedGround,
  };
}
