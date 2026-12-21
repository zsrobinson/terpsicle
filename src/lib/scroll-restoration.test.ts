import { expect, it } from "vitest";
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
