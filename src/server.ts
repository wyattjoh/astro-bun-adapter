import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  adapterDir as adapterDirRelative,
  host as configHost,
  port as configPort,
  imageEndpointRoute,
  isr as isrConfig,
  server as serverOptions,
} from "virtual:@wyattjoh/astro-bun-adapter/config";
import { App } from "astro/app";
import { createApp } from "astro/app/entrypoint";
import { setGetEnv } from "astro/env/setup";
import { registerCache } from "./cache.ts";
import { CACHE_HEADER } from "./constants.ts";
import { createISRHandler } from "./isr/handler.ts";
import type { ISRHandler, ManifestEntry } from "./types.ts";

// Required for astro:env/server to resolve env vars at runtime.
setGetEnv((key) => process.env[key]);

/** Known Astro image endpoint query parameters, pre-sorted for deterministic output. */
const IMAGE_PARAMS = [
  "background",
  "f",
  "fit",
  "h",
  "href",
  "position",
  "q",
  "w",
];

/**
 * Build a deterministic cache key for image endpoint requests by normalizing
 * query parameters -- only known image params are kept, in sorted order.
 */
export function buildImageCacheKey(
  pathname: string,
  params: URLSearchParams
): string {
  const normalized = new URLSearchParams();
  for (const key of IMAGE_PARAMS) {
    const value = params.get(key);
    if (value !== null) normalized.set(key, value);
  }
  const qs = normalized.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/** Astro requires the route prefix to have leading and trailing slashes. */
export function computeServerIslandsPrefix(
  base: string,
  routePrefix = "/_server-islands/"
): string {
  return `${base.endsWith("/") ? base.slice(0, -1) : base}${routePrefix}`;
}

/**
 * Compute the runtime image endpoint path by joining `base` with the
 * image endpoint route. Astro emits image URLs as
 * `joinPaths(BASE_URL, image.endpoint.route)`, so the incoming pathname
 * is base-prefixed and must be matched against the same.
 */
export function computeImageEndpointPath(base: string, route: string): string {
  const baseWithoutTrailing = base.endsWith("/") ? base.slice(0, -1) : base;
  const routeWithLeadingSlash = route.startsWith("/") ? route : `/${route}`;
  return `${baseWithoutTrailing}${routeWithLeadingSlash}`;
}

/**
 * Remove `base` from a request pathname, matching whole segments. The static
 * manifest is keyed without it. A pathname outside the base is unchanged.
 */
function stripBase(pathname: string, base: string): string {
  const prefix = base.endsWith("/") ? base.slice(0, -1) : base;
  if (pathname === prefix) return "/";
  return pathname.startsWith(`${prefix}/`)
    ? pathname.slice(prefix.length)
    : pathname;
}

/** The first value of a comma-separated proxy header, if it has one. */
function firstHeaderValue(request: Request, name: string): string | undefined {
  return request.headers.get(name)?.split(",")[0].trim() || undefined;
}

/**
 * Resolve the visitor's address. `X-Forwarded-For` is only trusted when
 * `X-Forwarded-Host` matches `security.allowedDomains`, which is Astro's sign
 * that the request came through a configured proxy. Anything else gets the
 * socket address.
 */
function resolveClientAddress(
  request: Request,
  url: URL,
  socketAddress: string | undefined
): string | undefined {
  const forwardedFor = firstHeaderValue(request, "x-forwarded-for");
  const forwardedHost = firstHeaderValue(request, "x-forwarded-host");
  if (!forwardedFor || !forwardedHost) return socketAddress;

  // As in Astro, a forwarded port counts towards patterns that name a port.
  const port = firstHeaderValue(request, "x-forwarded-port");
  const hosts = port
    ? [`${forwardedHost.replace(/:\d+$/, "")}:${port}`, forwardedHost]
    : [forwardedHost];
  const protocols = [
    firstHeaderValue(request, "x-forwarded-proto"),
    url.protocol.slice(0, -1),
  ];
  const trusted = hosts.some((host) =>
    protocols.some(
      (protocol) =>
        protocol !== undefined &&
        App.validateForwardedHost(host, manifest.allowedDomains, protocol)
    )
  );
  return trusted ? forwardedFor : socketAddress;
}

/**
 * Find the server output directory this code runs from: the nearest parent that
 * holds the static manifest. Works from `entry.mjs` and from a nested chunk.
 */
function findServerDir(): string | undefined {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(dir, adapterDirRelative, "static-manifest.json"))) {
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
  return dir;
}

const app = createApp();
const logger = app.adapterLogger;
const { manifest } = app;

// Before Astro 7.5 the manifest holds the build machine's absolute paths. Only
// their relation to each other survives a move, so the server directory is
// located at runtime and the client directory is resolved from it.
const builtServerDir = fileURLToPath(manifest.buildServerDir);
const serverDir = findServerDir() ?? builtServerDir;
const clientDir = resolve(
  serverDir,
  relative(builtServerDir, fileURLToPath(manifest.buildClientDir))
);
const adapterDir = join(serverDir, adapterDirRelative);
// Astro versions before 7.5 omit serverIslandRoutePrefix from the manifest.
const {
  base,
  trailingSlash,
  serverIslandRoutePrefix,
}: {
  base: string;
  trailingSlash: "always" | "never" | "ignore";
  serverIslandRoutePrefix?: string;
} = manifest;

const manifestPath = join(adapterDir, "static-manifest.json");
const staticManifest = new Map<string, ManifestEntry>(
  Object.entries(JSON.parse(readFileSync(manifestPath, "utf-8")))
);

// Base-prefixed paths used for request routing. `base` may or may not
// end with `/` depending on `trailingSlash` config, and Astro emits
// both server-island and image endpoint URLs with `base` prepended.
const serverIslandsPrefix = computeServerIslandsPrefix(
  base,
  serverIslandRoutePrefix
);
const imageEndpointPath = computeImageEndpointPath(base, imageEndpointRoute);

/**
 * Answer Astro's request for a prerendered 404 or 500 page from disk. By default
 * Astro fetches the page over HTTP, and Astro 7 replaces an unlisted host with
 * `localhost` on the default port, where this server is not listening.
 */
async function prerenderedErrorPageFetch(url: string): Promise<Response> {
  const meta = staticManifest.get(stripBase(new URL(url).pathname, base));
  if (!meta) return new Response(null, { status: 404 });

  const headers = new Headers(meta.headers);
  // These describe the page's own URL, not the one that failed.
  for (const name of ["cache-control", "content-length", "etag"]) {
    headers.delete(name);
  }
  return new Response(Bun.file(join(clientDir, meta.filePath)), { headers });
}

/** Look up a file by its path, or a page by its route with or without a slash. */
function lookUp(
  path: string
): { meta: ManifestEntry; isPage: boolean } | undefined {
  // Pages are keyed without the slash. `//` is not the index.
  const key = /[^/]\/$/.test(path) ? path.slice(0, -1) : path;
  const meta = staticManifest.get(key);
  if (!meta) return undefined;
  const isPage = key !== `/${meta.filePath}`;
  // A file such as `/hello.txt` has no form with a slash.
  return isPage || key === path ? { meta, isPage } : undefined;
}

/**
 * Where Astro redirects an encoded pathname to follow `trailingSlash`, or the
 * pathname itself if it does not redirect. Mirrors its trailing-slash handler,
 * which skips internal paths and adds no slash after a file extension.
 */
function canonicalPathname(pathname: string): string {
  if (/^\/(?:[_@./]|$)/.test(pathname)) return pathname;
  if (trailingSlash === "never") return pathname.replace(/\/$/, "");
  if (trailingSlash === "ignore" || pathname.endsWith("/")) return pathname;
  return /\/[^/]+\.\w+$/.test(pathname) ? pathname : `${pathname}/`;
}

/**
 * Find the static file for a decoded request pathname, with or without the base.
 * `redirects` marks a page in the form `trailingSlash` does not allow, which
 * Astro should redirect. The index is served in both forms, and so are paths
 * without the base, which the redirect would lose.
 *
 * A proxy may strip the base, so a public directory named like it can match the
 * pathname as sent. Under the base that path belongs to a route if there is one.
 */
function findStaticFile(
  request: Request,
  url: URL,
  pathname: string
): { meta: ManifestEntry; redirects: boolean } | undefined {
  const canonical = canonicalPathname(url.pathname);
  const strippedPath = stripBase(pathname, base);
  const found = lookUp(strippedPath);
  if (found) {
    const servesBothForms =
      !found.isPage ||
      strippedPath === "/" ||
      (base !== "/" && strippedPath === pathname);
    return {
      meta: found.meta,
      redirects: !servesBothForms && canonical !== url.pathname,
    };
  }
  if (strippedPath === pathname) return undefined;

  const asSent = lookUp(pathname);
  if (!asSent) return undefined;
  // Astro only matches a route in the form it redirects to.
  const canonicalUrl = new URL(url);
  canonicalUrl.pathname = canonical;
  return app.match(new Request(canonicalUrl.href, request))
    ? undefined
    : { meta: asSent.meta, redirects: false };
}

/** Answer a request with a static file, or with a 304 if the client has it. */
function serveStatic(request: Request, meta: ManifestEntry): Response {
  const headers = new Headers(meta.headers);
  headers.set(CACHE_HEADER, "STATIC");

  if (request.headers.get("if-none-match") === headers.get("etag")) {
    headers.delete("Content-Length");
    headers.delete("Content-Type");
    return new Response(null, { status: 304, headers });
  }

  return new Response(Bun.file(join(clientDir, meta.filePath)), {
    status: 200,
    headers,
  });
}

/** SSR request handler. */
export const handler = async (
  request: Request,
  clientAddress?: string
): Promise<Response> => {
  return app.render(request, {
    addCookieHeader: true,
    routeData: app.match(request),
    clientAddress,
    prerenderedErrorPageFetch,
  });
};

export default handler;

// ISR handler -- only allocated when enabled.
let isr: ISRHandler | undefined;
if (isrConfig) {
  const buildId = readFileSync(join(adapterDir, "build-id"), "utf-8").trim();
  const cacheDir = isrConfig.cacheDir ?? join(adapterDir, "isr-cache");
  isr = createISRHandler({
    origin: handler,
    maxByteSize: isrConfig.maxByteSize,
    cacheDir,
    buildId,
    preFillMemoryCache: isrConfig.preFillMemoryCache,
    imageEndpointRoute: imageEndpointPath,
  });
  registerCache(isr.cache);
}

const port = Number(process.env.PORT || configPort || 4321);
const host =
  process.env.HOST ??
  (typeof configHost === "boolean"
    ? configHost
      ? "0.0.0.0"
      : "localhost"
    : configHost);

const server = Bun.serve({
  port,
  hostname: host,
  ...serverOptions,
  async fetch(request, server) {
    // Both calls throw on malformed input: `new URL()` when the Host header
    // yields an invalid URL, `decodeURIComponent()` on a bad percent-encoding.
    let url: URL;
    let pathname: string;
    try {
      url = new URL(request.url);
      pathname = decodeURIComponent(url.pathname);
    } catch {
      return new Response("Bad Request", { status: 400 });
    }

    const staticFile =
      request.method === "GET" || request.method === "HEAD"
        ? findStaticFile(request, url, pathname)
        : undefined;
    if (staticFile && !staticFile.redirects) {
      return serveStatic(request, staticFile.meta);
    }

    // Resolved once so ISR, island and passthrough renders all agree.
    const clientAddress = resolveClientAddress(
      request,
      url,
      server.requestIP(request)?.address
    );

    if (staticFile) {
      // A custom fetch handler may leave out Astro's trailing-slash redirect. The
      // path then has no route: Astro 7 answers 404 and Astro 6 throws.
      const response = await handler(request, clientAddress).catch(
        () => undefined
      );
      if (!response?.headers.has("location")) {
        await response?.body?.cancel();
        return serveStatic(request, staticFile.meta);
      }
      response.headers.set(CACHE_HEADER, "BYPASS");
      return response;
    }

    // Server island requests bypass ISR (encrypted query params are unique per request).
    if (pathname.startsWith(serverIslandsPrefix)) {
      const response = await handler(request, clientAddress);
      response.headers.set(CACHE_HEADER, "BYPASS");
      return response;
    }

    const isImageEndpoint = pathname === imageEndpointPath;
    // A pathname alone cannot identify a query-dependent page. Bypass
    // both the persistent cache and in-flight request coalescing. A decoded
    // `?` in a page path would collide with the image endpoint's query keys.
    if (
      !isr ||
      request.method !== "GET" ||
      (!isImageEndpoint && (url.search !== "" || pathname.includes("?")))
    ) {
      const response = await handler(request, clientAddress);
      response.headers.set(CACHE_HEADER, "BYPASS");
      return response;
    }

    const cacheKey = isImageEndpoint
      ? buildImageCacheKey(pathname, url.searchParams)
      : pathname;
    return isr(request, cacheKey, clientAddress);
  },
});

// The whole sequence stays under 10 seconds, Docker's default stop grace
// period: the drain, then the flush, which includes the wait on renders.
const shutdownTiming = {
  drainMs: 8_000,
  renderWaitMs: 500,
  flushMs: 1_000,
  // `bun run` forwards a signal its process group already received, so one
  // Ctrl-C arrives twice.
  repeatMs: 500,
  // Internal override so the shutdown tests need not wait out the deadlines.
  ...(Reflect.get(
    globalThis,
    Symbol.for("@wyattjoh/astro-bun-adapter:shutdown-timing")
  ) as object | undefined),
};

/** Wait at most `ms` for `work`. Logs and returns `false` if it fails or is late. */
async function settlesWithin(
  work: Promise<unknown>,
  ms: number,
  failure: string
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
  });
  try {
    await Promise.race([work, late]);
    return true;
  } catch (error) {
    console.warn(failure, error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Stop listening and wait for the requests already accepted. */
async function drain() {
  await server.stop();
  // Early Bun releases stop listening synchronously and return void.
  while (server.pendingRequests > 0) {
    await Bun.sleep(10);
  }
}

// Shared, so a second signal never starts another write of the index.
let flushing: Promise<boolean> | undefined;
function flush() {
  flushing ??= settlesWithin(
    isr?.shutdown(shutdownTiming.renderWaitMs) ?? Promise.resolve(),
    shutdownTiming.flushMs,
    "ISR cache flush failed during shutdown:"
  );
  return flushing;
}

let stoppingSince: number | undefined;
let forced = false;
async function shutdown() {
  // A later second signal stops waiting for requests.
  if (stoppingSince !== undefined) {
    if (performance.now() - stoppingSince < shutdownTiming.repeatMs) return;
    forced = true;
    await flush();
    process.exit(1);
  }
  stoppingSince = performance.now();

  // Long-lived streams must not block a deploy.
  const drained = await settlesWithin(
    drain(),
    shutdownTiming.drainMs,
    "Server shutdown: requests still open, closing their connections:"
  );
  if (!drained) void server.stop(true);
  const flushed = await flush();
  process.exit(forced || !flushed ? 1 : 0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

logger.info(`Server listening on http://${host}:${port}`);
