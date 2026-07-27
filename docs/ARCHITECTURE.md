# Architecture

Cosmic Web Simulator v1.0.1 is a static, browser-local educational application. GitHub Pages only serves files; simulation state and numerical work remain on the learner's device.

## 1. Design goals

1. Keep the public deployment static and account-free.
2. Separate numerical engines from UI and rendering.
3. Make every displayed quantity traceable to a numerical state field.
4. Preserve deterministic experiments through configuration, seed, and version.
5. Expose resource costs before allocation.
6. Prefer explicit educational limitations over hidden approximations.
7. Keep 2D/3D N-body and SPH extensible while using a deliberately scoped 1D ALE laboratory for moving mesh.

## 2. Repository layout

```text
cosmic-web-simulator/
├─ public/                    static HTML, CSS, icon
├─ src/
│  ├─ core/                  shared types, config, diagnostics, resources
│  ├─ nbody/                 Direct, Barnes–Hut, PM, ICs, cosmology
│  ├─ sph/                   kernels, EOS, ICs, remnant prescriptions
│  ├─ mesh/                  1D HLLC-ALE finite-volume engine
│  ├─ render/                Canvas renderer and history graph
│  ├─ education/             scenario-specific foundations and limitations
│  ├─ workers/               coordinator and helper Workers
│  └─ main.ts                browser UI controller
├─ tests/                    deterministic numerical regression tests
├─ scripts/                  build, static validation, scenario-guide generation
├─ docs/                     student/instructor/scientific documentation
└─ .github/workflows/        verification and GitHub Pages deployment
```

## 3. Runtime topology

```text
Main browser thread
  ├─ DOM controls and scenario guide
  ├─ resource preflight
  ├─ Canvas rendering
  ├─ diagnostic history
  ├─ import/export/share link
  └─ coordinator Worker messaging

Simulation coordinator Worker
  ├─ owns authoritative engine state
  ├─ advances time
  ├─ creates render frames and diagnostics
  ├─ N-body engine
  ├─ SPH engine
  └─ 1D ALE moving-mesh engine

Optional helper compute Workers
  ├─ Direct-gravity pair ranges
  ├─ Barnes–Hut target ranges
  └─ SPH density/hydrodynamic target ranges
```

Particle–Mesh FFT and the 1D ALE engine run in the coordinator Worker in v1.0. Their UI Worker count is therefore restricted so the displayed parallelism matches actual execution.

## 4. Engine contract

Every engine exposes the same external lifecycle:

```text
initialize(config)
step(batch)
getRenderFrame()
getDiagnostics()
serialize metadata
reset / terminate
```

The internal state is not forced into one universal particle object. N-body particles, SPH particles, and finite-volume cells have different invariants and storage requirements. Commonality is kept at the boundary: control, diagnostics, rendering fields, and reproducibility metadata.

## 5. Data representation

### Authoritative state

Numerical state uses structure-of-arrays typed buffers, primarily `Float64Array`:

```text
x[], y[], z[]
vx[], vy[], vz[]
mass[]
```

SPH adds density, pressure, internal energy, sound speed, smoothing-related arrays, and component labels. Moving mesh stores faces and extensive cell mass, momentum, and energy.

### Render frame

A render frame is a compact copy using mostly `Float32Array` plus integer labels. It may contain:

- position and velocity
- mass, density, pressure, temperature proxy
- Mach number, divergence, radial velocity
- component label
- cell faces for moving mesh
- units, quantity availability, color semantics

The renderer may draw a deterministic subset, while the engine always advances the full state.

## 6. Worker communication

Ordinary transferable `ArrayBuffer` messaging is the compatibility default. `SharedArrayBuffer` is not required because generic static hosting cannot guarantee cross-origin-isolation headers.

The resource model includes state copies and partial-result buffers that arise from Worker parallelism. Increasing Worker count can reduce compute time while increasing memory and messaging overhead.

## 7. N-body internals

### Direct gravity

- upper-triangular pair domain
- pair antisymmetry within each helper
- helper-local acceleration array
- coordinator reduction
- approximate `O(N²)` work

### Barnes–Hut

- quadtree in 2D, octree in 3D
- helper-local tree construction
- target-particle range partition
- opening-angle accuracy/speed control
- approximate `O(N log N)` work

### Particle–Mesh

- periodic CIC deposition
- mean-density subtraction
- radix-2 FFT
- discrete Poisson inversion
- spectral force
- inverse FFT
- CIC interpolation

Cosmology is forced to 3D periodic PM, with `Nparticle = n³` and a power-of-two mesh selected by policy.

## 8. SPH internals

The SPH engine uses:

- 2D/3D cubic-spline kernel
- cell-linked neighbor search
- density summation
- symmetric pressure force
- Monaghan-style artificial viscosity
- ideal-gas or Tait-liquid equation of state
- CFL and acceleration-based global timestep
- optional self-gravity
- optional central point mass
- simplified cooling/external gravity
- deterministic component tracers

Adaptive smoothing in v1.0.1 adjusts a global smoothing scale toward a target mean neighbor count. It is not a full per-particle `h_i` and grad-h implementation.

## 9. 1D moving-mesh internals

The ALE engine is cell based:

1. reconstruct piecewise-constant left/right states;
2. solve an HLLC Riemann problem at each face;
3. choose a fixed or fluid-following face velocity `w`;
4. transform to ALE flux `F_ALE = F - w U`;
5. update extensive mass, momentum, and energy conservatively;
6. move faces;
7. apply periodic or reflecting boundary handling;
8. convert conserved state back to primitive variables.

The engine intentionally avoids presenting a false 2D Voronoi implementation. Multidimensional tessellation, slope reconstruction, and high-order time integration remain future work.

## 10. Rendering architecture

The Canvas renderer supports:

- perspective/orthographic 3D projection
- XY/XZ/YZ projection
- particle points
- projected-density raster
- hybrid density plus particle display
- 1D finite-volume cells
- velocity vectors
- continuous color bars and categorical legends
- tooltip values
- deterministic draw limit

Quantity availability is engine and solver dependent. The UI disables or omits unavailable fields rather than manufacturing placeholder values.

## 11. Educational layer

`src/education/scenarioGuides.ts` is the single source of truth for the explanatory layer. Every public `engine/scenario` pair has exactly one typed entry containing:

- title, category, and concise summary
- prerequisite physical foundations
- numerical-method explanation matching the implementation
- observable fields and diagnostics
- interpretation guidance
- explicit scientific limitations
- key terms

The main thread selects the entry from the current sanitized configuration and renders it below the simulation controls. The build generates `docs/SCENARIO_GUIDE.md` from the same catalogue.

There is deliberately no independent Guided Lab selector, fixed question bank, hint system, or instructor answer key. This avoids a second state that can drift away from the actual simulation and allows instructors to create course-specific questions while preserving a common, version-controlled knowledge base.

## 12. Resource preflight

The resource estimator is solver aware. Before any engine allocation, it also checks single-TypedArray element limits and other non-overridable browser representation constraints. It estimates:

- authoritative state
- tree, mesh, FFT, neighbor, or ALE workspace
- helper Worker input/output copies
- rendering and projected-density workspace
- history
- safety margin
- logical-CPU pressure
- milliseconds per step and total runtime

Memory, CPU, and Runtime receive separate risk levels; Overall is their maximum. A blocked allocation requires explicit acknowledgement.

## 13. Reproducibility contract

A reproducible experiment records:

- application version/tag
- engine/scenario
- complete sanitized configuration
- seed
- numerical solver and integrator
- particle/cell/mesh counts
- visualization settings
- diagnostic CSV

The JSON exporter and share URL preserve scientific configuration. Device-local manual RAM correction is excluded from share URLs.

## 14. Build and deployment

```text
npm run check
npm test
npm run build
npm run validate:static
```

The build:

1. type-checks and compiles TypeScript;
2. generates the 24-scenario knowledge guide from the typed catalogue;
3. copies public files and documentation to `dist/`;
4. verifies HTML IDs, UI bindings, module references, documentation links, version labels, scenario coverage, and required warnings.

GitHub Actions performs the same verification before uploading `dist/` to GitHub Pages.

## 15. Extension points

Recommended future additions that preserve the current architecture:

- second-order MUSCL-Hancock ALE reconstruction
- 2D Voronoi geometry as a separate, explicitly multidimensional engine
- particle-wise adaptive SPH smoothing and sink particles
- WebAssembly FFT/tree kernels
- power-spectrum and halo-analysis modules
- snapshot import/export
- localization

Any new solver should add numerical invariants, deterministic tests, resource accounting, quantity metadata, scenario-guide coverage, and an explicit scientific-scope section before public release.
