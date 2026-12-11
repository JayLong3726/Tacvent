# Tacvent CFBT 3D

Browser-based environment for compartment fire behaviour and tactical ventilation familiarisation.

## Current development package

The initial CFBT-001 to CFBT-003 foundation provides:

- React, TypeScript, Vite and Three.js browser application.
- Procedurally constructed UK three-bedroom semi-detached property with two floors, room furnishings and exterior setting.
- Orbit, first-person, cutaway and ground-floor plan observation modes.
- Pointer-locked first-person camera and keyboard movement.
- Interactive exterior/internal doors and windows.
- Shared measured building and opening definitions used by the scene and room lookup.
- Responsive dark training interface and opening interaction log.
- Vitest tests for building geometry and room lookup.

This is an early visual and interaction baseline, not a fire simulator. It does not calculate fire development, smoke, airflow, temperature, pressure, suppression or tactical ventilation. No physical values are fabricated or shown as live measurements.

## Run in Codespaces

The repository is configured for the Vite development server. In Codespaces, run:

```bash
npm install
npm run dev -- --host 0.0.0.0
```

Open the forwarded port shown by Codespaces in its browser preview.

## Controls

- **Exterior orbit:** drag to orbit, right-drag to pan, scroll to zoom.
- **First person:** choose First person, click the viewport to lock the mouse, use WASD or arrow keys to move, press Escape to release the mouse.
- **Cutaway:** view the furnished building with the roof and exterior walls removed; use orbit controls.
- **Tactical plan:** overhead ground-floor view.
- **Doors/windows:** click a visible door or window to open or close it.

## Checks

```bash
npm test
npm run build
```

## Project structure

- `src/building/definition.ts` — shared building, room and opening definitions.
- `src/scene/HouseCanvas.tsx` — Three.js scene, property geometry and camera interaction.
- `src/ui/App.tsx` — training interface and session state.
- `src/ui/styles.css` — application visual design.
- `docs/ASSET_REGISTER.md` — current asset and licence record.
- `docs/RESEARCH_REGISTER.md` — planned scientific and service-guidance source register.

## Assets and licensing

The current scene uses procedural geometry and locally generated/simple materials; it does not contain third-party model assets. Future asset use should be recorded with source, author and licence in an asset register before inclusion. No commercial game assets are used.

## Scientific and operational limitations

The simulator must not be used to predict live incident conditions or guide operational decisions. Future physics modules will be independent of rendering, document assumptions, and be validated against published data before scientific claims are made. Visual realism alone is not validation.