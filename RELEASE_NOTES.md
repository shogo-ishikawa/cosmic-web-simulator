# Cosmic Web Simulator v1.0.0

Cosmic Web Simulator v1.0.0 is the first stable university-teaching release. It combines browser-local numerical computation, scientific visualization, guided experiments, exercises, instructor answers, resource preflight, and explicit model limitations.

## Main capabilities

### N-body and Particle–Mesh

- nine public scenarios, from Kepler orbits to cosmological structure formation;
- Direct, Barnes–Hut, and periodic CIC + FFT Particle–Mesh gravity;
- leapfrog KDK and Forward Euler comparison;
- arbitrary cosmological `n³` particle loads for `8 <= n <= 96`;
- one fundamental periodic box with particle wrapping;
- corrected cosmological mass normalization and nonlinear growth;
- corrected close-passage galaxy encounter;
- inelastic-merger planetesimal ring.

### SPH

- twelve gas or weakly-compressible-liquid scenarios;
- ideal-gas and Tait EOS;
- shock, shear and buoyancy instabilities, cloud crushing, self-gravitating clouds, disks, supernova-remnant expansion, and dam break;
- density projection, velocity vectors, radial flow, pressure, temperature proxy, Mach number, and divergence;
- scenario metrics including `R50`, `t/t_ff`, inward-flow fraction, orbit progress, shock radius, and mixing proxies.

### Moving mesh

- enabled one-dimensional finite-volume HLLC-ALE engine;
- fixed and moving face velocities;
- Sod, advected contact, and blast presets;
- cell geometry, contact width, mesh distortion, and conservation diagnostics.

This is an educational 1D ALE laboratory, not a multidimensional dynamic-Voronoi implementation.

### Teaching materials

- 16 guided laboratories embedded in the application;
- student worksheets generated from the same typed lesson catalogue;
- instructor answer key;
- student guide, instructor guide, method guide, physical-quantity guide, scientific-scope guide, lecture ideas, architecture, validation, references, and release checklist;
- export of configuration JSON, diagnostics CSV, image PNG, share URL, and experiment Markdown.

### Resource preflight

- memory allocation estimate and breakdown;
- requested/effective Worker count;
- Memory, CPU, Runtime, and Overall risk;
- LOW, MODERATE, HIGH, and BLOCKED paths;
- predicted step time and total runtime, plus measured batch time after execution.

## Verification

The release passes:

- strict TypeScript checks for application and tests;
- 38 deterministic numerical and educational-contract tests;
- clean production build;
- static DOM/link/module/version contract validation;
- ZIP and Git-bundle integrity checks;
- HTTP static-site smoke test;
- headless Chromium rendering of cosmology PM, SPH supernova-remnant, HLLC-ALE contact advection, and the full UI.

## Scientific limitations

This release is suitable for university education, qualitative algorithm comparison, and controlled numerical experiments. It is not a research production code. In particular:

- cosmology uses educational 1LPT and an approximate transfer shape, without CLASS/CAMB or TreePM;
- SPH omits full modern formulations, radiative transfer, chemistry, MHD, sink particles, and individual timesteps;
- the compact-remnant explorer is a pedagogical prescription, not a core-collapse simulation;
- liquid SPH is a weakly-compressible teaching analogue, not an engineering solver;
- moving mesh is one-dimensional and first-order.

Read `docs/SCIENTIFIC_SCOPE.md` before interpreting results.
