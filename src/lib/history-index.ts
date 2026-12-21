/**
 * An entry's place in the browser's history, from its state (the router's
 * count): lower than the last one after Back, higher after a move forward.
 */
export function indexOf(state: unknown): number {
  const index = (state as { __TSR_index?: unknown } | null)?.__TSR_index;
  return typeof index === "number" ? index : 0;
}
