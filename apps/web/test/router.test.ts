import { describe, expect, it } from "vitest";
import { pageHref, parseHash } from "../src/router";

describe("parseHash", () => {
  it("picks the screen of each role", () => {
    expect(parseHash("#/admin").page).toBe("admin");
    expect(parseHash("#/household").page).toBe("household");
    expect(parseHash("#/shop").page).toBe("shop");
  });

  it("falls back to home for nothing or something unknown", () => {
    for (const hash of ["", "#", "#/", "#/nope", "#/admin-x"]) {
      expect(parseHash(hash).page).toBe("home");
    }
  });

  it("reads the query that follows the page, and tolerates a trailing slash", () => {
    const route = parseHash("#/household/?run=abc-123");
    expect(route.page).toBe("household");
    expect(route.params.get("run")).toBe("abc-123");
  });
});

describe("pageHref", () => {
  it("builds links that parseHash reads back", () => {
    const href = pageHref("household", { run: "a b" });
    expect(href).toBe("#/household?run=a+b");
    expect(parseHash(href).params.get("run")).toBe("a b");
    expect(pageHref("home")).toBe("#/");
  });
});
