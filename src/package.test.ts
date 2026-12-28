import { describe, expect, test } from "bun:test";
import pkg from "../package.json";

// Dependabot raises the peer range together with the dev dependency, which
// silently drops support for older Astro majors.
describe("astro peer dependency", () => {
  const range = pkg.peerDependencies.astro;

  test.each(["6.3.1", "6.4.8", "7.1.3", "7.5.3"])("accepts %s", (version) => {
    expect(Bun.semver.satisfies(version, range)).toBe(true);
  });

  test.each(["5.0.0", "6.3.0", "7.0.0", "8.0.0"])("rejects %s", (version) => {
    expect(Bun.semver.satisfies(version, range)).toBe(false);
  });
});

// Older releases return broken pages: they cannot stream an async iterable.
test("the declared Bun range starts at the first release that renders pages", async () => {
  const range = pkg.engines.bun;
  expect(Bun.semver.satisfies("1.0.26", range)).toBe(false);
  expect(Bun.semver.satisfies("1.0.27", range)).toBe(true);
  const readme = await Bun.file(
    new URL("../README.md", import.meta.url)
  ).text();
  expect(readme).toContain(`Bun \`${range}\``);
});
