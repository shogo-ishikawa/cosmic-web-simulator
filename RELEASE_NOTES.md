# Cosmic Web Simulator v1.0.1

Cosmic Web Simulator v1.0.1 is a stable university-teaching release for browser-based gravitational many-body simulation, cosmological Particle–Mesh calculation, SPH, and one-dimensional ALE moving mesh.

## Highlights

- 24 public simulations with scenario-specific explanations
- gravitational Direct, Barnes–Hut, and periodic Particle–Mesh solvers
- SPH gas and weakly compressible liquid experiments
- one-dimensional HLLC-ALE fixed/moving-mesh comparison
- particle, projected-density, hybrid, and cell visualization
- color bars, categorical legends, velocity vectors, and diagnostic histories
- pre-allocation estimates for memory, CPU pressure, and runtime
- reproducible settings through seed, JSON, CSV, PNG, and shareable URLs

## Cosmological calculation

- three-dimensional periodic Particle–Mesh evolution
- integer particle grid `8 ≤ n ≤ 2048`, with `N = n³`
- automatic radix-2 mesh policies: Speed, Balanced, and Resolution
- Planck 2018, WMAP 7, open/closed toy cosmologies, and a WDM teaching preset
- seeded Gaussian initial field, smooth transfer approximation, discrete `sigma8` normalization, and 1LPT displacement
- one fundamental periodic box shown on screen; particles wrap across the boundary

The input range is broader than the executable range of a typical browser. Configurations that exceed memory or browser-array limits are rejected before allocation. For example, `2048³` can be entered to examine scale and resource requirements but is not a practical browser calculation.

## Documentation

User-facing documentation is organized by task and audience:

- README for overview, startup, capabilities, and limits
- student guide for operation and interpretation
- instructor guide and lecture examples for classroom use
- scenario guide for physical background and observation points
- numerical-method, physical-quantity, scientific-scope, and validation references

## Validation

The release passes:

- TypeScript strict checks
- 38 deterministic numerical and integration tests
- clean production build
- static DOM, link, ES-module, version, and documentation checks
- browser-worker acceptance for gravitational, SPH, and ALE engines
- desktop and mobile-width rendering checks
- archive, checksum, and Git-bundle integrity checks

See [docs/VALIDATION.md](docs/VALIDATION.md) and [docs/BROWSER_VALIDATION.md](docs/BROWSER_VALIDATION.md) for details.

## Scientific scope

This release is intended for teaching numerical methods and controlled qualitative experiments. It is not a substitute for precision cosmology, research-grade galaxy or star-formation simulation, first-principles core-collapse modelling, or engineering fluid analysis. Scenario-specific limitations are documented in [docs/SCIENTIFIC_SCOPE.md](docs/SCIENTIFIC_SCOPE.md).
