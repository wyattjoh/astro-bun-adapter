import { expect, test } from "bun:test";
import bun from "./index.ts";

async function configure(session: false | { driver?: string } | undefined) {
  const setup = bun().hooks["astro:config:setup"];
  if (!setup) throw new Error("Missing config hook");
  let updated: unknown;
  await setup({
    command: "build",
    config: { image: { endpoint: {} }, session },
    updateConfig: (config: unknown) => {
      updated = config;
    },
  } as Parameters<typeof setup>[0]);
  return updated;
}

test("leaves disabled sessions alone", async () => {
  expect(await configure(false)).not.toHaveProperty("session");
});

test("keeps explicit session drivers and defaults to fs-lite", async () => {
  expect(await configure({ driver: "memory" })).toHaveProperty(
    "session.driver",
    "memory"
  );
  expect(await configure(undefined)).toHaveProperty(
    "session.driver",
    "fs-lite"
  );
});
