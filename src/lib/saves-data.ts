/**
 * Whether the browser was asked to use less data (Chrome's Data Saver; the
 * others don't say). What's only fetched to be ready sooner waits for a tap.
 */
export function savesData(): boolean {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  return connection?.saveData === true;
}
