import { cn } from "cn";
import { Link2, Share2 } from "lucide-react";
import {
  type ComponentProps,
  type ComponentType,
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { create } from "zustand";
import { useIsMobile } from "~/hooks/use-media-query";
import { BAR_ICON_BUTTON, Button } from "~/ui/button";
import { CopyButton } from "~/ui/copy-button";
import { Input } from "~/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "~/ui/popover";
import type { Sheet as SheetComponent } from "~/ui/sheet";
import { noteToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { copyText } from "./clipboard";
import { openShareSheet, prefersShareSheet } from "./native-share";

// Share (CONTEXT.md): an icon in the family bar beside the bell and the
// account, the same in Schedule and Plan (docs/decisions.md, "One bar at the
// top"). It opens a popover right below it: the link in a read-only field,
// "Copy link", and one sentence saying the link is a copy of the plan, held
// in the URL itself, so it won't follow later edits. The link is made when
// the popover opens, from the plan as it is then. A product can add more
// under it (Schedule's picture and calendar file: docs/decisions.md, "Share:
// link, picture or calendar"). On a phone or tablet with a share sheet the
// popover still opens, and its button says "Share link" and hands the link
// to the sheet (./native-share). A copy says so in place: the button turns
// to "Copied" for a moment (docs/PRODUCT-MODEL.md §5, row 4); only the share
// sheet's fallback, whose button says something else, says it in a toast.
//
// On a phone the bar has no room for it beside 44px targets: the icon steps
// aside, the product's own menu has "Share …" (`openShare`: Schedule's
// schedules, Plan's plans), and the same things open in a sheet. Except on
// a shared schedule, which has no such menu: its icon stays (`phone`).

const LazySheet = lazy<ComponentType<ComponentProps<typeof SheetComponent>>>(
  () => import("~/ui/sheet").then((m) => ({ default: m.Sheet })),
);

/** Share opened from a menu, on a phone. */
const requests = create<{ count: number }>(() => ({ count: 0 }));

/** Opens the page's Share, from its menu's row (a phone's). */
export function openShare(): void {
  requests.setState((s) => ({ count: s.count + 1 }));
}

/**
 * Where the icon is on a phone: gone, but where the head script marked a
 * shared link (the shared schedule's bar keeps it).
 */
const PHONE_SLOT = "max-md:[:root:not([data-boot-shared])_&]:hidden";

/**
 * Share before what it shares is in (the scheduler's plan, or its code):
 * the icon as the button draws it, where it will be, so the bar is its
 * final shape from the first frame (review round 9: Share came last, into
 * an empty slot). Nothing to press yet.
 */
export function SharePlaceholder() {
  return (
    <span
      aria-hidden="true"
      data-share-slot=""
      className={cn(BAR_ICON_BUTTON, "pointer-events-none", PHONE_SLOT)}
    >
      <Share2 size={16} strokeWidth={1.75} />
    </span>
  );
}

export function ShareButton({
  link,
  title,
  note,
  onCopied,
  onShared,
  tooltip,
  children,
  phone = false,
  className,
}: {
  /** The link, made fresh each time the popover opens. */
  link: () => string;
  /** The popover's heading: "Share Plan A". */
  title: ReactNode;
  /** What the link is, in one or two plain sentences. */
  note: ReactNode;
  /** After a copy that worked: count it. */
  onCopied?: () => void;
  /** After the share sheet sent the link somewhere: count it. */
  onShared?: () => void;
  /**
   * The Share icon's tooltip, naming what it shares: Plan's said "Share a
   * link to this schedule", a default meant for Schedule (review round 19).
   */
  tooltip: string;
  /** More ways to share, under the note; mounted only while it's open. */
  children?: ReactNode;
  /** The icon stays on a phone: the page has no menu with "Share …". */
  phone?: boolean;
  className?: string;
}) {
  const [url, setUrl] = useState("");
  const [open, setOpen] = useState(false);
  // A phone's sheet, mounted from its first opening on so it slides away.
  const [used, setUsed] = useState(false);
  const mobile = useIsMobile();
  // Decided as it opens, with the link: a phone's sheet, or the clipboard.
  const [sheet, setSheet] = useState(false);
  const fieldId = useId();
  const noteId = useId();

  const copy = async () => {
    const worked = await copyText(url);
    if (worked) onCopied?.();
    return worked;
  };

  const shareLink = () => {
    // Still inside the press, which the share sheet needs.
    void openShareSheet({ url }).then(async (result) => {
      if (result === "shared") onShared?.();
      else if (result === "failed" && (await copy()))
        noteToast("Copied link", { id: "share" });
    });
  };

  const onOpenChange = (next: boolean) => {
    if (!next) {
      setOpen(false);
      return;
    }
    const made = link();
    setUrl(made);
    setSheet(prefersShareSheet(made));
    setOpen(true);
    setUsed(true);
  };
  // Only requests made while this Share is on the page.
  const requested = requests((s) => s.count);
  const handled = useRef(requested);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new request opens it, nothing else
  useEffect(() => {
    if (requested > handled.current) onOpenChange(true);
    handled.current = requested;
  }, [requested]);

  const titleId = `${fieldId}-title`;
  const body = (
    <>
      <div className="flex gap-2">
        <label htmlFor={fieldId} className="sr-only">
          Share link
        </label>
        <Input
          id={fieldId}
          readOnly
          value={url}
          // The whole link at once, ready for ⌘C, if the button can't.
          onFocus={(e) => e.currentTarget.select()}
          className="ident flex-1 md:text-xs"
        />
        {sheet ? (
          <Button onClick={shareLink}>
            <Share2 aria-hidden="true" />
            Share link
          </Button>
        ) : (
          <CopyButton
            copy={copy}
            said="Copied link"
            label="Copy link"
            icon={<Link2 aria-hidden="true" />}
            variant="default"
          />
        )}
      </div>
      <p id={noteId} className="text-muted text-xs">
        {note}
      </p>
      {children}
    </>
  );

  if (mobile && !phone)
    return used ? (
      <Suspense fallback={null}>
        <LazySheet
          open={open}
          onOpenChange={onOpenChange}
          aria-labelledby={titleId}
          aria-describedby={noteId}
        >
          <div className="space-y-3 overflow-y-auto px-4 pt-2 pb-6">
            <h2 id={titleId} className="emph-heading text-base">
              {title}
            </h2>
            {body}
          </div>
        </LazySheet>
      </Suspense>
    ) : null;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <WithTooltip label={tooltip}>
        <PopoverTrigger
          render={
            <button
              type="button"
              aria-label="Share"
              data-share-button=""
              className={cn(
                // The family bar's icons: Feedback's and the bell's size.
                BAR_ICON_BUTTON,
                !phone && PHONE_SLOT,
                className,
              )}
            />
          }
        >
          <Share2 size={16} strokeWidth={1.75} aria-hidden="true" />
        </PopoverTrigger>
      </WithTooltip>
      <PopoverContent
        side="bottom"
        align="end"
        aria-labelledby={titleId}
        aria-describedby={noteId}
        className="w-[380px] max-w-[calc(100vw-16px)] space-y-3"
      >
        <h2 id={titleId} className="emph-heading text-sm">
          {title}
        </h2>
        {body}
      </PopoverContent>
    </Popover>
  );
}
