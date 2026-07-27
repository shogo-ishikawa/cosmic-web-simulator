# Browser validation record — v1.0.1

## Scope

The release was checked at four layers:

1. deterministic numerical tests in Node.js;
2. a static public-site contract validator over a clean `dist/` tree;
3. headless Chromium execution of the actual Web Worker coordinator for all three engines;
4. desktop and mobile-width rendering of the public UI.

## Numerical reference renders retained from v1.0.0

The numerical kernels were not intentionally changed in v1.0.1, so the following v1.0.0 reference renders remain part of the release documentation.

### Cosmological PM

- 16³ particles
- 32³ mesh
- Planck-2018 educational preset
- `z=49 -> 0`
- `RMS(delta): 0.0323388 -> 1.35346`
- final `max(rho/rhobar)=29.0791`

Screenshot: `preview-v1.0-cosmology-actual.png`.

### SPH supernova-remnant model

- 900 SPH particles
- educational compact-remnant prescription
- central marker and velocity vectors
- shock-radius proxy and projected-density rendering

Screenshot: `preview-v1.0-supernova-actual.png`.

### HLLC-ALE contact advection

- 128 cells
- same periodic initial condition
- fixed versus fluid-following moving mesh
- contact-width and conservation diagnostics

Screenshot: `preview-v1.0-ale-contact-actual.png`.

## v1.0.1 Worker acceptance

The compiled application was served from the clean `dist/` directory and exercised through its public controls. The tests used the same coordinator Worker and engine Workers used by the deployed application.

| Engine | Public default | Browser action | Result |
|---|---|---|---|
| 重力多体系計算 | Plummer星団, 512 particles | initialize, then one batch | step `0 -> 2`, finite diagnostics |
| SPH | Sod shock tube | initialize, then one batch | step `0 -> 1`, finite diagnostics |
| Moving mesh | 移流する接触不連続 | initialize, then one batch | step `0 -> 2`, finite diagnostics |

Across this acceptance run:

- console or page errors: **0**
- failed network requests: **0**
- obsolete Guided Lab selector: absent
- automatically selected scenario guide: present
- public version label: `v1.0.1`

Desktop screenshot after a real Plummer initialization and batch: `preview-v1.0.1-ui.png`.

## 2048³ resource-safety acceptance

The cosmology scenario was selected and `n=2048` was entered.

- displayed total particle count: `2048³ = 8,589,934,592`
- public input maximum: `2048`
- resource result: `BLOCKED`
- preflight start button: disabled
- manual RAM override: unavailable
- hard-limit explanation: displayed before allocation

The rejection is based on browser array representation limits in addition to RAM and runtime estimates. No particle or PM array is allocated before this check.

Screenshot: `preview-v1.0.1-cosmology-hard-block.png`.

## Responsive rendering

A `430 x 932` CSS-pixel viewport was used to initialize the default Plummer scenario and render the full responsive page.

- horizontal overflow: `0 px`
- console or page errors: `0`
- failed requests: `0`

Screenshot: `preview-v1.0.1-mobile.png`.

## Deployment acceptance test

After GitHub Pages deployment, check the public origin in at least current Chrome and Safari:

1. initialize and step one gravitational many-body preset;
2. initialize and step one SPH preset;
3. initialize and step one ALE preset;
4. verify JSON, CSV, and PNG downloads;
5. verify a shared URL restores the intended configuration;
6. verify one desktop and one mobile-size viewport;
7. confirm the browser console has no errors.

This final origin-level check remains necessary because hosting headers, browser privacy settings, extensions, and GitHub Pages deployment state are outside the source archive.
