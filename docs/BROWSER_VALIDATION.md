# Browser validation record — v1.0.0

## Scope

The release was checked at three layers:

1. deterministic numerical tests in Node.js;
2. a static public-site contract validator over the clean `dist/` tree;
3. headless Chromium rendering of compiled numerical modules and the public UI.

## Actual numerical browser renders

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

## UI rendering

The full three-column application, guided-lab area, resource preflight, diagnostics, legends, controls, and responsive CSS were rendered in headless Chromium. Screenshot: `preview-v1.0-ui.png`.

## Deployment acceptance test

After GitHub Pages deployment, check the public URL in at least current Chrome and Safari:

1. initialize and step one N-body preset;
2. initialize and step one SPH preset;
3. initialize and step one ALE preset;
4. verify JSON, CSV, PNG, and Markdown-report downloads;
5. verify a shared URL restores the intended configuration;
6. verify one mobile-size viewport;
7. confirm the browser console has no errors.

This final acceptance step is intentionally performed on the deployed origin because hosting headers, browser privacy settings, and extensions are outside the source archive.
