import { expect, test } from "bun:test";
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
