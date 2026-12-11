# Research and validation register

## Evidence status

The repository contained only a one-line README and no supplied training documents, equipment specification, or prior engine to retain. Attempts to retrieve the NIST, UL FSRI and UK GOV.UK references from this environment failed at DNS resolution. Consequently, the links below are **research leads**, not sources reviewed during implementation; no claims of research verification, standards compliance or experimental validation are made.

| Topic | Source lead | Status / next evidence needed |
|---|---|---|
| Fire Dynamics Simulator and Smokeview | [NIST FDS / Smokeview](https://pages.nist.gov/fds-smv/) | Not locally available/reviewed. Compare model scope and documented verification/validation guides before any fidelity claims. |
| CFAST zone model | [NIST CFAST](https://pages.nist.gov/cfast/) | Not locally available/reviewed. The current prototype is not a CFAST implementation. Obtain manuals and compare against selected benchmark cases. |
| NIST fire research | [NIST Fire Research Division](https://www.nist.gov/el/fire-research-division-73300) | Not locally available/reviewed. Select open compartment-fire experiment data, record test conditions and uncertainty, then benchmark temperatures and flows. |
| PPV / ventilation research | [UL FSRI research](https://ulfirefightersafety.org/) | Not locally available/reviewed. Retrieve experiment reports on fan placement, inlet coverage, flow paths and exhaust configuration; no manufacturer performance curve is assumed here. |
| UK operational guidance | [Fire and rescue operational guidance](https://www.gov.uk/government/collections/fire-and-rescue-service-operational-guidance) | Not supplied or reviewed. Obtain the project owner's service-specific tactical-ventilation guidance before encoding Phase 1/2/3 procedures. |
| MT236 EASY POW'AIR specification | User-referenced equipment specification | Not present. Obtain rated fan curves and operating limits from the supplied document/manufacturer before representing performance. |
| Compartment fire experiments | NIST/UL FSRI and peer-reviewed literature | Not selected. Build repeatable case matrix only after experiment datasets and boundary conditions are identified. |

## Model assumptions (prototype v0.1)

All quantities use SI internally: metres, seconds, kelvin, pascals, kilograms, cubic metres, watts and joules. User displays convert temperatures to °C and flows to m³/s. Current illustrative parameters are air density 1.2 kg/m³, ambient 293.15 K, ambient oxygen mass fraction 0.232, heat capacity 1005 J/(kg·K), generic effective fuel heat 16 MJ/kg, oxygen demand 2.4 kg/kg fuel and soot yield 0.08 kg/kg fuel. These generic values are not material-specific measurements.

The opening network uses the orifice relation `Q = Cd A sqrt(2 |Δp| / ρ)` with an illustrative discharge coefficient `Cd = 0.65`, ideal-gas density at the room-average temperature, a hydrostatic-density pressure offset, and a nominal wind-pressure coefficient of 0.18. The fan supplies an illustrative 1.4–3.8 m³/s source before simple angle and stand-off modifiers; these are not MT236 performance data. Room temperature, smoke and oxygen are treated as compartment averages for inter-compartment transport. The upper/lower gas temperatures and smoke-layer depth are empirical visual/state estimates, not resolved two-layer conservation equations. Generic fuel presets distinguish upholstered, textile, timber, plastic and mixed contents; wall presets distinguish plasterboard, masonry, timber and glass using illustrative effective thermal capacity, transfer and emissivity values. Water is represented by a three-second application pulse, a fixed latent heat of vaporization and a coarse contact fraction; external application primarily cools the outside face, with limited assumed heat transfer inward. These constants exist to support interaction and repeatable functional tests—not to predict incident conditions.

Smoke-filled percentage is calculated as `100 × smoke mass / (0.01 kg/m³ × compartment volume)`, clamped to 0–100%. This is a declared inventory-equivalent measure relative to a reference concentration, not a measured physical smoke volume or visibility threshold. Smoke-cleared percentage reports net inventory reduction against a baseline captured for the selected compartment; a baseline must be explicitly set when that compartment contains smoke.

## Validation plan and status

| Check | Current status | Acceptance work |
|---|---|---|
| Layout geometry / connected endpoints | Functional unit test | Add geometry overlap, wall continuity and opening-location tests for every layout. |
| Atmospheric mass / energy conservation | Not demonstrated | Implement a closed control-volume accounting test; quantify source, sink, wall and outflow residuals. |
| Fire growth / oxygen depletion | Trend-only test | Compare time histories against named published experiments and document uncertainty. |
| Smoke migration / stair movement | Trend-only capability | Validate flows and species transfer against multi-compartment and multi-storey measurements. |
| Thermal stratification / layer descent | Not validated | The current layer estimate is not a validated interface model. Obtain layer-height time series. |
| Bidirectional flow / doorway exchange | Not implemented | Requires vertically resolved doorway exchange or a suitably validated zone-model formulation. |
| Leakage / wind / PPV effective and ineffective | Finite-value/interaction tests only | Validate pressure, flow, exhaust dependence and adjacent-compartment pressure with published measurements; current fan response is illustrative and not tied to equipment data. |
| Water application / cooling | Functional pulse only | Validate gas/surface cooling and steam production against controlled suppression experiments. |
| Numerical stability | Basic finite-value pressure test | Add timestep, extreme-input and conservation sweeps as the engine evolves. |

Functional tests only establish that implemented code responds as intended. Numerical stability does not establish physical correctness. Experimental validation against suitable published measurements, independent review and uncertainty reporting are prerequisites to stronger predictive claims; this prototype makes none.
