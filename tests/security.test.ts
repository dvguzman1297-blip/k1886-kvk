import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../next.config";
import { GENERIC_ERROR, publicError } from "@/lib/publicError";

afterEach(() => vi.restoreAllMocks());

describe("error messages", () => {
  it("shows the schema's own rules and hides everything else", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(publicError({ code: "P0001", message: "Sign in first" })).toBe("Sign in first");
    expect(publicError({ code: "23514", message: 'violates check constraint "prep_day_speedups_check"' })).toBe(GENERIC_ERROR);
    expect(publicError({ message: 'relation "kvk-1886.profiles" does not exist' })).toBe(GENERIC_ERROR);
  });
});

describe("response headers", () => {
  it("blocks framing and content sniffing, and does not name the framework", async () => {
    const [rule] = await nextConfig.headers!();
    const headers = Object.fromEntries(rule.headers.map((h) => [h.key, h.value]));
    expect(rule.source).toBe("/:path*");
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
    expect(headers["Content-Security-Policy"]).not.toContain("unsafe-eval");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});

describe("SQL injection", () => {
  it("builds no SQL from text inside the database", () => {
    const schema = readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8");
    // Dynamic SQL (EXECUTE '...' / format()) is how a stored function becomes injectable.
    expect(schema).not.toMatch(/\bexecute\s+(?!function\b|on\b)['(a-z_]/i);
  });
});
