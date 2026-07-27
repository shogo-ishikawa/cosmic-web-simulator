# v1.0.1 public-release checklist

This checklist records the v1.0.1 release candidate and can be adapted for later versions.

## 1. Scientific scope

- [x] Every public scenario has a stated purpose and stopping condition.
- [x] Every public scenario has foundations, numerical-method notes, observation guidance, interpretation, and limitations.
- [x] Cosmology is identified as educational PM/1LPT, not a precision production run.
- [x] Supernova-remnant hydrodynamics is separated from compact-remnant prescription.
- [x] Dam-break liquid SPH is identified as weakly compressible Tait-EOS SPH.
- [x] Moving mesh is identified as a 1D HLLC-ALE laboratory, not 2D/3D Voronoi AREPO.
- [x] True 2D Poisson and planar 3D Newton gravity are distinguished.

## 2. Numerical and resource verification

- [x] TypeScript application and tests pass strict type checking.
- [x] Deterministic numerical regression suite passes 38 / 38 tests.
- [x] FFT round trip and CIC mass conservation are tested.
- [x] Direct pair symmetry and Barnes–Hut comparison are tested.
- [x] Leapfrog and Euler behavior are compared in a two-body regression.
- [x] Cosmological nonlinear growth regression reaches a structured `z=0` state.
- [x] Arbitrary integer `n³` through `2048³` and all PM auto policies are sanitized correctly.
- [x] Browser-representation limits hard-block impossible particle or PM arrays before allocation.
- [x] All public N-body, SPH, and moving-mesh scenarios pass finite initialization and short stability checks.
- [x] Coordinator Worker protocol initializes and advances all three engines.
- [x] Tait liquid EOS and HLLC-ALE conservation behavior are tested.
- [x] LOW, MODERATE/HIGH, BLOCKED, and non-overridable hard-limit resource paths are represented.

## 3. Public application contract

- [x] Three enabled engine tabs are present.
- [x] Version shown in UI, package metadata, package lock, and citation is `1.0.1`.
- [x] Public Japanese terminology uses 「重力多体系計算」 or 「N-bodyシミュレーション」 according to context.
- [x] The cosmology scenario is titled 「宇宙論的重力多体系計算」.
- [x] Obsolete Guided Lab controls, question bank, hints, and answer key are absent.
- [x] A scenario guide is automatically shown for all 24 public simulations.
- [x] Scientific warning is visible in the public page.
- [x] All DOM IDs referenced by `main.ts` exist exactly once.
- [x] Compiled ESM module references and documentation links resolve.
- [x] Configuration JSON, diagnostics CSV, PNG, and share URL controls are present.
- [x] Color bars and categorical legends are scenario-aware.
- [x] One fundamental periodic box is rendered; translated copies are not drawn.

## 4. Accessibility and usability

- [x] Major panels and Canvas have accessible labels.
- [x] Status messages use an `aria-live` region.
- [x] Continuous and categorical color semantics are separated.
- [x] Risk is shown as text as well as color.
- [x] Hard browser limits cannot be bypassed by the RAM-risk override.
- [x] Beginner use is possible without opening Advanced settings.
- [x] Reduced viewport layout is covered by responsive CSS and a 430 px Chromium acceptance render with 0 px horizontal overflow.
- [x] Native controls remain keyboard-focusable.

## 5. Educational documentation

- [x] Scenario guide generated from `src/education/scenarioGuides.ts`.
- [x] Student guide.
- [x] Instructor guide.
- [x] Numerical-method guide.
- [x] Physical-quantity guide.
- [x] Scientific-scope guide.
- [x] Architecture and validation guides.
- [x] References and lecture-design examples.
- [x] No stale links to removed worksheets or answer keys.

## 6. Packaging

- [x] `npm run verify` executed on the final release candidate.
- [x] Runtime dependency audit reports 0 vulnerabilities; full dev audit endpoint availability is recorded separately.
- [x] Clean Git working tree before tag.
- [x] Annotated tag `v1.0.1` created in the final release procedure.
- [x] Source, static-site, and educator-material ZIPs created from the verified tree.
- [x] Git bundle includes `main` and tags `v0.1.0` through `v1.0.1`.
- [x] SHA-256 checksums and release manifest created and rechecked.
- [x] ZIP integrity, bundle integrity, and static HTTP smoke test pass.
- [x] GitHub Pages production-origin acceptance remains a post-push check.

## Final release record

- strict application/test type check: PASS
- deterministic tests: 38 / 38 PASS
- clean production build and 24-scenario guide generation: PASS
- static DOM/link/ESM/version/scenario-guide contract: PASS
- obsolete Guided Lab UI absence: PASS
- source/static/educator ZIP integrity: PASS
- complete Git bundle verification: PASS
- extracted static-site HTTP smoke: PASS
- Chromium Worker acceptance for N-body / SPH / ALE: PASS
- 2048³ non-overridable preflight block: PASS
- desktop and 430 px Chromium rendering: PASS
- console/page errors and failed requests: 0 / 0

Artifact hashes and the exact final commit are stored in the release manifest distributed with the archives.
