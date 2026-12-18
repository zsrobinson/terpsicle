/**
 * One cached result per input set, shared by every component: core asks for
 * contexts built once per plan state, not once per render (core/README.md).
 */
export function lastResult<A extends readonly unknown[], R>(
  compute: (...args: A) => R,
): (...args: A) => R {
  let lastArgs: A | null = null;
  let last: R;
  return (...args: A) => {
    if (
      lastArgs?.length === args.length &&
      lastArgs.every((a, i) => a === args[i])
    )
      return last;
    last = compute(...args);
    lastArgs = args;
    return last;
  };
}
