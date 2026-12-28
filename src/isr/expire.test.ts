import { expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createISRHandler } from "./handler.ts";

for (const scope of ["path", "all"]) {
  for (const refresh of [false, true]) {
    test(`expire ${scope} during ${refresh ? "a refresh" : "a miss"} detaches the old render`, async () => {
      const cacheDir = join(tmpdir(), crypto.randomUUID());
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      let started!: () => void;
      const entered = new Promise<void>((resolve) => {
        started = resolve;
      });
      let version = "old";
      let renders = 0;
      const isr = createISRHandler({
        origin: async () => {
          const value = version;
          if (++renders === (refresh ? 2 : 1)) {
            started();
            await gate;
          }
          return new Response(value, {
            headers: {
              "cache-control": "s-maxage=1, stale-while-revalidate=60",
            },
          });
        },
        cacheDir,
        buildId: "test",
        maxByteSize: 1024,
        preFillMemoryCache: false,
        imageEndpointRoute: "/_image",
      });
      const read = async () =>
        (await isr(new Request("http://localhost/page"), "/page")).text();
      if (refresh) {
        expect(await read()).toBe("old");
        await Bun.sleep(1100);
      }
      const first = read();
      await entered;
      version = "new";
      if (scope === "path") await isr.cache.expire("/page");
      else await isr.cache.expireAll();
      const second = read();
      try {
        expect(
          await Promise.race([second, Bun.sleep(500).then(() => "blocked")])
        ).toBe("new");
        release();
        expect(await first).toBe("old");
        await Bun.sleep(25);
        expect(await read()).toBe("new");
        expect(renders).toBe(refresh ? 3 : 2);
      } finally {
        release();
        await Promise.all([first, second]);
        await isr.shutdown();
        await rm(cacheDir, { recursive: true, force: true });
      }
    });
  }
}

test("expireAll discards unfinished page bodies but keeps pending image renders", async () => {
  const cacheDir = join(tmpdir(), crypto.randomUUID());
  const finish: Array<() => void> = [];
  let version = "old";
  const isr = createISRHandler({
    origin: async () => {
      const headers = { "cache-control": "s-maxage=60" };
      if (version === "new") return new Response(version, { headers });
      return new Response(
        new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(version));
            finish.push(() => controller.close());
          },
        }),
        { headers }
      );
    },
    cacheDir,
    buildId: "test",
    maxByteSize: 1024,
    preFillMemoryCache: false,
    imageEndpointRoute: "/_image",
  });
  const read = (path: string) =>
    isr(new Request(`http://localhost${path}`), path);
  const image = "/_image?w=100";
  try {
    const pageBody = (await read("/page")).text();
    const imageBody = (await read(image)).text();
    await isr.cache.expireAll();
    version = "new";
    for (const close of finish.splice(0)) close();
    await Promise.all([pageBody, imageBody]);
    await Bun.sleep(10);
    expect(await (await read(image)).text()).toBe("old");
    expect(await (await read("/page")).text()).toBe("new");
  } finally {
    for (const close of finish) close();
    await isr.shutdown();
    await rm(cacheDir, { recursive: true, force: true });
  }
});

test("requests waiting on an expired render share it instead of rendering again", async () => {
  const cacheDir = join(tmpdir(), crypto.randomUUID());
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let renders = 0;
  const isr = createISRHandler({
    origin: async () => {
      const value = `render-${++renders}`;
      await gate;
      return new Response(value, {
        headers: { "cache-control": "s-maxage=60" },
      });
    },
    cacheDir,
    buildId: "test",
    maxByteSize: 1024,
    preFillMemoryCache: false,
    imageEndpointRoute: "/_image",
  });
  const read = async () =>
    (await isr(new Request("http://localhost/page"), "/page")).text();
  try {
    const waiting = [read(), read(), read()];
    await Bun.sleep(25);
    await isr.cache.expire("/page");
    release();
    expect(await Promise.all(waiting)).toEqual([
      "render-1",
      "render-1",
      "render-1",
    ]);
    expect(renders).toBe(1);
    // The expired render was not stored.
    expect(await read()).toBe("render-2");
  } finally {
    release();
    await isr.shutdown();
    await rm(cacheDir, { recursive: true, force: true });
  }
});

test("expireAll covers persisted pages before the disk index has loaded", async () => {
  const cacheDir = join(tmpdir(), crypto.randomUUID());
  const start = (version: string) => {
    const isr = createISRHandler({
      origin: async () =>
        new Response(version, { headers: { "cache-control": "s-maxage=60" } }),
      cacheDir,
      buildId: "test",
      maxByteSize: 1024,
      preFillMemoryCache: false,
      imageEndpointRoute: "/_image",
    });
    const read = async (path: string) =>
      (await isr(new Request(`http://localhost${path}`), path)).text();
    return { isr, read };
  };
  const image = "/_image?w=100";
  const before = start("old");
  await before.read("/page");
  await before.read(image);
  await before.isr.shutdown();

  const after = start("new");
  try {
    await after.isr.cache.expireAll();
    expect(await after.read("/page")).toBe("new");
    expect(await after.read(image)).toBe("old");
  } finally {
    await after.isr.shutdown();
    await rm(cacheDir, { recursive: true, force: true });
  }
});
