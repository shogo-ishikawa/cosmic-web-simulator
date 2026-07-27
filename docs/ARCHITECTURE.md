# Architecture

## Design boundary

Cosmic Web Simulator is one static browser application with independent N-body and SPH numerical engines. Shared infrastructure includes configuration, resource prediction, rendering, diagnostics, serialization, and the Worker protocol. Engine-specific state and algorithms remain separate.

The shared contract is deliberately small:

- initialize a validated configuration;
- advance one numerical step;
- return a render frame and semantic metadata;
- return diagnostics and a stopping-condition description;
- report runtime Worker information;
- dispose Worker resources.

Moving mesh will implement the same external contract but will not reuse SPH internals.

## Execution topology

```text
Window / main thread
├── parameter form
├── hardware and memory preflight
├── simulation controls
├── Canvas projection renderer
├── continuous color bar / categorical legend
├── history chart
└── import / export / share URL

simulation.worker.ts — coordinator Worker
├── authoritative Float64 state
├── NBodyEngine or SphEngine
├── timestep integration
├── diagnostics and scenario progress
├── render-frame conversion to Float32
├── serial PM FFT path
└── ParallelComputeBackend
    ├── kernel.worker.ts #1
    ├── kernel.worker.ts #2
    └── ... selected helper count
```

The coordinator keeps the main thread responsive and prevents the UI from owning mutable numerical state. Helper Workers are created only for kernels that support actual range decomposition.

## Particle semantics and render metadata

A render frame contains positions and scalar arrays for individual numerical particles. It does not contain phase-space bins or pixel aggregates.

The engine also returns metadata:

- position label and unit;
- scalar label and unit for speed, mass, density, internal energy, and component;
- channels that require logarithmic scaling;
- scenario-specific categorical component names;
- an explanation of what one plotted particle represents;
- an explanation of how density was estimated.

This prevents the renderer from inventing physics semantics. A categorical component legend is shown only when a scenario has meaningful components. A continuous color bar uses visible-particle 3rd–97th percentile limits, clips outliers, and labels linear or `log10` scaling.

Point size is a user-selected display parameter and is deliberately independent of mass.

## Cosmological initial conditions

The cosmological path is constrained to 3D periodic Particle–Mesh.

### Particle and mesh counts

For selected particles per axis `n`:

```text
Nparticle = n³
```

The automatic mesh rule is:

```text
Nmesh = n
```

The bundled FFT is radix-2, so supported `n`/mesh choices are powers of two. The initial lattice therefore has approximately one particle per PM cell. A manually larger mesh can sample the force field more finely but increases the mesh workspace roughly as `Nmesh³` and does not restore unresolved particle information.

### Mean-density normalization

The code-unit mean matter density is obtained from the selected background and gravitational constant. Equal particle masses are assigned so that:

```text
sum(mp) / Lbox³ = rhobar_m
```

This fixes the former arbitrary `sum(mp)=1` normalization, which made gravity far too weak in a large cosmological box.

### Gaussian field and 1LPT

The initialization sequence is:

1. generate seeded real white noise on the periodic mesh;
2. FFT to Fourier space;
3. apply a smooth matter-transfer shape and optional WDM suppression;
4. remove the zero mode and incompatible Nyquist-gradient modes;
5. normalize the discrete box field to the selected `sigma8` at `z=0`;
6. scale amplitudes to the initial redshift with a numerically integrated linear-growth factor;
7. solve for the longitudinal first-order displacement in Fourier space;
8. inverse FFT and interpolate displacement/velocity to the Lagrangian particle lattice;
9. wrap displaced coordinates into the fundamental box.

This is a compact 1LPT/Zel'dovich teaching implementation. It is not a replacement for a production IC generator.

## Periodic Particle–Mesh

The current PM solver is serial within the coordinator Worker:

1. periodic CIC mass deposition;
2. conversion to density and subtraction of mean density;
3. in-place strided radix-2 FFT in 2D or 3D;
4. discrete-Laplacian Poisson inversion;
5. centered spectral-gradient force;
6. inverse FFT;
7. CIC force and density interpolation to particles.

Only one fundamental box is rendered. Numerical particle positions are wrapped to the half-open interval `[-L/2, L/2)` after crossing a periodic face. The renderer does not generate the 26 neighboring translated copies.

PM is fixed to one compute Worker in the UI so reported parallelism matches the actual implementation. Future versions may parallelize deposition or replace the FFT with a WebAssembly implementation.

## Galaxy encounter construction

The encounter consists of two collisionless rotating disks with central nucleus particles. Their centers begin at finite separation on a close, mildly bound near-parabolic relative orbit. The target pericenter is smaller than the disk radii, making a visibly overlapping first passage likely within the default `t_end`.

The engine tracks:

- current central-nucleus separation;
- minimum separation reached;
- whether the system is approaching or receding;
- whether the first close passage has occurred.

The run does not stop on “contact,” because collisionless macro-particles may pass through one another. It stops at `t_end` or the safety step limit.

## Planetesimal-ring construction

The ring contains a central star and finite-radius orbiting bodies. When two finite-radius non-central bodies overlap under the perfect-merger model, they are replaced by one body with conserved total mass and linear momentum. Kinetic energy need not be conserved in a perfectly inelastic merger.

The stopping time is derived from a selected number of reference circular orbits at code units `M*=1` and `r=1`:

```text
Tref = 2*pi / sqrt(G)
t_end = Norbit * Tref
```

The engine reports orbit progress and how many particles have disappeared through mergers. It does not wait for complete coagulation.

## Parallel kernels

### Direct gravity

The upper-triangular particle-pair domain is split into disjoint `i` ranges. Each helper computes equal-and-opposite pair contributions into a full local acceleration array. The coordinator reduces those arrays. This preserves pair antisymmetry within each Worker but incurs `O(WN)` result memory.

### Barnes–Hut

Each helper receives the particle state, constructs its own quadtree or octree, and evaluates a disjoint target-particle range. Returned ranges are assembled without reduction. Tree duplication is included in the resource estimate.

### SPH

Density and hydrodynamic stages are split by target-particle range. Each Worker builds a local cell-linked neighbor grid from the read-only full state. Density, neighbor count, acceleration, and internal-energy-rate ranges are assembled by the coordinator.

## Memory model

Authoritative simulation arrays use `Float64Array`. Render frames use `Float32Array`; component labels use compact integer arrays. The renderer may draw only a deterministic subset, but the simulation always advances the full particle set.

The resource model estimates:

- state arrays;
- solver workspaces;
- JavaScript tree-node overhead;
- helper-Worker input and output copies;
- PM real/complex density, force, displacement, and FFT work meshes;
- render-frame arrays;
- Canvas-side sorting and projection overhead;
- diagnostic history;
- a 30% or 72 MiB minimum safety margin.

It is a peak-allocation model, not an operating-system resident-set-size prediction.

## Why ordinary ArrayBuffer messaging is the default

A generic static-host deployment cannot universally guarantee the COOP/COEP response headers needed for cross-origin isolation. The application therefore does not require `SharedArrayBuffer`. This avoids a deployment-specific failure mode and makes the static build usable from ordinary HTTPS hosting.

A later backend can select shared memory when `crossOriginIsolated` is true while retaining ordinary typed-array copies as the compatibility path.

## 2D and 3D semantics

A 2D state does not automatically imply a true 2D gravitational field:

- `newton-3d` with `dimension=2` constrains ordinary 3D Newtonian particles to `z=0`;
- `poisson-2d-log` solves a true 2D Poisson system with logarithmic point potential.

Periodic PM follows the corresponding Poisson equation: 3D Newtonian PM in three dimensions, or true-2D PM in two dimensions. Planar 3D Newton gravity is not represented by a 2D FFT Poisson solve.

For SPH, 2D density is surface density and uses the two-dimensional kernel normalization; 3D density is volume density.

## Configuration and reproducibility

Configuration is sanitized before initialization. Important enforced combinations include:

- cosmology → 3D, periodic, Newtonian, Particle–Mesh, `N=n³`;
- collisional N-body → Direct;
- Barnes–Hut → open boundary;
- 3D PM → 3D Newtonian Poisson;
- 2D PM → true 2D Poisson;
- FFT mesh → power of two;
- automatic cosmology mesh → `Nmesh=n`.

Seed, physics settings, visualization settings, and Worker request can be exported to JSON or encoded in the share URL. Manual RAM correction is intentionally excluded because it belongs to the local device.

## Termination contract

Every diagnostic packet contains:

- a human-readable stopping-condition description;
- live scenario status;
- numerical step/time/redshift;
- whether the configured final state has been reached.

The main thread stops automatic stepping when the engine reaches final redshift, `t_end`, or the maximum-step safety limit.
