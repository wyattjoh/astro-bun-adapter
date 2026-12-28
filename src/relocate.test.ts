import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Bundle server.ts as Astro does, with the paths of `dist` baked in. */
async function buildServer(dist: string, chunk: string) {
  const stubs: Record<string, string> = {
    "virtual:@wyattjoh/astro-bun-adapter/config": `
      export const adapterDir = ".astro-bun-adapter";
      export const host = "127.0.0.1";
      export const port = 0;
      export const server = undefined;
      export const imageEndpointRoute = "/_image";
      export const isr = { maxByteSize: 1024, preFillMemoryCache: false };`,
    "astro/app": "export const App = {};",
    "astro/app/entrypoint": `
      export const createApp = () => ({
        adapterLogger: { info() {} },
        manifest: {
          base: "/",
          buildClientDir: new URL("${pathToFileURL(join(dist, "client"))}/"),
          buildServerDir: new URL("${pathToFileURL(join(dist, "server"))}/"),
        },
        match() {},
        render: async () =>
          new Response("page", { headers: { "cache-control": "s-maxage=60" } }),
      });`,
    "astro/env/setup": "export const setGetEnv = () => {};",
  };
  const { outputs } = await Bun.build({
    entrypoints: [join(import.meta.dir, "server.ts")],
    target: "bun",
    plugins: [
      {
        name: "stubs",
        setup(build) {
          build.onResolve({ filter: /^(virtual:|astro\/)/ }, ({ path }) => ({
            path,
            namespace: "stub",
          }));
          build.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
            contents: stubs[path],
            loader: "js",
          }));
        },
      },
    ],
  });
  const adapterDir = join(dist, "server", ".astro-bun-adapter");
  await Bun.write(join(dist, "server", chunk), outputs[0]);
  await Bun.write(join(dist, "client", "hello.txt"), "hello");
  await Bun.write(join(adapterDir, "build-id"), "test");
  await Bun.write(
    join(adapterDir, "static-manifest.json"),
    JSON.stringify({
      "/hello.txt": { headers: { etag: '"1"' }, filePath: "hello.txt" },
    })
  );
}

for (const chunk of ["entry.mjs", "chunks/nested/server.mjs"]) {
  test(`a moved build runs from its new directory (${chunk})`, async () => {
    const root = await mkdtemp(join(tmpdir(), "server-relocate-"));
    const moved = join(root, "deployed", "dist");
    await buildServer(join(root, "dist"), chunk);
    await mkdir(join(root, "deployed"));
    await rename(join(root, "dist"), moved);

    // Print the port, because the server picks a free one.
    const preload = join(root, "preload.ts");
    await Bun.write(
      preload,
      `const serve = Bun.serve;
      Bun.serve = (options) => {
        const server = serve(options);
        console.log(server.port);
        return server;
      };`
    );
    const child = Bun.spawn(
      [process.execPath, "--preload", preload, join(moved, "server", chunk)],
      {
        cwd: root,
        env: { ...process.env, PORT: "0", HOST: "127.0.0.1" },
        stdout: "pipe",
        stderr: "inherit",
      }
    );
    try {
      const { value } = await child.stdout.getReader().read();
      const origin = `http://127.0.0.1:${new TextDecoder().decode(value).trim()}`;
      expect(await (await fetch(`${origin}/hello.txt`)).text()).toBe("hello");
      expect(await (await fetch(`${origin}/page`)).text()).toBe("page");
      child.kill("SIGTERM");
      expect(await child.exited).toBe(0);
      // The default ISR cache follows the server directory.
      expect(
        await Bun.file(
          join(moved, "server/.astro-bun-adapter/isr-cache/test/index.json")
        ).exists()
      ).toBe(true);
    } finally {
      child.kill("SIGKILL");
      await child.exited;
      await rm(root, { recursive: true, force: true });
    }
  });
}
