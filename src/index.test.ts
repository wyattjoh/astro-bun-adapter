import { describe, expect, test } from "bun:test";
import bun from "./index.ts";

describe("server limits", () => {
  test("accepts omitted options and boundary values", () => {
    expect(() => bun()).not.toThrow();
    expect(() =>
      bun({ server: { idleTimeout: 255, maxRequestBodySize: 0 } })
    ).not.toThrow();
  });

  for (const idleTimeout of [-1, 0.5, 256, Number.NaN]) {
    test(`rejects idleTimeout=${idleTimeout}`, () => {
      expect(() => bun({ server: { idleTimeout } })).toThrow("idleTimeout");
    });
  }

  for (const maxRequestBodySize of [-1, 0.5, Number.POSITIVE_INFINITY]) {
    test(`rejects maxRequestBodySize=${maxRequestBodySize}`, () => {
      expect(() => bun({ server: { maxRequestBodySize } })).toThrow(
        "maxRequestBodySize"
      );
    });
  }
});

describe("server limits wiring", () => {
  test("serializes the limits into the virtual config", () => {
    const { hooks } = bun({
      server: { idleTimeout: 0, maxRequestBodySize: 1024 },
    });
    let plugin: { load: { handler: () => string } } | undefined;

    // Only the fields the two config hooks read are provided.
    const setup = hooks["astro:config:setup"] as (options: unknown) => void;
    setup({
      command: "build",
      config: { image: { endpoint: {} } },
      updateConfig: (config: { vite: { plugins: (typeof plugin)[] } }) => {
        plugin = config.vite.plugins[0];
      },
    });
    const done = hooks["astro:config:done"] as (options: unknown) => void;
    done({
      setAdapter: () => {},
      config: {
        build: { server: new URL("file:///tmp/fixture/server/") },
        server: { host: false, port: 4321 },
        image: { endpoint: { route: "/_image" } },
      },
    });

    expect(plugin?.load.handler()).toContain(
      'export const server = {"idleTimeout":0,"maxRequestBodySize":1024};'
    );
  });
});
