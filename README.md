# HubShot

## Client self-hosted setup

Use the [First-time setup guide](https://raihanfirdausx.github.io/hubshot-viewer/setup.html) to create a client-owned engine repository, publish the initial snapshot, deploy the Viewer to GitHub Pages, and connect it securely. The guide documents the current manual provisioning steps and product boundaries; it does not claim one-click provisioning.

Private-by-design CRM history viewer for HubSpot snapshots stored in a private GitHub repository.

## Deploy the viewer

The Viewer is built and published to **GitHub Pages** by [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml).

For this repository, the project site URL is:

`https://raihanfirdausx.github.io/hubshot-viewer/`

To enable deployment once, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**. Every push to `main` that changes `viewer/**` will build and deploy the Viewer.

The Vite build automatically derives the project-site base path from the GitHub repository name. The setup guide is available at `setup.html` under the Pages site path.

GitHub Pages sites are public. Keep all CRM data, manifests, tokens, and snapshot assets in the private engine/data repository; never publish them in this Viewer repository.

The viewer reads the manifest and Parquet data from each customer's private repository's `hubshot-data` branch through GitHub's Git Blobs API. Publish the updated collector Action and run it once before connecting a repository.

See [viewer/README.md](viewer/README.md) for local development and deployment notes.
