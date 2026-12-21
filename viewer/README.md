# HubShot viewer

Static React and TypeScript app. It reads the manifest and snapshot chunks from the private `hubshot-data` branch through GitHub's Git Blobs API, downloads only the selected checkpoint/deltas, and executes reconstruction in DuckDB-WASM. It does not fetch private release assets from their CDN. A post-install property settings panel reads HubSpot's saved schema catalog and can commit an updated config with a separate, optional `Contents: write` token. No CRM values, tokens, or caches are sent to HubShot servers or written to browser storage.

## Local development

Install Node.js 22 and pnpm 9.10.0, then run `pnpm install --frozen-lockfile` and `pnpm run dev`. Use `pnpm run build` for the static production bundle in `dist/`.

## GitHub Pages

GitHub Pages publishes the Viewer through the repository workflow at `.github/workflows/deploy-pages.yml`. The workflow installs the pinned pnpm version, runs `pnpm install --frozen-lockfile`, builds the Vite app, and deploys `viewer/dist`.

Enable it once in the repository: **Settings → Pages → Build and deployment → Source → GitHub Actions**. The current repository URL is `https://raihanfirdausx.github.io/hubshot-viewer/`.

Vite derives the project-site base path from `GITHUB_REPOSITORY`, so forks and renamed repositories use their own Pages path. The setup guide link is relative and works under that base path.

GitHub Pages serves a public website. The Viewer source is public, but CRM data remains in each customer's private engine repository and is fetched directly by the browser using the customer's fine-grained GitHub token. Never put CRM exports, manifests, tokens, or private snapshot assets in this repository.

GitHub Pages does not support custom response headers. A Content Security Policy is therefore supplied through a meta tag in `index.html`; header-only protections such as `X-Frame-Options` and `frame-ancestors` cannot be configured here.


## Daily schedule and manual snapshots

The Settings panel stores `schedule.time` (24-hour time in 5-minute increments) and `schedule.timezone` (fixed GMT offset) in `hubshot.config.yml`. GitHub Actions checks the configured local time every five minutes; runs outside the configured minute are skipped. `Take snapshot now` dispatches the collector's `manual` mode after checking for queued or in-progress runs. The dispatch token needs Actions: read and Actions: write on the engine repository and is entered for that request only. A manual run performs a fresh checkpoint and removes same-day snapshot references from the manifest before writing the replacement.
