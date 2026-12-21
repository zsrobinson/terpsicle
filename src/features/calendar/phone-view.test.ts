import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { readFrame } from "~/lib/boot-hints";
import { uiPrefsOf, useUi } from "~/state/ui-store";
import { phoneViewFor, usePhoneView, useRememberPhoneView } from "./phone-view";

beforeEach(() => {
  localStorage.clear();
  useUi.setState({ calendarView: null });
});

describe("a phone's calendar", () => {
  it("opens on the week while planning, and the day while classes are on", () => {
    expect(phoneViewFor(null, false)).toBe("week");
    expect(phoneViewFor(null, true)).toBe("day");
  });

  it("is what someone picked, in any term, and that's kept", () => {
    expect(phoneViewFor("day", false)).toBe("day");
    expect(phoneViewFor("week", true)).toBe("week");
    useUi.getState().setCalendarView("day");
    expect(uiPrefsOf(useUi.getState()).calendarView).toBe("day");
  });

  it("starts on what it last showed, until the term's dates are here", () => {
    const { result } = renderHook(usePhoneView);
    expect(result.current).toBe("week");
    const kept = renderHook(() => useRememberPhoneView("day"));
    expect(readFrame().phoneView).toBe("day");
    expect(renderHook(usePhoneView).result.current).toBe("day");
    kept.unmount();
    act(() => useUi.getState().setCalendarView("week"));
    expect(result.current).toBe("week");
    renderHook(() => useRememberPhoneView("week"));
    expect(readFrame().phoneView).toBeUndefined();
  });
});
