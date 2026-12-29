# TODO.md — everything-mcp

Open work and recently-done, for continuity. Pairs with `AGENTS.md` / `MEMORY.md`.
**Last updated:** 2026-12-28

## Open

- [ ] **Redeploy source → runtime.** Sync the running Claude Code plugin / servers
      copy so runtime matches `main`, then restart Claude Code.
- [ ] **The published bundle can never match the tag: we commit `plugin/bundle/index.js` AND
      rebuild it in `prepublishOnly`.** Found while publishing v3.0.0 (2026-09-06).
      `prepublishOnly` runs `bun run build`, so the tarball carries a *fresh* bundle while
      the tag carries the committed one. Measured on that release:

      | copy | sha256 (first 16) |
      | --- | --- |
      | committed on `main` / `v3.0.0` | `b4aa252ddf5e9283` |
      | published in the npm tarball | `66ed487702e85062` |

      Revised 2026-12-28: the divergence tracks the **bun version**, not the run. CI runs
      `bun run check:bundle-content` (#37, #38) with bun pinned to 1.4.2, and both build jobs
      are green on `main` — under that pin the committed bundle equals a fresh build. A build
      under local bun 1.5.0 does not: first differing byte at offset 2353, 388894 committed vs
      389952 fresh bytes (`bun run check:bundle-content`, run 2026-12-28). `prepublishOnly`
      still rebuilds with whatever bun runs the publish, so a publish outside the pinned
      version ships bytes no tag reproduces. Pick one:

      - **stop rebuilding at publish** (drop `bun run build` from `prepublishOnly`, keeping
        `typecheck` and `smoke`, so the tarball ships exactly the reviewed bytes) — still the
        smaller change and it keeps the plugin path working unchanged, or
      - **pin the publish bun to 1.4.2** to match `packageManager` and CI, or
      - **stop committing `bundle/`** (gitignore it; the plugin's `.mcp.json` path would
        then need the build to run at install, which is a real constraint — check it).

      Committing the bundle and rebuilding at publish — the current setup — guarantees
      divergence whenever the publishing bun differs from the pinned version.

## Done (2026-12)

- [x] ~~**The `Publish` workflow fails on every version tag.**~~ (done, #40) The repository has no `NPM` secret
      and releases are published by hand. The first step of `.github/workflows/publish.yml` exits 1
      when the secret is empty, so the run for `v3.2.1` ended red. Make the workflow end green with a
      notice that says the package is published by hand. It must still check the tag against
      `package.json`, install, type-check, test and build the package, and look up the version on
      npm. It must publish as before when the secret is set. A manual run with a tag name must check
      the release and never publish. Done: without the secret the workflow ends green with the notice
      "Published by hand"; it checks the tag, install, type check, tests, build and package files, and
      waits for the version on npm (`scripts/check-npm-registry.mjs`). A manual run checks a tag name
      and never publishes.
- [x] ~~**`sbom.json` describes version 1.0.1; `package.json` says 3.2.1.**~~ (done, #41) No script, workflow or
      document writes or reads the file. Regenerate it, and add a gate that fails when the file and
      `package.json` name different versions. The `Publish` fix did not touch the file. Done: `bun run sbom` writes the file (3.2.1, 9 components),
      `bun run check:sbom` checks it, and the `CI` and `Publish` workflows run the check.
- [x] ~~**Publish `@danielsimonjr/everything-mcp@3.0.0` to npm** after CI is green~~ (done: npm holds 3.0.0,
      published 2026-09-06; the current release 3.2.1 is on npm as of 2026-11-27 — verified with
      `npm view @danielsimonjr/everything-mcp time`). Bun is required for the `bin` entry that runs
      `src/index.ts`; the plugin path keeps using the node-target `plugin/bundle/index.js`.

## Done (2026-09-05)

- [x] TypeScript-on-Bun migration (`src/`, `bun.lock`, `tsconfig.json`).
- [x] Idiomatic MCP 2.0: `McpServer` + `registerTool` + Zod (replacing low-level
      `Server` / `setRequestHandler` method-string handlers).
- [x] Real build step: `bun run build` → `bundle/index.js`; removed hand-edited
      `bundle/index.mjs` and CommonJS `index.js`.
- [x] CI on Bun (typecheck, test, build, stdio smoke) for ubuntu + windows.
- [x] Lazy `resolveEsPath()` so initialize / tools/list work without `es.exe`.

## Done (2026-07-22)

- [x] Config-driven `ES_PATH`; removed dead hardcoded default (`c1755b6`).
- [x] Untracked `.mcp.json`, added `.mcp.json.example` template (`c1755b6`).
- [x] Security: absolute-path `resolveEsPath()`, no bare-filename spawn (`d4f08f8`).
- [x] Merged PR #13 (setup-node bump) and deleted its branch.
- [x] Added `AGENTS.md` / `MEMORY.md` / `TODO.md`.
- [x] `.gitattributes` — LF normalization, kills the CRLF churn (`3fed2f8`).
- [x] Dependabot #29 — override `@hono/node-server` to `>=2.0.5` (→ 2.0.11) (`36ec58f`).
- [x] Sanitized the maintainer's local path (username → `%USERPROFILE%`) in the docs.
