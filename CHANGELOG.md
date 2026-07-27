# Changelog

All notable changes are documented here.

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
