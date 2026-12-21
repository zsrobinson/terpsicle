import { expect, it, vi } from "vitest";
import { sayHello } from "./hello";

it("says hello in the console once, in plain text", () => {
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  sayHello();
  sayHello();
  expect(info).toHaveBeenCalledTimes(1);
  // One plain string: no styles to go wrong in dark devtools.
  expect(info).toHaveBeenCalledWith(
    expect.stringMatching(/^[^%]*Terpsicle[^%]*\/agents$/),
  );
  info.mockRestore();
});
