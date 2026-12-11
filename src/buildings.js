const room = (id, name, floor, x, y, w, h, options = {}) => ({
  id, name, floor, x, y, w, h,
  height: options.height ?? 2.6,
  volume: options.volume ?? w * h * (options.height ?? 2.6),
  fuelLoadKg: options.fuelLoadKg ?? 12,
  material: options.material ?? 'plasterboard',
  fuelType: options.fuelType ?? ({
    living: 'upholstered',
    bedroom: 'textile',
    kitchen: 'mixed',
    service: 'plastic',
    circulation: 'timber',
    office: 'mixed',
    commercial: 'plastic',
    warehouse: 'plastic',
    apartment: 'upholstered'
  }[options.use] ?? 'mixed'),
  ignition: Boolean(options.ignition),
  use: options.use ?? 'domestic'
});

const edge = (id, label, a, b = 'outside', type = 'door', options = {}) => ({
  id, label, a, b, type,
  areaM2: options.areaM2 ?? (type === 'window' ? 1.25 : type === 'leak' ? 0.015 : 1.55),
  open: options.open ?? (type === 'leak' ? true : false),
  glazing: options.glazing ?? 'single',
  x: options.x ?? 0, y: options.y ?? 0,
  side: options.side ?? 'south',
  floor: options.floor ?? 0
});

const compactFloor = (floor, upper = false, config = {}) => {
  const livingName = upper ? 'Front bedroom' : config.livingName ?? 'Living room';
  return [
    room(`living-${floor}`, livingName, floor, 0, 0, 6, 4.5, { fuelLoadKg: 78, ignition: !upper, material: 'plasterboard', use: 'living' }),
    room(`kitchen-${floor}`, upper ? 'Rear bedroom' : 'Kitchen', floor, 6, 0, 6, 4.5, { fuelLoadKg: upper ? 54 : 26, use: upper ? 'bedroom' : 'kitchen' }),
    room(`hall-${floor}`, upper ? 'Landing' : 'Hall', floor, 4, 4.5, 4, 3.5, { fuelLoadKg: 8, use: 'circulation' }),
    room(`bed-${floor}`, upper ? 'Box room' : 'Bedroom', floor, 0, 4.5, 4, 3.5, { fuelLoadKg: 42, use: 'bedroom' }),
    room(`bath-${floor}`, upper ? 'Bathroom' : 'Utility', floor, 8, 4.5, 4, 3.5, { fuelLoadKg: 5, use: 'service' })
  ];
};

function domestic(name, floors = 2, layout = 'semi') {
  const rooms = [];
  const openings = [];
  for (let f = 0; f < floors; f += 1) {
    rooms.push(...compactFloor(f, f > 0, { livingName: layout === 'terrace' ? 'Front room' : undefined }));
    const r = (suffix) => `${suffix}-${f}`;
    openings.push(
      edge(`door-living-${f}`, 'Living / hall door', r('living'), r('hall'), 'door', { open: false, x: 5.2, y: 4.5, floor: f }),
      edge(`door-bed-${f}`, 'Bedroom / hall door', r('bed'), r('hall'), 'door', { x: 4, y: 6, floor: f }),
      edge(`door-kitchen-${f}`, 'Kitchen / hall door', r('kitchen'), r('hall'), 'door', { x: 7, y: 4.5, floor: f }),
      edge(`win-front-${f}`, 'Front window', r('living'), 'outside', 'window', { x: 2.5, y: 0, side: 'north', floor: f }),
      edge(`win-back-${f}`, 'Rear window', r('kitchen'), 'outside', 'window', { x: 9.5, y: 0, side: 'north', floor: f }),
      edge(`leak-${f}`, 'Entrance door leakage', r('hall'), 'outside', 'leak', { x: 6, y: 8, side: 'south', floor: f })
    );
    if (f < floors - 1) {
      openings.push(edge(`stairs-${f}`, 'Stair / landing', r('hall'), `hall-${f + 1}`, 'stair', { areaM2: 1.3, open: true, x: 6, y: 6.2, floor: f }));
    }
  }
  if (layout === 'terrace') {
    rooms.push(room('neighbor', 'Adjoining property', 0, -3.2, 1, 3.2, 5, { fuelLoadKg: 0, use: 'adjacent' }));
    openings.push(edge('party-leak', 'Party wall leakage', 'neighbor', 'living-0', 'leak', { areaM2: 0.004, x: 0, y: 2.5, side: 'west' }));
  }
  const floorNames = ['Ground floor', 'First floor', 'Second floor', 'Third floor', 'Fourth floor'];
  return { name, floors: Array.from({ length: floors }, (_, i) => ({ id: i, name: floorNames[i] ?? `Floor ${i + 1}` })), rooms, openings, width: 12, height: 8, type: layout };
}

function makeBuilding(id, name, kind) {
  switch (kind) {
    case 'bungalow': return domestic(name, 1, 'bungalow');
    case 'semi': return domestic(name, 2, 'semi');
    case 'terrace': return domestic(name, 2, 'terrace');
    case 'hmo': {
      const b = domestic(name, 3, 'hmo');
      b.rooms.forEach((r) => { if (r.use === 'bedroom' || r.use === 'living') r.fuelLoadKg = 56; });
      return b;
    }
    case 'office': {
      const b = domestic(name, 4, 'office');
      b.rooms.forEach((r) => { r.use = 'office'; r.fuelLoadKg = r.name.includes('Hall') || r.name.includes('Landing') ? 8 : 32; });
      return b;
    }
    case 'commercial': {
      const rooms = [
        room('sales', 'Open-plan sales floor', 0, 0, 0, 9, 8, { fuelLoadKg: 125, height: 4.2, use: 'commercial' }),
        room('stock', 'Stock room', 0, 9, 0, 3, 5, { fuelLoadKg: 65, use: 'commercial' }),
        room('office', 'Office', 0, 9, 5, 3, 3, { fuelLoadKg: 28, use: 'office' })
      ];
      return { name, floors: [{ id: 0, name: 'Ground floor' }], rooms, width: 12, height: 8, type: kind, openings: [
        edge('stock-door', 'Stock / sales door', 'sales', 'stock', 'door', { x: 9, y: 2.4 }),
        edge('office-door', 'Office / sales door', 'sales', 'office', 'door', { x: 9, y: 6 }),
        edge('shopfront', 'Shopfront exhaust', 'sales', 'outside', 'window', { areaM2: 4.2, x: 4.5, y: 0, side: 'north' }),
        edge('rear-door', 'Rear service door', 'stock', 'outside', 'door', { x: 10.5, y: 5, side: 'south' })
      ] };
    }
    case 'apartment': {
      const floors = 4;
      const rooms = [], openings = [];
      for (let f = 0; f < floors; f += 1) {
        rooms.push(
          room(`flat-${f}`, `Flat ${f + 1}`, f, 0, 0, 8, 8, { fuelLoadKg: 82, ignition: f === 0, use: 'apartment' }),
          room(`corridor-${f}`, 'Shared corridor', f, 8, 0, 4, 6, { fuelLoadKg: 9, use: 'circulation' }),
          room(`stair-${f}`, 'Protected stair', f, 8, 6, 4, 2, { fuelLoadKg: 0, use: 'stair' })
        );
        openings.push(
          edge(`flat-door-${f}`, 'Flat entrance door', `flat-${f}`, `corridor-${f}`, 'door', { x: 8, y: 3, floor: f }),
          edge(`stair-door-${f}`, 'Corridor / stair door', `corridor-${f}`, `stair-${f}`, 'door', { x: 10, y: 6, floor: f }),
          edge(`flat-window-${f}`, 'Flat window', `flat-${f}`, 'outside', 'window', { x: 4, y: 0, side: 'north', floor: f }),
          edge(`stair-leak-${f}`, 'Stair leakage', `stair-${f}`, 'outside', 'leak', { x: 10, y: 8, side: 'south', floor: f })
        );
        if (f < floors - 1) openings.push(edge(`vertical-stair-${f}`, 'Stair flight', `stair-${f}`, `stair-${f + 1}`, 'stair', { areaM2: 1.6, open: true, x: 10, y: 7, floor: f }));
      }
      return { name, floors: Array.from({ length: floors }, (_, id) => ({ id, name: `${['Ground', 'First', 'Second', 'Third'][id]} floor` })), rooms, openings, width: 12, height: 8, type: kind };
    }
    case 'warehouse': return {
      name, floors: [{ id: 0, name: 'Ground floor' }],
      rooms: [room('warehouse', 'Warehouse hall', 0, 0, 0, 18, 12, { fuelLoadKg: 420, height: 8, use: 'warehouse', material: 'masonry' }), room('office', 'Office pod', 0, 0, 12, 6, 4, { fuelLoadKg: 34, height: 2.8, use: 'office' })],
      openings: [
        edge('office-door', 'Office door', 'warehouse', 'office', 'door', { x: 3, y: 12 }),
        edge('roller', 'Roller shutter', 'warehouse', 'outside', 'door', { areaM2: 18, x: 9, y: 0, side: 'north' }),
        edge('roof-vent', 'Roof vent', 'warehouse', 'outside', 'window', { areaM2: 2.5, x: 14, y: 0, side: 'north' }),
        edge('personnel', 'Personnel door', 'warehouse', 'outside', 'door', { x: 18, y: 6, side: 'east' })
      ], width: 18, height: 16, type: kind
    };
    case 'basement': {
      const b = domestic(name, 2, 'basement');
      b.floors = [{ id: 0, name: 'Basement' }, { id: 1, name: 'Ground floor' }];
      b.rooms.filter((r) => r.floor === 0).forEach((r) => { r.name = r.name === 'Living room' ? 'Basement room' : r.name; r.ignition = r.id === 'living-0'; });
      b.openings.filter((e) => e.floor === 0 && e.type === 'window').forEach((e) => { e.label = 'Lightwell opening'; e.areaM2 = 0.45; });
      return b;
    }
    default: return domestic(name, 1, 'bungalow');
  }
}

export const BUILDINGS = [
  { id: 'semi', name: 'Two-storey semi-detached', kind: 'semi' },
  { id: 'bungalow', name: 'Single-storey bungalow', kind: 'bungalow' },
  { id: 'terrace', name: 'Terraced property', kind: 'terrace' },
  { id: 'hmo', name: 'HMO · three storeys', kind: 'hmo' },
  { id: 'office', name: 'Multi-storey office block', kind: 'office' },
  { id: 'commercial', name: 'Open-plan commercial', kind: 'commercial' },
  { id: 'apartment', name: 'Apartment building', kind: 'apartment' },
  { id: 'warehouse', name: 'Warehouse', kind: 'warehouse' },
  { id: 'basement', name: 'Basement domestic', kind: 'basement' }
];

export function getBuilding(id) {
  const definition = BUILDINGS.find((item) => item.id === id) ?? BUILDINGS[0];
  return makeBuilding(definition.id, definition.name, definition.kind);
}
