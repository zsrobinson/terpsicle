import { describe, expect, it } from "vitest";
import { carriesSession, hasSessionCookie } from "./presence";

describe("hasSessionCookie", () => {
  it("finds the session cookie among others", () => {
    expect(hasSessionCookie("theme=dark; __Host-session=abc123")).toBe(true);
    expect(hasSessionCookie("__Host-session=abc")).toBe(true);
  });

  it("ignores missing, empty and look-alike cookies", () => {
    expect(hasSessionCookie(null)).toBe(false);
    expect(hasSessionCookie("")).toBe(false);
    expect(hasSessionCookie("__Host-session=")).toBe(false);
    expect(hasSessionCookie("__Host-session")).toBe(false);
    expect(hasSessionCookie("session=abc; __Host-sessions=1")).toBe(false);
  });
});

describe("carriesSession", () => {
  it("reads the request's own cookies", () => {
    const at = (headers?: HeadersInit) =>
      carriesSession(new Request("https://terpsicle.com/plan", { headers }));
    expect(at({ Cookie: "__Host-session=abc" })).toBe(true);
    expect(at({ Cookie: "theme=dark" })).toBe(false);
    expect(at()).toBe(false);
  });
});
