import { describe, it, expect } from "vitest";
import { normalizeEmail } from "../lib/email";

describe("normalizeEmail", () => {
  it("lowercases emails", () => {
    expect(normalizeEmail("John@Example.COM")).toBe("john@example.com");
  });

  it("trims whitespace", () => {
    expect(normalizeEmail("  john@example.com  ")).toBe("john@example.com");
  });

  it("handles already normalized emails", () => {
    expect(normalizeEmail("john@example.com")).toBe("john@example.com");
  });
});
