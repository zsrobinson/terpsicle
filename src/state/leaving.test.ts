import { afterEach, expect, it, vi } from "vitest";
import { earlierSaves, noteSaving } from "./leaving";

afterEach(() => {
  vi.useRealTimers();
});

it("waits for every save, and says when it gave up on one", async () => {
  vi.useFakeTimers();
  expect(await earlierSaves()).toBe(true);

  let finish = () => {};
  noteSaving(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  noteSaving(Promise.reject(new Error("QuotaExceededError")));
  const gaveUp = earlierSaves();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(await gaveUp).toBe(false);

  const waited = earlierSaves();
  finish();
  expect(await waited).toBe(true);
  expect(await earlierSaves()).toBe(true);
});
