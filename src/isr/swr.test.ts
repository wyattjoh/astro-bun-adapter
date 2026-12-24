import { expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createISRHandler } from "./handler.ts";

test("a failed background refresh keeps the stale entry and allows a retry", async () => {
  const cacheDir = join(tmpdir(), crypto.randomUUID());
  let calls = 0;
  const isr = createISRHandler({
    origin: async () => {
      if (++calls === 2) throw new Error("background render failed");
      return new Response(String(calls), {
        headers: { "cache-control": "s-maxage=1, stale-while-revalidate=60" },
      });
    },
    cacheDir,
    buildId: "test",
    imageEndpointRoute: "/_image",
    maxByteSize: 1024,
    preFillMemoryCache: false,
  });
  const read = async () => {
    const res = await isr(new Request("http://localhost/page"), "/page");
    return [res.headers.get("x-astro-cache"), await res.text()];
  };
  try {
    expect(await read()).toEqual(["MISS", "1"]);
    await Bun.sleep(1100);
    // The test runner also fails on unhandled promise rejections.
    expect(await read()).toEqual(["STALE", "1"]);
    await Bun.sleep(10);
    expect(await read()).toEqual(["STALE", "1"]);
    await Bun.sleep(30);
    expect(await read()).toEqual(["HIT", "3"]);
    expect(calls).toBe(3);
  } finally {
    await isr.shutdown();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
