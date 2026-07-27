# Contributing

1. Create a feature branch.
2. Keep numerical kernels independent of DOM code.
3. Add or update a regression test for physics changes.
4. Run `npm run test` and `npm run build`.
5. Document whether a mode is production-like, approximate, or purely pedagogical.

For moving-mesh work, do not add Voronoi or flux logic to the SPH engine. Implement a separate engine conforming to the shared worker-facing interface.
