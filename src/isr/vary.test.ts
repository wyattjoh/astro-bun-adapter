import { expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createISRHandler } from "./handler.ts";

const shared = { "cache-control": "public, s-maxage=60" };
for (const [label, headers] of Object.entries({
  language: { ...shared, vary: "Accept-Language" },
  wildcard: { ...shared, vary: "*" },
  cookie: { ...shared, "set-cookie": "example=1" },
  private: { "cache-control": "Private, s-maxage=60" },
  noStore: { "cache-control": "s-maxage=60, no-store" },
  noCache: { "cache-control": "no-cache, s-maxage=60" },
  image: { "cache-control": "private, max-age=60" },
})) {
  test(`does not share ${label} responses across concurrent or later requests`, async () => {
    const path = label === "image" ? "/_image?w=100" : "/page";
    const cacheDir = join(tmpdir(), crypto.randomUUID());
    const isr = createISRHandler({
      origin: async (req) =>
        new Response(req.headers.get("Accept-Language"), { headers }),
      cacheDir,
      buildId: "test",
      imageEndpointRoute: "/_image",
      maxByteSize: 1024,
      preFillMemoryCache: false,
    });
    const read = async (lang: string) => {
      const req = new Request(`http://localhost${path}`, {
        headers: { "Accept-Language": lang },
      });
      const res = await isr(req, path);
      return res.text();
    };
    try {
      expect(await Promise.all([read("en"), read("fr")])).toEqual(["en", "fr"]);
      expect(await read("de")).toBe("de");
    } finally {
      await isr.shutdown();
      await rm(cacheDir, { recursive: true, force: true });
    }
  });
}

function varyHandler(headers: Record<string, string>) {
  const cacheDir = join(tmpdir(), crypto.randomUUID());
  let renders = 0;
  const isr = createISRHandler({
    origin: async () => new Response(`render-${++renders}`, { headers }),
    cacheDir,
    buildId: "test",
    imageEndpointRoute: "/_image",
    maxByteSize: 1024,
    preFillMemoryCache: false,
  });
  return {
    read: async (path: string) =>
      (await isr(new Request(`http://localhost${path}`), path)).text(),
    cleanup: async () => {
      await isr.shutdown();
      await rm(cacheDir, { recursive: true, force: true });
    },
  };
}

for (const path of ["/page", "/_image?w=100"]) {
  test(`shares an unencoded response that only varies on Accept-Encoding (${path})`, async () => {
    const { read, cleanup } = varyHandler({
      ...shared,
      vary: "accept-encoding, Accept-Encoding",
    });
    try {
      expect(await read(path)).toBe("render-1");
      expect(await read(path)).toBe("render-1");
    } finally {
      await cleanup();
    }
  });
}

for (const [label, headers] of Object.entries<Record<string, string>>({
  "an encoded response": {
    ...shared,
    vary: "Accept-Encoding",
    "content-encoding": "gzip",
  },
  "another Vary next to Accept-Encoding": {
    ...shared,
    vary: "Accept-Encoding, Accept-Language",
  },
  "an image with Vary": { vary: "Accept" },
  "an image with a cookie": { "set-cookie": "example=1" },
})) {
  test(`does not share ${label}`, async () => {
    const path = label.startsWith("an image") ? "/_image?w=100" : "/page";
    const { read, cleanup } = varyHandler({
      "cache-control": shared["cache-control"],
      ...headers,
    });
    try {
      expect(await read(path)).toBe("render-1");
      expect(await read(path)).toBe("render-2");
    } finally {
      await cleanup();
    }
  });
}

test("does not replace a stale entry with a refresh that sets a cookie", async () => {
  const cacheDir = join(tmpdir(), crypto.randomUUID());
  let renders = 0;
  const isr = createISRHandler({
    origin: async () => {
      const headers = new Headers({
        "cache-control": "s-maxage=1, stale-while-revalidate=60",
      });
      if (++renders > 1) headers.set("set-cookie", `sid=${renders}`);
      return new Response(`render-${renders}`, { headers });
    },
    cacheDir,
    buildId: "test",
    imageEndpointRoute: "/_image",
    maxByteSize: 1024,
    preFillMemoryCache: false,
  });
  const read = async () =>
    (await isr(new Request("http://localhost/page"), "/page")).text();
  try {
    await read();
    await Bun.sleep(1100);
    expect(await read()).toBe("render-1");
    await Bun.sleep(50);
    expect(await read()).toBe("render-1");
  } finally {
    await isr.shutdown();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
