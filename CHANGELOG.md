# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

- **`sbom.json` describes the current release, and a check keeps it so.** The file named version 1.0.1 while the package is 3.2.1. It had been written once, from `@cyclonedx/cyclonedx-npm` 4.2.1, and nothing wrote it again. `bun run sbom` now writes it with that same tool and version, from the tree that `bun install --frozen-lockfile` installs, so the 9 components are the ones in `bun.lock` (the old file listed 91 from an older tree). The author and license fields of the root component are unchanged; the root component gains the `engines.bun` property of `package.json`. `bun run check:sbom` (`scripts/check-sbom-version.mjs`) fails when the `version`, `bom-ref` or `purl` of the root component differs from `package.json`. The `CI` workflow and the `Publish` workflow run it. After each version bump, run `bun install --frozen-lockfile` and `bun run sbom`, and commit `sbom.json` with the bump. `scripts/check-sbom-version.test.ts` pins the check and compares the committed files.
- **The `Publish` workflow ends green when the repository has no `NPM` secret.** The repository has no secret and releases are published by hand, so the first step exited 1 on every `v*` tag (`v3.2.1`). Now the job maps the secret to a true or false value, prints "set" or "unset", and never prints the secret. Without the secret it still refuses a tag that differs from `package.json`, installs, type-checks, tests, builds and packs the package (`npm pack --dry-run`; `package.json`, `main` and `bin` must be in it). It then waits up to `REGISTRY_WAIT_MINUTES` (10) for the version on npm and ends with the notice "Published by hand" and a step summary. A version that is still absent after the wait is a warning, not a failure, and a lookup error that is not a 404 fails the run. With the secret, a tag push publishes as before. The install, type check, test and build steps now also run when the version is already on npm and the run cannot publish.
- **A manual run of `Publish` checks a tag and never publishes.** The new `workflow_dispatch` trigger takes a tag name and runs the same checks on the selected branch. It fails when the version is absent on npm, so run it after a hand publish to confirm the release. `scripts/check-npm-registry.mjs` does the registry lookup for both runs. It exits 0 when the version is on npm, 2 when it is absent and 1 when the lookup fails. `scripts/check-npm-registry.test.ts` pins the three exit codes, the wait and the command line.
- **The bundle content check runs on every CI OS.** The `Bundle content check` step in `.github/workflows/ci.yml` no longer gates on `windows-latest`, so the Ubuntu leg also compares the committed `plugin/bundle/index.js` with a fresh build.
- **CI now proves the committed plugin bundle equals a fresh build.** New script `scripts/check-bundle-content.ts` (`bun run check:bundle-content`) builds into a temporary folder with the `build` command from `package.json`, compares the bytes with `plugin/bundle/index.js`, and names the first differing byte on a mismatch. The Windows leg of CI runs it before the build step.

## [3.2.1] - 2026-11-27

### Added

- **Publish to npm on a release tag.** The new workflow `.github/workflows/publish.yml` runs when a `v*` tag is pushed. It refuses a tag that is not exactly the `package.json` version (`scripts/publish-version-guard.mjs`). It skips the publish when that version is already on npm, so a re-run is harmless. It then installs, typechecks, tests, builds, and runs `npm publish --provenance --access public`. The job needs the repository secret `NPM`. If the secret is empty, the first step fails with a clear message and nothing publishes.

### Fixed

- **The Dependabot bun.lock workflow no longer leaves a PR BLOCKED.** GitHub holds the
  `pull_request` runs that the workflow's lockfile push triggers at `action_required`, and a
  `workflow_dispatch` run never reaches the PR's required checks. The workflow now approves the
  held runs on the commit that it pushed, in place of the dispatch step. `head_ref` now reaches
  the shell through `env:`, and only a Dependabot push cancels an in-flight run.

- **Removed the dead root `npm` Dependabot entry.** No dependency-update ecosystem works on a
  Bun-managed root right now: `bun` fails with "Unsupported bun.lock 'lockfileVersion' 2" and `npm`
  aborts during file fetching with "npm_and_yarn ecosystem cannot update bun.lock". Each error
  recommends the other. Measured fleet-wide 2026-10-01: 19 dead updater jobs. The entry was failing
  weekly and proposing nothing, so it was removed and the reason recorded in `dependabot.yml`.
  Security alerts are unaffected; automated remediation is what stops. `github-actions` updates
  continue.

- **Queries with several terms or a function return matches.** es.exe reads one argument that
  contains a space as an exact phrase. A query such as `ext:md Deep`, `TODO.md size:>1mb` or
  `claude config` therefore returned "No results found". The server now sends each unquoted term as
  its own argument. A quoted group stays one phrase, and an unbalanced quote is refused. A term that
  starts with `-` or `/` is refused, because es.exe reads it as a switch. `-help` printed the es.exe
  help text before this change.
- **Regex search returns matches.** The `-regex` argument came before `-n`, so es.exe read `-n` as
  the pattern and every regex search returned "No results found". `-regex` now comes directly before
  the pattern.

## [3.2.0] - 2026-09-17

### Changed

- **The plugin now installs from `plugin/`, so Claude Code no longer installs the dev
  toolchain into the plugin cache.** The marketplace entry installed the repo root, which
  holds `package.json` + `bun.lock`. Claude Code's plugin installer runs
  `bun install --frozen-lockfile --ignore-scripts` when it finds a manifest plus a lockfile
  at the plugin root, and it has no omit-dev option, so `typescript` and `@types/bun` were
  installed into the cache. The 3.0.0 cache measured **51 MB of `node_modules` out of 52 MB
  total**, for a server that needs none of it: `bundle/index.js` is a self-contained
  `bun build` artifact and imports nothing outside `node:`.

  `plugin/` now holds `.claude-plugin/plugin.json`, `.mcp.json`, `bundle/` and `skills/`
  only - no `package.json` and no lockfile, so the installer finds nothing to install. The
  repo root keeps its manifests for development, and `bun run build` writes to
  `plugin/bundle/index.js`. `bin/es.exe` deliberately stays out of `plugin/`:
  `resolveEsPath` probes the Program Files, WinGet and scoop install locations and the
  `ES_PATH` override, and never the repo's own `bin/`. The marketplace entry must become
  `git-subdir` with `path: "plugin"`.

  Verified from a copy of `plugin/` that carries no `node_modules`: `initialize` and
  `tools/list` both succeed over stdio and report 2 tools. Repeated with a preload that
  throws on any non-builtin `require`/`import`: same result. The guard is failure-capable -
  a deliberate `import "typescript"` under the same preload is denied.

### Fixed

- **`serverInfo.version` reported 3.1.0 while the manifests said something else.**
  `SERVER_VERSION` is a hardcoded literal in `src/server.ts` and nothing tied it to
  `package.json`, so the one version a client can actually see drifted. It is now 3.2.0,
  matching `package.json` and `plugin/.claude-plugin/plugin.json`. The three were already
  out of step before this release: `package.json` said 3.1.0,
  `.claude-plugin/plugin.json` said 3.0.0, and the marketplace entry said 1.2.0.


### Noted

- **TypeScript 5.9.3 -> 7.0.2 (two majors) landed clean** (#28). Verified locally against the
  whole CI gate before pushing, because a two-major jump earns more than a green install:
  `tsc --noEmit` exit 0, 9/9 tests, build ok, and the stdio smoke run against the **built
  bundle** (not the source entry) answering `protocol=2025-11-25 version=3.1.0`.

  The PR first went red at `bun install --frozen-lockfile` -- Dependabot edits `package.json`
  and never `bun.lock` -- which fires BEFORE any typecheck, so the red check said nothing
  about TypeScript 7 either way. Eighteenth PR today with that same cause.

  **This repo escapes the workspace-wide TS 7 blocker** because it has no `typescript-eslint`
  dependency; elsewhere that peer caps TypeScript below 6.1.0 and forces both to move in one
  PR. `bundle/index.js` rebuilt byte-identically, as expected -- `bun build` transpiles on its
  own and never invokes `tsc`, so the TypeScript version does not reach the shipped artifact.

- **v3.0.0 released and published 2026-09-06** — tag `v3.0.0` on `99fe4a22`, GitHub release
  created, `@danielsimonjr/everything-mcp@3.0.0` on npm (verified three ways: `npm view`,
  `dist-tags latest`, and `npm pack`). The shipped bundle was health-checked *before* release
  by piping an MCP `initialize` into it under `node` — the `.mcp.json` launch path — and it
  answered `"version":"3.0.0"`.

  The first publish attempt **failed at `prepublishOnly`** with
  `TS2688: Cannot find type definition file for 'bun'`, because the publishing machine's
  `node_modules` was incomplete. `@types/bun` is declared; nothing was published. That gate
  refusing an incomplete tree is working exactly as intended.

  Recorded in `TODO.md`: the tarball's `bundle/index.js` does not match the committed one
  (`66ed4877…` vs `b4aa252d…`) because we both commit that file and rebuild it in
  `prepublishOnly`. The two are semantically identical — minifier identifier churn — but the
  release is therefore not byte-reproducible from its tag.

## [3.1.0] - 2026-09-06 - the three es.exe path scopes

Fixes [#27](https://github.com/danielsimonjr/everything-mcp/issues/27), reported by
@BradKnowles: a search for `.csproj` under `C:\Users\Brad\Code` returned results from all
of `C:\Users\Brad`.

### Added

- **`path`** — search INSIDE a folder and its subfolders (`es.exe -path`). This is the
  "search in this directory" option, and its absence is what caused #27.
- **`parent`** — match only items whose IMMEDIATE parent is exactly this path, excluding
  deeper subfolders (`es.exe -parent`).

### Fixed

- **`parentPath`'s description was actively misleading.** It read *“Search only within this
  parent path”*, which parses as “within this path” — so the model chose it for “search in
  this folder” and got the parent instead. It now states that it searches the PARENT and
  points at `path`.

  The missing options were half the bug. This description was the half that made the wrong
  answer look right.

  Verified against the real `es.exe` rather than its documentation:

  ```text
  es -parent-path ...\everything-mcp\src  ->  ...\everything-mcp\node_modules\.bin, .claude
  es -path        ...\everything-mcp\src  ->  ...\src\index.ts, server.ts, server.test.ts
  ```

All three options are optional and independent, so existing callers are unaffected.

## [3.0.0] - 2026-09-05 - TypeScript-on-Bun + idiomatic MCP 2.0

Released as a RUNTIME MAJOR. Development and the npm `bin` entry now require
[Bun](https://bun.sh). The Claude Code plugin path still launches a **node-target**
self-contained `bundle/index.js` (no Bun required on the host).

- **TypeScript on Bun.** Replaced CommonJS `index.js` with `src/index.ts` +
  `src/server.ts`. Package manager is Bun (`bun.lock`); `package-lock.json` removed.
- **Idiomatic MCP 2.0 API.** Moved from low-level `Server` +
  `setRequestHandler("tools/list"|"tools/call", …)` to `McpServer` +
  `registerTool` with Zod `inputSchema`s (`zod/v4`). `serveStdio(() => createServer())`
  remains the transport entry.
- **Real build step.** `bun run build` regenerates `bundle/index.js` via
  `bun build --target=node --format=esm`. Removed the hand-maintained
  `bundle/index.mjs` (~35k lines of vendored SDK).
- **CI.** `oven-sh/setup-bun`; runs `typecheck`, `bun test`, `build`, and a live
  stdio smoke (`initialize` + `tools/list`) on ubuntu + windows.
- **Lazy `es.exe` resolution.** `resolveEsPath()` runs on first tool call so
  handshake / `tools/list` succeed in CI without Everything installed.
- Wire protocol still negotiates `2025-11-25` (SDK `LATEST_PROTOCOL_VERSION`).

## [2.0.0] - 2026-09-05 - port to the MCP 2.0 SDK (server + core @2.0.0)

Released as a DEPENDENCY MAJOR. The runtime moved from `@modelcontextprotocol/sdk@1.x` to
`@modelcontextprotocol/{server,core}@2.x`, which is breaking for anything resolving alongside it.
**The wire protocol is UNCHANGED at `2025-11-25`** before and after -- verified by a live stdio
round trip against the shipped `bundle/index.mjs`, not the source. The v2 package major and the
protocol era are separate facts.

- Replaced `@modelcontextprotocol/sdk@1.x` with `@modelcontextprotocol/server` +
  `@modelcontextprotocol/core` @^2.0.0 in `index.js`. Not an import swap -- v2 registers
  handlers by spec method name (`setRequestHandler("tools/list", fn)` /
  `setRequestHandler("tools/call", fn)`, not by schema object -- the v1 form throws at
  runtime), and `serveStdio()` replaces `connect(new StdioServerTransport())`.
- Regenerated `bundle/index.mjs` from `index.js` with esbuild against the new
  dependency tree, rather than hand-porting ~15,000 lines of vendored v1 SDK code inline
  in the bundle -- there is no committed build script, so this was done ad hoc and the
  bundle's shim header was preserved to match the existing format.
- Verified against the BUILT bundle over a real stdio round-trip, not just a passing
  `node --check`: a live `initialize` negotiates `2025-11-25` (the SDK's actual
  `LATEST_PROTOCOL_VERSION`) and `tools/list` returns both tools (`search`,
  `get_file_info`).

## 2026-09-03 - the plugin served ZERO MCP servers

- **`.mcp.json` was missing from the default branch**, so a plugin described as
  "Everything-search instant file lookup (everything-mcp server)" shipped a skill and no
  server. Confirmed by the CLI's own component inventory: `claude plugin details everything-mcp`
  reported `MCP servers (0)` for the deployed v1.2.0.
- The server binary was present the whole time -- `bundle/index.mjs` is on `main` and answers
  an MCP `initialize` handshake with
  `serverInfo {name: everything-mcp, version: 1.2.0}, capabilities.tools`. Only the
  declaration that launches it was absent, so nothing failed loudly; the plugin simply
  provided less than its name implies.
- The file existed only on `ci/windows-leg`, a branch 41 commits behind `main` whose other
  contributions had already landed by separate routes. Recovered just this file rather than
  merging a stale line.
- `.mcp.json` is listed in `.gitignore` (line 34), which is why it never reached `main`: a
  plain `git add` silently skips it. Committed with a SCOPED `git add -f -- .mcp.json`, the
  same way `ci/windows-leg` tracks it. Never `git add -f -A`, which would sweep in
  `node_modules`.

## [Unreleased]

### Fixed

- **Version bumped to 1.2.1 so the `.mcp.json` fix in deee0bb actually DEPLOYS.** That commit
  declared the server correctly, but left the version at 1.2.0 - and the plugin cache is
  version-keyed (`plugins/cache/<marketplace>/<plugin>/<version>/`). **Measured, not assumed:**
  after deee0bb landed, `claude plugin marketplace update local-marketplace` reported success and
  the deployed `1.2.0` directory still had NO `.mcp.json`. A correct fix that never reaches the
  cache is indistinguishable, from the running machine's side, from no fix at all.
  A marketplace refresh reporting "Successfully updated" is therefore not evidence that any plugin
  changed; check the version directory for the file you shipped.

### Security

- **`qs` bumped 6.15.2 -> 6.16.0 in the lockfile** (GHSA-x5fp-wj9c-mxmx, GHSA-4mjr-xmp4-gh2g, both
  MEDIUM, runtime scope). `npm audit --omit=dev` now reports 0 vulnerabilities.
  **Scope of the exposure, measured rather than assumed:** the published package ships no lockfile,
  so a consumer installing `@danielsimonjr/everything-mcp@1.2.0` today already resolves `qs` to the
  patched 6.16.0 — verified by installing the published tarball with `--omit=dev`. What was exposed
  is anyone running `npm ci` **in this repository**, which pins the vulnerable 6.15.2. Real, but a
  developer-environment issue rather than a shipped one.


### Fixed

- **Auto-merged Dependabot commits could land on the default branch with no CI run.** The
  auto-merge workflow merges with `GITHUB_TOKEN`, and GitHub's recursion guard suppresses workflow
  triggers for pushes made with that token, so `on: push` never fires for those commits. Measured
  across this repo's recent history before changing anything. The merge gate itself holds — branch
  protection requires the checks, and auto-merge cannot merge until they pass on the pull request —
  so what is lost is post-merge telemetry: the default branch's own history goes dark for every
  auto-merged bump. CI now also runs on a nightly `schedule` (07:00 UTC) and on `workflow_dispatch`,
  so the branch is exercised regardless of who pushed it and a gap can be backfilled on the spot.
  Chosen over granting the auto-merge workflow a PAT, which would restore the trigger but widens
  that token's blast radius to close a telemetry hole rather than a gate hole. (a931f6e)

## [1.2.0] - 2026-08-12

> Rolls up two gaps: the companion-skill addition below (`1.1.0`, dated
> 2026-07-06) was documented in this CHANGELOG but never bumped in
> `package.json`, tagged in git, or published to npm — pushed is not
> published. This release carries it forward together with the security
> fixes below.

### Added

- **Windows CI leg.** CI ran on `ubuntu-latest` only — but Windows is the *production*
  platform for this MCP server (it runs on the user's Windows box), so CI had never once
  tested the OS the server actually ships on. The `build` job now runs a
  `[ubuntu-latest, windows-latest]` matrix.

### Security

- **Resolve `es.exe` to an absolute path; never spawn a bare name** (CWE-426/427,
  executable search-path hijacking / binary planting). `ES_PATH` previously fell back to
  a hardcoded `C:\Program Files\Everything\es.exe` and briefly to a bare `"es.exe"`; on
  Windows `spawn("es.exe")` makes `CreateProcess` search the CWD first. `resolveEsPath()`
  now requires an absolute `ES_PATH` (throws otherwise), probes known absolute install
  locations (Program Files, Program Files (x86), winget Links, scoop), and throws a clear
  error instead of a bare name. Mirrored in `bundle/index.mjs`.
- **Force `@hono/node-server` >= 2.0.5 via an npm `override`** (Dependabot #29 — path
  traversal in `serve-static` on Windows via an encoded backslash `%5C`). It is a
  transitive dependency of `@modelcontextprotocol/sdk` (`^1.19.9`, which capped it below
  the patch). This server uses only the stdio transport, so `serve-static` is never
  reached, but the override raises it to 2.0.11 to clear the alert.

## [1.1.0] - 2026-07-06

### Added
- **Companion skill** — `everything` (`everything-mcp:everything`,
  `/everything`), a judgment layer over the 2 tools that steers toward
  `search` for name/pattern lookups and `get_file_info` for details on a
  known path, and flags the `~\Dropbox` index-gap gotcha (fall back to a
  filesystem walk, e.g. `fzf-mcp`'s `fuzzy_search_files`). Ships at
  `skills/everything/SKILL.md`.

### Documentation
- Add CycloneDX SBOM (sbom.json).

## [1.0.1] - 2025-12-09

### Fixed
- Changed default ES_PATH from Scoop to Program Files location (`C:\Program Files\Everything\es.exe`)
- Removed misleading Scoop installation note from README (Scoop package doesn't include es.exe)

### Added
- CLAUDE.md guidance document for Claude Code
- MCP server configuration files (.mcp.json, .claude/settings.local.json)

## [1.0.0] - 2025-12-09

### Added
- Initial release
- `search` tool for file/folder search with Everything syntax
- `get_file_info` tool for file details (size, dates, attributes)
- Support for wildcards, regex, boolean operators, size/date filters
- Configurable ES_PATH via environment variable
