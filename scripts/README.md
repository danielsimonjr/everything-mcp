# scripts/

Build and CI helpers. Each script is invoked through `package.json` or a
workflow; none runs on its own.

| Script | Invoked as | What it does |
|---|---|---|
| `check-bundle-content.ts` | `bun run check:bundle-content` | Builds into a temporary folder and byte-compares the result with `plugin/bundle/index.js`. Fails on the first differing byte. Run it with the bun version CI pins (`1.4.2`): builds from other bun versions differ and the check fails. |
| `check-npm-registry.mjs` | called by `.github/workflows/publish.yml` | Looks the version up on npm. Exit 0: on npm. Exit 2: absent. Exit 1: lookup failed. |
| `check-npm-registry.test.ts` | `bun test` | Pins the three exit codes, the wait, and the command line of the registry check. |
| `check-sbom-version.mjs` | `bun run check:sbom` | Fails when the `version`, `bom-ref` or `purl` of the root component in `sbom.json` differs from `package.json`. Runs in `CI` and `Publish`. |
| `check-sbom-version.test.ts` | `bun test` | Pins the sbom check against the committed files. |
| `publish-version-guard.mjs` | called by `.github/workflows/publish.yml` | Refuses a `v*` tag that is not exactly the `package.json` version. |
| `stdio-smoke.ts` | `bun run smoke` (source) or `bun run scripts/stdio-smoke.ts node plugin/bundle/index.js` (bundle) | Live stdio smoke test: `initialize` + `tools/list`, expects 2 tools. |

Regenerate the sbom with `bun run sbom` after a version bump, then commit
`sbom.json` with the bump.
