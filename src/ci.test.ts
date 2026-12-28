import { expect, test } from "bun:test";
import { join } from "node:path";
import pkg from "../package.json";

type Workflow = {
  jobs: {
    compatibility: {
      strategy: { matrix: { include: { bun: string; astro: string }[] } };
    };
  };
};

const workflow = Bun.YAML.parse(
  await Bun.file(new URL("../.github/workflows/ci.yml", import.meta.url)).text()
) as Workflow;
const rows = workflow.jobs.compatibility.strategy.matrix.include;

// Every Astro major in the peer range is checked at its floor and its newest
// release, so a type error on an older major fails CI.
test.each(
  pkg.peerDependencies.astro
    .split("||")
    .map((range) => range.trim())
    .flatMap((range) => [range.slice(1), range])
)("CI tests astro %s", (astro) => {
  expect(rows.map((row) => row.astro)).toContain(astro);
});

// A tag or branch can move to other code. GitHub's own actions keep their tags.
test("workflows pin third-party actions to a commit SHA", async () => {
  const cwd = join(import.meta.dir, "../.github/workflows");
  const unpinned: string[] = [];
  for await (const name of new Bun.Glob("*.{yml,yaml}").scan(cwd)) {
    const source = await Bun.file(join(cwd, name)).text();
    for (const [, uses] of source.matchAll(/^[\s-]*uses:\s*(.+)$/gm)) {
      if (uses.startsWith("actions/")) continue;
      if (/^[^@\s]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(uses)) continue;
      unpinned.push(`${name}: ${uses}`);
    }
  }
  expect(unpinned).toEqual([]);
});
