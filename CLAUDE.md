# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

MCP server for [Everything](https://www.voidtools.com/), the blazing-fast Windows file search engine. Provides instant file/folder search through MCP by wrapping the `es.exe` command-line interface.

**Platform:** Windows only  
**Runtime:** TypeScript on Bun (MCP SDK v2)

## Development

```bash
bun install          # Install dependencies
bun run src/index.ts # Run server locally (stdio)
bun test             # Unit tests
bun run typecheck    # tsc --noEmit
bun run build        # Bundle → plugin/bundle/index.js (node-target, for the plugin)
bun run smoke        # Live stdio initialize + tools/list
```

## Architecture

TypeScript sources under `src/`, using `@modelcontextprotocol/server` v2:

- **`createServer()`** (`src/server.ts`): Builds an `McpServer` and `registerTool`s `search` + `get_file_info` with Zod input schemas
- **`resolveEsPath()` / `executeEverything()`**: Absolute-path-only `es.exe` discovery and spawn
- **`src/index.ts`**: `serveStdio(() => createServer())` entrypoint
- **`plugin/bundle/index.js`**: `bun build` output launched by `plugin/.mcp.json` via `node` (self-contained; no `node_modules` required at plugin runtime)

## Publishing

`.github/workflows/publish.yml` checks each `v*` tag. It stops when the tag does not match the
`package.json` version. It stops when `sbom.json` names another version than `package.json`
(`scripts/check-sbom-version.mjs`). It installs, type-checks, tests, builds and packs the package
(`npm pack --dry-run`: `package.json`, `main` and `bin` must be in it).

- With the repository secret `NPM`, a tag push also publishes a version that is not on npm yet, with provenance.
- Without the secret, the package is published by hand. The run then publishes nothing. It waits up to
  `REGISTRY_WAIT_MINUTES` for the version on npm, warns when it is still absent, and ends green with the
  notice "Published by hand". A lookup error that is not a 404 fails the run.
- A manual run (`workflow_dispatch`) takes a `tag` input and a branch whose `package.json` holds that
  version. It runs the same checks and never publishes. It fails when the version is absent on npm, so
  run it after a hand publish to confirm the release.
- Release step: after each version bump, run `bun install --frozen-lockfile` and `bun run sbom`, and
  commit `sbom.json` with the bump. `bun run check:sbom` fails when the `version`, `bom-ref` or `purl`
  of the root component differs from `package.json`. CI and the `Publish` workflow run it.
- `scripts/check-npm-registry.mjs` does the registry lookup. Exit 0: on npm. Exit 2: absent. Exit 1: the
  lookup failed.

## External Dependency

Requires `es.exe` (Everything command-line tool):
- Default probe: Program Files / Program Files (x86) / WinGet Links / Scoop
- Override via `ES_PATH` environment variable (must be absolute)

## Tools

| Tool | Purpose |
|------|---------|
| `search` | Search files/folders with Everything syntax (wildcards, regex, size/date filters, sorting) |
| `get_file_info` | Get file details (size, dates, attributes) |

## Everything Search Syntax Reference

- Wildcards: `*.txt`, `file?.doc`
- Boolean: `file AND doc`, `txt OR doc`, `NOT backup`
- Extensions: `ext:jpg;png;gif`
- Size: `size:>1mb`, `size:1mb..10mb`
- Dates: `dm:today`, `dc:lastweek`, `da:thismonth`
- Path: `path:C:\Users\`, `parent:Downloads`
