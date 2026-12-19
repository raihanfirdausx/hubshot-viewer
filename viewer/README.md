# HubShot viewer

Static React and TypeScript app. It reads the manifest and snapshot chunks from the private `hubshot-data` branch through GitHub's Git Blobs API, downloads only the selected checkpoint/deltas, and executes reconstruction in DuckDB-WASM. It does not fetch private release assets from their CDN. A post-install property settings panel reads HubSpot's saved schema catalog and can commit an updated config with a separate, optional `Contents: write` token. No CRM values, tokens, or caches are sent to HubShot servers or written to browser storage.

## Local development

Install a current Node.js LTS release, then run `npm install` and `npm run dev`. Use `npm run build` for the static production bundle in `dist/`.

## Cloudflare Pages

Create a Pages project from this repository with root directory `viewer`, build command `npm run build`, and output directory `dist`. `public/_headers` applies the content security policy and browser security headers. After publishing the updated collector Action, run the HubShot workflow once to create or refresh the `hubshot-data` branch before connecting the viewer.



## Daily schedule and manual snapshots

The Settings panel stores `schedule.time` (24-hour time in 5-minute increments) and `schedule.timezone` (fixed GMT offset) in `hubshot.config.yml`. GitHub Actions checks the configured local time every five minutes; runs outside the configured minute are skipped. `Take snapshot now` dispatches the collector's `manual` mode after checking for queued or in-progress runs. The dispatch token needs Actions: read and Actions: write on the engine repository and is entered for that request only. A manual run performs a fresh checkpoint and removes same-day snapshot references from the manifest before writing the replacement.
