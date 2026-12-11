import test from 'node:test';
import assert from 'node:assert/strict';
import { getBuilding } from '../src/buildings.js';
import { applyWaterPulse, buildingFlowSummary, buildingSmokeClearedPercent, captureSmokeBaseline, createSimulation, flowSummary, FUEL_PROPERTIES, MODEL, refreshPressure, selectedCompartment, smokeClearedPercent, smokeFilledPercent, startWaterApplication, stepSimulation, totalState, WALL_PROPERTIES } from '../src/physics.js';

test('building catalog provides floors, positive room volumes and connected openings', () => {
  for (const id of ['semi', 'bungalow', 'terrace', 'hmo', 'office', 'commercial', 'apartment', 'warehouse', 'basement']) {
    const building = getBuilding(id);
    assert.ok(building.rooms.length > 0, id);
    assert.ok(building.rooms.every((room) => room.volume > 0 && room.height > 0), id);
    const roomIds = new Set(building.rooms.map((room) => room.id));
    assert.ok(building.openings.every((opening) => opening.a === 'outside' || roomIds.has(opening.a)), id);
    assert.ok(building.openings.every((opening) => opening.b === 'outside' || roomIds.has(opening.b)), id);
  }
});

test('floor plans contain no overlapping rooms and layouts assign material properties', () => {
  for (const id of ['semi', 'bungalow', 'terrace', 'hmo', 'office', 'commercial', 'apartment', 'warehouse', 'basement']) {
    const building = getBuilding(id);
    for (let i = 0; i < building.rooms.length; i += 1) {
      const a = building.rooms[i];
      assert.ok(WALL_PROPERTIES[a.material], `${id}: ${a.material}`);
      assert.ok(FUEL_PROPERTIES[a.fuelType], `${id}: ${a.fuelType}`);
      for (const b of building.rooms.slice(i + 1)) {
        if (a.floor !== b.floor) continue;
        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert.ok(overlapX <= 0 || overlapY <= 0, `${id}: ${a.id} overlaps ${b.id}`);
      }
    }
  }
});

test('closed interior doors restrict exchange and opening one enables pressure-driven flow', () => {
  const sim = createSimulation(getBuilding('semi'));
  sim.fan.enabled = true;
  sim.fan.roomId = 'living-0';
  const door = sim.openings.find((opening) => opening.id === 'door-living-0');
  door.open = false;
  refreshPressure(sim);
  const closedFlow = Math.abs(sim.lastFlows.find((item) => item.opening.id === door.id).flowM3s);
  door.open = true;
  refreshPressure(sim);
  const openFlow = Math.abs(sim.lastFlows.find((item) => item.opening.id === door.id).flowM3s);
  assert.ok(openFlow > closedFlow * 5);
  assert.ok(flowSummary(sim, 'living-0').outlet >= 0);
});

test('combustion consumes fuel and oxygen while adding heat and smoke', () => {
  const sim = createSimulation(getBuilding('bungalow'));
  const fireRoom = selectedCompartment(sim);
  const fuel = fireRoom.fuelKg, oxygen = fireRoom.oxygenKg;
  stepSimulation(sim);
  assert.ok(fireRoom.fuelKg < fuel);
  assert.ok(fireRoom.oxygenKg < oxygen);
  assert.ok(fireRoom.hrrW > 0);
  assert.ok(fireRoom.smokeKg > 0);
  assert.ok(fireRoom.upperK > MODEL.ambientK);
});

test('water pulse adds vapour and retained water and removes sensible heat', () => {
  const sim = createSimulation(getBuilding('bungalow'));
  const room = selectedCompartment(sim);
  const upperBefore = room.upperK;
  const result = applyWaterPulse(sim, 240, room.id);
  assert.equal(result.appliedLiters, 12);
  assert.ok(room.waterVapourKg > 0);
  assert.ok(room.waterRetainedKg > 0);
  assert.ok(room.upperK < upperBefore);
});

test('smoke-filled measure is concentration/volume based and bounded', () => {
  const sim = createSimulation(getBuilding('bungalow'));
  const room = selectedCompartment(sim);
  assert.equal(smokeFilledPercent(room), 0);
  room.smokeKg = room.volume * 0.01;
  assert.equal(smokeFilledPercent(room), 100);
  room.smokeKg *= 2;
  assert.equal(smokeFilledPercent(room), 100);
});

test('smoke-cleared measure uses a selected-room baseline', () => {
  const sim = createSimulation(getBuilding('bungalow'));
  const room = selectedCompartment(sim);
  room.smokeKg = 2;
  assert.deepEqual(captureSmokeBaseline(sim, room.id), { roomBaselineKg: 2, buildingBaselineKg: 2 });
  room.smokeKg = 1;
  assert.equal(smokeClearedPercent(sim, room), 50);
  assert.equal(buildingSmokeClearedPercent(sim), 50);
});

test('water application is distributed over simulation steps', () => {
  const sim = createSimulation(getBuilding('bungalow'));
  const room = selectedCompartment(sim);
  room.fireActive = false;
  room.upperK = 500;
  room.lowerK = 450;
  const before = room.upperK;
  startWaterApplication(sim, 240, room.id);
  assert.equal(room.upperK, before);
  stepSimulation(sim);
  assert.ok(room.upperK < before);
  assert.ok(sim.waterAppliedL > 0 && sim.waterAppliedL < 12);
});

test('external water cools the exposed face with a smaller interior gas-temperature effect', () => {
  const internal = createSimulation(getBuilding('bungalow'));
  const external = createSimulation(getBuilding('bungalow'));
  const internalRoom = selectedCompartment(internal);
  const externalRoom = selectedCompartment(external);
  for (const room of [internalRoom, externalRoom]) {
    room.upperK = 700;
    room.lowerK = 500;
    room.surfaceK = 500;
    room.exteriorSurfaceK = 500;
    room.fireActive = false;
  }
  applyWaterPulse(internal, 240, internalRoom.id, false);
  applyWaterPulse(external, 240, externalRoom.id, true);
  assert.ok(internalRoom.upperK < externalRoom.upperK);
  assert.ok(externalRoom.exteriorSurfaceK < 500);
  assert.ok(externalRoom.waterVapourKg < internalRoom.waterVapourKg);
});

test('fan angle and stand-off reduce the illustrative source pressure', () => {
  const sim = createSimulation(getBuilding('bungalow'));
  sim.fan.enabled = true;
  sim.fan.roomId = 'living-0';
  sim.openings.find((opening) => opening.id === 'win-front-0').open = true;
  sim.fan.distanceM = 0.5;
  sim.fan.angle = 0;
  refreshPressure(sim);
  const aligned = sim.compartments.find((room) => room.id === 'living-0').pressurePa;
  sim.fan.distanceM = 3.5;
  sim.fan.angle = 45;
  refreshPressure(sim);
  const offset = sim.compartments.find((room) => room.id === 'living-0').pressurePa;
  assert.ok(aligned > offset);
});

test('openings carry a pressure-driven fan flow and closing them changes the path', () => {
  const sim = createSimulation(getBuilding('bungalow'));
  sim.fan.enabled = true;
  sim.fan.roomId = 'living-0';
  const exhaust = sim.openings.find((opening) => opening.id === 'win-front-0');
  exhaust.open = true;
  refreshPressure(sim);
  const openFlow = Math.abs(sim.lastFlows.find((item) => item.opening.id === exhaust.id).flowM3s);
  const buildingFlow = buildingFlowSummary(sim);
  assert.ok(buildingFlow.inlet > 0);
  assert.ok(Math.abs(buildingFlow.inlet - buildingFlow.outlet) < 0.1);
  assert.ok(flowSummary(sim, 'living-0').inlet > 0);
  exhaust.open = false;
  refreshPressure(sim);
  const closedFlow = Math.abs(sim.lastFlows.find((item) => item.opening.id === exhaust.id).flowM3s);
  assert.ok(openFlow > closedFlow * 5);
  assert.ok(sim.compartments.find((room) => room.id === 'living-0').pressurePa > 0);
});

test('pressure network remains finite for fan and wind operating together', () => {
  const sim = createSimulation(getBuilding('apartment'));
  sim.fan.enabled = true;
  sim.fan.roomId = 'flat-0';
  sim.wind = { speed: 12, direction: 90 };
  refreshPressure(sim);
  for (const room of sim.compartments) assert.ok(Number.isFinite(room.pressurePa));
  for (const flow of sim.lastFlows) assert.ok(Number.isFinite(flow.flowM3s));
  const totals = totalState(sim);
  assert.ok(Number.isFinite(totals.oxygenKg));
});

test('multi-storey run remains numerically finite through sustained fire and ventilation', () => {
  const sim = createSimulation(getBuilding('apartment'));
  sim.fan.enabled = true;
  sim.fan.roomId = 'flat-0';
  sim.wind = { speed: 8, direction: 180 };
  for (const opening of sim.openings) {
    if (opening.type === 'door' || opening.type === 'window') opening.open = true;
  }
  for (let i = 0; i < 240; i += 1) stepSimulation(sim);
  for (const room of sim.compartments) {
    assert.ok(Number.isFinite(room.upperK) && room.upperK >= 0);
    assert.ok(Number.isFinite(room.lowerK) && room.lowerK >= 0);
    assert.ok(Number.isFinite(room.surfaceK) && room.surfaceK >= 0);
    assert.ok(room.oxygenKg >= 0 && room.smokeKg >= 0 && room.fuelKg >= 0);
  }
});
