import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createISRHandler } from "./handler.ts";

test("shutdown flushes a cacheable body still being streamed", async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), "isr-shutdown-"));
  const request = new Request("http://localhost/page");
  let finish!: () => void;
  const options = {
    cacheDir,
    buildId: "test",
    preFillMemoryCache: false,
    maxByteSize: 1024,
    imageEndpointRoute: "/_image",
    origin: async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            finish = () => {
              controller.enqueue(new TextEncoder().encode("done"));
              controller.close();
            };
          },
        }),
        { headers: { "cache-control": "s-maxage=60" } }
      ),
  };
  const isr = createISRHandler(options);
  try {
    const body = (await isr(request, "/page")).text();
    const saving = isr.shutdown();
    await Bun.sleep(0);
    finish();
    expect(await body).toBe("done");
    await saving;
    const restarted = createISRHandler({
      ...options,
      origin: async () => new Response("unexpected render"),
    });
    const res = await restarted(request, "/page");
    expect(await res.text()).toBe("done");
    await restarted.shutdown();
  } finally {
    await isr.shutdown();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
