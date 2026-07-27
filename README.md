# Cosmic Web Simulator

**Cosmic Web Simulator** is a browser-local laboratory for learning computational astrophysics through interactive **2D/3D gravity N-body**, **periodic FFT Particle–Mesh**, and **SPH hydrodynamics** calculations.

> Current release: **v0.3.0 Public Beta**
> Target use: university courses, demonstrations, algorithm comparison, and preparation for larger production simulations
> License: MIT

![Cosmological structure growth at z = 0](docs/preview-v0.3-cosmology-z0.png)

## What v0.3.0 fixes

Version 0.3.0 corrects two scientifically important initial-condition problems and removes ambiguous visualization semantics.

- Cosmological particles are now initialized on an explicit `n³` Lagrangian lattice.
- Automatic PM mesh selection uses `Nmesh = n` by default, with power-of-two FFT meshes.
- Cosmological total mass is normalized to the mean matter density of the selected background instead of an arbitrary unit total mass.
- A seeded Gaussian random field is filtered by a smooth matter-transfer shape, optionally WDM-suppressed, normalized discretely to the selected `σ8`, and converted to first-order Lagrangian/Zel'dovich displacements.
- The default Planck-2018 `32³` run grows from small fluctuations at `z = 49` to visibly nonlinear structure by `z = 0`.
- The galaxy-encounter preset now starts on a close, mildly bound near-parabolic passage rather than a high-angular-momentum fly-by that never overlaps.
- The planetesimal-ring preset has an explicit reference-orbit stopping condition and a practical default runtime.
- Every plotted point is identified as an individual simulation particle. The renderer does not bin several particles into a phase-space point.
- Continuous quantities use an on-canvas color bar. Categorical components use a legend. The former arbitrary “particle species” coloring has been replaced by scenario-specific component labels.
- Physical quantity definitions, color interpretation, periodic wrapping, scenario progress, and stopping conditions are displayed in the application.

![Cosmological initial conditions at z = 49](docs/preview-v0.3-cosmology-initial.png)

## Numerical engines

### Gravity N-body

- 2D or 3D particle state stored in `Float64Array`.
- 3D Newtonian gravity, either fully 3D or constrained to a plane.
- True 2D Poisson gravity with logarithmic point potential and `1/r` force.
- Direct summation, approximately `O(N²)`.
- Barnes–Hut quadtree/octree, approximately `O(N log N)`, for open boundaries.
- Periodic Particle–Mesh using CIC + radix-2 FFT.
- Kick–Drift–Kick leapfrog integration.
- Fixed or global acceleration-based adaptive timestep.
- Open, periodic, and reflecting boundaries where supported.
- Collisionless and educational collisional regimes.
- Optional finite-radius perfect mergers.

Initial-condition presets:

- two-body circular orbit
- figure-eight three-body orbit
- Plummer cluster
- rotating disk galaxy
- close galaxy encounter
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

Moving mesh remains a separate future engine. Dynamic Voronoi connectivity, reconstruction, Riemann fluxes, moving faces, and mesh regularization are not minor extensions of SPH and will not be hidden inside the SPH implementation.

## Cosmological periodic-box mode

Cosmology mode provides:

- Planck 2018 ΛCDM
- WMAP 7-year ΛCDM
- open-universe teaching model
- closed-universe teaching model
- Planck background with a 2 keV WDM suppression

For a selected particles-per-axis value `n`, the three-dimensional particle count is exactly:

```text
Nparticle = n³
```

The default automatic PM choice is:

```text
Nmesh = n
PM cells = Nmesh³
```

The available values are powers of two because the bundled radix-2 FFT requires them. `Nmesh = n` gives approximately one particle per PM cell initially and is a balanced teaching default. A larger mesh improves force sampling below the mean particle spacing but raises memory and FFT cost; it does not create information absent from the particle load.

The initial-condition path is:

1. regular three-dimensional Lagrangian particle lattice;
2. seeded real Gaussian white-noise field;
3. FFT and smooth matter-transfer shaping;
4. optional WDM small-scale suppression;
5. discrete `σ8` normalization with an `8 Mpc/h` top-hat at `z = 0`;
6. linear-growth scaling to the initial redshift;
7. first-order Lagrangian/Zel'dovich displacement and peculiar velocity;
8. periodic CIC + FFT PM evolution.

Only the **fundamental periodic box** is rendered. No translated copies of neighboring boxes are overplotted. When a particle crosses a face, its coordinate is wrapped into the opposite face.

This remains educational software rather than a production initial-condition generator. It uses a compact smooth transfer approximation, discrete box-mode normalization, 1LPT rather than 2LPT, no baryon acoustic feature model, no CLASS/CAMB table import, no particle-load glass, no CIC-window deconvolution, and no convergence-calibrated nonlinear statistics.

## What the plotted particles and colors mean

The canvas shows **individual simulation particles**, not phase-space bins.

- In cosmology, each equal-mass macro-particle samples the continuous dark-matter phase-space distribution, but the canvas displays configuration-space position or a projection of it.
- In ordinary N-body mode, each point is one gravitating numerical particle.
- In SPH mode, each point is one Lagrangian fluid particle.

Continuous channels display a color bar based on the visible particles' 3rd–97th percentile range. Values outside that range are clipped so a few extreme particles do not flatten all contrast. Mass, density, and specific internal energy are shown on a `log10` scale; speed is linear. Point size is not tied to particle mass.

- **Speed**: the magnitude of each particle velocity. Cosmology uses peculiar speed and excludes the Hubble flow.
- **Mass**: the mass of that individual numerical particle, not the mass summed within a pixel. It is uniform in equal-mass cosmology.
- **Density**: available for PM cosmology as CIC configuration-space density interpolated back to each particle, displayed as `ρ/ρ̄`. It is not phase-space density. Direct and Barnes–Hut N-body runs do not currently estimate density.
- **Specific internal energy**: SPH thermal energy per unit mass.
- **Component label**: a categorical initial-condition label, such as galaxy A disk, galaxy A nucleus, galaxy B disk, galaxy B nucleus, or center star/planetesimal/merged body. It is not automatically a chemical species or a distinct dark-matter species.

See [docs/PHYSICAL_QUANTITIES.md](docs/PHYSICAL_QUANTITIES.md) for the complete Japanese guide.

## Scenario stopping conditions

The app shows the active condition before and during each run.

- **Cosmology**: stop at the requested final redshift or the maximum-step safety limit.
- **Galaxy encounter**: stop at `t_end` or the maximum-step limit. It does not stop automatically at first pericenter or “contact,” because the collisionless macro-particles are allowed to interpenetrate.
- **Planetesimal ring**: stop after the selected number of reference circular orbits at `M* = 1, r = 1`, or at the maximum-step limit. It does not wait until every particle merges.
- **Other N-body/SPH presets**: stop at `t_end` or the maximum-step safety limit.

Galaxy-nucleus separation, minimum separation, encounter phase, ring orbit count, and merger count are shown as live scenario status where applicable.

## Resource preflight and CPU selection

Before initialization, the application estimates peak memory from:

- numerical state arrays;
- PM mesh or tree workspace;
- per-Worker copies and result arrays;
- render-frame buffers;
- renderer overhead;
- diagnostic history;
- a conservative safety margin.

It reports estimated GiB, percentage of browser-reported or manually entered RAM, JavaScript heap percentage where exposed, browser-visible logical processors, requested compute Workers, and active Workers.

The Worker selector is a parallelism budget, not an operating-system CPU reservation. Direct, Barnes–Hut, and SPH use helper Workers. The bundled PM FFT currently runs in the coordinator Worker and is fixed to one compute Worker.

## Visualization and reproducibility

- perspective and orthographic 3D views
- XY, XZ, and YZ projections
- mouse rotation and zoom
- continuous color bars and categorical legends
- scenario-specific quantity explanations
- render-particle cap independent of simulated particle count
- live diagnostics, stopping condition, and scenario progress
- deterministic random seed
- configuration JSON import/export
- diagnostic CSV export
- PNG export
- settings encoded in a shareable URL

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

Compute Web Workers
├── Direct pair-range kernels
├── Barnes–Hut target-range kernels
└── SPH density and hydrodynamic target ranges
```

The public GitHub Pages build does not require `SharedArrayBuffer` or custom response headers. Typed arrays are transferred through ordinary Worker messaging, and the memory estimator includes the resulting duplication.

## Quick start

Requirements: Node.js 20 or newer.

```bash
npm ci
npm run verify
npm run dev
```

Open:

```text
http://127.0.0.1:4173
```

Useful commands:

```bash
npm run check
npm test
npm run build
npm run verify
npm run preview
```

## GitHub Pages deployment

The included workflow performs strict type checking, all numerical tests, a clean build, and GitHub Pages deployment on pushes to `main`.

1. Create an empty GitHub repository.
2. Push this repository to `main`.
3. In repository settings, select **GitHub Actions** as the Pages source.
4. Wait for the deployment workflow to finish.

All simulations run on the visitor's device. GitHub Pages only serves static files.

## Validation

`npm test` currently runs **22 deterministic tests**, including:

- cosmology preset and WDM-transfer limits;
- 2D/3D SPH kernel normalization;
- direct-force momentum symmetry and true-2D `1/r` scaling;
- FFT round trip and CIC mass conservation;
- uniform and perturbed PM regression cases;
- enforced `n³` cosmology and compatible automatic mesh selection;
- meaningful contiguous component labels;
- cosmological mean-density mass normalization;
- nonlinear cosmological growth by `z = 0` with mass conservation;
- close galaxy passage before the default end time;
- Direct/Barnes–Hut and serial/parallel agreement;
- resource-estimator scaling and safety blocking;
- two-body and SPH invariants.

See [docs/VALIDATION.md](docs/VALIDATION.md) for scope and remaining work.

## Scope and limitations

A visually plausible animation is not evidence that a calculation is converged or scientifically valid.

Important current limits include:

- no CLASS/CAMB transfer input, 2LPT, glass load, TreePM, or production-calibrated cosmological integration;
- no cosmological power-spectrum estimator yet;
- no CIC-window deconvolution or PM-force convergence suite;
- collisional N-body has no KS/chain regularization, block timesteps, or dedicated binary treatment;
- periodic Direct gravity is a minimum-image comparison model, not an Ewald solution;
- SPH uses fixed smoothing length and lacks modern viscosity/conductivity switches;
- self-gravitating SPH is for conceptual exploration rather than production collapse calculations;
- Canvas rendering, Worker cloning, and browser heap policies limit practical scale below native HPC codes.

## Roadmap

1. Power-spectrum measurement and linear-growth comparison.
2. Optional imported transfer tables and 2LPT.
3. PM mesh/particle convergence exercises and CIC-window diagnostics.
4. Adaptive SPH smoothing length with consistent `∇h` terms.
5. Modern SPH dissipation switches and contact-discontinuity treatment.
6. WebAssembly backend and optional shared-memory path.
7. Separate moving-Voronoi finite-volume engine.

## Citation and contribution

Citation metadata is provided in [`CITATION.cff`](CITATION.cff). Numerical changes should include an invariant, analytic comparison, or convergence test. See [`CONTRIBUTING.md`](CONTRIBUTING.md).

## License

MIT License. See [`LICENSE`](LICENSE).
