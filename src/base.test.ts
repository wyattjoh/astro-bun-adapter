import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startStubServer } from "./fixtures/start-stub-server.ts";
import { generateStaticManifest } from "./manifest.ts";

/** Client output of a site whose public folder also has a `docs` directory. */
const files = {
  "index.html": "home",
  "about/index.html": "about",
  "hello.txt": "hello",
  "docsearch.txt": "docsearch",
  "_astro/app.abc123.js": "script",
  "docs/hello.txt": "nested hello",
  "docs/only.txt": "nested only",
  "docs/routed.txt": "nested routed",
};

// `base` ends with a slash when `trailingSlash` is "always".
for (const base of ["/docs", "/docs/"]) {
  describe(`static files with base ${base}`, () => {
    let root: string;
    let server: Awaited<ReturnType<typeof startStubServer>>;

    beforeAll(async () => {
      root = await mkdtemp(join(tmpdir(), "server-base-"));
      for (const [path, body] of Object.entries(files)) {
        await Bun.write(join(root, path), body);
      }
      await generateStaticManifest(
        root,
        root,
        "_astro",
        undefined,
        "max-age=1"
      );
      await Bun.write(join(root, "build-id"), "test");
      server = await startStubServer(root, { FIXTURE_BASE: base });
    });

    afterAll(async () => {
      server?.child.kill("SIGKILL");
      await server?.child.exited;
      await rm(root, { recursive: true, force: true });
    });

    for (const [path, body] of [
      ["/docs", "home"],
      ["/docs/", "home"],
      ["/docs/about", "about"],
      ["/docs/hello.txt", "hello"],
      ["/docs/_astro/app.abc123.js", "script"],
      ["/docs/docs/hello.txt", "nested hello"],
      // Without the base, for a proxy that strips it.
      ["/", "home"],
      ["/about", "about"],
      ["/hello.txt", "hello"],
      ["/docsearch.txt", "docsearch"],
      ["/docs/only.txt", "nested only"],
    ]) {
      test(`serves ${path}`, async () => {
        const response = await server.get(path);
        expect(await response.text()).toBe(body);
        expect(response.headers.get("x-astro-cache")).toBe("STATIC");
      });
    }

    test("only strips a whole path segment", async () => {
      const response = await server.get("/docshello.txt");
      expect(await response.text()).toBe("page");
    });

    test("a route wins over a public file that only matches without the base", async () => {
      const response = await server.get("/docs/routed.txt");
      expect(await response.text()).toBe("page");
      const nested = await server.get("/docs/docs/routed.txt");
      expect(await nested.text()).toBe("nested routed");
    });

    test("keeps immutable assets, HEAD and 304", async () => {
      const path = "/docs/_astro/app.abc123.js";
      const head = await server.get(path, { method: "HEAD" });
      expect(head.headers.get("x-astro-cache")).toBe("STATIC");
      expect(head.headers.get("cache-control")).toContain("immutable");
      const etag = head.headers.get("etag") ?? "";
      const cached = await server.get(path, {
        headers: { "if-none-match": etag },
      });
      expect(cached.status).toBe(304);
    });

    test("keeps the full path as the ISR key", async () => {
      const status = async (path: string) =>
        (await server.get(path)).headers.get("x-astro-cache");
      expect(await status("/docs/page")).toBe("MISS");
      expect(await status("/docs/page")).toBe("HIT");
      expect(await status("/page")).toBe("MISS");
    });
  });
}
