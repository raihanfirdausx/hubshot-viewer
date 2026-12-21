# HubShot viewer

Static React and TypeScript app. It reads the manifest and snapshot chunks from the private `hubshot-data` branch through GitHub's Git Blobs API, downloads only the selected checkpoint/deltas, and executes reconstruction in DuckDB-WASM. It does not fetch private release assets from their CDN. A post-install property settings panel reads HubSpot's saved schema catalog and can commit an updated config with a separate, optional `Contents: write` token. No CRM values, tokens, or caches are sent to HubShot servers or written to browser storage.

## Local development

Install a current Node.js LTS release, then run `npm install` and `npm run dev`. Use `npm run build` for the static production bundle in `dist/`.

## Cloudflare Workers (Static Assets)

Create or connect a **Workers** project through Workers Builds; do not use Cloudflare Pages for this deployment. Set:

- Root directory: `viewer`
- Build command: `npm run build`
- Deploy command: `npm run deploy`
- Worker name: `hubshot-viewer` (must match `name` in `wrangler.toml`)

The deploy script invokes the pinned Wrangler CLI (`4.102.0`) through `npx` at deploy time. Wrangler is intentionally not listed as an application dependency, so the pnpm lockfile remains synchronized with the app's actual build dependencies.

Run both commands from the `viewer` directory. The sole Wrangler configuration is `viewer/wrangler.toml`; it publishes the Vite output in `dist/` and enables single-page-application fallback. The `public/_headers` file is copied into `dist/` by Vite and applies the content security policy and browser security headers on Workers Static Assets.

After publishing the updated collector Action, run the HubShot workflow once to create or refresh the `hubshot-data` branch before connecting the viewer.



## Daily schedule and manual snapshots

The Settings panel stores `schedule.time` (24-hour time in 5-minute increments) and `schedule.timezone` (fixed GMT offset) in `hubshot.config.yml`. GitHub Actions checks the configured local time every five minutes; runs outside the configured minute are skipped. `Take snapshot now` dispatches the collector's `manual` mode after checking for queued or in-progress runs. The dispatch token needs Actions: read and Actions: write on the engine repository and is entered for that request only. A manual run performs a fresh checkpoint and removes same-day snapshot references from the manifest before writing the replacement.
