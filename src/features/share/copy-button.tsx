import { Copy } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "~/ui/button";
import { CopiedIcon, SwapText } from "~/ui/swap";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { copyText } from "./clipboard";

// Copying words from a page to paste somewhere else, said in place: the
// icon turns to a check for a moment (docs/PRODUCT-MODEL.md §5, row 4).

/** How long a button says "Copied" before it offers to copy again. */
const COPIED_MS = 2000;

/** Whether something was just copied: true for a moment after it's set. */
export function useCopied(): [boolean, (copied: boolean) => void] {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const done = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(done);
  }, [copied]);
  return [copied, setCopied];
}

/** Copy, in words, beside the field it copies. */
export function CopyButton({
  text,
  said,
}: {
  text: string;
  /** What a screen reader hears once it has: "Server address copied". */
  said: string;
}) {
  const [copied, setCopied] = useCopied();
  return (
    <>
      <Button
        variant="outline"
        onClick={async () => {
          if (await copyText(text)) setCopied(true);
        }}
      >
        <CopiedIcon copied={copied}>
          <Copy aria-hidden="true" />
        </CopiedIcon>
        <SwapText>{copied ? "Copied" : "Copy"}</SwapText>
      </Button>
      <span role="status" className="sr-only">
        {copied ? said : ""}
      </span>
    </>
  );
}

/**
 * Copy as an icon, beside words too long for a field. An icon alone can't
 * say what's next, so a toast does.
 */
export function CopyIconButton({
  text,
  label,
  said,
}: {
  text: string;
  /** Its tooltip and its name: "Copy this question". */
  label: string;
  /** The toast: what was copied, and what to do with it. */
  said: string;
}) {
  const [copied, setCopied] = useCopied();
  return (
    <WithTooltip label={label}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        className="text-muted"
        onClick={async () => {
          if (!(await copyText(text))) return;
          setCopied(true);
          noteToast(said, { id: "clipboard" });
        }}
      >
        <CopiedIcon copied={copied}>
          <Copy aria-hidden="true" />
        </CopiedIcon>
      </Button>
    </WithTooltip>
  );
}
