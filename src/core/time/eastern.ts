import type { IsoDate } from "../schema";

// On its own, so the week can ask about its viewer's clock without the .ics
// export's dates (scripts/check-bundle.ts).

/** The date of the `n`th (1-based) Sunday of a month. */
function nthSunday(year: number, month: number, n: number): number {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + 7 * (n - 1);
}

/**
 * America/New_York's UTC offset in minutes (−240 in EDT, −300 in EST) at a
 * local date and time, by the US rule in force since 2007: daylight time from
 * 2am on the second Sunday of March to 2am on the first Sunday of November.
 * The same rule is in the exported VTIMEZONE.
 */
export function easternOffsetMinutes(date: IsoDate, minutes: number): number {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const dstStart = nthSunday(y, 3, 2);
  const dstEnd = nthSunday(y, 11, 1);
  const afterStart =
    m > 3 || (m === 3 && (d > dstStart || (d === dstStart && minutes >= 120)));
  const beforeEnd =
    m < 11 || (m === 11 && (d < dstEnd || (d === dstEnd && minutes < 120)));
  return afterStart && beforeEnd ? -240 : -300;
}
