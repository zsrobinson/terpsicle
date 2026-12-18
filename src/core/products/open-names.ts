/**
 * Which of the bar's tabs have their names open once the pointer or focus
 * reaches `id` (src/components/product-tabs.tsx). A name opens to its mark's
 * right, so one already open before `id` stays, or `id` would slide out
 * from under the pointer; one after it closes. `order` is the tabs', left to
 * right.
 */
export function openNames<Id extends string>(
  order: readonly Id[],
  open: readonly Id[],
  id: Id,
): readonly Id[] {
  const at = order.indexOf(id);
  return [...open.filter((o) => order.indexOf(o) < at), id];
}
