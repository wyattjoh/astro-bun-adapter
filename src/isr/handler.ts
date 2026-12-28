import { parse as parseCacheControl } from "cache-control-parser";
import debug from "debug";
import { CACHE_HEADER } from "../constants.ts";
import type { ISRCache, ISRCacheEntry, ISRHandler } from "../types.ts";
import { PersistentLRUCache } from "./cache.ts";

const log = debug("@wyattjoh/astro-bun-adapter:isr");

/** Check whether a cache key belongs to the image optimization endpoint. */
function isImageEndpointKey(key: string, route: string): boolean {
  return key === route || key.startsWith(`${route}?`);
}

/**
 * Cache-Control header applied to image endpoint responses. Astro's image
 * endpoint hardcodes `public, max-age=31536000` without `s-maxage`, so
 * without this override image responses would always bypass ISR.
 */
const IMAGE_CACHE_CONTROL =
  "public, max-age=31536000, s-maxage=31536000, stale-while-revalidate=86400";

/** ISR cannot satisfy directives that require a private cache or validation. */
function restricted(cc: ReturnType<typeof parseCacheControl>): boolean {
  return !!(cc.private || cc["no-store"] || cc["no-cache"]);
}

/** Why response headers forbid a shared entry, or `undefined` when they allow one. */
function declineReason(
  headers: [string, string][],
  cc: ReturnType<typeof parseCacheControl>
): string | undefined {
  // Path keys cannot distinguish variants, and cookies belong to one response.
  if (restricted(cc)) return "Cache-Control forbids it";
  if (headers.some(([name]) => name === "set-cookie")) return "Set-Cookie";

  // The adapter does not compress, so an unencoded body suits every client
  // whatever its Accept-Encoding says.
  const vary = headers.find(([name]) => name === "vary")?.[1];
  if (vary === undefined) return undefined;
  const encoded = headers.some(([name]) => name === "content-encoding");
  const onlyEncoding = vary
    .split(",")
    .every((field) => field.trim().toLowerCase() === "accept-encoding");
  return onlyEncoding && !encoded ? undefined : `Vary: ${vary}`;
}

/** Entry metadata for a response ISR may cache, decided from its status and headers before the body is read. */
function buildCacheMetadata(
  cacheKey: string,
  headers: [string, string][],
  response: Response,
  limit: number
): Omit<ISRCacheEntry, "body" | "cachedAt"> | undefined {
  const { status } = response;
  // Storing a server error would pin it and replace the last good entry.
  if (status >= 500) {
    log(`ISR not caching ${cacheKey} (status ${status})`);
    return undefined;
  }
  const ccHeader =
    headers.find(([name]) => name === "cache-control")?.[1] ?? "";
  const cc = parseCacheControl(ccHeader);
  const reason = declineReason(headers, cc);
  if (reason) {
    log(`ISR not caching ${cacheKey} (${reason})`);
    return undefined;
  }
  const sMaxAge = cc["s-maxage"];
  if (!sMaxAge || sMaxAge <= 0) return undefined;

  const type = response.headers.get("content-type")?.split(";", 1)[0].trim();
  if (
    type?.toLowerCase() === "text/event-stream" ||
    Number(response.headers.get("content-length")) > limit
  ) {
    return undefined;
  }
  const swr = cc["stale-while-revalidate"] ?? 0;

  return {
    headers,
    status,
    sMaxAge,
    swr,
  };
}

/**
 * Copy a stream chunk into bytes of its own. Bun streams also yield strings,
 * ArrayBuffers and views, and an origin may reuse the buffer it enqueued.
 */
function toBytes(chunk: unknown): Uint8Array {
  if (typeof chunk === "string") return new TextEncoder().encode(chunk);
  const view = ArrayBuffer.isView(chunk)
    ? new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength)
    : new Uint8Array(chunk as ArrayBuffer);
  // `Buffer.prototype.slice` shares memory, so slice a plain Uint8Array.
  return view.slice();
}

/** Stop reading the cache branch of a stream as soon as it exceeds the budget. */
async function readBody(response: Response, limit: number) {
  const reader = response.clone().body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = toBytes(value);
      size += chunk.byteLength;
      if (size > limit) {
        // Waiting for tee cancellation can block until the client finishes.
        void reader.cancel().catch(() => {});
        return undefined;
      }
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }
  if (chunks.length === 1) return chunks[0];
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

/** Possible ISR cache states attached to responses via the `x-astro-cache` header. */
type CacheStatus = "HIT" | "STALE" | "MISS" | "BYPASS";

/** Reconstruct a `Response` from a cached entry, attaching the `x-astro-cache` header. */
function responseFromEntry(
  entry: ISRCacheEntry,
  cacheStatus: CacheStatus
): Response {
  const response = new Response(entry.body, {
    status: entry.status,
    headers: entry.headers,
  });
  response.headers.set(CACHE_HEADER, cacheStatus);
  return response;
}

/** The dual-promise result of an SSR render: a streaming response and a cache entry. */
interface RenderResult {
  streaming: Promise<Response>;
  entry: Promise<ISRCacheEntry | undefined>;
}

/** Render a request via SSR, cache the result if eligible, and return both a streaming response and the cache entry promise. */
function renderToEntry(
  request: Request,
  handler: (request: Request) => Promise<Response>,
  cache: PersistentLRUCache,
  cacheKey: string,
  isCurrent: () => boolean,
  cacheStatus: CacheStatus,
  imageEndpointRoute: string
): RenderResult {
  const done = handler(request).then((response) => {
    // Capture clean headers and status before mutating the response with x-astro-cache.
    const headers: [string, string][] = Array.from(response.headers.entries());

    // When this is the image endpoint, override the cache-control header to ensure that
    // it is cacheable by ISR.
    if (isImageEndpointKey(cacheKey, imageEndpointRoute)) {
      for (let i = 0; i < headers.length; i++) {
        if (headers[i][0] === "cache-control") {
          if (restricted(parseCacheControl(headers[i][1]))) break;
          headers[i] = [headers[i][0], IMAGE_CACHE_CONTROL];
          break;
        }
      }
    }

    const metadata = buildCacheMetadata(
      cacheKey,
      headers,
      response,
      cache.maxByteSize
    );
    if (!metadata) {
      response.headers.set(CACHE_HEADER, cacheStatus);
      return { response, entryPromise: Promise.resolve(undefined) };
    }
    const buffering = readBody(response, cache.maxByteSize);
    const entryPromise = buffering.then(async (body) => {
      const entry = body && { ...metadata, body, cachedAt: Date.now() };
      // An expired render is not stored, but requests already waiting on it
      // still receive its entry rather than each rendering again.
      if (entry && isCurrent()) {
        log(
          `ISR cached ${cacheKey} (s-maxage=${entry.sMaxAge}, swr=${entry.swr})`
        );
        await cache.set(cacheKey, entry);
      }
      return entry;
    });

    // Add the cache status header to the original response.
    response.headers.set(CACHE_HEADER, cacheStatus);

    return { response, entryPromise };
  });

  return {
    streaming: done.then(({ response }) => response),
    entry: done.then(({ entryPromise }) => entryPromise),
  };
}

/** Options for creating an ISR handler. */
interface ISRHandlerOptions {
  origin: (request: Request, clientAddress?: string) => Promise<Response>;
  maxByteSize: number;
  cacheDir: string;
  buildId: string;
  preFillMemoryCache: boolean;
  imageEndpointRoute: string;
}

/** Create an ISR handler with LRU caching, stale-while-revalidate, and request coalescing. */
export function createISRHandler(options: ISRHandlerOptions): ISRHandler {
  const {
    origin: render,
    maxByteSize,
    cacheDir,
    buildId,
    preFillMemoryCache,
    imageEndpointRoute,
  } = options;
  const cache = new PersistentLRUCache({
    maxByteSize,
    cacheDir,
    buildId,
    preFillMemoryCache,
  });

  const revalidating = new Map<string, { expired: boolean }>();
  const inflight = new Map<string, Promise<ISRCacheEntry | undefined>>();

  function expire(key: string) {
    // Detach foreground work so the next request can render immediately.
    // Keep the background lock until its owner settles, but discard its write.
    inflight.delete(key);
    const refresh = revalidating.get(key);
    if (refresh) refresh.expired = true;
    return cache.delete(key);
  }

  const handler = (async (request, cacheKey, clientAddress) => {
    // The address belongs to this caller, even if a refresh clones the request.
    const origin = (req: Request) => render(req, clientAddress);
    const entry = await cache.get(cacheKey);
    if (entry) {
      const elapsed = Date.now() - entry.cachedAt;

      // Fresh — within s-maxage, serve directly from cache.
      if (elapsed < entry.sMaxAge * 1000) {
        log(`ISR cache HIT for ${cacheKey}`);
        return responseFromEntry(entry, "HIT");
      }

      // Stale — within the stale-while-revalidate window. Serve the
      // cached response immediately and kick off a background revalidation
      // (at most one per key at a time).
      if (elapsed < (entry.sMaxAge + entry.swr) * 1000) {
        log(`ISR cache STALE for ${cacheKey}, serving stale`);
        if (!revalidating.has(cacheKey)) {
          const refresh = { expired: false };
          revalidating.set(cacheKey, refresh);
          log(`ISR revalidating ${cacheKey}`);
          const result = renderToEntry(
            new Request(request.url, request),
            origin,
            cache,
            cacheKey,
            () => !refresh.expired,
            "STALE",
            imageEndpointRoute
          );
          // Nobody reads a refresh response, so cancel it. An unread stream
          // would leave an uncached render suspended. Not awaited: a tee branch
          // settles its cancel only when the other branch is done too.
          result.streaming
            .then((response) => response.body?.cancel())
            .catch(() => {});
          // No foreground caller awaits the streaming branch during refresh.
          // An origin failure rejects both promises.
          Promise.all([result.streaming, result.entry])
            .catch((error: unknown) =>
              log("ISR revalidation failed for %s: %O", cacheKey, error)
            )
            .finally(() => revalidating.delete(cacheKey));
        }
        return responseFromEntry(entry, "STALE");
      }

      // Beyond the SWR window — discard the stale entry and fall through
      // to a full re-render below.
      log(`ISR expired entry evicted for ${cacheKey}`);
      await expire(cacheKey);
    }

    // Cache miss — render via SSR, deduplicating concurrent requests for
    // the same cache key so only one render is in-flight at a time.
    log(`ISR cache MISS for ${cacheKey}`);
    const pending = inflight.get(cacheKey);
    if (!pending) {
      const result = renderToEntry(
        request,
        origin,
        cache,
        cacheKey,
        () => inflight.get(cacheKey) === result.entry,
        "MISS",
        imageEndpointRoute
      );
      inflight.set(cacheKey, result.entry);
      // The first caller sees a failed render through `streaming`. Swallow it
      // here, otherwise the unhandled rejection takes the whole process down.
      result.entry
        .catch(() => {})
        .finally(() => {
          // An expiration may have started a newer render for this same key.
          if (inflight.get(cacheKey) === result.entry) {
            inflight.delete(cacheKey);
          }
        });

      // First caller gets the streaming response.
      return result.streaming;
    }

    // Subsequent callers wait for the cache entry.
    const cached = await pending;
    if (cached) return responseFromEntry(cached, "MISS");

    // Not cacheable — fall through to direct SSR.
    log(`ISR BYPASS for ${cacheKey} (not cacheable)`);
    const response = await origin(request);
    response.headers.set(CACHE_HEADER, "BYPASS");
    return response;
  }) as ISRHandler;

  handler.shutdown = async (renderWaitMs = 500) => {
    // The response can finish before its cloned body reaches cache.set(). The
    // wait is bounded because a render may never end, and the index must still
    // be written.
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.allSettled(inflight.values()),
      new Promise((resolve) => {
        timer = setTimeout(resolve, renderWaitMs);
      }),
    ]);
    clearTimeout(timer);
    await cache.save();
  };
  handler.cache = {
    expire,
    expireAll: async () => {
      const deletes: Promise<void>[] = [];
      const stored = await cache.keys();
      // Cold renders do not have a persisted key yet.
      const keys = new Set([
        ...stored,
        ...inflight.keys(),
        ...revalidating.keys(),
      ]);
      for (const key of keys) {
        if (isImageEndpointKey(key, imageEndpointRoute)) {
          continue;
        }
        deletes.push(expire(key));
      }
      await Promise.all(deletes);
    },
  } satisfies ISRCache;

  return handler;
}
