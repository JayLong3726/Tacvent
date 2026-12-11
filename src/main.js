import { BUILDINGS, getBuilding } from './buildings.js';
import { buildingFlowSummary, buildingSmokeClearedPercent, captureSmokeBaseline, createSimulation, flowSummary, fanSourceFlow, MODEL, refreshPressure, selectedCompartment, smokeClearedPercent, smokeFilledPercent, startWaterApplication, stepSimulation, totalState } from './physics.js';
import { createRenderer } from './render.js';

const $ = (selector) => document.querySelector(selector);
const canvas = $('#simulation-canvas');
const renderer = createRenderer(canvas);
const state = { buildingId: BUILDINGS[0].id, layout: null, sim: null, view: 'plan', floor: 0, placementMode: 'select', speed: 1, visualIntensity: 1, overlays: { smoke: true, airflow: true, thermal: false, pressure: false, oxygen: false, water: false, tic: false }, frame: 0, lastFrame: 0, accumulator: 0, lastUi: 0, log: [] };
const phaseCopy = {
  1: 'Phase labels are retained as a training selector only. Service-specific procedures have not been supplied and are not encoded.',
  2: 'Phase labels are retained as a training selector only. Service-specific procedures have not been supplied and are not encoded.',
  3: 'Phase labels are retained as a training selector only. Service-specific procedures have not been supplied and are not encoded.'
};

function formatTime(seconds) {
  const whole = Math.floor(seconds);
  return `${String(Math.floor(whole / 60)).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}`;
}

function addLog(text) {
  state.log.unshift({ time: formatTime(state.sim.elapsedSeconds), text });
  state.log = state.log.slice(0, 14);
  renderLog();
}

function renderLog() {
  $('#event-log').innerHTML = state.log.map((item) => `<li><time>${item.time}</time><span>${item.text}</span></li>`).join('');
}

function loadBuilding(id, log = true) {
  state.buildingId = id;
  state.layout = getBuilding(id);
  state.floor = 0;
  state.placementMode = 'select';
  state.speed = 1;
  state.sim = createSimulation(state.layout);
  $('#run-label').textContent = 'START';
  $('#run-icon').textContent = '▶';
  $('#run-state').textContent = 'SIMULATION PAUSED';
  $('#run-state').classList.remove('running');
  $('#speed-select').value = '1';
  $('#fan-toggle').checked = false;
  $('#fan-setting').value = '60';
  $('#fan-setting-readout').textContent = '60%';
  $('#fan-angle').value = '0';
  $('#fan-angle-readout').textContent = '0°';
  $('#fan-distance').value = '1';
  $('#fan-distance-readout').textContent = '1.0 m';
  $('#wind-speed').value = '0';
  $('#wind-readout').textContent = '0 m/s';
  $('#wind-direction').value = '0';
  $('#water-rate').value = '0';
  $('#water-readout').textContent = '0 L/min';
  document.querySelectorAll('[data-placement]').forEach((item) => item.classList.toggle('active', item.dataset.placement === 'select'));
  refreshPressure(state.sim);
  populateFloors();
  populateRoomSelectors();
  populateOpeningList();
  updateEverything();
  if (log) addLog(`Loaded ${state.layout.name.toLowerCase()} layout.`);
  state.sim.history = [{ time: 0, upperK: selectedCompartment(state.sim).upperK, lowerK: selectedCompartment(state.sim).lowerK }];
}

function populateFloors() {
  const select = $('#floor-select');
  select.innerHTML = state.layout.floors.map((floor) => `<option value="${floor.id}">${floor.name}</option>`).join('');
  select.value = String(state.floor);
}

function populateRoomSelectors() {
  const rooms = state.layout.rooms;
  const options = rooms.map((room) => `<option value="${room.id}">${room.name} · ${state.layout.floors[room.floor]?.name ?? 'Floor'}</option>`).join('');
  $('#fan-room').innerHTML = options;
  $('#water-target').value = 'selected';
}

function populateOpeningList() {
  const openings = state.sim.openings.filter((item) => item.type === 'door' || item.type === 'window');
  $('#opening-list').innerHTML = openings.map((opening) => {
    const flow = state.sim.lastFlows.find((item) => item.opening.id === opening.id)?.flowM3s ?? 0;
    const boundary = opening.a === 'outside' || opening.b === 'outside';
    const intoBuilding = opening.a === 'outside' ? flow > 0 : opening.b === 'outside' ? flow < 0 : false;
    const flowText = `${boundary ? intoBuilding ? 'IN' : 'OUT' : flow >= 0 ? 'A→B' : 'B→A'} ${Math.abs(flow).toFixed(2)} m³/s`;
    return `<div class="opening-row"><span>${opening.label}<small>${flowText}</small></span><button data-opening="${opening.id}" class="${opening.open ? 'open' : ''}">${opening.open ? 'OPEN' : 'CLOSED'}</button></div>`;
  }).join('');
  $('#opening-list').querySelectorAll('[data-opening]').forEach((button) => button.addEventListener('click', () => toggleOpening(button.dataset.opening)));
}

function toggleOpening(id) {
  const opening = state.sim.openings.find((item) => item.id === id);
  if (!opening) return;
  opening.open = !opening.open;
  refreshPressure(state.sim);
  populateOpeningList();
  addLog(`${opening.label} ${opening.open ? 'opened' : 'closed'}.`);
  updateEverything();
}

function selectedRoom() {
  return selectedCompartment(state.sim);
}

function updateCanvas() {
  renderer.setState({ layout: state.layout, sim: state.sim, view: state.view, floor: state.floor, overlays: state.overlays, intensity: state.visualIntensity });
  renderer.render(performance.now());
  $('#view-title').textContent = state.view === 'plan'
    ? `${state.layout.floors[state.floor]?.name.toUpperCase()} · TACTICAL PLAN`
    : state.view === 'section' ? `${selectedRoom().name.toUpperCase()} · VERTICAL SECTION` : 'BUILDING-WIDE VERTICAL SECTION';
  const hints = {
    select: 'Select a room · Click a door or window to open / close it',
    fire: 'PLACE FIRE · Click inside a room to position and ignite it',
    fan: 'PLACE FAN · Click inside a room to position the fan inlet'
  };
  $('#canvas-hint').textContent = state.view === 'plan' ? hints[state.placementMode] : 'Switch to PLAN to place equipment or adjust openings';
}

function updateMeasurements() {
  const room = selectedRoom();
  const flow = flowSummary(state.sim, room.id);
  const oxygen = room.oxygenKg / Math.max(room.volume * MODEL.airDensityKgM3, 1) * 100;
  $('#measure-upper').textContent = `${Math.round(room.upperK - 273.15)} °C`;
  $('#measure-lower').textContent = `${Math.round(room.lowerK - 273.15)} °C`;
  $('#measure-oxygen').textContent = `${oxygen.toFixed(1)} %`;
  $('#measure-layer').textContent = `${room.layerDepthM.toFixed(2)} m`;
  $('#measure-pressure').textContent = `${room.pressurePa >= 0 ? '+' : ''}${room.pressurePa.toFixed(1)} Pa`;
  $('#measure-flow').textContent = `${(flow.inlet + flow.outlet).toFixed(2)} m³/s`;
  $('#measure-inlet-exhaust').textContent = `${flow.inlet.toFixed(2)} / ${flow.outlet.toFixed(2)} m³/s`;
  $('#measure-hrr').textContent = `${(room.hrrW / 1e6).toFixed(2)} MW`;
  $('#measure-surface').textContent = `${Math.round(room.surfaceK - 273.15)} °C`;
  $('#measure-vapour').textContent = `${room.waterVapourKg.toFixed(2)} kg`;
  $('#measure-water-retained').textContent = `${room.waterRetainedKg.toFixed(1)} / ${room.exteriorWaterKg.toFixed(1)} kg`;
  $('#measure-filled').textContent = `${smokeFilledPercent(room).toFixed(0)} %`;
  const cleared = smokeClearedPercent(state.sim, room);
  $('#measure-cleared').textContent = cleared === null ? 'Set baseline' : `${cleared.toFixed(0)} %`;
  const building = totalState(state.sim);
  const buildingVolume = state.sim.compartments.reduce((sum, item) => sum + item.volume, 0);
  const weighted = (key) => state.sim.compartments.reduce((sum, item) => sum + item[key] * item.volume, 0) / Math.max(buildingVolume, 1);
  const buildingFlow = buildingFlowSummary(state.sim);
  $('#measure-building-gases').textContent = `${Math.round(weighted('upperK') - 273.15)} / ${Math.round(weighted('lowerK') - 273.15)} °C`;
  $('#measure-building-surface').textContent = `${Math.round(weighted('surfaceK') - 273.15)} °C`;
  $('#measure-building-o2').textContent = `${(building.oxygenKg / Math.max(buildingVolume * MODEL.airDensityKgM3, 1) * 100).toFixed(1)} %`;
  $('#measure-building-layer').textContent = `${weighted('layerDepthM').toFixed(2)} m`;
  $('#measure-building-pressure').textContent = `${weighted('pressurePa').toFixed(1)} Pa`;
  $('#measure-building-flow').textContent = `${buildingFlow.inlet.toFixed(2)} / ${buildingFlow.outlet.toFixed(2)} m³/s`;
  $('#measure-building-hrr').textContent = `${(building.hrrW / 1e6).toFixed(2)} MW`;
  $('#measure-building-smoke').textContent = `${building.smokeKg.toFixed(2)} kg`;
  $('#measure-building-fuel').textContent = `${building.fuelKg.toFixed(1)} kg`;
  $('#measure-building-vapour').textContent = `${building.vapourKg.toFixed(2)} kg`;
  const buildingCleared = buildingSmokeClearedPercent(state.sim);
  $('#measure-building-cleared').textContent = buildingCleared === null ? 'Set baseline' : `${buildingCleared.toFixed(0)} %`;
  $('#selected-room').textContent = `${room.name} · ${state.layout.floors[room.floor]?.name ?? 'Floor'}`;
  $('#scenario-title').textContent = state.layout.name;
  $('#scenario-subtitle').textContent = `${state.layout.floors[room.floor]?.name ?? 'Floor'} · ${room.name}`;
  $('#fuel-readout').textContent = `${room.fuelKg.toFixed(1)} kg`;
  $('#fuel-meter').style.width = `${Math.max(0, room.fuelKg / Math.max(room.fuelInitialKg, 1) * 100)}%`;
  $('#fire-status').textContent = room.fuelKg <= 0 ? 'FUEL SPENT' : room.fireActive && room.hrrW > 0 ? 'BURNING' : room.fireActive ? 'O₂ LIMITED' : 'NO FIRE';
  $('#fire-status').classList.toggle('off', !room.fireActive || room.fuelKg <= 0);
  $('#fire-toggle').checked = room.fireActive;
  const firePosition = room.firePoint ? `Fire position · ${room.name} · ${(room.firePoint.x * 100).toFixed(0)}%, ${(room.firePoint.y * 100).toFixed(0)}%` : 'No fire in selected compartment';
  $('#fire-location').textContent = firePosition;
  $('#sim-time').textContent = formatTime(state.sim.elapsedSeconds);
  $('#clock-readout').textContent = formatTime(state.sim.elapsedSeconds);
  $('#time-progress').style.width = `${(state.sim.elapsedSeconds % 600) / 6}%`;
  const fanOn = state.sim.fan.enabled;
  $('#fan-status').textContent = fanOn ? 'Forced inlet active' : 'Fan off';
  const fanRoom = state.layout.rooms.find((item) => item.id === state.sim.fan.roomId);
  const fanPoint = state.sim.fan.point;
  $('#fan-position').textContent = fanOn && fanRoom && fanPoint
    ? `Position · ${fanRoom.name} · ${(fanPoint.x * 100).toFixed(0)}%, ${(fanPoint.y * 100).toFixed(0)}% in room`
    : 'Place the fan on the plan with PLACE FAN.';
  const totals = building;
  const fanEstimate = fanSourceFlow(state.sim);
  $('#fan-effect').textContent = fanOn
    ? `Illustrative ${fanEstimate.toFixed(1)} m³/s inlet source · ${state.layout.rooms.find((item) => item.id === state.sim.fan.roomId)?.name ?? 'compartment'}`
    : 'No powered inlet. Openings and wind drive exchange.';
  drawChart();
  updateCanvas();
}

function drawChart() {
  const chart = $('#temperature-chart');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = chart.clientWidth, height = chart.clientHeight;
  chart.width = Math.max(1, width * dpr); chart.height = Math.max(1, height * dpr);
  const ctx = chart.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const values = state.sim.history;
  const maxK = Math.max(573, ...values.map((p) => p.upperK), ...values.map((p) => p.lowerK));
  const minK = 273;
  ctx.font = '8px "DM Mono",monospace';
  for (let i = 0; i < 3; i += 1) {
    const y = 8 + (height - 20) * i / 2;
    ctx.strokeStyle = 'rgba(150,165,158,.14)'; ctx.beginPath(); ctx.moveTo(27, y); ctx.lineTo(width - 4, y); ctx.stroke();
    ctx.fillStyle = '#7e8b87'; ctx.fillText(`${Math.round((maxK - (maxK - minK) * i / 2) - 273)}°`, 0, y + 3);
  }
  if (values.length < 2) return;
  const xFor = (i) => 28 + i / (values.length - 1) * (width - 34);
  const yFor = (k) => 8 + (maxK - k) / (maxK - minK) * (height - 20);
  ctx.strokeStyle = '#e8b876'; ctx.lineWidth = 1.7; ctx.beginPath();
  values.forEach((point, index) => index ? ctx.lineTo(xFor(index), yFor(point.upperK)) : ctx.moveTo(xFor(index), yFor(point.upperK)));
  ctx.stroke();
  ctx.strokeStyle = '#72b8c5'; ctx.lineWidth = 1; ctx.beginPath();
  values.forEach((point, index) => index ? ctx.lineTo(xFor(index), yFor(point.lowerK)) : ctx.moveTo(xFor(index), yFor(point.lowerK)));
  ctx.stroke();
}

function updateEverything() { updateMeasurements(); }

function animate(now) {
  const elapsed = Math.min((now - state.lastFrame) / 1000 || 0, 0.1);
  state.lastFrame = now;
  if (state.sim && !state.sim.paused) {
    state.accumulator += elapsed * state.speed;
    while (state.accumulator >= MODEL.timestepSeconds) {
      stepSimulation(state.sim);
      state.accumulator -= MODEL.timestepSeconds;
    }
  }
  if (now - state.lastUi > 160) {
    updateEverything();
    state.lastUi = now;
  } else if (state.sim && !state.sim.paused) {
    renderer.render(now);
  }
  state.frame = requestAnimationFrame(animate);
}

$('#building-select').innerHTML = BUILDINGS.map((item) => `<option value="${item.id}">${item.name}</option>`).join('');
$('#building-select').value = state.buildingId;
$('#building-select').addEventListener('change', (event) => loadBuilding(event.target.value));
$('#floor-select').addEventListener('change', (event) => {
  state.floor = Number(event.target.value);
  const firstRoom = state.sim.compartments.find((room) => room.floor === state.floor);
  if (firstRoom) state.sim.selectedRoomId = firstRoom.id;
  updateEverything();
});
$('#fan-room').addEventListener('change', (event) => { state.sim.fan.roomId = event.target.value; updateEverything(); });
document.querySelectorAll('[data-placement]').forEach((button) => button.addEventListener('click', () => {
  state.placementMode = button.dataset.placement;
  document.querySelectorAll('[data-placement]').forEach((item) => item.classList.toggle('active', item === button));
  updateCanvas();
}));
$('#speed-select').addEventListener('change', (event) => { state.speed = Number(event.target.value); });
$('#run-button').addEventListener('click', () => {
  state.sim.paused = !state.sim.paused;
  $('#run-label').textContent = state.sim.paused ? 'START' : 'PAUSE';
  $('#run-icon').textContent = state.sim.paused ? '▶' : 'Ⅱ';
  $('#run-state').textContent = state.sim.paused ? 'SIMULATION PAUSED' : 'SIMULATION RUNNING';
  $('#run-state').classList.toggle('running', !state.sim.paused);
  if (!state.sim.paused) addLog('Simulation started.');
});
$('#reset-button').addEventListener('click', () => loadBuilding(state.buildingId));
$('#fire-toggle').addEventListener('change', (event) => {
  const room = selectedRoom(); room.fireActive = event.target.checked;
  if (room.fireActive && room.fuelKg > 0) {
    room.firePoint ??= { x: 0.46, y: 0.57 };
    room.upperK = Math.max(room.upperK, 365);
    room.surfaceK = Math.max(room.surfaceK, 315);
    room.hrrW = Math.max(room.hrrW, 120_000);
  }
  addLog(`${room.name}: fire ${room.fireActive ? 'active' : 'suppressed / inactive'} (toggle).`); updateEverything();
});
$('#ignite-button').addEventListener('click', () => {
  const room = selectedRoom();
  if (room.fuelKg <= 0) { addLog(`${room.name}: no available fuel to ignite.`); return; }
  room.fireActive = true;
  room.firePoint ??= { x: 0.46, y: 0.57 };
  room.upperK = Math.max(room.upperK, 410);
  room.lowerK = Math.max(room.lowerK, 315);
  room.surfaceK = Math.max(room.surfaceK, 325);
  room.hrrW = Math.max(room.hrrW, 160_000);
  addLog(`Ignition initiated in ${room.name}.`); updateEverything();
});
$('#fan-toggle').addEventListener('change', (event) => {
  state.sim.fan.enabled = event.target.checked;
  refreshPressure(state.sim);
  addLog(`Approximate fan source ${event.target.checked ? 'enabled' : 'disabled'}.`);
  updateEverything();
});
$('#fan-setting').addEventListener('input', (event) => {
  state.sim.fan.setting = Number(event.target.value);
  $('#fan-setting-readout').textContent = `${event.target.value}%`;
  refreshPressure(state.sim); updateEverything();
});
$('#fan-angle').addEventListener('input', (event) => {
  state.sim.fan.angle = Number(event.target.value);
  $('#fan-angle-readout').textContent = `${event.target.value}°`; updateCanvas();
});
$('#fan-distance').addEventListener('input', (event) => {
  state.sim.fan.distanceM = Number(event.target.value);
  $('#fan-distance-readout').textContent = `${Number(event.target.value).toFixed(1)} m`;
  refreshPressure(state.sim); updateEverything();
});
$('#wind-speed').addEventListener('input', (event) => {
  state.sim.wind.speed = Number(event.target.value);
  $('#wind-readout').textContent = `${event.target.value} m/s`;
  refreshPressure(state.sim); updateEverything();
});
$('#wind-direction').addEventListener('change', (event) => { state.sim.wind.direction = Number(event.target.value); refreshPressure(state.sim); updateEverything(); });
$('#water-rate').addEventListener('input', (event) => { $('#water-readout').textContent = `${event.target.value} L/min`; });
$('#apply-water').addEventListener('click', () => {
  const rate = Number($('#water-rate').value);
  if (rate <= 0) { addLog('Set a water application rate above zero before applying.'); return; }
  const external = $('#water-target').value === 'external';
  const result = startWaterApplication(state.sim, rate, state.sim.selectedRoomId, external);
  if (!result) return;
  addLog(`${result.scheduledLiters.toFixed(1)} L ${external ? 'external surface-cooling' : 'internal gas/surface'} application scheduled for ${result.target.name} over 3 s of simulation time.`);
  updateEverything();
});
$('#visual-intensity').addEventListener('input', (event) => {
  state.visualIntensity = Number(event.target.value);
  $('#intensity-value').textContent = `${state.visualIntensity.toFixed(1)}×`; updateCanvas();
});
document.querySelectorAll('[data-overlay]').forEach((input) => input.addEventListener('change', () => {
  state.overlays[input.dataset.overlay] = input.checked; updateCanvas();
}));
document.querySelectorAll('.view-button').forEach((button) => button.addEventListener('click', () => {
  state.view = button.dataset.view;
  document.querySelectorAll('.view-button').forEach((item) => item.classList.toggle('active', item === button));
  updateCanvas();
}));
document.querySelectorAll('.phase-tab').forEach((button) => button.addEventListener('click', () => {
  document.querySelectorAll('.phase-tab').forEach((item) => item.classList.toggle('active', item === button));
  $('#phase-copy').textContent = phaseCopy[button.dataset.phase];
}));
$('#clear-log').addEventListener('click', () => { state.log = []; renderLog(); });
$('#set-smoke-baseline').addEventListener('click', () => {
  const baseline = captureSmokeBaseline(state.sim);
  if (!baseline || baseline.roomBaselineKg <= 0 && baseline.buildingBaselineKg <= 0) {
    addLog('Selected compartment has no smoke inventory; baseline not set.');
    return;
  }
  addLog(`Smoke inventory baseline captured: ${selectedRoom().name} ${baseline.roomBaselineKg.toFixed(3)} kg; building ${baseline.buildingBaselineKg.toFixed(3)} kg.`);
  updateEverything();
});
$('#fullscreen-button').addEventListener('click', async () => {
  if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
  else await document.exitFullscreen();
});
canvas.addEventListener('click', (event) => {
  const hit = renderer.hitTest(event.clientX, event.clientY);
  if (!hit) return;
  if (state.placementMode !== 'select') {
    if (state.view !== 'plan' || hit.type !== 'room') return;
    const room = state.sim.compartments.find((item) => item.id === hit.id);
    if (!room) return;
    state.sim.selectedRoomId = room.id;
    state.floor = room.floor;
    $('#floor-select').value = String(room.floor);
    if (state.placementMode === 'fire') {
      room.firePoint = { x: hit.nx, y: hit.ny };
      room.fireActive = true;
      if (room.hrrW <= 0) {
        room.upperK = Math.max(room.upperK, 365);
        room.lowerK = Math.max(room.lowerK, 305);
        room.surfaceK = Math.max(room.surfaceK, 310);
        room.hrrW = 120_000;
      }
      $('#fire-toggle').checked = true;
      addLog(`Fire positioned and ignited in ${room.name}.`);
    } else {
      state.sim.fan.roomId = room.id;
      state.sim.fan.point = { x: hit.nx, y: hit.ny };
      state.sim.fan.enabled = true;
      $('#fan-room').value = room.id;
      $('#fan-toggle').checked = true;
      refreshPressure(state.sim);
      addLog(`Fan positioned in ${room.name}.`);
    }
    state.placementMode = 'select';
    document.querySelectorAll('[data-placement]').forEach((item) => item.classList.toggle('active', item.dataset.placement === 'select'));
    updateEverything();
    return;
  }
  if (hit.type === 'room') {
    state.sim.selectedRoomId = hit.id;
    state.floor = state.sim.compartments.find((r) => r.id === hit.id).floor;
    $('#floor-select').value = String(state.floor);
    const fireTool = document.querySelector('[data-placement="fire"]');
    if (fireTool) fireTool.title = `Place fire in ${selectedRoom().name}`;
    updateEverything();
  } else if (hit.type === 'opening') toggleOpening(hit.id);
});
window.addEventListener('resize', () => { renderer.resize(); updateCanvas(); });

loadBuilding(state.buildingId, false);
addLog('Scenario ready. Simplified multi-zone model; results are illustrative.');
requestAnimationFrame(animate);
