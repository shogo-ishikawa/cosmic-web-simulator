# Security policy

## Supported version

Security and correctness fixes are applied to the latest stable release and the current `main` branch. At the v1.0.1 release, the supported stable line is `1.x`.

## Data and privacy model

Cosmic Web Simulator is a static browser application. It has no analytics, account system, database, application server, or telemetry endpoint in the distributed source. Simulations execute on the visitor's device.

Configuration JSON, diagnostic CSV, and PNG exports are initiated locally by the user. Share URLs place configuration in the URL fragment. URL fragments are normally not sent to the hosting server, but users should not place confidential information in future free-form fields.

The application does not require `SharedArrayBuffer` or cross-origin isolation. It uses ordinary Web Workers and transferable/copyable typed arrays for broad static-host compatibility.

## Resource safety

The preflight estimator can block configurations predicted to exceed a safety threshold and permanently rejects configurations that exceed browser TypedArray representation limits. This is a safeguard, not an operating-system quota. A browser, extension, corrupted import file, or modified build can still allocate unexpectedly. Do not use the application to process untrusted large files.

Imported JSON is sanitized to documented ranges before allocation. Reports of sanitizer bypass, unbounded allocation, Worker denial of service, cross-site scripting, unsafe URL parsing, or unintended network access are security-relevant.

## Reporting

Report a vulnerability privately to the repository maintainer rather than opening a public issue. Include:

- affected version or commit;
- browser and operating system;
- reproduction steps;
- expected and observed behavior;
- impact assessment;
- whether the issue affects the official GitHub Pages build or a modified deployment.

Do not include exploit payloads, access tokens, personal data, or sensitive system information in a public issue.
