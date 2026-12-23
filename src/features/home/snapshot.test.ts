import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SEAT_WATCH_MAX_PER_USER } from "~/core/schema";
import { aPublishedCalendar } from "~/fixtures";
import {
  FIRST_VISIT_HOLD_MS,
  HOME_SNAPSHOT_KEY,
  readHomeSnapshot,
  rememberHome,
  reservedRows,
  useHoldBelow,
} from "./snapshot";

// Home's snapshot: what the last visit settled on, kept on this device and
// read back through its schema.

afterEach(() => localStorage.clear());

describe("Home's snapshot", () => {
  it("starts empty, and keeps what a visit remembers", () => {
    expect(readHomeSnapshot()).toEqual({});
    rememberHome((s) => ({ ...s, rows: { ...s.rows, week: 4 } }));
    rememberHome((s) => ({ ...s, rows: { ...s.rows, chat: 0 } }));
    expect(readHomeSnapshot()).toEqual({ rows: { week: 4, chat: 0 } });
  });

  it("reserves the last visit's rows, else the fallback", () => {
    expect(reservedRows({}, "chat")).toBe(1);
    expect(reservedRows({}, "watches", 0)).toBe(0);
    expect(reservedRows({ rows: { chat: 3 } }, "chat")).toBe(3);
  });

  it("keeps the terms and calendars the last visit read", () => {
    const terms = {
      terms: [{ id: "202701", status: "active" as const }],
      calendars: [aPublishedCalendar()],
    };
    rememberHome((s) => ({ ...s, terms }));
    expect(readHomeSnapshot().terms).toEqual(terms);
  });

  it("keeps everything with every seat watch open, or more rows than that", () => {
    const terms = {
      terms: [{ id: "202701", status: "active" as const }],
      calendars: [aPublishedCalendar()],
    };
    rememberHome((s) => ({ ...s, terms }));
    const watches = SEAT_WATCH_MAX_PER_USER;
    rememberHome((s) => ({ ...s, rows: { ...s.rows, watches } }));
    expect(readHomeSnapshot()).toEqual({ terms, rows: { watches } });
    // This week has a row per course, and an ELMS feed sets no limit.
    rememberHome((s) => ({ ...s, rows: { ...s.rows, week: 60 } }));
    expect(readHomeSnapshot()).toEqual({
      terms,
      rows: { watches, week: watches },
    });
  });

  it("drops what doesn't read", () => {
    localStorage.setItem(HOME_SNAPSHOT_KEY, "{not json");
    expect(readHomeSnapshot()).toEqual({});
    localStorage.setItem(
      HOME_SNAPSHOT_KEY,
      JSON.stringify({ rows: { week: -1 } }),
    );
    expect(readHomeSnapshot()).toEqual({});
  });
});

describe("holding back what's under a part of unknown height", () => {
  afterEach(() => vi.useRealTimers());

  it("holds while the part loads, and lets go once it settles", () => {
    const { result, rerender } = renderHook(
      ({ unsettled }) => useHoldBelow(unsettled),
      { initialProps: { unsettled: true } },
    );
    expect(result.current).toBe(true);
    rerender({ unsettled: false });
    expect(result.current).toBe(false);
  });

  it("never holds longer than the limit", () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useHoldBelow(true));
    expect(result.current).toBe(true);
    act(() => vi.advanceTimersByTime(FIRST_VISIT_HOLD_MS));
    expect(result.current).toBe(false);
  });
});
