import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startStubServer } from "./fixtures/start-stub-server.ts";
import { generateStaticManifest } from "./manifest.ts";

/** Client output with pages as each `build.format` names them. */
const files = {
  "index.html": "home",
  "about/index.html": "about",
  "flat.html": "flat",
  "v1.2/index.html": "version",
  "_draft/index.html": "draft",
  "404.html": "404",
  "hello.txt": "hello",
  // A public directory named like the base.
  "docs/guide/index.html": "nested guide",
  "docs/routed/index.html": "nested routed",
};

/** Write the client output and its manifest, then serve it. */
async function startSite(env: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), "server-trailing-slash-"));
  for (const [path, body] of Object.entries(files)) {
    await Bun.write(join(root, path), body);
  }
  await generateStaticManifest(
    root,
    root,
    "_astro",
    { "/about": { "content-security-policy": "default-src 'self'" } },
    "max-age=1"
  );
  await Bun.write(join(root, "build-id"), "test");
  const { child, get } = await startStubServer(root, env);
  const stop = async () => {
    child.kill("SIGKILL");
    await child.exited;
    await rm(root, { recursive: true, force: true });
  };
  return { get, stop };
}

/** What the stub app renders, for a path left to Astro. */
const ASTRO = "page";

const settings = {
  ignore: { bare: true, slashed: true },
  always: { bare: false, slashed: true },
  never: { bare: true, slashed: false },
};

for (const [trailingSlash, serves] of Object.entries(settings)) {
  for (const prefix of ["", "/docs"]) {
    describe(`trailingSlash ${trailingSlash} with base ${prefix || "/"}`, () => {
      let server: Awaited<ReturnType<typeof startSite>>;

      beforeAll(async () => {
        const slash = trailingSlash === "always" ? "/" : "";
        server = await startSite({
          // Astro ends the base with a slash when `trailingSlash` is "always".
          FIXTURE_BASE: prefix + slash || "/",
          FIXTURE_TRAILING_SLASH: trailingSlash,
          FIXTURE_REDIRECTS: trailingSlash,
          FIXTURE_ROUTE: `/docs/routed${slash}`,
        });
      });

      afterAll(() => server?.stop());

      const get = (path: string) => server.get(path, { redirect: "manual" });
      const body = async (path: string) => (await get(path)).text();

      for (const page of ["about", "flat", "404"]) {
        test(`serves /${page} in the form the setting allows`, async () => {
          expect(await body(`${prefix}/${page}`)).toBe(
            serves.bare ? page : ASTRO
          );
          expect(await body(`${prefix}/${page}/`)).toBe(
            serves.slashed ? page : ASTRO
          );
        });
      }

      test.if(trailingSlash !== "ignore")(
        "passes on Astro's redirect to the canonical form",
        async () => {
          const bare = `${prefix}/about`;
          const [other, canonical] = serves.bare
            ? [`${bare}/`, bare]
            : [bare, `${bare}/`];
          const response = await get(other);
          expect(response.status).toBe(301);
          expect(response.headers.get("location")).toBe(canonical);
          expect(response.headers.get("x-astro-cache")).toBe("BYPASS");
        }
      );

      test("serves the index at the root and at the base", async () => {
        expect(await body("/")).toBe("home");
        expect(await body(`${prefix}/`)).toBe("home");
        expect(await body(prefix)).toBe("home");
      });

      test("serves real files at their own path only", async () => {
        expect(await body(`${prefix}/hello.txt`)).toBe("hello");
        expect(await body(`${prefix}/hello.txt/`)).toBe(ASTRO);
        expect(await body(`${prefix}/about/index.html`)).toBe("about");
        expect(await body(`${prefix}/about/index.html/`)).toBe(ASTRO);
        expect(await body(`${prefix}/flat.html`)).toBe("flat");
        expect(await body(`${prefix}/404.html`)).toBe("404");
      });

      test("keeps a page where Astro would not redirect", async () => {
        // Astro adds no slash after a file extension.
        expect(await body(`${prefix}/v1.2`)).toBe("version");
        expect(await body(`${prefix}/v1.2/`)).toBe(
          serves.slashed ? "version" : ASTRO
        );
      });

      // Astro leaves paths that start with an underscore alone.
      test.if(!prefix)("serves both forms of an underscore path", async () => {
        expect(await body("/_draft")).toBe("draft");
        expect(await body("/_draft/")).toBe("draft");
      });

      test("leaves repeated slashes to Astro", async () => {
        expect(await body("/docs//")).toBe(ASTRO);
        expect(await body(`${prefix}/about//`)).toBe(ASTRO);
        expect(await body("//evil.test/")).toBe(ASTRO);
      });

      test("keeps headers, HEAD and 304 at the canonical URL", async () => {
        const path = `${prefix}/about${serves.slashed ? "/" : ""}`;
        const head = await server.get(path, { method: "HEAD" });
        expect(head.headers.get("x-astro-cache")).toBe("STATIC");
        expect(head.headers.get("content-security-policy")).toBe(
          "default-src 'self'"
        );
        const cached = await server.get(path, {
          headers: { "if-none-match": head.headers.get("etag") ?? "" },
        });
        expect(cached.status).toBe(304);
      });

      if (!prefix) return;

      test("serves both forms without the base, where a redirect would lose it", async () => {
        expect(await body("/about")).toBe("about");
        expect(await body("/about/")).toBe("about");
        expect(await body("/docs/guide")).toBe("nested guide");
        expect(await body("/docs/guide/")).toBe("nested guide");
      });

      test("a route wins in both forms over a page that only matches without the base", async () => {
        expect(await body("/docs/routed")).toBe(ASTRO);
        // "ignore" matches both forms in Astro, which the stub does not model.
        if (trailingSlash === "ignore") return;
        expect(await body("/docs/routed/")).toBe(ASTRO);
      });
    });
  }
}

// A custom fetch handler that leaves out Astro's trailing-slash redirect answers
// a prerendered path with a 404, or throws on Astro 6.
for (const redirects of ["none", "throw"]) {
  for (const trailingSlash of ["always", "never"]) {
    test(`serves both forms if Astro does not redirect (${trailingSlash}, ${redirects})`, async () => {
      const server = await startSite({
        FIXTURE_TRAILING_SLASH: trailingSlash,
        FIXTURE_REDIRECTS: redirects,
      });
      try {
        for (const path of ["/about", "/about/"]) {
          const response = await server.get(path);
          expect(await response.text()).toBe("about");
          expect(response.headers.get("x-astro-cache")).toBe("STATIC");
        }
      } finally {
        await server.stop();
      }
    });
  }
}
