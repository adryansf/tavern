# Tavern site

Static site (TanStack Start, prerendered) for tavern.adryanfreitas.dev.

This project lives outside the root pnpm workspace (`!apps/site`) and has its own
`pnpm-lock.yaml`, so site dependency changes never touch the root lockfile.

- `SITE_OUT` = `apps/site/dist/client` (publish this folder; contains `index.html`, `en/index.html`, `404.html`, `CNAME`)
- Scripts: `pnpm --dir apps/site dev | build | typecheck | test`
