import type { SaveState } from "~/core/sync/save-state";
import { currentPath } from "~/features/auth/current-path";
import { GoogleSignIn } from "~/features/auth/sign-in-panel";
import { Button } from "~/ui/button";

/** The save dot's popover's one control (./save-dot), in its own chunk. */
export function SaveAction({
  action,
  onRetry,
  onSignIn,
}: {
  action: NonNullable<SaveState["action"]>;
  onRetry?: (() => void) | null;
  onSignIn: () => void;
}) {
  if (action === "sign-in")
    return (
      <div className="mt-3">
        <GoogleSignIn
          returnTo={currentPath()}
          from="topbar"
          onStart={onSignIn}
        />
      </div>
    );
  if (!onRetry) return null;
  return (
    <Button
      variant="outline"
      size="sm"
      className="mt-3"
      onClick={() => onRetry()}
    >
      Try again
    </Button>
  );
}
