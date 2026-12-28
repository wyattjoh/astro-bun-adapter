# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Astro adapter for Bun (`@wyattjoh/astro-bun-adapter`). Enables Astro SSR sites to run on `Bun.serve` with optimized static file serving via a pre-computed manifest and ISR (Incremental Static Regeneration) support.

## Commands

- **Build**: `bun run build` — runs `bunup` to bundle `src/index.ts`, `src/server.ts`, and `src/cache.ts` (target: bun, format: esm, with declarations, sourcemaps, all packages external)
- **Test**: `bun run test` — runs Bun's built-in test runner concurrently on `src/`
- **Single test**: `bun test src/path/to/file.test.ts`
- **Typecheck**: `bun run typecheck` — runs `tsc --noEmit`
- **Lint**: `bun run lint` — runs Biome (`biome check .`)
- **Lint fix**: `bun run lint:fix` — runs Biome with auto-fix
- **Format**: `bun run format` — runs Biome formatter

Pre-commit hook (via Husky) runs lint, test, and typecheck automatically.

## Architecture

Source files in `src/`:

- **`index.ts`** — The Astro integration entry point. Exports `bun()` which hooks into Astro's build lifecycle: validates the `server` limits, configures build settings at `astro:config:setup` (including a Vite virtual module plugin for config injection and `entrypointResolution: "auto"`), registers the adapter with `staticHeaders` and `middlewareMode` adapter features at `astro:config:done`, generates the static manifest and build ID at `astro:build:done`.
- **`vite-plugin-config.ts`** — Vite virtual module plugin factory. Exposes adapter config (ISR options, static cache control, etc.) to the server entrypoint at runtime via a virtual import (`virtual:@wyattjoh/astro-bun-adapter/config`), avoiding the need to serialize args into the entry file.
- **`virtual.d.ts`** — TypeScript declarations for the `virtual:@wyattjoh/astro-bun-adapter/config` virtual module.
- **`server.ts`** — The runtime server entrypoint. Imports adapter config from the virtual module (`virtual:@wyattjoh/astro-bun-adapter/config`) and creates the Astro app via `createApp()` from `astro/app/entrypoint`. Boots `Bun.serve` at the top level (no `start()` function), passing through the configured `idleTimeout` and `maxRequestBodySize`. Looks up requests against the static manifest, with and without `base`, for direct file serving with ETag/304 support and `x-astro-cache: STATIC` headers, falls back to SSR. Answers requests whose URL cannot be parsed or decoded with a plain 400. Resolves `clientAddress` from `Bun.serve`'s `requestIP()`, or from `X-Forwarded-For` behind a trusted proxy. Bypasses ISR for server island requests. Integrates ISR when enabled. Normalizes image endpoint query params into deterministic cache keys. Registers one shutdown handler for `SIGTERM` and `SIGINT`. It drains the server for up to 8 seconds, force-closes what is left, then flushes ISR within 1 second (waiting at most 500 ms of that on renders in progress), so shutdown stays under 10 seconds. A second signal flushes and exits 1, except within 500 ms of the first, because `bun run` forwards a signal the process group already received. `shutdown.test.ts` runs the server as a subprocess from `src/fixtures/stub-server.ts` (shared with `base.test.ts` and `trailing-slash.test.ts`) and shortens the deadlines through a `Symbol.for()` global.
- **`isr/handler.ts`** — ISR request handler. Wraps SSR origin with cache lookup/store logic. Respects `s-maxage` and `stale-while-revalidate` from `Cache-Control` headers. Deduplicates concurrent requests for the same path. Overrides Astro's image endpoint `Cache-Control` to add `s-maxage` so image responses are ISR-cacheable. Tags responses with `x-astro-cache` header (`HIT`/`STALE`/`MISS`/`BYPASS`).
- **`isr/cache.ts`** — `PersistentLRUCache`: two-tier byte-limited LRU cache. L1 is an in-memory doubly-linked list; L2 is per-entry CBOR files on disk (`{cacheDir}/{buildId}/entries/{hash}.cbor`). Evicted entries remain on disk and reload on demand. Debounced index writes, concurrent disk-read deduplication, optional memory pre-fill on startup, and automatic vacuuming of old build cache directories.
- **`manifest.ts`** — Build-time utility. Walks `dist/client/`, hashes files (SHA-256, truncated), and writes `dist/server/.astro-bun-adapter/static-manifest.json`. Generates clean URL route aliases for pre-rendered HTML pages (e.g. `/about` → `/about/index.html`), always keyed without a trailing slash. Merges `staticHeaders` route-level headers into manifest entries. Uses `node:fs/promises` and `node:crypto` because Astro build hooks run under Node, not Bun.
- **`cache.ts`** — Public API module for on-demand ISR cache expiration. Exports `unstable_expirePath(pathname)` (deletes a cached entry so it is lazily re-rendered on the next request) and `unstable_expireAll()` (clears all cached entries). Also exports `registerCache()` (internal, called by `server.ts` at startup). Uses `Symbol.for()` on `globalThis` to share the cache reference across module boundaries regardless of bundling.
- **`types.ts`** — Shared types (`AdapterOptions`, `ISROptions`, `ISRCache`, `ISRHandler`, `ManifestEntry`, `StaticManifest`, `ISRCacheEntry`).

## Key Design Decisions

- CI checks the declared minimum and the newest compatible release of both Astro 6 and Astro 7 with Bun 1.3.13 and latest. Keep the package ranges independent of the test matrix. `src/ci.test.ts` fails when a major in the peer range is missing from the matrix on either Bun version.
- `bun.lock` is committed, and the Verify and release jobs install with `--frozen-lockfile`, so a release is built with the locked versions. That flag exits 0 when the lockfile is missing, so `src/ci.test.ts` checks that it is tracked and matches `package.json`, which also catches the stale cases the flag accepts. The compatibility rows delete it first: `bun add astro@^7.1.3` would otherwise keep the locked Astro. They therefore test the newest Astro and the newest transitive dependencies.
- Workflows pin third-party actions to a full commit SHA with the exact release in a trailing comment (`owner/action@<sha> # v1.2.3`). Dependabot updates both. GitHub's own `actions/*` keep their tags. `src/ci.test.ts` fails when a `uses:` line breaks this.
- When the user disables sessions, omit the session patch entirely so the same integration typechecks on Astro 6 and earlier Astro 7 releases.
- Build hooks run under **Node**, so `manifest.ts` must use `node:` APIs, not Bun APIs.
- Only `server.idleTimeout` and `server.maxRequestBodySize` pass through to `Bun.serve`. Validate them before serializing the virtual config. Preserve zero and leave omitted limits to Bun.
- The runtime server uses the **Web-standard `App`** (not `NodeApp`) since Bun natively supports the Fetch API.
- Adapter config is injected into the server entrypoint via a Vite virtual module (`virtual:@wyattjoh/astro-bun-adapter/config`) instead of the deprecated `args` mechanism. The config is JSON-serialized into `export const` statements at build time. At runtime, `app.manifest` provides `base` and the relation between `buildClientDir` and `buildServerDir`.
- The build output is relocatable. Astro before 7.5 serializes `buildClientDir` and `buildServerDir` as the build machine's absolute URLs, so `server.ts` finds the server directory by walking up from `import.meta.url` to the nearest `.astro-bun-adapter/static-manifest.json` and resolves the client directory relative to it. The manifest path is only the fallback. `relocate.test.ts` runs a moved bundle.
- ISR checks policy before cloning, excludes event streams and limits the cache copy to `maxByteSize`. Every chunk (string, ArrayBuffer or view) is copied into bytes of its own, and a background refresh cancels the response branch nobody reads.
- `/_astro/*` paths get immutable 1-year cache headers; everything else defaults to 24-hour must-revalidate (configurable via the `staticCacheControl` adapter option). Route-level `staticHeaders` take precedence over `staticCacheControl`.
- ISR caching uses `s-maxage` / `stale-while-revalidate` from response `Cache-Control` headers, with background revalidation and request coalescing.
- Requests with a non-empty query bypass page ISR before lookup and coalescing. Only the exact image endpoint uses normalized query keys. Page paths with an encoded `?` bypass too, because their decoded key could match an image key. This keeps arbitrary queries out of the disk index and preserves pathname invalidation.
- ISR uses a two-tier cache — entries evicted from memory (L1) remain on disk (L2) and are loaded back on demand, so memory pressure doesn't lose cached data.
- Background revalidation observes both the streaming response and the cache entry promises. Failed refreshes release the per-key lock for retry. Responses with a 5xx status are not stored, so the last good entry stays.
- Each build writes a unique build ID; ISR cache directories are namespaced by build ID, and old build caches are vacuumed on startup.
- Exclude `Set-Cookie`, `private`, `no-store`, `no-cache`, and `Vary` responses from shared ISR entries, including coalesced requests. `Vary: Accept-Encoding` alone is allowed when there is no `Content-Encoding`, because the adapter does not compress. Declined responses are logged under the ISR debug namespace.
- Image endpoint responses get an `s-maxage` override because Astro hardcodes `max-age` without `s-maxage`, which would otherwise bypass ISR.
- The production image endpoint entrypoint is pinned to `astro/assets/endpoint/node` (instead of Astro 6's default `astro/assets/endpoint/generic`) because Bun implements the `node:fs/promises` APIs the `node` endpoint uses, and the `generic` endpoint cannot read locally bundled images. Keep this override unless Astro ships a Bun-aware endpoint.
- Server-island and image endpoint URLs are emitted by Astro with `base` prepended (e.g. `base: "/docs"` yields `/docs/_server-islands/...` and `/docs/_image?...`). The server entrypoint must compute base-prefixed match paths using `computeServerIslandsPrefix()` and `computeImageEndpointPath()` in `src/server.ts`, because `manifest.base` is not guaranteed to end with `/` (it depends on `trailingSlash` config). For islands, read `manifest.serverIslandRoutePrefix` when present (Astro 7.5+) and default to `/_server-islands/` on older versions.
- The `./server.js` package export is **internal**. It exists only so Astro can resolve it as the adapter's `serverEntrypoint` via the `@wyattjoh/astro-bun-adapter/server.js` specifier. Importing it directly starts `Bun.serve` as an import-time side effect and is not a supported API.
- Every render goes through `handler()` in `server.ts`, which passes `prerenderedErrorPageFetch` so Astro gets prerendered 404 and 500 pages from disk. Astro 7 otherwise fetches them from `localhost` on the default port and sends an empty body.
- The static manifest is keyed without `base`. `findStaticFile()` in `server.ts` strips the base with `stripBase()` (shared with `prerenderedErrorPageFetch`), then tries the pathname as sent. Paths without the base stay served because a proxy may strip it. Under the base, a file that only matches as sent (a public directory named like the base) yields to an on-demand route, as it would without a base. ISR keys and `unstable_expirePath` keep the full request path.
- Pre-rendered HTML pages get route aliases in the static manifest (e.g. `/about` → `/about/index.html`) so they're served as static files without SSR fallthrough. `findStaticFile()` applies `trailingSlash` at request time: a page in the form the setting does not allow is left to Astro, which redirects it. `canonicalPathname()` mirrors Astro's redirect rule, because where Astro does not redirect (a path with a file extension such as `/v1.2` under `"always"`, or one starting with `/_`, `/@` or `/.`) it would answer 404, so the page stays served. If Astro still sends no redirect (a custom `src/fetch.ts` without `trailingSlash()`), the page is served. The index and paths without the base are served in both forms, because Astro's redirect would drop a base that a proxy strips. Real files match their exact path only.
- Expiration detaches in-flight misses and disk reads, and suppresses writes from pending background refreshes. Global page expiration waits for the disk index and skips image keys.
- `staticHeaders` merges per-route headers (e.g. CSP) into manifest entries at build time. Astro keys pages of a dynamic route with a trailing slash under `trailingSlash: "always"`, so the lookup tries both forms.
- On-demand expiration (`unstable_expirePath` / `unstable_expireAll`) deletes cache entries lazily — the page is re-rendered on the next request rather than eagerly. Uses a `Symbol.for()` global singleton to share the ISR cache reference between `server.ts` and the user-imported `cache.ts` module, resilient to bundling producing separate chunks.
- Resolve the visitor address once in the fetch handler and pass it to each Astro render, including ISR misses, revalidation and non-cacheable fallbacks. It is the peer address from `server.requestIP()`, or the first `X-Forwarded-For` value when `App.validateForwardedHost()` accepts `X-Forwarded-Host` against `security.allowedDomains` (Astro 6 never reads that header itself, and Astro 7 only does when the adapter passes no address). Pass it separately so it survives request cloning without storing it in the cache.

## Code Style

- Biome handles both linting and formatting (spaces, 2-width indent, double quotes, semicolons, ES5 trailing commas, LF line endings).
- `useImportType` is enforced — use `import type` for type-only imports.

## Commit Messages

This project uses `release-please` (via GitHub Actions) for automated versioning. Releases are created automatically; there is no local release command.

release-please uses conventional commit semantics for version bumps:

| Type / Pattern | Release |
|---|---|
| `feat:` | **minor** |
| `fix:` | **patch** |
| `BREAKING CHANGE` footer or `!` suffix (e.g. `feat!:`) | **major** |
| `refactor`, `style`, `types`, `revert`, `docs`, `chore`, `ci`, `test`, `build`, `perf` | included in next release if one is triggered, but do not trigger a release on their own |

Choose the commit type carefully. Only `feat` and `fix` (plus breaking changes) trigger version bumps.

## Dependencies

- **`cache-control-parser`** — Parses `Cache-Control` headers for ISR
- **`cbor2`** — CBOR serialization for ISR disk persistence
- **`debug`** — Structured debug logging (namespace: `@wyattjoh/astro-bun-adapter:*`)
- **`mrmime`** — MIME type lookup for static file serving

After changing a dependency, run `bun install` and commit `bun.lock` with `package.json`. Keep its `lockfileVersion` at 1: Bun 1.3.13 cannot read version 2, which newer releases write when they create the file from scratch. They keep version 1 when they update an existing file, so do not delete it to regenerate it. `src/ci.test.ts` checks this. A version bump by release-please does not touch the file.

The `astro` peer range covers Astro 6 and 7 (`^6.3.1 || ^7.1.3`). Dependabot raises it together with the `astro` dev dependency, which drops older majors from a release without a code change (this happened in 2.1.2). `src/package.test.ts` fails when that happens: restore the range unless the drop is intended.

`engines.bun` starts at 1.0.27, the first release that renders `.astro` pages. Older ones cannot stream an async iterable `Response` body. CI tests from 1.3.13.

## Build Output

- `dist/` contains TypeScript declarations and bundled JS (from `bunup`)
- Package exports: `.` → `dist/index.js`, `./server.js` → `dist/server.js`, `./cache` → `dist/cache.js`

## Keeping Docs in Sync

When making changes that add, remove, or alter user-facing behavior (new options, new features, changed defaults, new environment variables, architectural changes, etc.), **always** update:

- **`README.md`** — Features list, ISR section, environment variables, or any other section affected by the change.
- **`CLAUDE.md`** — Architecture descriptions, key design decisions, types list, dependencies, or any other section affected by the change.

Do this in the same commit as the code change, not as a follow-up.
