import { expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createISRHandler } from "./handler.ts";

const shared = { "cache-control": "s-maxage=60" };
const bytes = (text: string) => new TextEncoder().encode(text);

function testHandler(
  origin: () => Promise<Response>,
  cacheDir = join(tmpdir(), crypto.randomUUID()),
  maxByteSize = 1024
) {
  const isr = createISRHandler({
    origin,
    cacheDir,
    buildId: "test",
    imageEndpointRoute: "/_image",
    maxByteSize,
    preFillMemoryCache: false,
  });
  const read = async () => {
    const res = await isr(new Request("http://localhost/page"), "/page");
    return { cache: res.headers.get("x-astro-cache"), body: await res.text() };
  };
  return { isr, read, cacheDir };
}

function streamOf(...chunks: unknown[]) {
  return async () =>
    new Response(
      new ReadableStream({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      }),
      { headers: shared }
    );
}

const view = (text: string) => new DataView(bytes(text).buffer);
for (const [label, chunks] of Object.entries({
  "byte chunks": [bytes("hello "), bytes("world")],
  "a string": ["hello world"],
  strings: ["hello ", "world"],
  "an ArrayBuffer": [bytes("hello world").buffer],
  ArrayBuffers: [bytes("hello ").buffer, bytes("world").buffer],
  "a Buffer": [Buffer.from("hello world")],
  DataViews: [view("hello "), view("world")],
})) {
  test(`caches the body of ${label}, in memory and on disk`, async () => {
    const first = testHandler(streamOf(...chunks));
    try {
      expect((await first.read()).body).toBe("hello world");
      await Bun.sleep(20);
      const hit = { cache: "HIT", body: "hello world" };
      expect(await first.read()).toEqual(hit);
      await first.isr.shutdown();
      const reloaded = testHandler(streamOf(...chunks), first.cacheDir);
      expect(await reloaded.read()).toEqual(hit);
      await reloaded.isr.shutdown();
    } finally {
      await rm(first.cacheDir, { recursive: true, force: true });
    }
  });
}

test("counts string chunks against the byte budget", async () => {
  const { isr, read, cacheDir } = testHandler(
    streamOf("x".repeat(100)),
    undefined,
    10
  );
  try {
    await read();
    await Bun.sleep(20);
    expect((await read()).cache).toBe("MISS");
  } finally {
    await isr.shutdown();
    await rm(cacheDir, { recursive: true, force: true });
  }
});

test("copies chunks the origin may reuse", async () => {
  const chunk = bytes("AAAA");
  const { isr, read, cacheDir } = testHandler(streamOf(chunk));
  try {
    await read();
    await Bun.sleep(20);
    chunk.fill("B".charCodeAt(0));
    expect((await read()).body).toBe("AAAA");
  } finally {
    await isr.shutdown();
    await rm(cacheDir, { recursive: true, force: true });
  }
});

for (const [label, headers, maxByteSize] of [
  ["a no-store", { "cache-control": "no-store" }, 1024],
  ["an unmarked", {}, 1024],
  ["an oversized", { ...shared, "content-length": "5000" }, 1024],
  ["an over-budget chunked", shared, 50],
] as const) {
  test(`cancels ${label} background refresh that nobody reads`, async () => {
    let renders = 0;
    let cancelled = false;
    const { isr, read, cacheDir } = testHandler(
      async () => {
        if (++renders === 1) {
          return new Response("old", {
            headers: {
              "cache-control": "s-maxage=1, stale-while-revalidate=60",
            },
          });
        }
        return new Response(
          new ReadableStream<Uint8Array>({
            async pull(controller) {
              await Bun.sleep(1);
              controller.enqueue(new Uint8Array(10));
            },
            cancel() {
              cancelled = true;
            },
          }),
          { headers }
        );
      },
      undefined,
      maxByteSize
    );
    try {
      await read();
      await Bun.sleep(1100);
      expect((await read()).cache).toBe("STALE");
      for (let i = 0; i < 100 && !cancelled; i++) await Bun.sleep(10);
      expect(cancelled).toBe(true);
    } finally {
      await isr.shutdown();
      await rm(cacheDir, { recursive: true, force: true });
    }
  });
}
