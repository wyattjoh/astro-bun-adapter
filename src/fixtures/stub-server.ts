// Runs server.ts in a process of its own, with the Astro app and the virtual
// config stubbed, so shutdown.test.ts can send it real signals and base.test.ts
// can set a base path, which server.ts reads once at import.
import { pathToFileURL } from "node:url";

const root = process.env.FIXTURE_DIR as string;
const encoder = new TextEncoder();
const cached = { "cache-control": "s-maxage=60" };

/** A stream that sends one chunk and then stays open. */
function openStream(headers: Record<string, string>): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("open"));
      },
    }),
    { headers }
  );
}

async function render(request: Request): Promise<Response> {
  switch (new URL(request.url).pathname) {
    case "/slow":
      console.log("RENDERING");
      await Bun.sleep(300);
      // Uncached, so only the drain (not the flush) keeps the process alive.
      return new Response("done");
    case "/events":
      return openStream({ "content-type": "text/event-stream" });
    case "/endless":
      return openStream(cached);
    default:
      return new Response("page", { headers: cached });
  }
}

const app = {
  adapterLogger: { info() {} },
  manifest: {
    base: process.env.FIXTURE_BASE ?? "/",
    buildClientDir: pathToFileURL(`${root}/`),
    buildServerDir: pathToFileURL(`${root}/`),
  },
  // Stands in for an on-demand route in base.test.ts.
  match: (request: Request) =>
    new URL(request.url).pathname.endsWith("/routed.txt") ? {} : undefined,
  render,
};

Bun.plugin({
  name: "stub-server",
  setup(build) {
    const stub = (specifier: string, exports: Record<string, unknown>) =>
      build.module(specifier, () => ({ loader: "object", exports }));
    stub("virtual:@wyattjoh/astro-bun-adapter/config", {
      adapterDir: ".",
      host: "127.0.0.1",
      port: 0,
      server: undefined,
      imageEndpointRoute: "/_image",
      isr: { maxByteSize: 1024, preFillMemoryCache: false },
    });
    stub("astro/app/entrypoint", { createApp: () => app });
    stub("astro/env/setup", { setGetEnv() {} });
  },
});

Reflect.set(
  globalThis,
  Symbol.for("@wyattjoh/astro-bun-adapter:shutdown-timing"),
  JSON.parse(process.env.SHUTDOWN_TIMING ?? "{}")
);

const serve = Bun.serve;
Bun.serve = ((options: Parameters<typeof serve>[0]) => {
  const server = serve(options);
  console.log(`PORT ${server.port}`);
  return server;
}) as typeof serve;

await import("../server.ts");
