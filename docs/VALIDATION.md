# Validation strategy

This project is educational software, but the visible animation must not be treated as evidence of numerical correctness. Validation is organized around invariant and convergence tests.

## Automated tests included

1. Cosmology preset regression values.
2. WDM transfer tends to unity at low wavenumber and suppresses high wavenumber power.
3. Numerical integration of the 2D and 3D cubic-spline kernels returns unity.
4. Pairwise direct gravity gives equal and opposite forces.
5. The logarithmic 2D Poisson model gives force magnitude proportional to `1/r`.
6. Barnes–Hut force is compared against direct summation for a deterministic random cloud.
7. Collisional mode is checked to force direct summation, and the global adaptive timestep is checked to shrink below its configured maximum.
8. A softened two-body orbit checks leapfrog energy drift and momentum conservation.
9. SPH initialization checks positive finite density in both dimensions.

## Recommended additions before a course release

### N-body

- timestep halving convergence for two-body and figure-eight solutions
- angular momentum drift in eccentric orbits
- direct/tree force-error histogram as a function of opening angle
- runtime scaling versus N
- Plummer density profile and virial equilibrium
- periodic PM comparison after PM is implemented

### SPH

- one-dimensional Sod profiles sampled from the 2D/3D particle domain
- sound-wave phase speed
- Sedov radius versus analytic scaling
- uniform-pressure acceleration near machine zero in a periodic lattice
- momentum and total-energy convergence versus timestep
- neighbor-number sensitivity versus h

### Cosmology

- growth of a single linear mode
- EdS growth `D(a) ∝ a`
- power-spectrum recovery after implementing FFT ICs and PM

## Known interpretation limits

- Periodic direct gravity currently uses the minimum-image convention and is not an Ewald or PM solution.
- The cosmological mode is a didactic comoving integrator with finite-mode ICs and no exact mean-density subtraction.
- Fixed smoothing length SPH is intentionally simpler than production formulations.
- Collisional N-body lacks close-encounter regularization, individual/block timesteps, and dedicated binary treatment.
- Artificial viscosity is not equipped with modern switches.

## v0.1.0 release smoke test

The compiled static site was served over HTTP and exercised in a Chromium browser. The following paths completed without page or console errors:

- 3D Plummer N-body initialization and KDK advancement
- 2D logarithmic Poisson mode
- 3D cosmological WDM preset through increasing scale factor
- 2D and 3D SPH initialization and advancement
- camera projection controls
- configuration URL serialization
- JSON configuration and CSV diagnostics download

The distributable static ZIP was extracted into a clean directory and its root page and module worker were fetched successfully from the included local server.

## Indicative engine timings from the build environment

These are single-engine-step measurements under Node.js 22 on the build host; they exclude browser rendering and should not be treated as hardware-independent guarantees.

| case | indicative time per step |
|---|---:|
| 3D Barnes–Hut, N=512 | about 6 ms |
| 3D Barnes–Hut, N=3,000 | about 63 ms |
| 3D Barnes–Hut, N=6,000 | about 137 ms |
| Direct, N=1,000 | about 10 ms |
| Direct, N=2,500 | about 47 ms |
| 2D SPH, N≈1,600 | about 23 ms |
| 3D SPH, N≈729 | about 32 ms |

Actual browser throughput also includes frame-buffer transfer, diagnostics, Canvas sorting and drawing. The UI therefore uses more conservative recommended particle ranges than these engine-only timings.
