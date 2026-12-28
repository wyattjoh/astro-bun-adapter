# @wyattjoh/astro-bun-adapter

An Astro adapter that runs your SSR site on Bun using `Bun.serve`.

## Installation

```bash
bun add @wyattjoh/astro-bun-adapter astro
```

**Requirements:** Astro 6 (`>=6.3.1`) or Astro 7 (`>=7.1.3`), Bun `>=1.0.27`, and Node `>=22.12.0` (needed for the build-time integration, which runs under Node).

> **v2.0.0 Breaking Change:** This version requires Astro 6 or later. If you are using Astro 5, use v1.x of this adapter.

CI tests the oldest supported and the newest compatible releases of Astro 6 and Astro 7 on Bun 1.3.13 and the latest stable Bun. These test versions do not change the package requirements.

> **Note:** The `@wyattjoh/astro-bun-adapter/server.js` subpath is exported only so Astro can resolve it as the adapter's `serverEntrypoint`. It is not a public API -- importing it directly starts `Bun.serve` as a side effect and should be avoided.

## Usage

```js
// astro.config.mjs
import { defineConfig } from "astro/config";
import bun from "@wyattjoh/astro-bun-adapter";

export default defineConfig({
  output: "server",
  adapter: bun(),
});
```

Build the site and start the generated server with Bun. Deploy the client and server output together, including the hidden `server/.astro-bun-adapter` directory. The output can run from a different path or machine than the one that built it. Keep the layout and names inside it, and install the runtime dependencies next to it.

```bash
bun run build
bun run ./dist/server/entry.mjs
```

On `SIGTERM` or `SIGINT`, the server stops accepting connections, waits up to 8 seconds for active requests to finish, then flushes the ISR cache if enabled. Requests still open after that, such as event streams, have their connections closed and a warning is logged. The process exits with status 0 once the cache is flushed, and status 1 if the flush fails or takes more than a second. A second signal stops waiting: it flushes and exits with status 1. A repeat within 500 ms of the first signal is ignored, because `bun run` delivers one Ctrl-C twice. The whole sequence fits inside Docker's default 10 second stop grace period.

## Features

- **All output modes** — `static`, `server`, and `hybrid` are all supported.
- **Optimized static serving** — Pre-rendered pages and static assets are served directly from a build-time manifest with ETag/304 support. Vite-hashed assets (`/_astro/*`) get immutable 1-year cache headers; other static assets default to 24-hour must-revalidate (configurable via [`staticCacheControl`](#static-cache-control)). Pre-rendered HTML pages are accessible via clean URLs (e.g. `/about` serves `/about/index.html`) that follow [`trailingSlash`](https://docs.astro.build/en/reference/configuration-reference/#trailingslash): `"ignore"` serves `/about` and `/about/`, `"always"` serves `/about/` and redirects `/about`, and `"never"` serves `/about` and redirects `/about/`. The index page and paths without the `base` are served in both forms, and so is a page that Astro does not redirect, such as `/v1.2` under `"always"`. With `base` set, files are served under it and also without it, for a proxy that strips the base. If a public directory has the same name as the base, a path that starts with that name is read as under the base first. Static responses include an `x-astro-cache: STATIC` header.
- **Server islands** — Island requests bypass ISR. The adapter respects `base` and, on Astro 7.5 and later, [`serverIslands.routePrefix`](https://docs.astro.build/en/reference/configuration-reference/#serverislandsrouteprefix). Earlier versions keep the default `/_server-islands/` prefix.
- **Custom error pages** — Prerendered `404.astro` and `500.astro` pages are read from disk, with their route-level headers but without static `Cache-Control` and `ETag` headers.
- **Route-level headers** — When Astro's `staticHeaders` adapter feature is enabled, per-route headers (e.g. `Content-Security-Policy`) are included in static responses.
- **Server limits** — `Bun.serve`'s `idleTimeout` and `maxRequestBodySize` can be set with the `server` option.
- **ISR (Incremental Static Regeneration)** — Optional two-tier cache for SSR responses. See [ISR](#isr-incremental-static-regeneration) below.

## Server limits

Use `server` to configure the standalone [Bun server](https://bun.com/docs/runtime/http/server#idletimeout). Omit either option to keep your Bun version's default. These settings do not affect `astro dev`.

```js
adapter: bun({
  server: {
    idleTimeout: 60, // seconds without sending or receiving data
    maxRequestBodySize: 8 * 1024 * 1024, // bytes
  },
}),
```

`idleTimeout` accepts integers from 0 to 255. Use 0 to disable the idle timeout. `maxRequestBodySize` accepts non-negative whole numbers of bytes.

Bun 1.3.13 and earlier releases may enforce `maxRequestBodySize` only when the request sends `Content-Length`, so do not rely on it there as protection against large uploads. Bun 1.4.4 and later also enforce it for chunked uploads.

## Static Cache Control

By default, non-hashed static assets are served with `Cache-Control: public, max-age=86400, must-revalidate`. You can override this with the `staticCacheControl` option:

```js
adapter: bun({
  staticCacheControl: "public, max-age=3600, must-revalidate",
}),
```

Hashed assets under `/_astro/` always use `public, max-age=31536000, immutable` regardless of this setting. Route-level headers from `staticHeaders` still take precedence over `staticCacheControl`.

## ISR (Incremental Static Regeneration)

Enable ISR to cache SSR responses using an in-memory LRU backed by persistent disk storage. Cached responses are served according to `Cache-Control` semantics (`s-maxage` and `stale-while-revalidate`).

```js
// astro.config.mjs
import { defineConfig } from "astro/config";
import bun from "@wyattjoh/astro-bun-adapter";

export default defineConfig({
  output: "server",
  adapter: bun({ isr: true }),
});
```

ISR checks cache eligibility before cloning the response. Event streams (`text/event-stream`) bypass buffering even with a positive `s-maxage`. If a response exceeds `maxByteSize`, ISR stops buffering its copy and the original response continues to the client. A background refresh has no client, so ISR cancels its response once it has what it needs for the cache.

To customize ISR options:

```js
adapter: bun({
  isr: {
    maxByteSize: 100 * 1024 * 1024, // In-memory budget (default: 50 MB)
    cacheDir: "/tmp/my-cache",       // Disk cache directory (default: dist/server/.astro-bun-adapter/isr-cache)
    preFillMemoryCache: false,       // Load disk cache into memory on startup (default: false)
  },
}),
```

- A custom `cacheDir` is used as written. A path computed in `astro.config.mjs` keeps the build machine's location, and a relative path resolves against the server's working directory. The default moves with the build output.
- Responses must include `Cache-Control: s-maxage=N` to be cached. Stale entries within the `stale-while-revalidate` window are served immediately while revalidating in the background.
- Only enable shared caching for public content. ISR keeps one entry per path, so responses with `Set-Cookie`, a `private`, `no-store`, or `no-cache` directive, or a `Vary` header are not cached, including at the image endpoint. The exception is `Vary: Accept-Encoding` on a response without `Content-Encoding`. Do not mark personalized pages as public even if some responses set cookies. The ISR debug namespace logs why a response was declined.
- Page requests with a non-empty query string bypass ISR. For example, `/products?page=2` renders independently of `/products` and `/products?page=1`. This includes tracking parameters such as `utm_source`. Page paths that contain an encoded `?` (`%3F`) bypass it too. The image endpoint retains its normalized query keys.
- Concurrent requests for the same cache key share one SSR render.
- Image endpoint responses are automatically ISR-cacheable (the adapter adds `s-maxage` to Astro's image `Cache-Control`).
- The cache survives restarts: evicted entries stay on disk and reload on demand. Each build gets its own cache namespace, and old caches are cleaned up automatically.
- ISR responses include an `x-astro-cache` header: `HIT`, `STALE`, `MISS`, or `BYPASS`.
- `Astro.clientAddress` is available on cache misses and during background revalidation when Bun supplies a peer address. Cache hits reuse the response across clients. Keep client-specific content out of shared cache entries.
- Behind a reverse proxy, `Astro.clientAddress` is the first `X-Forwarded-For` value when `X-Forwarded-Host` matches Astro's [`security.allowedDomains`](https://docs.astro.build/en/reference/configuration-reference/#securityalloweddomains), on every render. Otherwise it is the address of the connecting socket. Configure your proxy to overwrite these headers, and do not expose the server directly when `allowedDomains` is set: a client can then send them itself.

Responses with a 5xx status are never cached. If a background render throws or returns one, ISR keeps serving the previous entry within its stale window. A later request can retry the refresh. Enable the ISR debug namespace to inspect refresh errors.

### On-Demand Cache Expiration (Experimental)

> **Note:** This API is unstable and experimental. The function names and behavior may change in a future release without following semver.

You can expire individual ISR cache entries on demand using `unstable_expirePath`. The entry is deleted from the cache and will be lazily re-rendered on the next request.

```ts
import { unstable_expirePath, unstable_expireAll } from "@wyattjoh/astro-bun-adapter/cache";

// Expire a single path:
await unstable_expirePath("/blog/my-post");

// Expire all cached paths:
await unstable_expireAll();
```

Expiration also covers renders and background refreshes already in progress. Existing requests can finish with the earlier response. Subsequent requests can render immediately, and the old render cannot overwrite the new entry. `unstable_expireAll()` preserves image entries and pending image renders.

Both functions are no-ops when ISR is not enabled, so they're safe to call unconditionally.

## Environment Variables

- `PORT` — Override the server port (default: from Astro config or `4321`)
- `HOST` — Override the server hostname
- `DEBUG` — Enable debug logging via the [`debug`](https://www.npmjs.com/package/debug) package. Use `DEBUG=@wyattjoh/astro-bun-adapter:*` for all adapter logs, or target specific subsystems:
  - `@wyattjoh/astro-bun-adapter:isr` — ISR cache hits, misses, revalidations, and bypasses
  - `@wyattjoh/astro-bun-adapter:cache` — LRU cache internals (evictions, disk persistence, restore)
  - `@wyattjoh/astro-bun-adapter:expire` — On-demand cache expiration via `unstable_expirePath` / `unstable_expireAll`

## Acknowledgements

Inspired by [astro-bun-adapter](https://github.com/ido-pluto/astro-bun-adapter) by [@ido-pluto](https://github.com/ido-pluto).

## License

MIT
