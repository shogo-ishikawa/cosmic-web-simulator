# Cosmic Web Simulator

**Cosmic Web Simulator** is a browser-local laboratory for learning computational astrophysics through interactive **2D/3D gravity N-body**, **periodic FFT Particle–Mesh**, and **SPH hydrodynamics** calculations.

> Current release: **v0.2.0 Public Beta**
> Target use: university courses, demonstrations, algorithm comparison, and preparation for larger production simulations
> License: MIT

![3D cosmological Particle–Mesh calculation](docs/preview-v0.2-cosmology-pm.png)

## What v0.2.0 adds

The release adds a simulation preflight that estimates peak memory from the selected particle count, solver, mesh, render buffers, and Worker copies. It reports estimated GiB, percentage of browser-reported or manually entered RAM, percentage of the JavaScript heap limit when available, browser-visible logical processors, requested compute Workers, and the Workers that are actually active.

It also adds actual multi-Worker kernels for Direct gravity, Barnes–Hut target ranges, and SPH density/hydrodynamic target ranges. Periodic cosmology now has a Particle–Mesh option with CIC deposition, mean-density subtraction, radix-2 FFT Poisson solution, centered spectral differentiation, and CIC force interpolation.

![Resource preflight dialog](docs/preview-v0.2-preflight.png)

## Numerical engines

### Gravity N-body

- 2D or 3D particle state; all numerical state is stored in `Float64Array`.
- 3D Newtonian gravity, either fully 3D or constrained to a plane.
- True 2D Poisson gravity with logarithmic point potential and `1/r` force.
- Direct summation, approximately `O(N²)`.
- Barnes–Hut quadtree/octree, approximately `O(N log N)`, for open boundaries.
- Periodic Particle–Mesh using CIC + FFT.
- Kick–Drift–Kick leapfrog integration.
- Fixed or global acceleration-based adaptive timestep.
- Open, periodic, and reflecting boundaries where physically supported.
- Collisionless and educational collisional regimes.
- Optional finite-radius perfect mergers.

Initial-condition presets:

- two-body circular orbit
- figure-eight three-body orbit
- Plummer cluster
- rotating disk galaxy
- galaxy encounter
- planetesimal ring with mergers
- periodic cosmological box

### SPH hydrodynamics

- Separate 2D surface-density and 3D volume-density kernels.
- Cubic-spline kernel with fixed or automatically initialized smoothing length.
- Cell-linked neighbor search.
- Symmetric pressure force.
- Monaghan artificial viscosity.
- Pairwise signal-speed CFL timestep.
- Ideal-gas equation of state.
- Optional self-gravity.

Initial-condition presets:

- Sod shock tube
- Kelvin–Helmholtz instability
- blast wave
- self-gravitating gas cloud
- rotating gas disk

### Moving mesh

Moving mesh is intentionally left as a separate future engine. Dynamic Voronoi connectivity, reconstruction, Riemann fluxes, moving faces, and mesh regularization are not minor extensions of SPH and should not be hidden inside the SPH implementation.

## Periodic cosmology mode

Cosmology mode provides the following background presets:

- Planck 2018 ΛCDM
- WMAP 7-year ΛCDM
- open-universe teaching model
- closed-universe teaching model
- Planck background with a 2 keV WDM transfer suppression

The gravitational field can be evolved with periodic Particle–Mesh. The initial conditions are still deliberately compact: a regular Lagrangian lattice is displaced using a finite collection of longitudinal Fourier modes. Background expansion uses the entered `Ωm`, `ΩΛ`, `Ωk`, radiation term, and constant `w0`.

This is **not** a replacement for production initial-condition generators or cosmological codes. It does not yet include CLASS/CAMB transfer functions, exact `σ8` normalization, 2LPT, individual timesteps, CIC-window deconvolution, or a production-calibrated comoving Hamiltonian. The UI labels these limitations explicitly.

## Resource preflight and CPU selection

The browser does not expose a guaranteed physical-core count or exact installed RAM on every platform. Cosmic Web Simulator therefore distinguishes:

- browser-visible **logical processors**;
- browser-provided **approximate RAM**, when available;
- manually corrected installed RAM;
- JavaScript heap limit, when a browser exposes it;
- estimated simulation peak memory;
- measured current application memory, when supported.

The preflight estimate includes:

- numerical state arrays;
- solver work arrays or tree overhead;
- per-Worker copies;
- render-frame buffers;
- renderer overhead;
- diagnostic history;
- a conservative safety margin.

The Worker selector is a **parallelism budget**, not an operating-system CPU reservation. Direct, Barnes–Hut, and SPH use actual helper Workers when more than one is selected. The current radix-2 PM FFT runs in the coordinator Worker and is therefore fixed to one compute Worker. The UI remains on the main thread.

Configurations estimated at 90% or more of the entered RAM or exposed JavaScript heap are blocked by default. An explicit unsafe override is shown only for a blocked case. Estimates are deliberately conservative but cannot predict browser tab eviction, memory fragmentation, thermal throttling, or concurrent applications.

## Visualization and reproducibility

- perspective and orthographic 3D views
- XY, XZ, and YZ projections
- mouse rotation and zoom
- speed, mass, density, internal-energy, and particle-type coloring
- render-particle cap independent of simulation particle count
- live diagnostics and history charts
- total mass and relative mass error
- energy, momentum, angular momentum, virial ratio, and center-of-mass drift where meaningful
- PM maximum density and RMS density contrast
- deterministic random seed
- configuration JSON import/export
- diagnostic CSV export
- PNG export
- complete settings encoded in a shareable URL

## Parallel execution model

```text
Main browser thread
├── controls and resource preflight
├── Canvas renderer and history chart
└── export / import / URL sharing

Coordinator Web Worker
├── owns authoritative Float64 simulation state
├── integrates timesteps and computes diagnostics
├── executes serial PM FFT
└── coordinates helper Workers

Compute Web Workers (0–16)
├── Direct pair-range kernels
├── Barnes–Hut target-range kernels
└── SPH density and hydrodynamic target ranges
```

The public GitHub Pages build does not require `SharedArrayBuffer` or custom response headers. Typed arrays are sent to helper Workers using ordinary structured cloning, and the memory estimator includes the resulting duplication. This maximizes deployability; shared-memory and WebAssembly backends can be added later without changing the external engine contract.

## Quick start

Requirements: Node.js 20 or newer.

```bash
npm ci
npm run verify
npm run dev
```

Then open:

```text
http://127.0.0.1:4173
```

Useful commands:

```bash
npm run check    # strict TypeScript checks
npm test         # numerical regression tests
npm run build    # clean static GitHub Pages build in dist/
npm run verify   # check + test + build
npm run preview  # serve an existing dist/
```

## GitHub Pages deployment

The included workflow performs strict type checking, all numerical tests, a clean build, and GitHub Pages deployment on pushes to `main`.

1. Create an empty GitHub repository.
2. Push this repository to `main`.
3. In repository settings, select **GitHub Actions** as the Pages source.
4. Wait for the `Deploy Cosmic Web Simulator to GitHub Pages` workflow.

All simulation calculations occur on the visitor's device. GitHub Pages only serves static files.

## Validation

`npm test` currently runs 19 deterministic tests, including:

- cosmology-preset regression values;
- WDM transfer limits;
- 2D and 3D SPH kernel normalization;
- direct-force momentum symmetry;
- true-2D `1/r` force scaling;
- FFT round trip;
- CIC mass conservation in 2D and 3D;
- zero force for a uniform periodic PM lattice;
- zero net force and finite density diagnostics for a perturbed PM lattice;
- PM configuration compatibility and a full cosmological PM step;
- Barnes–Hut comparison with Direct gravity;
- serial/parallel-kernel agreement;
- resource-estimator scaling and safety blocking;
- collisional-mode sanitization and adaptive timestep;
- softened two-body energy and momentum conservation;
- finite 2D/3D SPH initialization and mass conservation.

See [docs/VALIDATION.md](docs/VALIDATION.md) for test scope, browser smoke tests, and remaining validation work.

## Project structure

```text
public/                  static HTML, CSS, favicon
src/core/                types, configuration, cosmology, resources, compute contract
src/nbody/               Direct, Barnes–Hut, Particle–Mesh, state, ICs, engine
src/sph/                 kernels, neighbor grid, parallel kernels, state, ICs, engine
src/workers/             coordinator and compute Workers
src/render/              Canvas renderer and diagnostic history
scripts/                 build cleanup, static copy, local server
tests/                   deterministic numerical regression tests
docs/                    architecture, validation, and lecture exercises
.github/workflows/       verified GitHub Pages deployment
```

## Scope and limitations

Cosmic Web Simulator is educational numerical software. A visually plausible animation is not evidence that a calculation is converged or scientifically valid.

Important current limits include:

- collisional N-body has no KS/chain regularization, block timesteps, or dedicated binary treatment;
- periodic Direct gravity is a minimum-image comparison model, not an Ewald solution;
- PM potential energy is not displayed because a consistent mesh-energy diagnostic is not yet implemented;
- SPH uses fixed smoothing length and lacks modern viscosity/conductivity switches;
- self-gravitating SPH is suitable for conceptual exploration rather than production collapse calculations;
- Canvas rendering, Worker cloning, and browser heap policies set practical limits below native HPC codes.

## Roadmap

1. Single-mode cosmological growth and Einstein–de Sitter convergence tests.
2. FFT Gaussian-random-field ICs and power-spectrum diagnostics.
3. Adaptive SPH smoothing length with consistent `∇h` terms.
4. Modern SPH dissipation switches and contact-discontinuity treatment.
5. WebAssembly numerical backend and optional cross-origin-isolated shared memory.
6. Separate moving-Voronoi finite-volume engine.

## Citation and contribution

Citation metadata is provided in [`CITATION.cff`](CITATION.cff). Numerical changes should include an invariant, analytic comparison, or convergence test. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

MIT License. See [`LICENSE`](LICENSE).
