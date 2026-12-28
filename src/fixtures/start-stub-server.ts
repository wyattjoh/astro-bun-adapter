import { join } from "node:path";

const fixture = join(import.meta.dir, "stub-server.ts");

/** Run stub-server.ts on a free port, serving the build output in `root`. */
export async function startStubServer(
  root: string,
  env: Record<string, string>
) {
  const child = Bun.spawn([process.execPath, fixture], {
    env: {
      ...process.env,
      PORT: "0",
      HOST: "127.0.0.1",
      FIXTURE_DIR: root,
      ...env,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const reader = child.stdout.getReader();
  let output = "";
  const printed = async (pattern: RegExp) => {
    let match = output.match(pattern);
    while (!match) {
      const { done, value } = await reader.read();
      if (done) throw new Error(`server exited: ${output}`);
      output += new TextDecoder().decode(value);
      match = output.match(pattern);
    }
    return match;
  };
  const [, port] = await printed(/PORT (\d+)/);
  return {
    child,
    printed,
    get: (path: string, init?: RequestInit) =>
      fetch(`http://127.0.0.1:${port}${path}`, init),
    /** Paths flushed to the on-disk index. */
    saved: async () =>
      Object.values(
        await Bun.file(join(root, "isr-cache", "test", "index.json")).json()
      ),
  };
}
