# PlanFlow
**Structural plan intelligence**

A browser-based drafting and verification workspace for CAD-generated architectural
and structural PDFs. Part of the Flow family of steel detailing tools.

## Run locally

No build step or package installation is required. In this folder:

```sh
python3 -m http.server 8080
```

Open http://localhost:8080 in a browser. Do not double-click the HTML file.
The two pages can also be served by a static web host.

- `index.html` — plan reading, draft steel quantities, drawing navigation, verification,
  Bluebeam XML imports, CSV exports and annotated PDF output.
- `combine.html` — Advance Steel shop drawing combination and parts table extraction.

PDF processing is performed in the browser. The existing interface can retain a local
copy and edits in browser storage. Do not commit client drawings or markup exports.

## Review policy

The extracted quantities and lengths are drafts, not verified fabrication quantities.
A section callout does not establish column height, exact member count, or cut length.
Detail-only sizes start with zero quantity until a reviewer supplies a count.
Check sheet scale, existing/new steel, repeated plans, conflicts, unresolved references,
actual member extents, and weight data against the design documents before relying on outputs.

## Tests

Node.js 18+:

```sh
node --test tests/regression.cjs
```

Tests generate a small synthetic PDF; they do not contain real customer drawings.
Full production drawing validation and interactive browser testing are still required.

## Repository notes

Suggested repository: `meistro57/PlanFlow`. The original archive is unchanged.
Choose a project license before publishing; third-party PDF.js and pdf-lib bundles
retain their existing notices (see original README.txt).
