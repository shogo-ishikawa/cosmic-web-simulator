# v1.0.0 public-release checklist

This checklist is both a release record and a template for later versions.

## 1. Scientific scope

- [x] Every public scenario has a stated purpose.
- [x] Every public scenario has a stopping condition.
- [x] Every public scenario has limitations in the guided-lab or scenario explanation.
- [x] Cosmology is identified as educational PM/1LPT, not a precision production run.
- [x] Supernova-remnant hydrodynamics is separated from compact-remnant prescription.
- [x] Dam-break liquid SPH is identified as weakly compressible Tait-EOS SPH.
- [x] Moving mesh is identified as a 1D HLLC-ALE laboratory, not 2D/3D Voronoi AREPO.
- [x] True 2D Poisson and planar 3D Newton gravity are distinguished.

## 2. Numerical verification

- [x] TypeScript application and tests pass strict type checking.
- [x] Deterministic numerical regression suite passes.
- [x] FFT round trip and CIC mass conservation are tested.
- [x] Direct pair symmetry and Barnes–Hut comparison are tested.
- [x] Leapfrog and Euler behavior are compared in a two-body regression.
- [x] Cosmological nonlinear growth regression reaches a structured `z=0` state.
- [x] Arbitrary `n³` particle counts and PM policies are tested.
- [x] All public N-body/SPH/moving-mesh initial conditions are finite.
- [x] Every SPH scenario advances at least one finite step.
- [x] Every N-body, SPH, and moving-mesh scenario passes a short multi-step stability sweep.
- [x] Every guided-lab base and comparison variant initializes and advances at smoke-test resolution.
- [x] Coordinator Worker protocol initializes and advances all three engines.
- [x] Tait liquid EOS behavior is tested.
- [x] HLLC-ALE uniform state, conservation, and contact-advection comparison are tested.
- [x] LOW, HIGH, and BLOCKED resource-risk paths are tested.
- [x] Guided labs have unique IDs, procedures, questions, hints, and answers.
- [x] The deterministic suite contains 38 passing tests.

## 3. Public application contract

- [x] Three enabled engine tabs are present.
- [x] Version shown in UI and package metadata is `1.0.0`.
- [x] Scientific warning is visible in the public page.
- [x] All DOM IDs referenced by `main.ts` exist exactly once.
- [x] Compiled ESM module references resolve.
- [x] Documentation links resolve in source and built static site.
- [x] Configuration JSON, diagnostics CSV, PNG, share URL, and Markdown report controls are present.
- [x] Color bars and categorical legends are supported.
- [x] Quantity availability is engine/scenario aware.
- [x] One fundamental periodic box is rendered; translated copies are not drawn.

## 4. Accessibility and usability

- [x] Major panels and Canvas have accessible labels.
- [x] Status messages use an `aria-live` region.
- [x] Controls have visible text labels.
- [x] Continuous and categorical color semantics are separated.
- [x] Risk is shown as text as well as color.
- [x] Beginner use is possible without opening Advanced settings.
- [x] Reduced viewport layout is covered by responsive CSS.
- [x] Keyboard-focusable native controls are used for primary actions.
- [x] External documentation links opened in a new tab use `rel="noopener"`.

## 5. Educational materials

- [x] Student guide.
- [x] Instructor guide.
- [x] Numerical-method guide.
- [x] Physical-quantity guide.
- [x] Scientific-scope guide.
- [x] Architecture guide.
- [x] References.
- [x] Guided-lab worksheets generated from source data.
- [x] Instructor answer key generated from the same source data.
- [x] Lecture design and assessment examples.

## 6. Packaging

- [x] `npm run verify` executed on the final release candidate and repeated after checklist finalization.
- [x] Clean Git working tree before tag.
- [x] Annotated tag `v1.0.0` created in the final release procedure.
- [x] Source ZIP created from the tagged tree.
- [x] Static-site ZIP created from verified `dist/`.
- [x] Git bundle includes `main` and tags `v0.1.0` through `v1.0.0`.
- [x] SHA-256 checksum file created and rechecked.
- [x] Release manifest records commit, tag, verification results, artifacts, and known limitations.
- [x] Release notes created.
- [x] ZIP integrity, bundle integrity, and HTTP smoke test pass.

## Final release record

- strict application/test type check: PASS
- deterministic numerical/educational tests: 38 / 38 PASS
- clean production build and generated worksheets: PASS
- static DOM/link/ESM/version contract: PASS
- runtime dependency audit: 0 known vulnerabilities (`npm audit --omit=dev`)
- source ZIP integrity: PASS
- static ZIP integrity: PASS
- complete Git bundle verification: PASS
- extracted static-site HTTP smoke: PASS
- scientific limitations and post-deployment acceptance steps: documented

Artifact hashes and the exact final commit are stored in the external release manifest distributed with the archives.
