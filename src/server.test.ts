import { afterAll, describe, expect, mock, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// ---------------------------------------------------------------------------
// Helpers for building a temp adapter dir with the files server.ts reads at
// import time (static-manifest.json and build-id).
// ---------------------------------------------------------------------------

function makeTempAdapterDir(
  manifestEntries: Record<string, unknown> = {},
  buildId = "test-build-id"
) {
  const base = join(
    tmpdir(),
    `server-test-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
  const serverDir = join(base, "server");
  const adapterSubDir = join(serverDir, ".astro-bun-adapter");
  mkdirSync(adapterSubDir, { recursive: true });
  mkdirSync(join(base, "client"), { recursive: true });

  writeFileSync(
    join(adapterSubDir, "static-manifest.json"),
    JSON.stringify(manifestEntries)
  );
  writeFileSync(join(adapterSubDir, "build-id"), buildId);

  return { base, serverDir, adapterSubDir };
}

// ---------------------------------------------------------------------------
// Set up mocks before any server.ts import.
// mock.module calls are hoisted by Bun's test runner so they run before
// module-level code in this file.
// ---------------------------------------------------------------------------

const { serverDir } = makeTempAdapterDir(
  {
    "/index.html": {
      headers: {
        // Headers are canonicalized to lowercase by generateStaticManifest.
        etag: '"abc123"',
        "content-type": "text/html",
        "content-length": "4",
        "cache-control": "public, max-age=86400, must-revalidate",
      },
      filePath: "index.html",
    },
    "/404.html": {
      headers: {
        etag: '"def456"',
        "content-type": "text/html",
        "content-length": "9",
        "cache-control": "public, max-age=86400, must-revalidate",
        "content-security-policy": "default-src 'self'",
      },
      filePath: "404.html",
    },
  },
  "test-build-id"
);
writeFileSync(join(serverDir, "..", "client", "404.html"), "not found");

const mockLogger = {
  info: mock((_msg: string) => {}),
  error: mock((_msg: string) => {}),
  warn: mock((_msg: string) => {}),
  debug: mock((_msg: string) => {}),
};

const mockApp = {
  adapterLogger: mockLogger,
  manifest: {
    buildClientDir: pathToFileURL(`${join(serverDir, "..", "client")}/`),
    buildServerDir: pathToFileURL(`${serverDir}/`),
    base: "/",
    serverIslandRoutePrefix: "/custom/slots/",
    allowedDomains: [
      { hostname: "example.com" },
      { hostname: "port.example.com", port: "8443" },
    ],
  },
  match: mock((_request: Request) => undefined),
  render: mock(async (request: Request) => {
    const url = new URL(request.url);
    if (url.pathname === "/products") {
      return new Response(url.search || "all", {
        headers: { "cache-control": "s-maxage=60" },
      });
    }
    if (url.pathname.startsWith("/_image")) {
      return new Response(url.search ? "image" : "page", {
        headers: { "cache-control": "public, max-age=60" },
      });
    }
    return new Response("rendered");
  }),
};

mock.module("virtual:@wyattjoh/astro-bun-adapter/config", () => ({
  adapterDir: ".astro-bun-adapter",
  host: "localhost",
  port: 4321,
  server: { idleTimeout: 0, maxRequestBodySize: 1024 },
  imageEndpointRoute: "/_image",
  isr: { maxByteSize: 1024, preFillMemoryCache: false },
}));

mock.module("astro/app/entrypoint", () => ({
  createApp: () => mockApp,
}));

mock.module("astro/env/setup", () => ({
  setGetEnv: mock((_fn: (key: string) => string | undefined) => {}),
}));

// ---------------------------------------------------------------------------
// Capture Bun.serve config without starting a real server.
// ---------------------------------------------------------------------------

let capturedServeConfig: Parameters<typeof Bun.serve>[0] | undefined;
const originalServe = Bun.serve.bind(Bun);
(Bun as { serve: unknown }).serve = (
  config: Parameters<typeof Bun.serve>[0]
) => {
  capturedServeConfig = config;
  return {
    stop: mock(() => Promise.resolve()),
    port: 4321,
    hostname: "localhost",
    development: false,
    id: "test-server",
    pendingRequests: 0,
    pendingWebSockets: 0,
    upgrade: mock(() => false),
    publish: mock(() => 0),
    reload: mock(() => {}),
    ref: mock(() => {}),
    unref: mock(() => {}),
    requestIP: mock(() => null),
    timeout: mock(() => {}),
  } as unknown as ReturnType<typeof Bun.serve>;
};

// ---------------------------------------------------------------------------
// Import server.ts after mocks are in place.
// ---------------------------------------------------------------------------

const signals = ["SIGTERM", "SIGINT"] as const;
const previous = signals.map((signal) => process.listeners(signal));
const serverModule = await import("./server.ts");
const listeners = signals.map((signal, i) =>
  process.listeners(signal).filter((fn) => !previous[i].includes(fn))
);
for (const [i, signal] of signals.entries()) {
  for (const fn of listeners[i]) process.off(signal, fn);
}

// Restore Bun.serve after import so other tests are unaffected.
(Bun as { serve: unknown }).serve = originalServe;

// ---------------------------------------------------------------------------
// Tests for buildImageCacheKey (pure function)
// ---------------------------------------------------------------------------

describe("buildImageCacheKey", () => {
  test("returns pathname when no known params present", () => {
    const params = new URLSearchParams("unknown=value&also=ignored");
    expect(serverModule.buildImageCacheKey("/_image", params)).toBe("/_image");
  });

  test("keeps known image params in sorted order", () => {
    const params = new URLSearchParams("w=800&href=photo.jpg&f=webp&q=80");
    expect(serverModule.buildImageCacheKey("/_image", params)).toBe(
      "/_image?f=webp&href=photo.jpg&q=80&w=800"
    );
  });

  test("filters out unknown params alongside known ones", () => {
    const params = new URLSearchParams("w=100&token=secret&h=200");
    expect(serverModule.buildImageCacheKey("/_image", params)).toBe(
      "/_image?h=200&w=100"
    );
  });

  test("returns just pathname when params is empty", () => {
    const params = new URLSearchParams();
    expect(serverModule.buildImageCacheKey("/path", params)).toBe("/path");
  });

  test("handles all known params", () => {
    const params = new URLSearchParams(
      "background=white&f=png&fit=cover&h=400&href=img.jpg&position=center&q=90&w=800"
    );
    const key = serverModule.buildImageCacheKey("/_image", params);
    expect(key).toBe(
      "/_image?background=white&f=png&fit=cover&h=400&href=img.jpg&position=center&q=90&w=800"
    );
  });
});

// ---------------------------------------------------------------------------
// Tests for computeServerIslandsPrefix
// ---------------------------------------------------------------------------

describe("computeServerIslandsPrefix", () => {
  test("returns root prefix when base is '/'", () => {
    expect(serverModule.computeServerIslandsPrefix("/")).toBe(
      "/_server-islands/"
    );
  });

  test("inserts slash when base has no trailing slash (trailingSlash: 'never')", () => {
    // e.g. `base: "/docs"` with `trailingSlash: "never"` (or default "ignore")
    expect(serverModule.computeServerIslandsPrefix("/docs")).toBe(
      "/docs/_server-islands/"
    );
  });

  test("does not double the slash when base has a trailing slash (trailingSlash: 'always')", () => {
    expect(serverModule.computeServerIslandsPrefix("/docs/")).toBe(
      "/docs/_server-islands/"
    );
  });

  test("uses a custom route prefix with root and nested bases", () => {
    const prefix = "/api/islands/";
    expect(serverModule.computeServerIslandsPrefix("/", prefix)).toBe(prefix);
    for (const base of ["/docs", "/docs/"]) {
      expect(serverModule.computeServerIslandsPrefix(base, prefix)).toBe(
        "/docs/api/islands/"
      );
    }
  });

  test("matches the URL that Astro actually emits", () => {
    // Astro's runtime: `${base}${slash}_server-islands/${componentId}`
    // where `slash = base.endsWith("/") ? "" : "/"`.
    // Regression test: incoming request pathname must startWith the prefix.
    const prefix = serverModule.computeServerIslandsPrefix("/docs");
    expect("/docs/_server-islands/MyComponent.abc123".startsWith(prefix)).toBe(
      true
    );
  });
});

// ---------------------------------------------------------------------------
// Tests for computeImageEndpointPath
// ---------------------------------------------------------------------------

describe("computeImageEndpointPath", () => {
  test("returns the route unchanged when base is '/'", () => {
    expect(serverModule.computeImageEndpointPath("/", "/_image")).toBe(
      "/_image"
    );
  });

  test("prepends base without a trailing slash", () => {
    expect(serverModule.computeImageEndpointPath("/docs", "/_image")).toBe(
      "/docs/_image"
    );
  });

  test("prepends base with a trailing slash without doubling", () => {
    expect(serverModule.computeImageEndpointPath("/docs/", "/_image")).toBe(
      "/docs/_image"
    );
  });

  test("tolerates a route missing a leading slash", () => {
    expect(serverModule.computeImageEndpointPath("/docs", "_image")).toBe(
      "/docs/_image"
    );
  });

  test("matches the URL that Astro actually emits", () => {
    // Astro's service: joinPaths(BASE_URL, image.endpoint.route) -> `/docs/_image`
    const path = serverModule.computeImageEndpointPath("/docs", "/_image");
    expect("/docs/_image?href=photo.jpg&w=800".startsWith(path)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Tests for server module exports and Bun.serve invocation
// ---------------------------------------------------------------------------

describe("server module", () => {
  afterAll(() => {
    mock.restore();
  });

  test("registers a single shutdown handler even with ISR disabled", () => {
    expect(listeners[0]).toHaveLength(1);
    expect(listeners[1]).toHaveLength(1);
    expect(listeners[0][0]).toBe(listeners[1][0]);
  });

  test("exports handler function", () => {
    expect(typeof serverModule.handler).toBe("function");
  });

  test("forwards the ISR origin's client address to Astro", async () => {
    const request = new Request("http://localhost/page");
    await serverModule.handler(request, "192.0.2.1");
    expect(mockApp.render).toHaveBeenCalledWith(
      request,
      expect.objectContaining({ clientAddress: "192.0.2.1" })
    );
  });

  test("default export equals handler", () => {
    expect(serverModule.default).toBe(serverModule.handler);
  });

  test("Bun.serve was called during import", () => {
    expect(capturedServeConfig).toBeDefined();
  });

  test("passes server limits to Bun.serve, preserving zero", () => {
    expect(capturedServeConfig?.idleTimeout).toBe(0);
    expect(capturedServeConfig?.maxRequestBodySize).toBe(1024);
  });

  test("Bun.serve config includes a fetch function", () => {
    expect(typeof (capturedServeConfig as { fetch?: unknown })?.fetch).toBe(
      "function"
    );
  });
});

// ---------------------------------------------------------------------------
// Tests for ISR routing
// ---------------------------------------------------------------------------

const server = { requestIP: () => null };
const fetchHandler = (request: Request) =>
  (
    capturedServeConfig as unknown as {
      fetch: (req: Request, srv: typeof server) => Promise<Response>;
    }
  ).fetch(request, server);

describe("ISR routing", () => {
  async function get(path: string) {
    const response = await fetchHandler(new Request(`http://localhost${path}`));
    return {
      status: response.headers.get("x-astro-cache"),
      body: await response.text(),
    };
  }

  test("page queries bypass the cached page and each other", async () => {
    expect(await get("/products")).toEqual({ status: "MISS", body: "all" });
    const queries = ["?page=1", "?page=2", "?tag=a&tag=b"];
    const results = await Promise.all(queries.map((q) => get(`/products${q}`)));
    expect(results).toEqual(
      queries.map((body) => ({ status: "BYPASS", body }))
    );
    expect(await get("/products")).toEqual({ status: "HIT", body: "all" });
  });

  test("a trailing ? with no query shares the page's cache entry", async () => {
    await get("/products");
    expect(await get("/products?")).toEqual({ status: "HIT", body: "all" });
  });

  test("only the image endpoint gets normalized image query keys", async () => {
    expect((await get("/_image?href=photo.jpg&w=100")).status).toBe("MISS");
    expect((await get("/_image-gallery?page=2")).status).toBe("BYPASS");
  });

  test("an encoded ? in a page path cannot take an image's cache key", async () => {
    expect(await get("/_image%3Ff=webp%26w=20")).toEqual({
      status: "BYPASS",
      body: "page",
    });
    expect(await get("/_image?f=webp&w=20")).toEqual({
      status: "MISS",
      body: "image",
    });
  });
});

// ---------------------------------------------------------------------------
// Tests for malformed request URLs
// ---------------------------------------------------------------------------

describe("malformed request URLs", () => {
  for (const method of ["GET", "HEAD", "POST"]) {
    for (const path of ["/%E0%A4%A", "/%", "/%ff", "/_server-islands/%ZZ"]) {
      test(`returns 400 for ${method} ${path}`, async () => {
        const response = await fetchHandler(
          new Request(`http://localhost${path}`, { method })
        );
        expect(response.status).toBe(400);
      });
    }
  }

  test("returns 400 when the Host header yields an invalid URL", async () => {
    // Bun builds `request.url` from the raw Host header, so it is not
    // guaranteed to parse. `new Request()` would reject it, hence the stub.
    const response = await fetchHandler({
      url: "http://a b/",
      method: "GET",
      headers: new Headers(),
    } as Request);
    expect(response.status).toBe(400);
  });

  test("still renders valid percent-encoded paths", async () => {
    const response = await fetchHandler(
      new Request("http://localhost/caf%C3%A9%20menu")
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("rendered");
  });
});

// ---------------------------------------------------------------------------
// Tests for server island routing
// ---------------------------------------------------------------------------

describe("server island routing", () => {
  const server = { requestIP: () => null };

  test("bypasses ISR under the manifest's route prefix", async () => {
    const response = await (
      capturedServeConfig as unknown as {
        fetch: (req: Request, srv: typeof server) => Promise<Response>;
      }
    ).fetch(new Request("http://localhost/custom/slots/Island"), server);
    expect(response.headers.get("x-astro-cache")).toBe("BYPASS");
  });
});

// ---------------------------------------------------------------------------
// Tests for prerendered error pages
// ---------------------------------------------------------------------------

describe("prerendered error pages", () => {
  for (const [name, method, path] of [
    ["an ISR render", "GET", "/missing-isr"],
    ["a passthrough render", "POST", "/missing-post"],
    ["a server island render", "GET", "/custom/slots/Missing"],
  ]) {
    test(`${name} reads the page from disk`, async () => {
      const url = `http://localhost${path}`;
      await fetchHandler(new Request(url, { method }));
      const calls = mockApp.render.mock.calls as unknown as [
        Request,
        { prerenderedErrorPageFetch: (url: string) => Promise<Response> },
      ][];
      const options = calls.find(([request]) => request.url === url)?.[1];
      // Nothing listens on this origin, so only a disk read can succeed.
      const fetchPage = options?.prerenderedErrorPageFetch;
      const page = await fetchPage?.("http://localhost/404.html");
      expect(await page?.text()).toBe("not found");
      expect(page?.headers.get("content-security-policy")).toBe(
        "default-src 'self'"
      );
      // They describe the page's own URL, not the missing one.
      expect(page?.headers.has("cache-control")).toBe(false);
      expect(page?.headers.has("etag")).toBe(false);

      const none = await fetchPage?.("http://localhost/500.html");
      expect(none?.status).toBe(404);
    });
  }
});

// ---------------------------------------------------------------------------
// Tests for client address resolution
// ---------------------------------------------------------------------------

describe("client address", () => {
  const socket = "192.0.2.10";
  const visitor = "203.0.113.7";
  const server = { requestIP: () => ({ address: socket }) };
  let sequence = 0;

  async function addressFor(
    method: string,
    path: string,
    headers: Record<string, string> = {}
  ) {
    const url = `http://localhost${path}-${sequence++}`;
    await (
      capturedServeConfig as unknown as {
        fetch: (req: Request, srv: typeof server) => Promise<Response>;
      }
    ).fetch(new Request(url, { method, headers }), server);
    const calls = mockApp.render.mock.calls as unknown as [
      Request,
      { clientAddress?: string },
    ][];
    return calls.find(([request]) => request.url === url)?.[1].clientAddress;
  }

  const forwarded = (extra: Record<string, string>) => ({
    "x-forwarded-for": `${visitor}, 10.0.0.1`,
    ...extra,
  });

  const renders = [
    ["an ISR render", "GET", "/page"],
    ["a passthrough render", "POST", "/form"],
    ["a server island render", "GET", "/custom/slots/Island"],
  ];

  for (const [name, method, path] of renders) {
    test(`${name} gets the socket address on a direct request`, async () => {
      expect(await addressFor(method, path)).toBe(socket);
    });

    test(`${name} gets the forwarded address for an allowed host`, async () => {
      const headers = forwarded({ "x-forwarded-host": "example.com" });
      expect(await addressFor(method, path, headers)).toBe(visitor);
    });

    test(`${name} ignores X-Forwarded-For for an untrusted host`, async () => {
      const headers = forwarded({ "x-forwarded-host": "evil.test" });
      expect(await addressFor(method, path, headers)).toBe(socket);
    });

    test(`${name} ignores X-Forwarded-For without a forwarded host`, async () => {
      const headers = forwarded({ host: "example.com" });
      expect(await addressFor(method, path, headers)).toBe(socket);
    });
  }

  test("counts X-Forwarded-Port for a pattern that names a port", async () => {
    const host = { "x-forwarded-host": "port.example.com" };
    const allowed = forwarded({ ...host, "x-forwarded-port": "8443" });
    const refused = forwarded({ ...host, "x-forwarded-port": "9000" });
    expect(await addressFor("GET", "/port", allowed)).toBe(visitor);
    expect(await addressFor("GET", "/port", refused)).toBe(socket);
  });
});
