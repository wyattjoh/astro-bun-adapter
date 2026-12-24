import { expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createISRHandler } from "./handler.ts";

const shared = { "cache-control": "s-maxage=60" };
for (const [label, headers] of Object.entries({
  unmarked: {},
  noStore: { "cache-control": "no-store" },
  disabled: { "cache-control": "s-maxage=0" },
  events: { ...shared, "content-type": "text/event-stream; charset=utf-8" },
  oversized: { ...shared, "content-length": "5" },
  chunked: shared,
})) {
  test(`a second request need not wait for an open ${label} stream`, async () => {
    const cacheDir = join(tmpdir(), crypto.randomUUID());
    let finish!: () => void;
    let calls = 0;
    const isr = createISRHandler({
      origin: async () => {
        if (++calls > 1) return new Response("second");
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new TextEncoder().encode("first"));
              finish = () => controller.close();
            },
          }),
          { headers }
        );
      },
      cacheDir,
      buildId: "test",
      imageEndpointRoute: "/_image",
      maxByteSize: label === "oversized" || label === "chunked" ? 4 : 1024,
      preFillMemoryCache: false,
    });
    const read = async () =>
      (await isr(new Request("http://localhost/page"), "/page")).text();
    const first = await isr(new Request("http://localhost/page"), "/page");
    const body = first.text();
    const next = read();
    try {
      expect(
        await Promise.race([next, Bun.sleep(500).then(() => "blocked")])
      ).toBe("second");
    } finally {
      finish();
      expect(await body).toBe("first");
      await next;
      await isr.shutdown();
      await rm(cacheDir, { recursive: true, force: true });
    }
  });
}
