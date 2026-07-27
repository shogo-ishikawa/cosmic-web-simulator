# Contributing to Cosmic Web Simulator

Cosmic Web Simulator is an educational scientific application. A contribution is complete only when the numerical method, visible quantity, resource cost, scenario explanation, and validation agree.

## Numerical changes

1. Create a focused feature branch.
2. Keep numerical kernels independent of DOM code.
3. State whether the implementation is production-like, approximate, or pedagogical.
4. Add an invariant, analytic comparison, serial/parallel agreement test, or convergence test.
5. Update resource accounting when a new array, tree, mesh, or Worker copy changes peak memory.
6. Add units and quantity semantics to the render frame.
7. Add or update the scenario guide when the feature is student-facing.
8. Update scientific limitations.
9. Run `npm run verify` before opening a pull request.

A visually plausible animation is not an acceptable test.

## Architecture rules

- Main-thread code owns UI, Canvas rendering, export, and scenario-guide interaction.
- The coordinator Worker owns authoritative numerical state.
- Helper Workers receive explicit immutable inputs and return range outputs.
- N-body, SPH, and ALE state remain independent behind a common lifecycle.
- Incompatible settings must be sanitized or rejected before allocation.
- Unavailable physical quantities must be disabled rather than fabricated.
- New diagnostics must reach the live panel, CSV/history where appropriate, documentation, and tests.
- New allocations and complexity must be represented by the resource preflight.

## N-body and cosmology

- Preserve the distinction between planar 3D Newton gravity and true 2D Poisson gravity.
- Cosmological changes must test periodic mass conservation and a uniform-field limit.
- Initial-condition changes must record transfer/growth approximations and normalization.
- A new cosmological observable must document finite-box, assignment-window, and resolution effects.

## SPH

- Distinguish 2D surface density from 3D volume density.
- State which equation of state, viscosity, smoothing adaptation, cooling, and boundary model are used.
- New self-gravitating collapse features must include a Jeans/resolution warning.
- New liquid examples must not reuse ideal-gas semantics without an explicit model.

## Moving mesh

The current engine is a one-dimensional HLLC-ALE finite-volume laboratory. Extensions must keep it separate from SPH.

A multidimensional moving-mesh contribution requires, at minimum:

- robust tessellation geometry;
- conservative finite-volume state;
- moving-face Riemann fluxes;
- reconstruction and slope limiting;
- mesh regularization;
- mesh-quality diagnostics;
- dedicated smooth-flow, contact, shock, and conservation verification.

Do not label a moving point cloud or animated Voronoi diagram as a hydrodynamic moving-mesh solver without conservative face fluxes.

## Scenario guides

Every public simulation needs one entry in `src/education/scenarioGuides.ts` containing:

- a concise physical summary;
- prerequisite foundations;
- numerical-method explanation matching the implementation;
- observable diagnostics;
- interpretation guidance;
- at least two explicit limitations;
- useful key terms.

`docs/SCENARIO_GUIDE.md` is generated from this typed catalogue. Edit the TypeScript source, not the generated Markdown. Fixed questions and instructor answers are deliberately not part of the application; instructors should formulate assignments appropriate to their course.

## Documentation

Update the relevant files among:

- `README.md`
- `docs/STUDENT_GUIDE.md`
- `docs/INSTRUCTOR_GUIDE.md`
- `docs/NUMERICAL_METHODS.md`
- `docs/PHYSICAL_QUANTITIES.md`
- `docs/SCIENTIFIC_SCOPE.md`
- `docs/ARCHITECTURE.md`
- `docs/VALIDATION.md`
- `docs/REFERENCES.md`
- `CHANGELOG.md`

## Pull-request evidence

Include:

- test output;
- before/after diagnostic or convergence result;
- resource-estimate change;
- screenshot only as supporting—not primary—evidence;
- known limitations and deferred work.
