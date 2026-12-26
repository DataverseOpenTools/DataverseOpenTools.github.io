# <img src="assets/logo.svg" alt="" width="28" height="28" align="absmiddle" /> Dataverse Open Tools - Public Website & Documentation (`DataverseOpenTools.github.io`)

Public landing page (`/`), interactive tool catalog & custom bundle builder (`/tools/`), setup guide (`/setup/`), and SEO documentation site for **Dataverse Open Tools**, hosted at **https://dataverseopentools.github.io/**.

The core workbench (`dvot_host.html`), self-contained tools (`tools/`), and optional pro-code local dev servers (`dev-server/`) live in the companion repository: **https://github.com/DataverseOpenTools/dvot** (deployed to `https://dataverseopentools.github.io/dvot/`).

## How Integration Works
- Both repos share the `https://dataverseopentools.github.io` origin on GitHub Pages.
- `/` and `/tools/` dynamically hydrate tool metadata and host byte size from `/dvot/tools/manifest.json` and `/dvot/tools/site-meta.json`.
- For local preview before pushing, run any static file server (for example `python3 -m http.server 8080`); requests automatically point to `https://dataverseopentools.github.io/dvot` (or pass `?core=http://127.0.0.1:8787` to test against a local `dvot` dev-server).

## Generating Tools Catalog, Setup & User Guides
- Structured guide content for all tools lives in `data/tool-guides.json`.
- Regenerate `/tools/index.html`, `/setup/index.html`, `/tools/<id>/index.html`, `/categories/<slug>/index.html`, `/guides/index.html`, `/updates/index.html`, `llms.txt`, `sitemap.xml`, and sync `index.html` anytime with:
  ```bash
  node scripts/build-docs.mjs
  ```
