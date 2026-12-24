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
