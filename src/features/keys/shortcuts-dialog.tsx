import { useRouter } from "@tanstack/react-router";
import { Fragment, useEffect, useRef } from "react";
import { chordWords, groupShortcuts, type Shortcut } from "~/core/keys";
import { track } from "~/lib/analytics";
import { isApple } from "~/lib/shortcuts";
import { Button } from "~/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTitle } from "~/ui/dialog";
import { Kbd } from "~/ui/kbd";
import { WithTooltip } from "~/ui/tooltip";
import { SHORTCUTS } from "./shortcut-list";

// Keyboard shortcuts (CONTEXT.md): `?` opens every shortcut, grouped by where
// it works, everywhere first and then the products in color order. The
// accessible list of what the key badges show. Esc closes it. Loaded when
// it first opens (./keys-layer).

const GROUPS = groupShortcuts(SHORTCUTS);

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => track("keys_shown", { via: "list" }), []);
  // Back goes to another page, and this one's list doesn't come along: the
  // layer it's in outlives the page.
  const router = useRouter({ warn: false }) as
    | ReturnType<typeof useRouter>
    | undefined;
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(
    () =>
      router?.history.subscribe(({ action }: { action: { type: string } }) => {
        // The page's own notes in its address leave the list be.
        if (action.type !== "REPLACE") close.current();
      }),
    [router],
  );
  const done = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {/* Focus starts on Done, its one control, which stays in view at the
          foot: the list opens at its top, and the arrows scroll it. */}
      <DialogContent initialFocus={done} size="wide">
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <div className="mt-4 gap-x-8 sm:columns-2">
          {GROUPS.map((group) => (
            <section
              key={group.area}
              aria-labelledby={`shortcuts-${group.area}`}
              className="mb-6 break-inside-avoid"
            >
              <h3 id={`shortcuts-${group.area}`} className="emph-label text-xs">
                {group.name}
              </h3>
              <dl className="mt-1 divide-y divide-hairline">
                {group.shortcuts.map((shortcut) => (
                  <Row key={shortcut.id} shortcut={shortcut} />
                ))}
              </dl>
            </section>
          ))}
        </div>
        <DialogFooter className="items-center">
          {/* The one line here that isn't a shortcut. */}
          <p className="mr-auto text-muted text-xs">
            For luck on finals, rub Testudo's nose. There's no key for that.
          </p>
          <WithTooltip label="Close" shortcut="Esc">
            <Button ref={done} variant="outline" onClick={onClose}>
              Done
            </Button>
          </WithTooltip>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({ shortcut }: { shortcut: Shortcut }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-4 py-1.5">
      <dt className="min-w-0">{shortcut.label}</dt>
      <dd className="flex shrink-0 items-center gap-1 text-muted text-xs">
        {shortcut.hold ? <span>Hold</span> : null}
        {shortcut.keys.map((chord, i) => (
          <Fragment key={chordWords(chord, isApple)}>
            {i > 0 ? <span>or</span> : null}
            <Kbd>{chordWords(chord, isApple)}</Kbd>
          </Fragment>
        ))}
      </dd>
    </div>
  );
}
