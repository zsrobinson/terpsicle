import { useLayoutEffect, useRef, useState } from "react";
import type { SaveState } from "~/core/sync/save-state";
import { currentPath } from "~/features/auth/current-path";
import { GoogleSignIn } from "~/features/auth/sign-in-panel";
import { Button } from "~/ui/button";
import { SaveWords } from "./save-dot";

// What the save dot's popover says (./save-dot), in its own chunk.

/**
 * The popover's words and what to do about them. Open, its box holds still
 * while the state under it changes: it never gets smaller than it opened
 * (a retry's button going as the save starts), and "2 minutes ago" is as of
 * opening, until there's a new sentence to say.
 */
export function SaveDetail({
  state,
  onRetry,
  onSignIn,
}: {
  state: SaveState;
  onRetry?: (() => void) | null;
  onSignIn: () => void;
}) {
  const [shown, setShown] = useState(state);
  if (shown.reason !== state.reason || shown.action !== state.action)
    setShown(state);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    // Laid-out sizes: the popup is still growing into place.
    el.style.minWidth = `${el.offsetWidth}px`;
    el.style.minHeight = `${el.offsetHeight}px`;
  }, []);
  return (
    <div ref={box}>
      <SaveWords state={shown} />
      {shown.action === "sign-in" ? (
        <div className="mt-3">
          <GoogleSignIn
            returnTo={currentPath()}
            from="topbar"
            onStart={onSignIn}
          />
        </div>
      ) : shown.action === "retry" && onRetry ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => onRetry()}
        >
          Try again
        </Button>
      ) : null}
    </div>
  );
}
