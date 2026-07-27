# Architecture

## Design boundary

Cosmic Web Simulator is one static browser application with independent N-body and SPH numerical engines. Shared infrastructure includes configuration, resource prediction, rendering, diagnostics, serialization, and the Worker protocol. Engine-specific state and algorithms remain separate.

The shared contract is deliberately small:

- initialize a validated configuration;
- advance one numerical step;
- return a render frame;
- return diagnostics;
- report runtime Worker information;
- dispose Worker resources.

Moving mesh will implement the same external contract but will not reuse SPH internals.

## Execution topology

```text
Window / main thread
├── parameter form
├── hardware and memory preflight
├── simulation controls
├── 2D Canvas projection renderer
├── history chart
└── import / export / share URL

simulation.worker.ts — coordinator Worker
├── authoritative Float64 state
├── NBodyEngine or SphEngine
├── timestep integration
├── diagnostics
├── render-frame conversion to Float32
├── serial PM FFT path
└── ParallelComputeBackend
    ├── kernel.worker.ts #1
    ├── kernel.worker.ts #2
    └── ... selected helper count
```

The coordinator keeps the main thread responsive and prevents the UI from owning mutable numerical state. Helper Workers are created only for kernels that support actual range decomposition.

## Parallel kernels

### Direct gravity

The upper-triangular particle-pair domain is split into disjoint `i` ranges. Each helper computes equal-and-opposite pair contributions into a full local acceleration array. The coordinator reduces those arrays. This preserves pair antisymmetry within each Worker but incurs `O(WN)` result memory.

### Barnes–Hut

Each helper receives the particle state, constructs its own quadtree or octree, and evaluates a disjoint target-particle range. Returned ranges are assembled without reduction. Tree duplication is intentionally included in the resource estimate.

### SPH

Density and hydrodynamic stages are split by target-particle range. Each Worker builds a local cell-linked neighbor grid from the read-only full state. Density, neighbor count, acceleration, and internal-energy-rate ranges are assembled by the coordinator.

### Particle–Mesh

The current PM solver is serial within the coordinator Worker:

1. periodic CIC mass deposition;
2. conversion to density and subtraction of mean density;
3. in-place strided radix-2 FFT in 2D or 3D;
4. discrete-Laplacian Poisson inversion;
5. centered spectral-gradient force;
6. inverse FFT;
7. CIC force and density interpolation to particles.

PM is fixed to one compute Worker in the UI so that reported CPU use matches the actual implementation. Future versions may parallelize deposition or replace the FFT with a WebAssembly implementation.

## Memory model

Authoritative simulation arrays use `Float64Array`. Render frames use `Float32Array`; type labels use compact integer arrays. The renderer may draw only a deterministic subset, but the simulation always advances the full particle set.

The resource model estimates:

- state arrays;
- solver workspaces;
- JavaScript tree-node overhead;
- helper-Worker input and output copies;
- PM mesh arrays;
- render-frame arrays;
- Canvas-side sorting and projection overhead;
- diagnostic history;
- a 30% or 72 MiB minimum safety margin.

It is a peak-allocation model, not an operating-system resident-set-size prediction. Browser garbage collection, fragmentation, tab policies, and other processes remain outside the model.

## Why ordinary ArrayBuffer cloning is the default

A GitHub Pages deployment cannot universally guarantee the COOP/COEP response headers needed for cross-origin isolation. The application therefore does not require `SharedArrayBuffer`. This avoids a deployment-specific failure mode and makes the static build usable from ordinary HTTPS hosting.

A later backend can select shared memory when `crossOriginIsolated` is true while retaining ordinary typed-array copies as the compatibility path.

## 2D and 3D semantics

A 2D state does not automatically imply a true 2D gravitational field:

- `newton-3d` with `dimension=2` constrains ordinary 3D Newtonian particles to `z=0`;
- `poisson-2d-log` solves a true 2D Poisson system with logarithmic point potential.

Periodic PM follows the corresponding Poisson equation: 3D Newtonian PM in three dimensions, or true-2D PM in two dimensions. Planar 3D Newton gravity is not represented by a 2D FFT Poisson solve.

For SPH, 2D density is surface density and uses the two-dimensional kernel normalization; 3D density is volume density.

## Configuration and reproducibility

Configuration is sanitized before every initialization. Incompatible combinations are converted to a safe solver:

- collisional N-body → Direct;
- Barnes–Hut with non-open boundary → Direct;
- PM without a compatible periodic Poisson model → Direct;
- PM mesh size → bounded power of two.

The saved JSON and share URL include the seed, physics, numerical settings, visualization, and preferred Worker count. Manually entered RAM is intentionally not shared because it is device-specific.

## Failure handling

- simulations estimated above the safety limit are blocked before allocation;
- Worker errors pause integration and are surfaced in the status line;
- changing physics invalidates the current state and requires reinitialization;
- hidden tabs automatically pause execution;
- helper Workers are terminated when the backend is disposed;
- unload terminates the coordinator Worker.
