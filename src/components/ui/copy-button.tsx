import { Copy } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { Button } from "./button";
import { CopiedIcon, SwapText } from "./swap";
import { noteToast } from "./toast";
import { WithTooltip } from "./tooltip";

// Copying something from a page to paste somewhere else, said in place: the
// icon turns to a check for a moment (docs/PRODUCT-MODEL.md §5, row 4). What
// it copies and how is the caller's (~/features/share/clipboard, which says
// so when the browser blocks it): `copy` answers whether it worked.

/** How long a button says "Copied" before it offers to copy again. */
const COPIED_MS = 2000;

/** Whether something was just copied: true for a moment after it's set. */
function useCopied(): [boolean, (copied: boolean) => void] {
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
  copy,
  said,
  label = "Copy",
  icon = <Copy aria-hidden="true" />,
  variant = "outline",
}: {
  copy: () => Promise<boolean>;
  /** What a screen reader hears once it has: "Server address copied". */
  said: string;
  /** Its words at rest: "Copy link". */
  label?: string;
  /** Its icon at rest. */
  icon?: ReactNode;
  variant?: ComponentProps<typeof Button>["variant"];
}) {
  const [copied, setCopied] = useCopied();
  return (
    <>
      <Button
        variant={variant}
        onClick={async () => {
          if (await copy()) setCopied(true);
        }}
      >
        <CopiedIcon copied={copied}>{icon}</CopiedIcon>
        <SwapText>{copied ? "Copied" : label}</SwapText>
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
  copy,
  label,
  said,
}: {
  copy: () => Promise<boolean>;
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
          if (!(await copy())) return;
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
