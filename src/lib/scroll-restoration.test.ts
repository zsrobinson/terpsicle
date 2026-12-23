import { expect, it, vi } from "vitest";
import { restoresScroll } from "./scroll-restoration";

it("leaves the scheduler's own moves alone, and no others", () => {
  const restores = restoresScroll();
  const to = (pathname: string) => restores({ location: { pathname } });
  expect(to("/schedule/courses")).toBe(true);
  expect(to("/schedule/course/CMSC330")).toBe(false);
  expect(to("/schedule/courses")).toBe(false);
  expect(to("/chat")).toBe(true);
  expect(to("/schedule/courses")).toBe(true);
  expect(to("/plan")).toBe(true);
  expect(to("/plan")).toBe(true);
});

it("leaves the page the browser opened on where it's scrolled, once", () => {
  const to = (scrollY: number, ...pathnames: string[]) => {
    vi.stubGlobal("scrollY", scrollY);
    const restores = restoresScroll((pathname) => pathname === "/privacy");
    return pathnames.map((pathname) => restores({ location: { pathname } }));
  };
  expect(to(300, "/privacy", "/reviews", "/privacy")).toEqual([
    false,
    true,
    true,
  ]);
  // Not scrolled: a reload's place may still be to come.
  expect(to(0, "/privacy")).toEqual([true]);
  vi.unstubAllGlobals();
});
