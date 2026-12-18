// What a seat watch says about itself, the same from the bell's popover
// (./seat-bell.tsx) and from the section sheet's row (./section-sheet.tsx).
// It promises "we'll let you know", never an email (CONTEXT.md, Seat watch).

/** When a watch speaks up: a low section has to fill first. */
const whenOneOpens = (full: boolean): string =>
  full ? "when one opens" : "if it fills and one opens again";

/** What a watch does, in a line. */
export const watchLine = (full: boolean): string =>
  `We'll let you know ${whenOneOpens(full)}`;

/** Why to sign in, beside the button that does it. */
export const signInToWatch = (full: boolean): string =>
  `Sign in and we'll let you know ${whenOneOpens(full)}.`;

/** A popover's title, over the reason to sign in or a term's first watch. */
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
