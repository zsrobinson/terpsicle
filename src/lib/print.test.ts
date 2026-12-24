import { describe, expect, it } from "vitest";
import { installPrint } from "./print";

const root = document.documentElement;

describe("printing", () => {
  it("prints in the light colors, then goes back to the dark ones", () => {
    installPrint();
    root.classList.add("dark");
    window.dispatchEvent(new Event("beforeprint"));
    window.dispatchEvent(new Event("beforeprint"));
    expect(root).not.toHaveClass("dark");
    window.dispatchEvent(new Event("afterprint"));
    expect(root).toHaveClass("dark");
  });

  it("leaves a light page light", () => {
    installPrint();
    root.classList.remove("dark");
    window.dispatchEvent(new Event("beforeprint"));
    window.dispatchEvent(new Event("afterprint"));
    expect(root).not.toHaveClass("dark");
  });
});
