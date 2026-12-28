import { expect, test } from "bun:test";
import { join } from "node:path";
import pkg from "../package.json";

type Workflow = {
  jobs: {
    compatibility: {
      strategy: { matrix: { include: { bun: string; astro: string }[] } };
      steps: { run?: string }[];
    };
  };
};

const workflow = Bun.YAML.parse(
  await Bun.file(new URL("../.github/workflows/ci.yml", import.meta.url)).text()
) as Workflow;
const workflowsDir = join(import.meta.dir, "../.github/workflows");
const sources = await Promise.all(
  [...new Bun.Glob("*.{yml,yaml}").scanSync(workflowsDir)].map(
    async (name) => ({
      name,
      source: await Bun.file(join(workflowsDir, name)).text(),
    })
  )
);
const { strategy, steps } = workflow.jobs.compatibility;
const rows = strategy.matrix.include;

// Every Astro major in the peer range is checked at its floor and its newest
// release on both Bun versions, so a type error on an older major fails CI.
test.each(
  pkg.peerDependencies.astro
    .split("||")
    .map((range) => range.trim())
    .flatMap((range) => [range.slice(1), range])
)("CI tests astro %s", (astro) => {
  const versions = rows.filter((row) => row.astro === astro);
  expect(versions.map((row) => row.bun).sort()).toEqual(["1.3.13", "latest"]);
});

// `bun add astro@^7.1.3` keeps the locked Astro when it satisfies the range.
test("the compatibility job drops the lockfile before it selects Astro", () => {
  const install = steps.find((step) => step.run?.includes("bun add"));
  expect(install?.run).toStartWith("rm bun.lock\n");
});

// Reads the index, because `bun install` and `bun add` write the files on disk.
function readTracked(path: string) {
  return Bun.$`git show :${path}`.cwd(import.meta.dir).text();
}

// `bun install --frozen-lockfile` exits 0 without a lockfile, and when a
// dependency was removed or its new range still accepts the locked version.
test("the tracked lockfile matches package.json", async () => {
  const lock = Bun.JSONC.parse(await readTracked("bun.lock")) as {
    lockfileVersion: number;
    workspaces: { "": Record<string, unknown> };
  };
  const manifest = JSON.parse(await readTracked("package.json"));
  // Bun 1.3.13 cannot read version 2.
  expect(lock.lockfileVersion).toBe(1);
  for (const key of [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ]) {
    expect(lock.workspaces[""][key]).toEqual(manifest[key]);
  }
});

// A plain `bun install` updates a stale lockfile instead of failing.
test("workflows install from the frozen lockfile", () => {
  const installs = sources.flatMap(
    ({ source }) => source.match(/bun install.*$/gm) ?? []
  );
  expect(new Set(installs)).toEqual(new Set(["bun install --frozen-lockfile"]));
});

// A tag or branch can move to other code. GitHub's own actions keep their tags.
test("workflows pin third-party actions to a commit SHA", () => {
  const unpinned: string[] = [];
  for (const { name, source } of sources) {
    for (const [, uses] of source.matchAll(/^[\s-]*uses:\s*(.+)$/gm)) {
      if (uses.startsWith("actions/")) continue;
      if (/^[^@\s]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(uses)) continue;
      unpinned.push(`${name}: ${uses}`);
    }
  }
  expect(unpinned).toEqual([]);
});
