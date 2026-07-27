# Validation strategy

The project is educational, but numerical credibility still requires invariants, analytic limits, and serial/parallel agreement. A visually plausible animation is never used as a validation criterion.

## Automated regression suite

`npm test` runs 19 deterministic tests.

### Cosmology and kernels

1. Planck 2018 representative preset values.
2. WDM transfer approaches unity at low `k` and suppresses high `k`.
3. Numerical normalization of the 2D and 3D cubic-spline kernels.

### Direct and tree gravity

4. Equal-and-opposite momentum symmetry for a Newtonian pair.
5. `1/r` force scaling for the true 2D logarithmic Green function.
6. Barnes–Hut acceleration comparison with Direct summation for a seeded random cloud.
7. Disjoint Direct pair-range reduction agrees with the serial result.
8. Barnes–Hut target ranges assemble exactly to the full-tree implementation.

### Particle–Mesh

9. Radix-2 complex FFT forward/inverse round trip.
10. CIC deposition conserves mass in 2D and 3D periodic meshes.
11. A uniform periodic lattice produces negligible force and density contrast.
12. A perturbed lattice produces finite density/force, conserved mesh mass, and negligible net force.
13. Cosmology defaults to a compatible periodic PM model and mesh sizes are sanitized.
14. A full cosmological PM engine step advances scale factor with finite diagnostics and conserved mass.

### SPH and resource execution

15. SPH density and hydrodynamic target ranges agree with serial kernels.
16. Resource estimates increase with particles and Worker copies, calculate RAM percentage, and block unsafe budgets.
17. Collisional mode selects Direct gravity and the global timestep can shrink.
18. A softened two-body orbit checks leapfrog energy, mass, center-of-mass, and momentum stability.
19. 2D and 3D SPH initialization checks positive finite density, finite energy, mass conservation, and viable neighbor count.

## Browser integration test

The built static site was served over HTTP and exercised in headless Chromium with a 1720×1120 viewport. No page errors or console errors occurred.

Verified paths:

- 3D periodic cosmology, 512 particles, `32³` CIC + FFT PM;
- PM density coloring and RMS density-contrast diagnostics;
- preflight memory breakdown and safe-case override hiding;
- one PM step with `1 compute / 1 total` Worker reporting;
- 3D Plummer Barnes–Hut with two compute Workers and three total Web Workers;
- 2D SPH with two compute Workers and three total Web Workers;
- finite density, zero displayed mass drift, and measured main-heap fallback;
- JSON/CSV/PNG controls and all projection controls present.

The test environment exposed five logical processors and an approximate 4 GiB RAM value. Those values are browser/environment-specific and are not performance recommendations.

## Interpretation of diagnostics

### N-body energy

Pair potential energy is evaluated only for non-PM runs with no more than 2,500 particles. A consistent periodic mesh-energy diagnostic has not yet been implemented, so PM potential and total energy are shown as unavailable rather than mixing incompatible definitions.

Cosmological total energy is not treated as a conserved diagnostic because the expanding-coordinate Hamiltonian differs from the isolated Newtonian form.

### Center of mass

Center-of-mass drift is reported for open boundaries. A naive arithmetic drift across a periodic wrap is not meaningful and is therefore omitted.

### Memory

The preflight reports an allocation estimate. The optional current-memory button uses the broadest browser API available, but the fallback may represent only the main JavaScript heap rather than the page plus Workers. The UI labels the scope.

## Remaining high-priority validation

### Cosmological PM

- single sinusoidal mode growth in Einstein–de Sitter;
- convergence with `Δa` and PM mesh size;
- force comparison against an independently implemented periodic Green function;
- CIC-window and finite-difference transfer-function characterization;
- Gaussian-random-field power-spectrum recovery after FFT ICs are added.

### N-body

- eccentric Kepler orbit phase and apsidal error versus timestep;
- Barnes–Hut force-error distributions versus opening angle;
- Plummer profile and virial-equilibrium evolution;
- runtime scaling and parallel crossover measurements on several browsers.

### SPH

- Sod density, pressure, and velocity profiles against a Riemann solution;
- linear sound-wave speed and convergence;
- Sedov shock-radius scaling;
- periodic uniform-pressure acceleration near machine zero;
- momentum and energy convergence versus timestep and smoothing length;
- Kelvin–Helmholtz sensitivity to particle arrangement and artificial conductivity.

## Scientific scope

The current code is suitable for algorithm education, qualitative comparison, and controlled numerical exercises. It should not be used to publish halo statistics, nonlinear power spectra, fragmentation scales, stellar-collision rates, or shock-structure measurements without adding the missing physics and performing problem-specific convergence studies.
