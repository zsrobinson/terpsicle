import { beforeEach, describe, expect, it } from "vitest";
import { noteServedPage, tabBarServedElsewhere } from "./served-page";

const root = document.documentElement;

describe("a page opened offline on another's HTML", () => {
  beforeEach(() => {
    root.dataset.product = "schedule";
  });

  it("wears its own product's color, and has its tab bar drawn again", () => {
    noteServedPage("/schedule", "/plan/search");
    expect(root.dataset.product).toBe("plan");
    expect(tabBarServedElsewhere()).toBe(true);
  });

  it("wears none on a page that's no product's", () => {
    noteServedPage("/schedule", "/home");
    expect(root.dataset.product).toBeUndefined();
    expect(tabBarServedElsewhere()).toBe(true);
  });

  it("tells Home from Settings, though neither has a color", () => {
    delete root.dataset.product;
    noteServedPage("/settings", "/home");
    expect(root.dataset.product).toBeUndefined();
    expect(tabBarServedElsewhere()).toBe(true);
  });

  it("leaves a page served for its own place alone", () => {
    noteServedPage("/schedule", "/schedule/course/CMSC351");
    expect(root.dataset.product).toBe("schedule");
    expect(tabBarServedElsewhere()).toBe(false);
  });
});
