# Architecture

## Top-level decision

AstroSim Lab is one static web application with multiple numerical engines. Shared concerns remain outside the engines:

- UI and parameter serialization
- Web Worker communication
- camera and rendering
- diagnostics display and export
- reproducible random seeds

The N-body and SPH internals do not share particle-state classes merely for superficial uniformity. They implement a small external contract: initialize, advance one step, return a render frame, return diagnostics.

## Execution model

```text
Main thread
├── configuration UI
├── Canvas rendering
├── history chart
├── export / import / URL sharing
└── requestAnimationFrame scheduler

Dedicated Web Worker
├── NBodyEngine
│   ├── direct summation
│   ├── Barnes–Hut tree
│   ├── leapfrog + optional global adaptive timestep
│   └── initial conditions
└── SphEngine
    ├── cell-linked neighbor search
    ├── density / pressure evaluation
    ├── artificial viscosity
    ├── pairwise-signal-speed CFL timestep
    └── optional tree gravity
```

The worker returns copied `Float32Array` render buffers. Numerical state remains `Float64Array` inside the worker.

## Why 3D by default

The dominant cost of direct gravity is pair count, not merely coordinate count. Moving from 2D to 3D increases arithmetic per pair, but does not change `O(N²)`. Barnes–Hut changes quadtree to octree and remains roughly `O(N log N)`. For the educational particle counts used here, 3D numerical state is practical; rendering is still a 2D screen projection.

## Why moving mesh is postponed

Moving-mesh hydrodynamics requires a qualitatively different numerical stack:

- robust Voronoi tessellation
- changing connectivity
- face geometry and velocity
- reconstruction and limiters
- Riemann solver
- conservative flux update
- mesh regularization

It therefore belongs behind a separate engine implementation, not inside the SPH module.
