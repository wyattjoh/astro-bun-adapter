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
