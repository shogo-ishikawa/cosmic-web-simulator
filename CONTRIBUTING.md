# Contributing to Cosmic Web Simulator

## Numerical changes

1. Create a focused feature branch.
2. Keep numerical kernels independent of DOM code.
3. State whether the implementation is production-like, approximate, or pedagogical.
4. Add an invariant, analytic comparison, serial/parallel agreement test, or convergence test.
5. Update resource accounting when a new array, tree, mesh, or Worker copy changes peak memory.
6. Run `npm run verify` before opening a pull request.

A visually plausible animation is not an acceptable test.

## Architecture rules

- Main-thread code owns UI and rendering only.
- The coordinator Worker owns authoritative numerical state.
- Helper Workers receive explicit immutable inputs and return range outputs.
- N-body and SPH state classes remain independent.
- Incompatible settings must be sanitized or rejected before allocation.
- New diagnostics must be exported to the live panel, history/CSV where appropriate, and tests.

## Moving mesh

Do not add Voronoi or flux logic to the SPH engine. Moving mesh requires a separate engine with:

- robust dynamic Voronoi geometry;
- conservative finite-volume state;
- moving-face Riemann fluxes;
- reconstruction and slope limiting;
- mesh regularization;
- dedicated verification problems.

## Documentation

Update `README.md`, `docs/ARCHITECTURE.md`, `docs/VALIDATION.md`, and `CHANGELOG.md` for user-visible numerical or resource behavior.
