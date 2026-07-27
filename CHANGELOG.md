# Changelog

All notable changes are documented here.

## [1.0.1] — 2026-07-27

### Changed

- Removed the independent Guided Lab selector, fixed questions, hints, and instructor-answer catalogue.
- Added automatically selected scenario explanations for all 24 public simulations, covering foundations, numerical methods, observations, interpretation, limitations, and key terms.
- Renamed the public cosmology scenario to **宇宙論的重力多体系計算**.
- Standardized Japanese terminology: **重力多体系計算** for the field/function and **N-bodyシミュレーション** for the numerical method.
- Expanded arbitrary cosmological particle-side input from `8 <= n <= 96` to `8 <= n <= 2048`, retaining `N=n³`.
- Expanded cosmological PM-grid configuration through 2048 per axis.

### Safety

- Added non-overridable browser-representation checks before allocation.
- Configurations whose particle vectors or PM arrays exceed the standard single-TypedArray element limit are displayed and estimated but cannot start.
- Kept ordinary RAM-risk override separate from hard browser limits.

### Documentation and validation

- Replaced generated worksheets and answer keys with `docs/SCENARIO_GUIDE.md`.
- Updated public documentation, contribution rules, metadata, release notes, and static-site contracts.
- Kept the deterministic suite at 38 tests while replacing obsolete Guided Lab tests with arbitrary `n³`, hard-limit, and scenario-guide coverage tests.

## [1.0.0] — 2026-07-27

### Added

- A third, fully enabled numerical engine: a conservative one-dimensional HLLC-ALE finite-volume moving-mesh laboratory with fixed/moving mesh comparison, cell rendering, contact-width diagnostics, and shock/contact/blast presets.
- Sixteen guided laboratories spanning time integration, gravity solvers, collapse, galaxy encounters, planetesimal growth, cosmological structure formation, CDM/WDM, SPH shocks and instabilities, self-gravitating gas, disks, supernova remnants, liquid dam break, cloud crushing, ALE contact advection, and method comparison.
- Build-generated student worksheets and instructor answer key from one typed lesson catalogue.
- Expanded SPH scenarios: Rayleigh–Taylor instability, cloud crushing, stable/unstable/rotating self-gravitating clouds, Keplerian and self-gravitating disks, supernova-remnant expansion, and weakly compressible liquid dam break.
- Educational compact-remnant explorer with explicit non-monotonic and fallback toy prescriptions, kept separate from remnant hydrodynamics.
- Gravity-assist and cold-collapse N-body scenarios.
- Projected-density and hybrid rendering, velocity vectors, radial velocity, pressure, temperature proxy, Mach number, and velocity-divergence color channels.
- Scenario-specific metrics including half-mass radius, free-fall progress, inward-flow fraction, orbit progress, Toomre-Q proxy, shock radius, mixing/cloud-survival proxies, contact width, and mesh-width statistics.
- Arbitrary cosmological particle grids from `8³` through `96³`, with speed/balanced/resolution PM mesh policies.
- Separate Memory, CPU, Runtime, and Overall resource risks, estimated milliseconds per step, estimated total runtime, and testable LOW/HIGH/BLOCKED paths.
- Comprehensive student, instructor, numerical-method, physical-quantity, scientific-scope, architecture, validation, references, and release-checklist documentation.

### Changed

- Reorganized the application around three explicit engines and scenario-aware quantity availability.
- Replaced a single memory-dominated LOW indicator with solver-aware memory/CPU/runtime preflight.
- Improved self-gravitating gas and disk observability using density projection, radial flow, divergence, reference geometry, and quantitative progress metrics.
- Clarified that supernova compact-remnant type is prescribed by an educational model and is not produced by the SPH core-collapse calculation.
- Updated public metadata, citation information, contribution rules, security policy, and GitHub Pages verification for the stable v1.0 release.

### Validation

- Expanded the deterministic numerical suite from 22 to 38 tests.
- Added all-public-scenario initialization, multi-step N-body/SPH/ALE stability sweeps, guided-lab base/variant execution, and coordinator Worker-protocol coverage.
- Added arbitrary `n³` and PM policy, liquid EOS, compact-remnant, HLLC-ALE conservation/contact, resource risk, Euler/leapfrog, and guided-lab integrity tests.
- Added a static public-site contract validator covering HTML IDs, TypeScript DOM bindings, ESM module references, documentation links, version labels, engine tabs, guided labs, and scientific warnings.
- Added generated-workbook consistency to the clean production build.

### Scientific scope

- v1.0.0 remains university teaching software rather than research production software.
- The moving-mesh solver is deliberately one-dimensional and first-order; it is not a multidimensional Voronoi/AREPO implementation.
- Cosmology remains PM-only with educational 1LPT and approximate transfer shaping.
- SPH collapse, disk, liquid, and supernova scenarios use explicitly documented simplified physics.

## [0.3.0] — 2026-07-27

### Fixed

- Corrected cosmological mass normalization: the particle load now represents the selected background mean matter density instead of an arbitrary total code mass of one.
- Replaced the sparse finite-mode cosmological displacement with a seeded Gaussian random field, smooth transfer shaping, optional WDM suppression, discrete `σ8` normalization, linear-growth scaling, and 1LPT/Zel'dovich initial conditions.
- Enforced three-dimensional cosmological particle counts as `n³`.
- Changed automatic PM selection to `Nmesh = n`, restricted to radix-2-compatible powers of two.
- Corrected the galaxy-encounter orbit so the two disks reach a close overlapping first passage before the default end time.
- Replaced the impractically long planetesimal-ring default with an explicit reference-orbit stopping condition.
- Removed arbitrary checkerboard or index-derived “particle species” labels.

### Added

- On-canvas continuous color bars with labels, units, scaling mode, and robust percentile limits.
- Categorical legends for physically meaningful scenario components.
- Scenario-specific explanations of particle representation, mass, speed, density, internal energy, and component labels.
- Live stopping-condition and scenario-status diagnostics.
- Cosmological maximum `ρ/ρ̄`, RMS density contrast, one-box periodic-wrap explanation, and macro-particle semantics.
- Galaxy nucleus separation, minimum separation, and approach/post-pericenter status.
- Ring reference-orbit progress and merger-count status.
- Automated tests for meaningful component labels, cosmological mean-density mass, nonlinear growth to `z=0`, and close galaxy passage.

### Changed

- Cosmology defaults to `32³ = 32,768` particles and a `32³` automatic PM mesh.
- Galaxy encounter defaults to 1,200 particles, `dt=0.01`, and `t_end=12`.
- Planetesimal ring defaults to two reference orbits, `dt=0.003`, and `t_end=4π`.
- Point radius no longer encodes particle mass; mass is represented only by the labeled color channel.
- The renderer always shows one fundamental periodic box and wraps particles across its faces without drawing translated replicas.

### Validation

- Expanded the automated suite from 19 to 22 deterministic tests.
- Browser-tested the corrected `32³` Planck cosmology from `z=49` to `z=0`, color bars/legends, and the revised encounter visualization.

## [0.2.0] — 2026-07-27

### Added

- Renamed the application to **Cosmic Web Simulator**.
- Preflight peak-memory estimate in GiB, PC-RAM percentage, and JavaScript-heap percentage.
- Browser hardware panel with logical processors, approximate RAM, heap limit, and isolation status.
- Manual RAM correction and default blocking above the safety threshold.
- Current application-memory measurement with page+Worker or main-heap scope labeling.
- Selectable compute Worker count and actual Worker runtime reporting.
- Parallel Direct, Barnes–Hut, and SPH kernels.
- Deterministic render-particle cap independent of simulated particle count.
- Total-mass error and center-of-mass-drift diagnostics.
- Periodic 2D/3D CIC + radix-2 FFT Particle–Mesh gravity.
- Mean-density subtraction, particle density interpolation, and RMS density-contrast diagnostic.
- PM mesh memory accounting and power-of-two sanitization.
- Verified GitHub Pages workflow with type check, tests, and clean build.
- Expanded architecture, validation, lecture, citation, security, and contribution documentation.

### Changed

- Cosmological periodic-box preset now defaults to Particle–Mesh.
- PM is correctly restricted to 3D Newtonian Poisson or true 2D Poisson gravity.
- PM potential energy is omitted until a consistent periodic mesh-energy diagnostic is implemented.
- Resource labels now distinguish compute Workers from total Web Workers.

### Validation

- Expanded automated suite from 9 to 19 tests.
- Browser smoke-tested PM, multi-Worker Barnes–Hut, multi-Worker SPH, resource preflight, and memory measurement.

## [0.1.0] — 2026-07-27

- Initial browser-local 2D/3D N-body and SPH laboratory.
