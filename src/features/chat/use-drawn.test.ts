import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REST_WAIT_MS, useDrawn } from "./use-drawn";

describe("useDrawn", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const drawn = (first: { room?: string; loaded: boolean; rest: boolean }) =>
    renderHook(
      ({ room = "a", loaded, rest }: typeof first) =>
        useDrawn(room, loaded, rest),
      { initialProps: first },
    );

  it("draws as the messages and the rest are both in, and stays drawn", () => {
    const { result, rerender } = drawn({ loaded: false, rest: true });
    expect(result.current).toBe(false);
    rerender({ loaded: true, rest: true });
    expect(result.current).toBe(true);
    // The rest is asked again: what's drawn isn't taken away.
    rerender({ loaded: true, rest: false });
    expect(result.current).toBe(true);
  });

  it("waits 2 seconds for the rest, from when the messages came, and no longer", () => {
    const { result, rerender } = drawn({ loaded: false, rest: false });
    act(() => vi.advanceTimersByTime(REST_WAIT_MS * 2));
    expect(result.current).toBe(false);
    rerender({ loaded: true, rest: false });
    act(() => vi.advanceTimersByTime(1_999));
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current).toBe(true);
  });

  it("starts over in another room", () => {
    const { result, rerender } = drawn({ loaded: true, rest: true });
    rerender({ room: "b", loaded: true, rest: false });
    expect(result.current).toBe(false);
    act(() => vi.advanceTimersByTime(REST_WAIT_MS));
    expect(result.current).toBe(true);
  });
});
