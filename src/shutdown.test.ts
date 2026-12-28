import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startStubServer } from "./fixtures/start-stub-server.ts";

/** Start the fixture server, run `body` against it, then clean up. */
async function withServer(
  timing: Record<string, number>,
  body: (server: Awaited<ReturnType<typeof startStubServer>>) => Promise<void>,
  prepare?: (root: string) => Promise<unknown>
) {
  const root = await mkdtemp(join(tmpdir(), "server-shutdown-"));
  await writeFile(join(root, "static-manifest.json"), "{}");
  await writeFile(join(root, "build-id"), "test");
  await prepare?.(root);
  const server = await startStubServer(root, {
    SHUTDOWN_TIMING: JSON.stringify(timing),
  });
  try {
    await body(server);
  } finally {
    server.child.kill("SIGKILL");
    await server.child.exited;
    await rm(root, { recursive: true, force: true });
  }
}

/** Request a path whose response stays open, and read its first chunk. */
async function open(
  server: Awaited<ReturnType<typeof startStubServer>>,
  path: string,
  signal?: AbortSignal
) {
  const response = await server.get(path, { signal });
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  await reader.read();
  return reader;
}

test("a signal during a slow request lets it finish, then flushes", async () => {
  await withServer({}, async (server) => {
    await (await server.get("/page")).text();
    const response = server.get("/slow");
    await server.printed(/RENDERING/);
    server.child.kill("SIGTERM");
    expect(await (await response).text()).toBe("done");
    expect(await server.child.exited).toBe(0);
    expect(await server.saved()).toEqual(["/page"]);
  });
});

test("an open stream is closed at the deadline, after flushing", async () => {
  await withServer({ drainMs: 200 }, async (server) => {
    await (await server.get("/page")).text();
    await open(server, "/events");
    server.child.kill("SIGTERM");
    expect(await server.child.exited).toBe(0);
    expect(await server.saved()).toEqual(["/page"]);
    expect(await new Response(server.child.stderr).text()).toContain(
      "requests still open"
    );
  });
});

test("a failed flush at the deadline exits 1", async () => {
  await withServer(
    { drainMs: 200 },
    async (server) => {
      await (await server.get("/page")).text();
      await open(server, "/events");
      server.child.kill("SIGTERM");
      expect(await server.child.exited).toBe(1);
    },
    // A directory where the index belongs makes writing it fail.
    (root) =>
      mkdir(join(root, "isr-cache", "test", "index.json"), { recursive: true })
  );
});

test("a repeat straight after the first signal is ignored", async () => {
  await withServer({}, async (server) => {
    await (await server.get("/page")).text();
    const response = server.get("/slow");
    await server.printed(/RENDERING/);
    server.child.kill("SIGINT");
    await Bun.sleep(50);
    server.child.kill("SIGINT");
    expect(await (await response).text()).toBe("done");
    expect(await server.child.exited).toBe(0);
    expect(await server.saved()).toEqual(["/page"]);
  });
});

test("a later second signal flushes and exits 1 without waiting", async () => {
  // A drain deadline far beyond the test timeout, so only the signal ends it.
  await withServer({ drainMs: 60_000 }, async (server) => {
    await (await server.get("/page")).text();
    await open(server, "/events");
    server.child.kill("SIGINT");
    await Bun.sleep(700);
    expect(server.child.exitCode).toBeNull();
    server.child.kill("SIGINT");
    expect(await server.child.exited).toBe(1);
    expect(await server.saved()).toEqual(["/page"]);
  });
});

test("a render that never ends does not stop the flush", async () => {
  await withServer({}, async (server) => {
    await (await server.get("/page")).text();
    const client = new AbortController();
    await open(server, "/endless", client.signal);
    client.abort();
    await Bun.sleep(50);
    server.child.kill("SIGTERM");
    expect(await server.child.exited).toBe(0);
    expect(await server.saved()).toEqual(["/page"]);
  });
});
