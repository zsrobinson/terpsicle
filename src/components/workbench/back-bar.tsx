import { cn } from "cn";
import { BackButton, PANEL_HEADER_ROW } from "~/ui/page-header";
import { WithTooltip } from "~/ui/tooltip";
import { useDrillRowEnd } from "./drawer-note";
import { useDrillControlsRef, useScrolledTitle } from "./drill-title";

/**
 * A drill-in's header in a workbench sidebar: "‹ Search   CMSC351". One
 * Back, to wherever you came from (the browser's Back does the same),
 * labeled with that view's short name, then this view's name. Going from
 * course to course never builds a trail to aim at. A course's own title is
 * right under this; once it has scrolled away, its code and title are here,
 * in place of what the drawer has to say of the week (`DrawerNoteProvider`).
 */
export function DrillBackBar({
  back,
  name,
  mono = false,
  onBack,
  controls = false,
}: {
  /** Where Back goes: "Search", or a course code (`mono`). */
  back: { label: string; mono: boolean };
  /** This view's short name. */
  name: string;
  /** The name is a code ("CMSC351"). */
  mono?: boolean;
  onBack: () => void;
  /**
   * The row ends in the drill-in's own (`DrillControls`), in place of the
   * drawer's: a control that says this view's name as well ("‹ 3 of 176 ›"),
   * so the name is only read out.
   */
  controls?: boolean;
}) {
  // From one plan's CMSC351 back to another's: "Back", not "CMSC351".
  const same = back.label === name;
  const { bar, title } = useScrolledTitle();
  const controlsRef = useDrillControlsRef();
  const { note, end } = useDrillRowEnd();
  return (
    <div
      ref={bar}
      // One row, in place of the panel's header (the gate's panel-anatomy).
      data-panel-header="drill"
      className={cn("flex items-center gap-2 px-4", PANEL_HEADER_ROW)}
    >
      <WithTooltip
        label={same ? "Back" : `Back to ${back.label}`}
        shortcut="Esc"
      >
        <BackButton onClick={onBack} className="min-w-0 max-w-[60%] shrink-0">
          {same ? (
            "Back"
          ) : (
            <>
              <span className="sr-only">Back to </span>
              <span className={cn("truncate", back.mono && "ident")}>
                {back.label}
              </span>
            </>
          )}
        </BackButton>
      </WithTooltip>
      <span
        aria-current="page"
        // A course's own title, right under this, says its code.
        className={cn(
          // The panel header's title, by its name in a drill-in.
          "emph-title min-w-0 truncate text-base leading-5",
          (mono || controls) && "sr-only",
        )}
      >
        {name}
      </span>
      {title ? (
        // The name above and the title itself say it to a screen reader.
        <WithTooltip
          label={`${title.code} ${title.title}`}
          wordless
          under
          side="bottom"
        >
          {/* The bar's whole height, so its tooltip is clear of the bar. */}
          <span
            aria-hidden="true"
            data-scrolled-title=""
            className="-mb-px flex min-w-0 items-center self-stretch"
          >
            <span className="emph-title truncate text-base leading-5">
              <span className="ident">{title.code}</span> {title.title}
            </span>
          </span>
        </WithTooltip>
      ) : note && !controls ? (
        <p
          data-drawer-note=""
          className="ml-auto min-w-0 truncate text-muted text-xs"
        >
          {note}
        </p>
      ) : null}
      {/* Where the strip has it: 12px from the edge. */}
      {controls ? (
        <div ref={controlsRef} className="contents" />
      ) : end ? (
        <div className="-mr-1 ml-auto shrink-0">{end}</div>
      ) : null}
    </div>
  );
}
