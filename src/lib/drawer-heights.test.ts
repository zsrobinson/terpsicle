import { describe, expect, it } from "vitest";
import {
  PEEK_HEIGHT,
  PEEK_REM,
  snapHeights,
  TAB_BAR_HEIGHT,
  TOP_BAR_HEIGHT,
} from "./drawer-heights";

describe("snapHeights", () => {
  it("rests at the strip, half the screen, or all of it under the top bar", () => {
    expect(snapHeights(844)).toEqual({
      peek: PEEK_HEIGHT,
      half: 422,
      full: 844 - TOP_BAR_HEIGHT,
    });
  });

  it("rests on a taller strip and tab bar when the text is large", () => {
    // At 200% text the strip's 7.75rem is 248px and the bar's 3.125rem 100px.
    expect(snapHeights(844, { peek: 248, tabBar: 100 }).peek).toBe(348);
    expect(PEEK_REM * 16).toBe(PEEK_HEIGHT);
  });

  it("reaches a taller family bar at full when the text is large", () => {
    // At 200% text the bar's 3rem is 96px.
    expect(snapHeights(844, { topBar: 96 }).full).toBe(844 - 96);
    expect(snapHeights(844, { topBar: 96 }).half).toBe(422);
  });

  it("keeps clear of the status bar at full and the home indicator at peek", () => {
    // An iPhone 15's insets: the family bar grows by the top one, and half
    // is still the screen's middle.
    expect(snapHeights(844, { top: 47, bottom: 34 })).toEqual({
      peek: PEEK_HEIGHT + 34,
      half: 422,
      full: 844 - TOP_BAR_HEIGHT - 47,
    });
  });

  it("rests peek on the tab bar, which full covers", () => {
    expect(
      snapHeights(844, { top: 47, bottom: 34, tabBar: TAB_BAR_HEIGHT }),
    ).toEqual({
      peek: PEEK_HEIGHT + TAB_BAR_HEIGHT + 34,
      half: 422,
      full: 844 - TOP_BAR_HEIGHT - 47,
    });
  });

  it("opens half all the way on a short screen", () => {
    expect(snapHeights(400).half).toBe(snapHeights(400).full);
  });
});
