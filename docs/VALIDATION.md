# Validation strategy

The project is educational, but numerical credibility still requires invariants, analytic limits, deterministic regression cases, and serial/parallel agreement. A visually plausible animation is never used as a validation criterion.

## Automated regression suite

`npm test` runs **22 deterministic tests**.

### Cosmology and kernels

1. Planck 2018 representative preset values.
2. WDM transfer approaches unity at low `k` and suppresses high `k`.
3. Numerical normalization of the 2D and 3D cubic-spline SPH kernels.

### Direct and tree gravity

4. Equal-and-opposite momentum symmetry for a Newtonian pair.
5. `1/r` force scaling for the true 2D logarithmic Green function.
6. Barnes–Hut acceleration comparison with Direct summation for a seeded random cloud.
7. Disjoint Direct pair-range reduction agrees with the serial result.
8. Barnes–Hut target ranges assemble exactly to the full-tree implementation.

### Particle–Mesh and cosmological initial conditions

9. Radix-2 complex FFT forward/inverse round trip.
10. CIC deposition conserves mass in 2D and 3D periodic meshes.
11. A uniform periodic lattice produces negligible force and density contrast.
12. A perturbed lattice produces finite density/force, conserved mesh mass, and negligible net force.
13. Cosmology enforces a three-dimensional `n³` particle lattice and compatible power-of-two PM mesh.
14. Scenario component labels are contiguous and physically interpretable rather than index-derived pseudo-species.
15. Cosmological particle mass reproduces the selected mean matter density, with one CDM or WDM macro-particle component.
16. A seeded cosmological PM regression run grows from a linear field to nonlinear density contrast by `z=0` while conserving total mass.
17. The default galaxy-encounter construction reaches a close overlapping passage before its stopping time.

### SPH and resource execution

18. SPH density and hydrodynamic target ranges agree with serial kernels.
19. Resource estimates increase with particles and Worker copies, calculate RAM percentage, and block unsafe budgets.
20. Collisional mode selects Direct gravity and the global timestep can shrink.
21. A softened two-body orbit checks leapfrog energy, mass, center-of-mass, and momentum stability.
22. 2D and 3D SPH initialization checks positive finite density, finite energy, mass conservation, and viable neighbor count.

## Browser integration tests

The built static site was served over HTTP and exercised in headless Chromium. The corrected cosmology path was tested with the default Planck-2018 configuration:

```text
particles: 32³ = 32,768
PM mesh:   32³
box:       50 Mpc/h
z initial: 49
z final:   0
seed:      42
```

Representative regression diagnostics were:

```text
z = 49: RMS(delta) ≈ 0.052, max(rho/rhobar) ≈ 1.22
z = 0:  RMS(delta) ≈ 3.37,  max(rho/rhobar) ≈ 175
```

These values demonstrate that the default no longer remains nearly uniform. They are implementation regression values, not converged scientific predictions: they depend on the finite box, discrete mode set, mesh, transfer approximation, and seed.

Verified browser paths include:

- `n³` particle-count selection and automatic `Nmesh=n` explanation;
- resource preflight for the `32³` particle/mesh configuration;
- initial and final cosmological density-color views with a labeled `rho/rhobar` color bar;
- one fundamental periodic box with wrap across its faces and no translated-box rendering;
- categorical component legends for a galaxy encounter;
- live galaxy nucleus separation/minimum separation and encounter phase;
- scenario stopping-condition display;
- JSON/CSV/PNG controls and projection controls;
- no page, console, or request errors in the integration run.

## Interpretation of diagnostics

### Cosmological density

The PM solver deposits particle mass to the mesh with CIC, computes configuration-space density, and interpolates that density back to particle positions. The displayed scalar is `rho/rhobar`, not a six-dimensional phase-space density estimate. `RMS(delta)` is the mesh root-mean-square of `delta = rho/rhobar - 1`.

### N-body energy

Pair potential energy is evaluated only for non-PM runs with no more than 2,500 particles. A consistent periodic mesh-energy diagnostic has not yet been implemented, so PM potential and total energy are shown as unavailable rather than mixing incompatible definitions.

Cosmological total energy is not treated as an isolated Newtonian conserved diagnostic because the expanding-coordinate equations use a different time-dependent Hamiltonian.

### Galaxy encounter

The test verifies a close first passage by tracking the positions of the two central-nucleus particles. This is not a test of a converged galaxy model: the disks are compact educational macro-particle systems without live dark-matter halos, bulges, gas, cooling, star formation, or dynamical-friction calibration.

### Center of mass

Center-of-mass drift is reported for open boundaries. A naive arithmetic drift across a periodic wrap is not meaningful and is omitted.

### Memory

The preflight reports an allocation estimate. The optional current-memory button uses the broadest browser API available, but the fallback may represent only the main JavaScript heap rather than the page plus Workers. The UI labels the scope.

## Remaining high-priority validation

### Cosmological PM

- single sinusoidal-mode growth in Einstein–de Sitter and Lambda-CDM backgrounds;
- convergence with scale-factor step and PM mesh size;
- recovered initial and evolved power spectra;
- force comparison against an independent periodic Green-function implementation;
- CIC-window and discrete-gradient transfer characterization;
- imported CLASS/CAMB transfer tables and baryonic acoustic features;
- 1LPT versus 2LPT transients;
- convergence of nonlinear statistics with `n`, `Nmesh`, box size, and seed.

### Galaxy encounter and isolated N-body

- eccentric Kepler phase and apsidal error versus timestep;
- Barnes–Hut force-error distributions versus opening angle;
- Plummer profile and virial-equilibrium evolution;
- galaxy-orbit energy and angular-momentum convergence;
- disk stability against particle number, softening, and missing halo components;
- runtime scaling and parallel crossover measurements on several browsers.

### SPH

- Sod density, pressure, and velocity profiles against a Riemann solution;
- linear sound-wave speed and convergence;
- Sedov shock-radius scaling;
- periodic uniform-pressure acceleration near machine zero;
- momentum and energy convergence versus timestep and smoothing length;
- Kelvin–Helmholtz sensitivity to particle arrangement and artificial conductivity.

## Scientific scope

The current code is suitable for algorithm education, qualitative comparison, and controlled numerical exercises. It should not be used to publish halo statistics, nonlinear power spectra, fragmentation scales, stellar-collision rates, merger timescales, or shock-structure measurements without adding the missing physics and performing problem-specific convergence studies.
