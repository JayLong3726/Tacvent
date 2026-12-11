const rgb = (r, g, b) => `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let layout = null;
  let sim = null;
  let view = 'plan';
  let floor = 0;
  let overlays = { smoke: true, airflow: true, thermal: false, pressure: false, oxygen: false, water: false, tic: false };
  let intensity = 1;
  let hitTargets = [];
  let pixelRatio = 1;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(rect.width * pixelRatio));
    canvas.height = Math.max(1, Math.floor(rect.height * pixelRatio));
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  function setState(next) {
    ({ layout, sim, view, floor, overlays, intensity } = { ...{ layout, sim, view, floor, overlays, intensity }, ...next });
  }

  function roomColor(room) {
    let color = room.use === 'warehouse' ? [102, 104, 96]
      : room.use === 'kitchen' || room.use === 'service' ? [105, 101, 87]
        : room.use === 'living' || room.use === 'bedroom' || room.use === 'circulation' ? [113, 84, 58]
          : room.use === 'office' || room.use === 'commercial' ? [102, 94, 77] : [98, 91, 77];
    const mix = (target, amount) => {
      color = color.map((component, index) => component * (1 - amount) + target[index] * amount);
    };
    if (overlays.tic) {
      const t = clamp((room.surfaceK - 293) / 600, 0, 1);
      mix([40 + t * 210, 115 - t * 45, 165 - t * 120], 0.58);
    }
    if (overlays.thermal) {
      const t = clamp((room.upperK - 293) / 650, 0, 1);
      mix([65 + t * 170, 90 - t * 27, 105 - t * 65], 0.48);
    }
    if (overlays.oxygen) {
      const fraction = room.oxygenKg / Math.max(room.volume * 1.2, 1);
      const normalized = clamp(fraction / 0.232, 0, 1);
      mix([196 - normalized * 140, 62 + normalized * 95, 55 + normalized * 70], 0.46);
    }
    if (overlays.pressure) {
      const p = clamp(room.pressurePa / 180, -1, 1);
      mix(p >= 0 ? [171, 106, 220] : [70, 145, 210], Math.abs(p) * 0.56);
    }
    if (overlays.water) {
      const v = clamp(room.waterVapourKg / 2, 0, 1);
      mix([68 + v * 40, 100 + v * 70, 170 + v * 70], 0.5);
    }
    return rgb(...color);
  }

  function drawRoomAtmosphere(room, x, y, w, h, time) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x + 2, y + 2, w - 4, h - 4); ctx.clip();
    ctx.fillStyle = roomColor(room); ctx.fillRect(x, y, w, h);
    drawFloorTexture(room, x, y, w, h);
    if (overlays.thermal) {
      const heat = clamp((room.upperK - 293) / 650, 0, 0.82);
      if (heat > 0.01) {
        const hot = ctx.createRadialGradient(x + w * 0.5, y + h * 0.35, 1, x + w * 0.5, y + h * 0.45, Math.max(w, h) * 0.75);
        hot.addColorStop(0, `rgba(255,96,39,${heat * 0.44})`);
        hot.addColorStop(0.58, `rgba(228,92,42,${heat * 0.18})`);
        hot.addColorStop(1, 'rgba(190,72,38,0)');
        ctx.fillStyle = hot; ctx.fillRect(x, y, w, h);
      }
    }
    const smoke = clamp(room.smokeKg / Math.max(room.volume * 0.012, 0.01) * intensity, 0, 0.86);
    if (overlays.smoke && smoke > 0.01) {
      const depth = clamp(room.layerDepthM / room.height, 0, 0.92);
      const layerY = y + h * (1 - depth);
      const shift = Math.sin(time * 0.0018 + room.x * 2.1 + room.y) * h * 0.025;
      const gradient = ctx.createLinearGradient(0, y + shift, 0, y + h * 0.9);
      gradient.addColorStop(0, `rgba(186,190,177,${smoke * 0.7})`);
      gradient.addColorStop(Math.max(0.05, depth * 0.5), `rgba(117,126,118,${smoke * 0.82})`);
      gradient.addColorStop(Math.max(0.06, depth), `rgba(76,84,78,${smoke * 0.58})`);
      gradient.addColorStop(1, 'rgba(58,66,61,0)');
      ctx.fillStyle = gradient; ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = smoke * 0.17;
      for (let i = 0; i < 7; i += 1) {
        const cx = x + w * (0.12 + ((i * 37 + time * 0.006 * (i % 3 + 1)) % 78) / 100);
        const cy = layerY + h * (0.12 + ((i * 23 + Math.sin(time * 0.002 + i) * 5 + 15) % 35) / 100);
        const radius = Math.max(6, w * (0.12 + (i % 3) * 0.025));
        const puff = ctx.createRadialGradient(cx, cy, 1, cx, cy, radius);
        puff.addColorStop(0, 'rgba(206,207,191,.5)'); puff.addColorStop(1, 'rgba(155,164,151,0)');
        ctx.fillStyle = puff; ctx.beginPath(); ctx.ellipse(cx, cy, radius, radius * 0.47, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (room.fireActive && room.hrrW > 5000) {
      const firePoint = room.firePoint ?? { x: 0.46, y: 0.57 };
      const centerX = x + w * firePoint.x, centerY = y + h * firePoint.y;
      const flameSize = clamp(Math.sqrt(room.hrrW / 320_000), 0.25, 1.4);
      const flicker = 0.85 + Math.sin(time * 0.017 + room.x) * 0.12;
      const fire = ctx.createRadialGradient(centerX, centerY + h * 0.03, 1, centerX, centerY, Math.max(w, h) * 0.42 * flameSize);
      fire.addColorStop(0, `rgba(255,230,151,${0.46 * flicker})`);
      fire.addColorStop(0.23, `rgba(255,133,61,${0.38 * flicker})`);
      fire.addColorStop(0.55, `rgba(216,73,43,${0.2 * flicker})`);
      fire.addColorStop(1, 'rgba(216,73,43,0)');
      ctx.fillStyle = fire; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = '#ffc66a'; ctx.globalAlpha = 0.86;
      ctx.beginPath(); ctx.ellipse(centerX, centerY, Math.max(3, w * 0.045 * flameSize), Math.max(6, h * 0.12 * flameSize * flicker), -0.07, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (overlays.water && room.waterVapourKg > 0.05) {
      const veil = clamp(room.waterVapourKg / Math.max(room.volume * 0.008, 1), 0, 0.55);
      ctx.fillStyle = `rgba(119,185,225,${veil})`; ctx.fillRect(x, y, w, h);
    }
    if (room.exteriorWaterKg > 0.01) {
      ctx.strokeStyle = `rgba(92,184,231,${clamp(room.exteriorWaterKg / 8, 0.2, 0.9)})`;
      ctx.lineWidth = 3; ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    }
    if (overlays.water && room.waterRetainedKg > 0.05) {
      const damp = ctx.createRadialGradient(x + w * 0.58, y + h * 0.72, 1, x + w * 0.58, y + h * 0.72, Math.max(w, h) * 0.4);
      damp.addColorStop(0, `rgba(74,157,211,${clamp(room.waterRetainedKg / 16, 0.08, 0.36)})`);
      damp.addColorStop(1, 'rgba(74,157,211,0)');
      ctx.fillStyle = damp; ctx.fillRect(x, y, w, h);
    }
    ctx.restore();
  }

  function drawFloorTexture(room, x, y, w, h) {
    if (w < 35 || h < 30) return;
    ctx.save();
    ctx.globalAlpha = 0.16;
    if (room.material === 'masonry' || room.use === 'service') {
      ctx.strokeStyle = '#d1c5a5'; ctx.lineWidth = 0.9;
      const tile = Math.max(24, Math.min(42, w / 8));
      for (let tx = 0; tx < w; tx += tile) {
        ctx.beginPath(); ctx.moveTo(x + tx, y); ctx.lineTo(x + tx, y + h); ctx.stroke();
        const offset = Math.floor(tx / tile) % 2 ? tile / 2 : 0;
        for (let ty = offset; ty < h; ty += tile) {
          ctx.beginPath(); ctx.moveTo(x + tx, y + ty); ctx.lineTo(Math.min(x + w, x + tx + tile), y + ty); ctx.stroke();
        }
      }
    } else {
      ctx.strokeStyle = '#d2ae7b';
      ctx.lineWidth = 1;
      const boardHeight = Math.max(28, Math.min(42, h / 8));
      for (let ty = boardHeight; ty < h; ty += boardHeight) {
        ctx.beginPath(); ctx.moveTo(x, y + ty); ctx.lineTo(x + w, y + ty); ctx.stroke();
      }
      for (let tx = 64; tx < w; tx += 118) {
        const offset = Math.floor(tx / 118) % 2 ? boardHeight : 0;
        for (let ty = offset; ty < h; ty += boardHeight * 2) {
          ctx.beginPath(); ctx.moveTo(x + tx, y + ty); ctx.lineTo(x + tx, Math.min(y + h, y + ty + boardHeight * 3)); ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  function drawPlan(time) {
    const activeRooms = sim.compartments.filter((r) => r.floor === floor);
    const bounds = activeRooms.reduce((b, r) => ({ minX: Math.min(b.minX, r.x), minY: Math.min(b.minY, r.y), maxX: Math.max(b.maxX, r.x + r.w), maxY: Math.max(b.maxY, r.y + r.h) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
    const margin = 52, cw = canvas.clientWidth, ch = canvas.clientHeight - 8;
    const unit = Math.min((cw - margin * 2) / (bounds.maxX - bounds.minX), (ch - margin * 2) / (bounds.maxY - bounds.minY));
    const ox = (cw - (bounds.maxX - bounds.minX) * unit) / 2 - bounds.minX * unit;
    const oy = (ch - (bounds.maxY - bounds.minY) * unit) / 2 - bounds.minY * unit;
    const positions = new Map();
    hitTargets = [];

    for (const room of activeRooms) {
      const x = ox + room.x * unit, y = oy + room.y * unit, w = room.w * unit, h = room.h * unit;
      positions.set(room.id, { x, y, w, h });
      drawRoomAtmosphere(room, x, y, w, h, time);
      drawFurniture(room, x, y, w, h);
        ctx.strokeStyle = room.id === sim.selectedRoomId ? '#dfc58e' : '#343a35';
        ctx.lineWidth = room.id === sim.selectedRoomId ? 3 : 6;
      ctx.strokeRect(x, y, w, h);
      const label = room.name;
      ctx.fillStyle = 'rgba(12,18,18,.48)';
      ctx.fillRect(x + 6, y + 7, Math.min(w - 12, ctx.measureText(label).width + 18), 30);
      ctx.fillStyle = '#e0e6df'; ctx.font = '600 11px "DM Sans", sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      ctx.fillText(label, x + 12, y + 10, w - 24);
      ctx.fillStyle = '#a0aeaa'; ctx.font = '9px "DM Mono", monospace';
      ctx.fillText(`${room.volume.toFixed(0)} m³ · ${Math.round(room.upperK - 273.15)}°C`, x + 12, y + 25, w - 24);
      if (overlays.airflow && Math.abs(room.flowM3s) > 0.02) {
        drawFlowParticles(room, x, y, w, h, time);
      }
      if (overlays.oxygen) {
        const o2 = room.oxygenKg / Math.max(room.volume * 1.2, 1) * 100;
        ctx.fillStyle = '#e2e9df'; ctx.font = '9px "DM Mono", monospace'; ctx.fillText(`O₂ ${o2.toFixed(1)}%`, x + 12, y + h - 15);
      }
      if (overlays.pressure) {
        ctx.fillStyle = '#e3dcff'; ctx.font = '9px "DM Mono", monospace'; ctx.fillText(`${room.pressurePa >= 0 ? '+' : ''}${room.pressurePa.toFixed(0)} Pa`, x + 12, y + h - 15);
      }
      if (overlays.tic) {
        ctx.fillStyle = '#f2e7ca'; ctx.font = '9px "DM Mono", monospace'; ctx.fillText(`SURF ${Math.round(room.surfaceK - 273.15)}°C`, x + 12, y + h - 15);
      }
      hitTargets.push({ type: 'room', id: room.id, x, y, w, h });
    }
    const anchors = new Map();
    drawDoors(positions, unit, anchors);
    if (overlays.airflow) drawFlowPaths(positions, anchors, time);
    if (sim.fan.enabled) {
      const target = positions.get(sim.fan.roomId);
      if (target) {
        const fanPoint = sim.fan.point ?? { x: 0.1, y: 0.9 };
        const fx = target.x + target.w * fanPoint.x, fy = target.y + target.h * fanPoint.y;
        ctx.save(); ctx.translate(fx, fy); ctx.rotate(Number(sim.fan.angle) * Math.PI / 180);
        ctx.fillStyle = '#162729'; ctx.strokeStyle = '#7cd0da'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(-14, -10, 28, 20, 4); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(34, 0); ctx.stroke();
        ctx.fillStyle = '#d1e5e5'; ctx.font = '8px "DM Mono",monospace'; ctx.fillText('FAN', -10, 20);
        ctx.restore();
      }
    }
    drawBuildingShell(bounds, ox, oy, unit);
    if (overlays.pressure) drawPressureContours(activeRooms, positions);
  }

  function drawBuildingShell(bounds, ox, oy, unit) {
    const x = ox + bounds.minX * unit, y = oy + bounds.minY * unit;
    const w = (bounds.maxX - bounds.minX) * unit, h = (bounds.maxY - bounds.minY) * unit;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 7;
    ctx.strokeStyle = '#242925'; ctx.lineWidth = 10; ctx.strokeRect(x, y, w, h);
    ctx.restore();
    ctx.strokeStyle = '#b3aa8d'; ctx.lineWidth = 2.2; ctx.strokeRect(x, y, w, h);
  }

  function drawFurniture(room, x, y, w, h) {
    if (w < 100 || h < 70) return;
    ctx.save();
    ctx.globalAlpha = 0.94;
    ctx.fillStyle = '#75624d';
    ctx.strokeStyle = '#c1a782';
    ctx.lineWidth = 1.1;
    const item = (rx, ry, rw, rh, radius = 2) => {
      ctx.beginPath(); ctx.roundRect(x + w * rx, y + h * ry, w * rw, h * rh, radius); ctx.fill(); ctx.stroke();
    };
    if (room.use === 'living' || room.use === 'apartment') {
      ctx.fillStyle = '#8b7058'; ctx.strokeStyle = '#c2a887';
      item(0.04, 0.36, 0.45, 0.34, 8);
      ctx.fillStyle = '#a18a70';
      item(0.07, 0.39, 0.18, 0.13, 5); item(0.27, 0.39, 0.18, 0.13, 5);
      ctx.fillStyle = '#826b50'; item(0.56, 0.35, 0.2, 0.17, 7);
      ctx.fillStyle = '#9b7955'; item(0.12, 0.78, 0.3, 0.11, 4);
    } else if (room.use === 'bedroom') {
      ctx.fillStyle = '#70604d'; item(0.07, 0.12, 0.5, 0.59, 5);
      ctx.fillStyle = '#d0c3a9'; item(0.09, 0.15, 0.46, 0.52, 4);
      ctx.fillStyle = '#9f8b70'; item(0.11, 0.17, 0.18, 0.14, 4); item(0.34, 0.17, 0.18, 0.14, 4);
      ctx.fillStyle = '#77644c'; item(0.7, 0.17, 0.2, 0.16, 4);
    } else if (room.use === 'kitchen') {
      ctx.fillStyle = '#817866'; item(0.04, 0.1, 0.92, 0.16, 3);
      ctx.fillStyle = '#9a8d75'; item(0.61, 0.38, 0.28, 0.22, 4);
      ctx.strokeStyle = '#393a34'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x + w * 0.83, y + h * 0.18, 5, 0, Math.PI * 2); ctx.stroke();
    } else if (room.use === 'circulation' || room.use === 'stair') {
      ctx.strokeStyle = '#85918a';
      for (let i = 0; i < 6; i += 1) {
        const yy = y + h * (0.25 + i * 0.075);
        ctx.beginPath(); ctx.moveTo(x + w * 0.36, yy); ctx.lineTo(x + w * 0.68, yy); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(x + w * 0.51, y + h * 0.72); ctx.lineTo(x + w * 0.51, y + h * 0.3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + w * 0.48, y + h * 0.36); ctx.lineTo(x + w * 0.51, y + h * 0.3); ctx.lineTo(x + w * 0.54, y + h * 0.36); ctx.stroke();
    } else if (room.use === 'service') {
      item(0.1, 0.12, 0.46, 0.24, 5);
      item(0.68, 0.13, 0.2, 0.17, 3);
    } else if (room.use === 'office') {
      item(0.1, 0.18, 0.34, 0.21, 2);
      item(0.56, 0.18, 0.34, 0.21, 2);
      item(0.22, 0.59, 0.52, 0.17, 2);
    } else if (room.use === 'warehouse') {
      for (let i = 0; i < 3; i += 1) item(0.08 + i * 0.28, 0.18, 0.2, 0.64, 1);
    }
    ctx.restore();
  }

  function drawDoors(positions, unit, anchors) {
    for (const opening of sim.openings.filter((item) => item.floor === floor)) {
      const source = positions.get(opening.a);
      const dest = positions.get(opening.b);
      if (!source && !dest) continue;
      const room = source ?? dest;
      let x = room.x + room.w / 2, y = room.y + room.h / 2;
      if (opening.x && opening.y) { x = room.x + opening.x * unit - (layout.rooms.find((r) => r.id === (source ? opening.a : opening.b))?.x ?? 0) * unit; y = room.y + opening.y * unit - (layout.rooms.find((r) => r.id === (source ? opening.a : opening.b))?.y ?? 0) * unit; }
      else if (opening.side === 'north') y = room.y;
      else if (opening.side === 'south') y = room.y + room.h;
      else if (opening.side === 'east') x = room.x + room.w;
      else if (opening.side === 'west') x = room.x;
      anchors.set(opening.id, { x, y });
      if (opening.type === 'door' || opening.type === 'stair') {
        ctx.fillStyle = '#202827';
        ctx.fillRect(x - (opening.type === 'stair' ? 8 : 7), y - 3, opening.type === 'stair' ? 16 : 14, 7);
        ctx.strokeStyle = opening.open ? '#e6c27b' : '#899693'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (opening.open ? 11 : 0), y - (opening.open ? 9 : 13)); ctx.stroke();
      } else if (opening.type === 'window') {
        ctx.strokeStyle = opening.open ? '#83d7e6' : '#acc4bf'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(x - 15, y); ctx.lineTo(x + 15, y); ctx.stroke();
      } else {
        ctx.fillStyle = '#b08b60'; ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill();
      }
      if (opening.type !== 'stair') hitTargets.push({ type: 'opening', id: opening.id, x: x - 12, y: y - 10, w: 24, h: 20 });
    }
  }

  function drawFlowPaths(positions, anchors, time) {
    for (const { opening, flowM3s } of sim.lastFlows) {
      if (Math.abs(flowM3s) < 0.025 || opening.floor !== floor) continue;
      const anchor = anchors.get(opening.id);
      if (!anchor) continue;
      const roomA = positions.get(opening.a);
      const roomB = positions.get(opening.b);
      if (opening.a !== 'outside' && !roomA || opening.b !== 'outside' && !roomB) continue;
      const centerA = roomA ? { x: roomA.x + roomA.w / 2, y: roomA.y + roomA.h / 2 } : null;
      const centerB = roomB ? { x: roomB.x + roomB.w / 2, y: roomB.y + roomB.h / 2 } : null;
      const outward = ({ north: { x: 0, y: -1 }, east: { x: 1, y: 0 }, south: { x: 0, y: 1 }, west: { x: -1, y: 0 } })[opening.side] ?? { x: 0, y: 1 };
      const outside = { x: anchor.x + outward.x * 22, y: anchor.y + outward.y * 22 };
      const forward = centerA ? [centerA, anchor, centerB ?? outside] : [outside, anchor, centerB];
      if (forward.some((point) => !point)) continue;
      const path = flowM3s >= 0 ? forward : [...forward].reverse();
      const lengths = path.slice(1).map((point, index) => Math.hypot(point.x - path[index].x, point.y - path[index].y));
      const totalLength = lengths.reduce((sum, length) => sum + length, 0);
      if (totalLength < 1) continue;
      ctx.save();
      ctx.strokeStyle = `rgba(111,205,220,${Math.min(0.25, 0.08 + Math.abs(flowM3s) * 0.025)})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.beginPath(); ctx.moveTo(path[0].x, path[0].y);
      for (const point of path.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.stroke(); ctx.setLineDash([]);
      for (let particle = 0; particle < Math.min(5, Math.max(1, Math.ceil(Math.abs(flowM3s)))); particle += 1) {
        let progress = (time * 0.00016 * (0.8 + Math.abs(flowM3s) * 0.1) + particle / 5) % 1;
        progress *= totalLength;
        let segment = 0;
        while (segment < lengths.length - 1 && progress > lengths[segment]) { progress -= lengths[segment]; segment += 1; }
        const from = path[segment], to = path[segment + 1];
        const ratio = progress / Math.max(lengths[segment], 1);
        const px = from.x + (to.x - from.x) * ratio, py = from.y + (to.y - from.y) * ratio;
        ctx.fillStyle = 'rgba(126,215,225,.8)';
        ctx.beginPath(); ctx.ellipse(px, py, 3.2, 1.5, Math.atan2(to.y - from.y, to.x - from.x), 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFlowParticles(room, x, y, w, h, time) {
    const flow = room.flowM3s;
    const count = clamp(Math.floor(Math.abs(flow) * 2.2), 1, 12);
    for (let i = 0; i < count; i += 1) {
      const progress = ((time * 0.00018 * (0.7 + Math.abs(flow) * 0.12) + i / count) % 1);
      const sign = flow < 0 ? -1 : 1;
      const px = x + w * (0.12 + progress * 0.76);
      const py = y + h * (0.5 + Math.sin(progress * Math.PI * 4 + i) * 0.19 * sign);
      ctx.fillStyle = `rgba(127,212,222,${0.23 + Math.sin(progress * Math.PI) * 0.53})`;
      ctx.beginPath(); ctx.ellipse(px, py, 3.4, 1.5, 0, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawPressureContours(rooms, positions) {
    for (const room of rooms) {
      const pos = positions.get(room.id);
      const p = clamp(room.pressurePa / 180, -1, 1);
      const color = p >= 0 ? `rgba(188,129,244,${Math.abs(p) * 0.14})` : `rgba(85,170,230,${Math.abs(p) * 0.15})`;
      ctx.fillStyle = color; ctx.fillRect(pos.x, pos.y, pos.w, pos.h);
      ctx.fillStyle = '#dad1ef'; ctx.font = '9px "DM Mono",monospace';
      ctx.fillText(`${room.pressurePa.toFixed(1)} Pa`, pos.x + pos.w - 50, pos.y + pos.h - 12);
    }
  }

  function drawSection(time, buildingWide = false) {
    hitTargets = [];
    const selected = sim.compartments.find((r) => r.id === sim.selectedRoomId);
    let rooms = buildingWide ? [...sim.compartments] : sim.compartments.filter((r) => r.floor === selected.floor);
    if (!buildingWide) rooms = rooms.slice().sort((a, b) => a.x - b.x);
    const padX = 44, padY = 62, floorGap = 31, cw = canvas.clientWidth, ch = canvas.clientHeight;
    const floorIds = buildingWide ? [...new Set(rooms.map((r) => r.floor))].sort((a, b) => a - b) : [selected.floor];
    const availableHeight = ch - padY * 2;
    const floorHeight = buildingWide ? Math.min(availableHeight / (floorIds.length * 1.4), 170) : Math.min(availableHeight - 20, 290);
    const floorWidth = cw - padX * 2;
    ctx.strokeStyle = '#7d8983'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(padX - 10, padY + availableHeight); ctx.lineTo(cw - padX + 10, padY + availableHeight); ctx.stroke();
    for (const f of floorIds) {
      const floorRooms = rooms.filter((r) => r.floor === f);
      const yBase = padY + availableHeight - (floorIds.indexOf(f) + 1) * (floorHeight + floorGap) + floorGap;
      const totalWidth = floorRooms.reduce((s, r) => s + r.w, 0);
      const scale = floorWidth / Math.max(totalWidth, 1);
      let x = padX;
      ctx.fillStyle = '#9aa7a2'; ctx.font = '9px "DM Mono",monospace'; ctx.fillText(layout.floors[f]?.name.toUpperCase() ?? `FLOOR ${f}`, 12, yBase + floorHeight * 0.55);
      for (const room of floorRooms) {
        const w = Math.max(52, room.w * scale);
        const h = floorHeight * clamp(room.height / 2.8, 0.6, 1.35);
        const top = yBase + floorHeight - h;
        drawRoomAtmosphere(room, x, top, w, h, time);
        ctx.strokeStyle = room.id === sim.selectedRoomId ? '#e5c17a' : '#87938c'; ctx.lineWidth = room.id === sim.selectedRoomId ? 2 : 1.4;
        ctx.strokeRect(x, top, w, h);
        const depth = clamp(room.layerDepthM / room.height, 0, 0.95);
        const layerY = top + h * (1 - depth);
        if (depth > 0.02) {
          ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(218,208,171,.6)'; ctx.beginPath(); ctx.moveTo(x + 3, layerY); ctx.lineTo(x + w - 3, layerY); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.fillStyle = '#e0e6df'; ctx.font = '10px "DM Sans",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillText(room.name, x + w / 2, top + 8, w - 8);
        ctx.fillStyle = '#b5c1bc'; ctx.font = '9px "DM Mono",monospace'; ctx.fillText(`UP ${Math.round(room.upperK - 273.15)}°  /  LOW ${Math.round(room.lowerK - 273.15)}°`, x + w / 2, top + 24, w - 10);
        const flow = sim.lastFlows.filter((fItem) => fItem.opening.a === room.id || fItem.opening.b === room.id);
        if (overlays.airflow) {
          for (let i = 0; i < Math.min(flow.length, 2); i += 1) {
            const phase = (time * 0.00025 + i * 0.4) % 1;
            ctx.fillStyle = '#83cfdd'; ctx.globalAlpha = .6;
            ctx.beginPath(); ctx.arc(x + 8 + phase * (w - 16), top + h * 0.58, 2.2, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
          }
        }
        hitTargets.push({ type: 'room', id: room.id, x, y: top, w, h });
        x += w;
      }
    }
    if (buildingWide && floorIds.length > 1) {
      const center = cw * 0.5;
      ctx.strokeStyle = '#a9b09d'; ctx.lineWidth = 5; ctx.globalAlpha = 0.34;
      ctx.beginPath(); ctx.moveTo(center, padY + 18); ctx.lineTo(center, padY + availableHeight - 4); ctx.stroke(); ctx.globalAlpha = 1;
      for (let f = 0; f < floorIds.length - 1; f += 1) {
        const y = padY + availableHeight - (f + 1) * (floorHeight + floorGap) + floorGap / 2;
        ctx.fillStyle = '#82cdd8'; ctx.beginPath(); ctx.moveTo(center - 4, y + 4); ctx.lineTo(center, y - 3); ctx.lineTo(center + 4, y + 4); ctx.fill();
      }
      ctx.fillStyle = '#a9b8b2'; ctx.font = '9px "DM Mono",monospace'; ctx.fillText('VERTICAL STAIR / SHAFT PATH', center + 9, padY + 9);
    }
  }

  function render(time = 0) {
    if (!layout || !sim) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    const ground = ctx.createLinearGradient(0, 0, w, h);
    ground.addColorStop(0, view === 'plan' ? '#40453b' : '#242b29');
    ground.addColorStop(0.52, view === 'plan' ? '#353b34' : '#202827');
    ground.addColorStop(1, view === 'plan' ? '#292f2b' : '#1a2121');
    ctx.fillStyle = ground; ctx.fillRect(0, 0, w, h);
    if (view === 'plan') {
      ctx.strokeStyle = 'rgba(186,178,143,.045)'; ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 92) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 54, h); ctx.stroke();
      }
    }
    if (view === 'plan') drawPlan(time);
    else drawSection(time, view === 'building');
  }

  function hitTest(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    const hit = hitTargets.slice().reverse().find((item) => x >= item.x && x <= item.x + item.w && y >= item.y && y <= item.y + item.h);
    if (!hit) return null;
    if (hit.type === 'room') return { ...hit, nx: clamp((x - hit.x) / hit.w, 0.06, 0.94), ny: clamp((y - hit.y) / hit.h, 0.12, 0.92) };
    return hit;
  }

  resize();
  return { render, resize, setState, hitTest };
}
