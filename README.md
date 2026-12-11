# Tacvent — Compartment Fire Lab

A browser-based, interactive tactical ventilation and compartment fire-behaviour **training/research prototype**. It replaces the prior empty repository baseline with a reusable building catalog, a separate multi-zone model, interactive floor plans and cross-sections, and a compact simulation dashboard. No third-party runtime packages are required.

## Run

```sh
npm start
```

Open port 5173 in the Codespaces Ports panel. Run the focused model tests with `npm test`.

## What is implemented

- Nine editable-by-code building definitions: bungalow, semi-detached, terrace, HMO, office, open-plan commercial, apartment block, warehouse and basement domestic.
- A compartment network with configurable doors, windows, leakage paths and vertical stair links.
- A simplified pressure network with opening area, temperature buoyancy, wind direction and an adjustable mechanical inlet.
- Compartment oxygen, fuel, heat release, soot, water-vapour, retained-water, surface-temperature and smoke-layer state; illustrative fuel and wall property sets for upholstery, textiles, timber, plastics, plasterboard, masonry and glazing.
- Plan, selected-floor section and building-wide section; animated smoke gradients, airflow tracer particles, thermal/oxygen/pressure/water-vapour and surface-temperature overlays.
- Start/pause, reset, speed, opening controls, fan source, ignition, three-second water pulses, selectable room/building smoke baselines, room and building-wide measurements, graph and event history.
- Direct fire and fan placement inside any visible compartment on the floor plan; interactive doors/windows report the current pressure-driven opening flow.

The model is deliberately separated from canvas rendering (`src/physics.js`, `src/render.js`). Layout definitions are data assembled in `src/buildings.js`.

## Important limitations

This is a low-order, educational multi-zone prototype—not CFD, not a validated CFAST implementation, and not a tactical decision aid. It is not suitable for operational forecasting, risk assessment, live incident command or equipment selection. The pressure calculation is a linearized network approximation; room gases are well-mixed for transport; smoke stratification and layer height are inventory-based estimates; combustion, pyrolysis, radiation, wall/material response and water effects use coarse illustrative parameterizations. It does **not** resolve bidirectional doorway flow, turbulent mixing, plume entrainment, ceiling jets, glazing failure, detailed gas chemistry, condensation, realistic suppression, or manufacturer fan curves. Flashover, backdraught and fire-gas ignition are not reliably modeled. Displayed temperatures, flows, pressures and tactical outcomes must not be interpreted as reliable predictions of a real fire.

The equipment controls are not based on verified MT236 EASY POW'AIR performance data. Speeds, fan pressure/flow and building resistance remain estimates, and the fan slider is not an output curve. Tactical phase labels are selectors only; supplied service guidance was not present in the repository.

## Verification status

Automated tests cover layout integrity, opening/pressure response, basic fuel/oxygen/smoke/heat trends, a water pulse and finite pressure-network outputs. These are functional/numerical checks, not experimental validation. See [RESEARCH.md](RESEARCH.md) for source leads and the outstanding validation register.