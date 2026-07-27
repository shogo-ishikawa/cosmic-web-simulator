# Changelog

All notable changes are documented here.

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
