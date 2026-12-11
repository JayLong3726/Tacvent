export const MODEL = Object.freeze({
  ambientK: 293.15,
  ambientOxygenMassFraction: 0.232,
  airDensityKgM3: 1.2,
  airSpecificHeatJkgK: 1005,
  fuelHeatJkg: 16e6,
  oxygenPerFuelKg: 2.4,
  sootYieldKgKg: 0.08,
  smokeInventoryReferenceKgM3: 0.01,
  timestepSeconds: 0.5,
  maxPressurePa: 180
});

export const WALL_PROPERTIES = Object.freeze({
  plasterboard: { effectiveHeatCapacityJm2K: 10_000, heatTransferWm2K: 3.2, emissivity: 0.9 },
  masonry: { effectiveHeatCapacityJm2K: 42_000, heatTransferWm2K: 2.4, emissivity: 0.9 },
  timber: { effectiveHeatCapacityJm2K: 16_000, heatTransferWm2K: 3.0, emissivity: 0.9 },
  glass: { effectiveHeatCapacityJm2K: 5_000, heatTransferWm2K: 5.0, emissivity: 0.84 }
});

export const FUEL_PROPERTIES = Object.freeze({
  upholstered: { heatJkg: 20e6, oxygenKgKg: 2.35, sootKgKg: 0.12, pyrolysisK: 500, pyrolysisKgSK: 0.00005 },
  textile: { heatJkg: 18e6, oxygenKgKg: 2.1, sootKgKg: 0.09, pyrolysisK: 510, pyrolysisKgSK: 0.000035 },
  timber: { heatJkg: 17.5e6, oxygenKgKg: 1.8, sootKgKg: 0.035, pyrolysisK: 570, pyrolysisKgSK: 0.000025 },
  plastic: { heatJkg: 32e6, oxygenKgKg: 2.7, sootKgKg: 0.16, pyrolysisK: 470, pyrolysisKgSK: 0.00006 },
  mixed: { heatJkg: MODEL.fuelHeatJkg, oxygenKgKg: MODEL.oxygenPerFuelKg, sootKgKg: MODEL.sootYieldKgKg, pyrolysisK: 520, pyrolysisKgSK: 0.00004 }
});

const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
const safe = (x, fallback = 0) => Number.isFinite(x) ? x : fallback;
const wallProperties = (room) => WALL_PROPERTIES[room.material] ?? WALL_PROPERTIES.plasterboard;
const fuelProperties = (room) => FUEL_PROPERTIES[room.fuelType] ?? FUEL_PROPERTIES.mixed;
const DISCHARGE_COEFFICIENT = 0.65;

function openingArea(opening) {
  if (opening.type === 'leak') return opening.areaM2;
  return opening.open ? opening.areaM2 : opening.type === 'door' ? 0.006 : 0.001;
}

function makeCompartment(definition) {
  const volume = Math.max(definition.volume, 1);
  return {
    ...definition,
    fuelKg: definition.fuelLoadKg,
    fuelInitialKg: definition.fuelLoadKg,
    upperK: MODEL.ambientK + (definition.ignition ? 70 : 0),
    lowerK: MODEL.ambientK + (definition.ignition ? 26 : 0),
    surfaceK: MODEL.ambientK + (definition.ignition ? 15 : 0),
    exteriorSurfaceK: MODEL.ambientK,
    oxygenKg: volume * MODEL.airDensityKgM3 * MODEL.ambientOxygenMassFraction,
    smokeKg: 0,
    waterVapourKg: 0,
    waterRetainedKg: 0,
    exteriorWaterKg: 0,
    pressurePa: 0,
    flowM3s: 0,
    fireActive: definition.ignition,
    firePoint: definition.ignition ? { x: 0.46, y: 0.57 } : null,
    hrrW: definition.ignition ? 320_000 : 0,
    burnRateKgS: definition.ignition ? 0.02 : 0,
    smokeBaselineKg: 0,
    layerDepthM: 0
  };
}

export function createSimulation(building, wind = { speed: 0, direction: 0 }) {
  const compartments = building.rooms.map(makeCompartment);
  const sim = {
    building,
    compartments,
    openings: building.openings.map((item) => ({ ...item })),
    elapsedSeconds: 0,
    paused: true,
    wind: { ...wind },
    fan: { enabled: false, setting: 60, angle: 0, distanceM: 1, roomId: compartments.find((c) => c.floor === 0)?.id, point: { x: 0.1, y: 0.9 } },
    selectedRoomId: compartments.find((c) => c.floor === 0)?.id,
    lastFlows: [],
    log: [],
    history: [],
    waterAppliedL: 0,
    waterApplication: null,
    buildingSmokeBaselineKg: 0
  };
  for (const room of compartments) room.smokeBaselineKg = room.smokeKg;
  sim.history.push({ time: 0, upperK: selectedCompartment(sim).upperK, lowerK: selectedCompartment(sim).lowerK });
  return sim;
}

export function selectedCompartment(sim) {
  return sim.compartments.find((item) => item.id === sim.selectedRoomId) ?? sim.compartments[0];
}

export function fanSourceFlow(sim) {
  const angleFactor = Math.max(0.35, Math.cos(Number(sim.fan.angle) * Math.PI / 180));
  const distanceFactor = 1 / (1 + Math.max(0, Number(sim.fan.distanceM) || 0) * 0.09);
  return (1.4 + (sim.fan.setting / 100) * 2.4) * angleFactor * distanceFactor;
}

function effectiveConductance(opening, sim) {
  const area = openingArea(opening);
  if (area <= 0) return 0;
  const roomA = sim.compartments.find((c) => c.id === opening.a);
  const roomB = sim.compartments.find((c) => c.id === opening.b);
  const tempA = roomA ? (roomA.upperK + roomA.lowerK) / 2 : MODEL.ambientK;
  const tempB = roomB ? (roomB.upperK + roomB.lowerK) / 2 : MODEL.ambientK;
  const height = opening.type === 'stair' ? 3.5 : 2;
  const densityA = 101_325 / (287.05 * tempA);
  const densityB = 101_325 / (287.05 * tempB);
  const buoyancyPa = clamp(9.81 * height * (densityB - densityA) * 0.5, -32, 32);
  const windAngle = Number(sim.wind.direction) * Math.PI / 180;
  const sideAngle = ({ north: 0, east: Math.PI / 2, south: Math.PI, west: 3 * Math.PI / 2 })[opening.side] ?? 0;
  const windPa = sim.wind.speed ** 2 * 0.18 * Math.cos(windAngle - sideAngle);
  return { area, offset: buoyancyPa + windPa, density: (densityA + densityB) / 2 };
}

function orificeFlow(link, pressureA, pressureB) {
  const deltaPressure = pressureA - pressureB + link.offset;
  return Math.sign(deltaPressure) * DISCHARGE_COEFFICIENT * link.area
    * Math.sqrt(2 * Math.abs(deltaPressure) / link.density);
}

function solvePressureNetwork(sim) {
  const rooms = sim.compartments;
  const links = sim.openings.map((opening) => ({ opening, ...effectiveConductance(opening, sim) }));
  const pressure = new Map(rooms.map((c) => [c.id, c.pressurePa]));
  const sourceFlows = new Map(rooms.map((c) => [c.id, 0]));
  if (sim.fan.enabled) sourceFlows.set(sim.fan.roomId, fanSourceFlow(sim));

  for (let iteration = 0; iteration < 36; iteration += 1) {
    for (const room of rooms) {
      const connected = links.filter(({ opening, area }) => area > 0 && (opening.a === room.id || opening.b === room.id));
      const outwardFlow = (candidatePressure) => connected.reduce((sum, link) => {
        const { opening } = link;
        if (opening.a === room.id) {
          const neighborPressure = opening.b === 'outside' ? 0 : pressure.get(opening.b) ?? 0;
          return sum + orificeFlow(link, candidatePressure, neighborPressure);
        }
        const neighborPressure = opening.a === 'outside' ? 0 : pressure.get(opening.a) ?? 0;
        return sum - orificeFlow(link, neighborPressure, candidatePressure);
      }, 0);
      const requiredFlow = sourceFlows.get(room.id) ?? 0;
      let low = -MODEL.maxPressurePa, high = MODEL.maxPressurePa;
      for (let solve = 0; solve < 24; solve += 1) {
        const mid = (low + high) / 2;
        if (outwardFlow(mid) < requiredFlow) low = mid;
        else high = mid;
      }
      pressure.set(room.id, (low + high) / 2);
    }
  }

  for (const room of rooms) room.pressurePa = pressure.get(room.id) ?? 0;
  return links.map((link) => {
    const { opening } = link;
    const pa = opening.a === 'outside' ? 0 : pressure.get(opening.a) ?? 0;
    const pb = opening.b === 'outside' ? 0 : pressure.get(opening.b) ?? 0;
    const flow = orificeFlow(link, pa, pb);
    return { opening, flowM3s: clamp(safe(flow), -12, 12) };
  });
}

function transport(sim, flows, dt) {
  const roomById = new Map(sim.compartments.map((c) => [c.id, c]));
  const outVolumeRate = new Map(sim.compartments.map((c) => [c.id, 0]));
  for (const { opening, flowM3s } of flows) {
    const source = flowM3s > 0 ? opening.a : opening.b;
    if (source !== 'outside') outVolumeRate.set(source, (outVolumeRate.get(source) ?? 0) + Math.abs(flowM3s));
  }
  const exportScale = new Map();
  for (const room of sim.compartments) {
    const out = outVolumeRate.get(room.id) ?? 0;
    exportScale.set(room.id, out > 0 ? Math.min(1, room.volume * 0.35 / (out * dt)) : 1);
  }
  const changes = new Map(sim.compartments.map((c) => [c.id, { oxygen: 0, smoke: 0, vapour: 0, sensibleEnergy: 0 }]));
  const roomFlow = new Map(sim.compartments.map((c) => [c.id, 0]));

  for (const { opening, flowM3s } of flows) {
    if (Math.abs(flowM3s) < 1e-6) continue;
    const isForward = flowM3s > 0;
    const sourceId = isForward ? opening.a : opening.b;
    const destId = isForward ? opening.b : opening.a;
    const source = roomById.get(sourceId);
    const dest = roomById.get(destId);
    const volumeRate = Math.abs(flowM3s) * (source ? exportScale.get(source.id) : 1);
    const rate = volumeRate * MODEL.airDensityKgM3;
    if (source) {
      const sourceDelta = changes.get(source.id);
      const tempK = (source.upperK + source.lowerK) / 2;
      const oxygenFraction = source.oxygenKg / Math.max(source.volume * MODEL.airDensityKgM3, 1);
      const smokeConcentration = source.smokeKg / Math.max(source.volume, 1);
      const vapourConcentration = source.waterVapourKg / Math.max(source.volume, 1);
      sourceDelta.oxygen -= Math.min(source.oxygenKg / dt, rate * oxygenFraction);
      sourceDelta.smoke -= Math.min(source.smokeKg / dt, volumeRate * smokeConcentration);
      sourceDelta.vapour -= Math.min(source.waterVapourKg / dt, volumeRate * vapourConcentration);
      sourceDelta.sensibleEnergy -= rate * MODEL.airSpecificHeatJkgK * (tempK - MODEL.ambientK);
      roomFlow.set(source.id, (roomFlow.get(source.id) ?? 0) - volumeRate);
    }
    if (dest) {
      const destDelta = changes.get(dest.id);
      const oxygenFraction = source ? source.oxygenKg / Math.max(source.volume * MODEL.airDensityKgM3, 1) : MODEL.ambientOxygenMassFraction;
      const smokeConcentration = source ? source.smokeKg / Math.max(source.volume, 1) : 0;
      const vapourConcentration = source ? source.waterVapourKg / Math.max(source.volume, 1) : 0;
      const tempK = source ? (source.upperK + source.lowerK) / 2 : MODEL.ambientK;
      destDelta.oxygen += rate * clamp(oxygenFraction, 0, MODEL.ambientOxygenMassFraction);
      destDelta.smoke += volumeRate * smokeConcentration;
      destDelta.vapour += volumeRate * vapourConcentration;
      destDelta.sensibleEnergy += rate * MODEL.airSpecificHeatJkgK * (tempK - MODEL.ambientK);
      roomFlow.set(dest.id, (roomFlow.get(dest.id) ?? 0) + volumeRate);
    }
  }
  for (const room of sim.compartments) {
    const change = changes.get(room.id);
    const volume = Math.max(room.volume, 1);
    room.oxygenKg = clamp(room.oxygenKg + change.oxygen * dt, 0, volume * MODEL.airDensityKgM3 * MODEL.ambientOxygenMassFraction);
    room.smokeKg = Math.max(0, room.smokeKg + change.smoke * dt);
    room.waterVapourKg = Math.max(0, room.waterVapourKg + change.vapour * dt);
    const airMass = volume * MODEL.airDensityKgM3;
    const heatCapacity = Math.max(airMass * MODEL.airSpecificHeatJkgK, 1000);
    const averageK = (room.upperK + room.lowerK) / 2;
    const newAverage = clamp(averageK + change.sensibleEnergy * dt / heatCapacity, MODEL.ambientK - 2, 1600);
    const stratification = clamp(room.smokeKg / (volume * 0.01), 0, 1);
    const separation = Math.max(0, (room.upperK - room.lowerK) * 0.996) + stratification * 0.12;
    room.upperK = clamp(newAverage + separation * 0.45, MODEL.ambientK - 2, 1800);
    room.lowerK = clamp(newAverage - separation * 0.55, MODEL.ambientK - 2, 1200);
    room.flowM3s = roomFlow.get(room.id) ?? 0;
  }
}

function applyFire(room, dt) {
  if (!room.fireActive || room.fuelKg <= 0) {
    room.burnRateKgS = 0;
    room.hrrW = 0;
    return 0;
  }
  const fuel = fuelProperties(room);
  const gasDrive = clamp((room.upperK - 300) / 450, 0, 1);
  const surfaceDrive = clamp((room.surfaceK - 300) / 350, 0, 1);
  const thermalDrive = clamp(gasDrive * 0.7 + surfaceDrive * 0.3, 0, 1);
  const demand = Math.min(0.005 + 0.13 * thermalDrive, room.fuelKg / dt);
  const sustainableOxygen = Math.max(0, room.oxygenKg - room.volume * MODEL.airDensityKgM3 * 0.035) / dt;
  const burn = Math.min(demand, sustainableOxygen / fuel.oxygenKgKg);
  room.burnRateKgS = Math.max(0, burn);
  room.fuelKg = Math.max(0, room.fuelKg - burn * dt);
  room.oxygenKg = Math.max(0, room.oxygenKg - burn * dt * fuel.oxygenKgKg);
  room.hrrW = burn * fuel.heatJkg;
  room.smokeKg += burn * dt * fuel.sootKgKg;
  const gasHeatCapacity = Math.max(room.volume * MODEL.airDensityKgM3 * MODEL.airSpecificHeatJkgK * 0.5, 1);
  const releasedEnergy = room.hrrW * dt;
  room.upperK = clamp(room.upperK + releasedEnergy * 0.55 * 0.8 / gasHeatCapacity, MODEL.ambientK, 1800);
  room.lowerK = clamp(room.lowerK + releasedEnergy * 0.55 * 0.2 / gasHeatCapacity, MODEL.ambientK, 1200);
  const wallCapacity = wallProperties(room).effectiveHeatCapacityJm2K * Math.max(room.w * room.h * 2, 8);
  room.surfaceK = clamp(room.surfaceK + releasedEnergy * 0.25 / wallCapacity, MODEL.ambientK, 1100);
  return room.hrrW;
}

function heatTransfer(room, dt) {
  const averageK = (room.upperK + room.lowerK) / 2;
  const wall = wallProperties(room);
  const exposedArea = Math.max(room.w * room.h * 2, 8);
  const convectiveW = (averageK - room.surfaceK) * wall.heatTransferWm2K * exposedArea;
  const radiativeW = wall.emissivity * 5.670374419e-8 * exposedArea * (averageK ** 4 - room.surfaceK ** 4);
  const qToSurface = (convectiveW + radiativeW) * dt;
  const surfaceCapacity = Math.max(wall.effectiveHeatCapacityJm2K * exposedArea, 20_000);
  const ambientLoss = Math.max(0, room.surfaceK - MODEL.ambientK) * wall.heatTransferWm2K * exposedArea * 0.08 * dt;
  room.surfaceK = clamp(room.surfaceK + (qToSurface - ambientLoss) / surfaceCapacity, MODEL.ambientK, 1100);
  const throughWallEnergy = (room.surfaceK - room.exteriorSurfaceK) * wall.heatTransferWm2K * exposedArea * 0.16 * dt;
  const exteriorLoss = Math.max(0, room.exteriorSurfaceK - MODEL.ambientK) * wall.heatTransferWm2K * exposedArea * 0.1 * dt;
  room.exteriorSurfaceK = clamp(room.exteriorSurfaceK + (throughWallEnergy - exteriorLoss) / surfaceCapacity, MODEL.ambientK, 1100);
  room.upperK = clamp(room.upperK - qToSurface * 0.72 / Math.max(room.volume * MODEL.airDensityKgM3 * MODEL.airSpecificHeatJkgK * 0.5, 1), MODEL.ambientK - 2, 1800);
  room.lowerK = clamp(room.lowerK - qToSurface * 0.28 / Math.max(room.volume * MODEL.airDensityKgM3 * MODEL.airSpecificHeatJkgK * 0.5, 1), MODEL.ambientK - 2, 1200);
  const fuel = fuelProperties(room);
  const evaporatedRetainedKg = Math.min(room.waterRetainedKg, Math.max(0, room.surfaceK - 373) * exposedArea * 0.00001 * dt);
  if (evaporatedRetainedKg > 0) {
    room.waterRetainedKg -= evaporatedRetainedKg;
    room.waterVapourKg += evaporatedRetainedKg;
    room.surfaceK = Math.max(MODEL.ambientK, room.surfaceK - evaporatedRetainedKg * 2.26e6 / surfaceCapacity);
  }
  const wettingFactor = 1 / (1 + room.waterRetainedKg / Math.max(room.w * room.h * 0.2, 0.1));
  const pyrolysis = room.surfaceK > fuel.pyrolysisK && room.fuelKg > 0
    ? Math.min((room.surfaceK - fuel.pyrolysisK) * fuel.pyrolysisKgSK * wettingFactor * dt, room.fuelKg * 0.0002) : 0;
  if (pyrolysis > 0) {
    room.fuelKg = Math.max(0, room.fuelKg - pyrolysis);
    if (room.fireActive) room.smokeKg += pyrolysis * 0.025;
  }
}

export function applyWaterPulse(sim, litersPerMinute, targetId = sim.selectedRoomId, external = false, durationSeconds = 3) {
  const room = sim.compartments.find((c) => c.id === targetId);
  if (!room || litersPerMinute <= 0) return { appliedLiters: 0, target: null };
  const appliedLiters = litersPerMinute / 60 * durationSeconds;
  const waterKg = appliedLiters;
  const latentHeatJkg = 2.26e6;
  const sensibleHeatJkgK = 4180;
  const contactFraction = external ? 0.36 : 0.58;
  const evaporatedKg = Math.min(waterKg * contactFraction, room.hrrW > 0 ? waterKg * 0.7 : waterKg * 0.38);
  const gasEvaporationKg = external ? evaporatedKg * 0.08 : evaporatedKg * 0.85;
  const removedGasHeat = gasEvaporationKg * (latentHeatJkg + sensibleHeatJkgK * Math.max(0, (room.upperK + room.lowerK) / 2 - 373));
  const roomSurfaceWaterKg = external ? waterKg * 0.1 : waterKg - gasEvaporationKg;
  const exposedSurfaceWaterKg = external ? waterKg - roomSurfaceWaterKg : 0;
  const surfaceTemperature = external ? room.exteriorSurfaceK : room.surfaceK;
  const surfaceHeat = roomSurfaceWaterKg * sensibleHeatJkgK * Math.max(0, surfaceTemperature - 293);
  const roomHeatCapacity = room.volume * MODEL.airDensityKgM3 * MODEL.airSpecificHeatJkgK;
  const surfaceHeatCapacity = Math.max(wallProperties(room).effectiveHeatCapacityJm2K * Math.max(room.w * room.h * 2, 8), 20_000);
  room.upperK = clamp(room.upperK - removedGasHeat * 0.72 / Math.max(roomHeatCapacity * 0.5, 1), MODEL.ambientK, 1800);
  room.lowerK = clamp(room.lowerK - removedGasHeat * 0.28 / Math.max(roomHeatCapacity * 0.5, 1), MODEL.ambientK, 1200);
  if (external) {
    room.exteriorSurfaceK = clamp(room.exteriorSurfaceK - (surfaceHeat + evaporatedKg * latentHeatJkg) / surfaceHeatCapacity, MODEL.ambientK, 1100);
    room.surfaceK = clamp(room.surfaceK - (surfaceHeat + evaporatedKg * latentHeatJkg) * 0.04 / surfaceHeatCapacity, MODEL.ambientK, 1100);
    room.exteriorWaterKg += exposedSurfaceWaterKg;
    room.waterRetainedKg += roomSurfaceWaterKg;
    room.waterVapourKg += gasEvaporationKg;
  } else {
    room.surfaceK = clamp(room.surfaceK - (surfaceHeat + (evaporatedKg - gasEvaporationKg) * latentHeatJkg) / surfaceHeatCapacity, MODEL.ambientK, 1100);
    room.waterVapourKg += gasEvaporationKg;
    room.waterRetainedKg += Math.max(0, waterKg - evaporatedKg);
  }
  sim.waterAppliedL += appliedLiters;
  return { appliedLiters, target: room };
}

export function startWaterApplication(sim, litersPerMinute, targetId = sim.selectedRoomId, external = false) {
  const room = sim.compartments.find((item) => item.id === targetId);
  if (!room || litersPerMinute <= 0) return null;
  sim.waterApplication = { litersPerMinute, targetId, external, remainingSeconds: 3 };
  return { scheduledLiters: litersPerMinute / 20, target: room };
}

export function stepSimulation(sim, dt = MODEL.timestepSeconds) {
  const flows = solvePressureNetwork(sim);
  sim.lastFlows = flows;
  transport(sim, flows, dt);
  for (const room of sim.compartments) {
    if (sim.waterApplication && room.id === sim.waterApplication.targetId) {
      const duration = Math.min(dt, sim.waterApplication.remainingSeconds);
      applyWaterPulse(sim, sim.waterApplication.litersPerMinute, room.id, sim.waterApplication.external, duration);
      sim.waterApplication.remainingSeconds -= duration;
      if (sim.waterApplication.remainingSeconds <= 0) sim.waterApplication = null;
    }
    applyFire(room, dt);
    heatTransfer(room, dt);
    const smokeDensity = room.smokeKg / Math.max(room.volume, 1);
    room.layerDepthM = room.height * clamp(smokeDensity / MODEL.smokeInventoryReferenceKgM3, 0, 1);
    room.pressurePa = clamp(room.pressurePa, -MODEL.maxPressurePa, MODEL.maxPressurePa);
  }
  sim.elapsedSeconds += dt;
  sim.history.push({
    time: sim.elapsedSeconds,
    upperK: selectedCompartment(sim).upperK,
    lowerK: selectedCompartment(sim).lowerK
  });
  if (sim.history.length > 420) sim.history.shift();
  return sim;
}

export function refreshPressure(sim) {
  const flows = solvePressureNetwork(sim);
  sim.lastFlows = flows;
  return flows;
}

export function smokeFilledPercent(room) {
  return clamp(room.smokeKg / Math.max(room.volume * MODEL.smokeInventoryReferenceKgM3, 1e-6) * 100, 0, 100);
}

export function smokeClearedPercent(sim, room) {
  const baseline = room.smokeBaselineKg;
  if (baseline <= 1e-9) return null;
  return clamp((baseline - room.smokeKg) / baseline * 100, 0, 100);
}

export function captureSmokeBaseline(sim, roomId = sim.selectedRoomId) {
  const room = sim.compartments.find((item) => item.id === roomId);
  if (!room) return null;
  room.smokeBaselineKg = room.smokeKg;
  sim.buildingSmokeBaselineKg = sim.compartments.reduce((sum, item) => sum + item.smokeKg, 0);
  return { roomBaselineKg: room.smokeBaselineKg, buildingBaselineKg: sim.buildingSmokeBaselineKg };
}

export function buildingSmokeClearedPercent(sim) {
  const baseline = sim.buildingSmokeBaselineKg;
  if (baseline <= 1e-9) return null;
  const current = sim.compartments.reduce((sum, room) => sum + room.smokeKg, 0);
  return clamp((baseline - current) / baseline * 100, 0, 100);
}

export function totalState(sim) {
  return sim.compartments.reduce((totals, room) => {
    totals.smokeKg += room.smokeKg;
    totals.oxygenKg += room.oxygenKg;
    totals.fuelKg += room.fuelKg;
    totals.hrrW += room.hrrW;
    totals.vapourKg += room.waterVapourKg;
    totals.retainedWaterKg += room.waterRetainedKg;
    totals.exteriorWaterKg += room.exteriorWaterKg;
    return totals;
  }, { smokeKg: 0, oxygenKg: 0, fuelKg: 0, hrrW: 0, vapourKg: 0, retainedWaterKg: 0, exteriorWaterKg: 0 });
}

export function flowSummary(sim, roomId = sim.selectedRoomId) {
  const room = sim.compartments.find((item) => item.id === roomId);
  if (!room) return { inlet: 0, outlet: 0, net: 0 };
  const flows = sim.lastFlows ?? [];
  let inlet = 0, outlet = 0;
  for (const { opening, flowM3s } of flows) {
    if (opening.a === roomId) flowM3s < 0 ? inlet += -flowM3s : outlet += flowM3s;
    else if (opening.b === roomId) flowM3s > 0 ? inlet += flowM3s : outlet += -flowM3s;
  }
  if (sim.fan.enabled && sim.fan.roomId === roomId) inlet += fanSourceFlow(sim);
  return { inlet, outlet, net: inlet - outlet };
}

export function buildingFlowSummary(sim) {
  let inlet = sim.fan.enabled ? fanSourceFlow(sim) : 0, outlet = 0;
  for (const { opening, flowM3s } of sim.lastFlows ?? []) {
    if (opening.a === 'outside') flowM3s >= 0 ? inlet += flowM3s : outlet -= flowM3s;
    else if (opening.b === 'outside') flowM3s >= 0 ? outlet += flowM3s : inlet -= flowM3s;
  }
  return { inlet, outlet };
}
