import { afterEach, describe, expect, it } from "vitest";
import {
  HOME_SNAPSHOT_KEY,
  readHomeSnapshot,
  rememberHome,
  reservedRows,
} from "./snapshot";

// Home's snapshot: what the last visit settled on, kept on this device and
// read back through its schema.

afterEach(() => localStorage.clear());

describe("Home's snapshot", () => {
  it("starts empty, and keeps what a visit remembers", () => {
    expect(readHomeSnapshot()).toEqual({});
    rememberHome((s) => ({ ...s, callout: "todo" }));
    rememberHome((s) => ({ ...s, rows: { ...s.rows, week: 4 } }));
    expect(readHomeSnapshot()).toEqual({ callout: "todo", rows: { week: 4 } });
  });

  it("reserves the last visit's rows, else the fallback", () => {
    expect(reservedRows({}, "chat")).toBe(1);
    expect(reservedRows({}, "watches", 0)).toBe(0);
    expect(reservedRows({ rows: { chat: 3 } }, "chat")).toBe(3);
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
