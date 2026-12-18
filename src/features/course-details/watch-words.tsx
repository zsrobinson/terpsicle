// What a seat watch says about itself, the same from the bell's popover
// (./seat-bell.tsx) and from the section sheet's row (./section-sheet.tsx).

/** What a watch does, in a line: a low section's waits for it to fill first. */
export const watchLine = (full: boolean): string =>
  full
    ? "We'll let you know when one opens"
    : "We'll let you know if it fills and one opens again";

/** Over the reason to sign in, or a term's first watch. */
export function WatchHeadline({
  label,
  full,
}: {
  /** "CMSC351 0101". */
  label: string;
  full: boolean;
}) {
  return (
    <p className="font-medium text-fg text-sm">
      {full ? (
        <>
          Find out when <span className="ident">{label}</span> has a seat
        </>
      ) : (
        <>
          Find out if <span className="ident">{label}</span> fills and a seat
          opens again
        </>
      )}
    </p>
  );
}

export const SIGN_IN_TO_WATCH =
  "Sign in to watch for a seat. We'll email the address you sign in with when one opens, and you'll be watching as soon as you're back.";
