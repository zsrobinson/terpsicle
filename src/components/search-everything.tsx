import { cn } from "cn";
import { Search } from "lucide-react";
import { useState } from "react";
import { lazyComponent } from "~/lib/lazy-component";
import { isApple, modKey, useShortcut } from "~/lib/shortcuts";
import { BAR_ICON_BUTTON } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";

// One search from anywhere (Round 5, 18B; docs/decisions.md "One search
// from anywhere"): the bar's magnifier, and ⌘K (Ctrl K elsewhere) on every
// page, even while typing in a field. The box and what it reads load on
// first use (~/features/palette), so no page's first load carries them.

const Palette = lazyComponent(
  () => import("~/features/palette/palette").then((m) => m.Palette),
  () => null,
  { Loading: null },
);

export const SEARCH_EVERYTHING_LABEL = "Search everything";

export function SearchEverything({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  // Kept once opened, so closing plays its way out.
  const [used, setUsed] = useState(false);
  if (open && !used) setUsed(true);

  useShortcut({ key: "k", mod: true, whileTyping: true }, () => {
    setOpen((was) => !was);
    return true;
  });

  return (
    <>
      <WithTooltip label={SEARCH_EVERYTHING_LABEL} shortcut={modKey("K")}>
        <button
          type="button"
          aria-label={SEARCH_EVERYTHING_LABEL}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-keyshortcuts={isApple ? "Meta+K" : "Control+K"}
          data-testid="search-everything"
          onPointerEnter={() => void Palette.preload()}
          onFocus={() => void Palette.preload()}
          onClick={() => setOpen(true)}
          className={cn(BAR_ICON_BUTTON, className)}
        >
          <Search size={16} aria-hidden="true" />
        </button>
      </WithTooltip>
      {used ? <Palette open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}
