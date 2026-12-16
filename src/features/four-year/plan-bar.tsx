import { useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import {
  CalendarDays,
  ChevronDown,
  Copy,
  Eraser,
  FileText,
  LayoutGrid,
  Map as MapIcon,
  Pencil,
  Plus,
  Redo2,
  RefreshCw,
  Trash2,
  Undo2,
} from "lucide-react";
import { useRef, useState } from "react";
import { AppBar } from "~/components/app-bar";
import {
  ProblemsSizer,
  ProblemsSlot,
  ProblemsStatus,
} from "~/components/workbench/status";
import { firstTermChoices, fourYearTermLabel } from "~/core/four-year/terms";
import { canRedo, canUndo } from "~/core/plans/history";
import type { FourYearDoc } from "~/core/schema/four-year";
import { SaveDot, usePlanSaveState } from "~/features/sync/save-dot";
import { modKey } from "~/lib/shortcuts";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
  ActionMenuSub,
  ActionMenuText,
  usePhoneMenus,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { Input } from "~/ui/input";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import {
  deleteDoc,
  duplicateDoc,
  newDoc,
  removeGrades,
  renameDoc,
  setFirstTerm,
} from "./actions";
import {
  CLOSE_DRILL,
  type PlanNav,
  useModel,
  usePlanNav,
  useProblemCounts,
} from "./model";
import { PlanShare } from "./share";
import { useFourYear } from "./store";
import { planToolShortcut } from "./views";

// Plan's bar (V3 §2.13): the family bar (~/components/app-bar), as the scheduler's.
// Its context is the open plan's name with its ▾ menu (switch, Rename,
// Duplicate, New, the first semester, Delete with Undo), then undo and redo
// (V3 §2.3); on a phone the menu is a sheet (the kit's ActionMenu), since
// its submenu of first semesters has no room there. Its status is where the
// plan is saved (the save dot, as in Schedule's and Todo's bars: this
// browser, or the account while signed in) and the problems, which open the
// Problems view; then Share. Each slot holds its place from the first paint
// (docs/PRODUCT-MODEL.md §2.2). The credits aren't here: the summary line
// over the semesters is their one home (§2.2, "Credits leave Four-year's
// bar"), and on a phone the bar is the plan's name alone (§3).

function RenameField({
  doc,
  onDone,
}: {
  doc: FourYearDoc;
  onDone: () => void;
}) {
  const [value, setValue] = useState(doc.name);
  // Escape unmounts the field, and a blur can still follow: finish once.
  const finished = useRef(false);
  const finish = (save: boolean) => {
    if (finished.current) return;
    finished.current = true;
    if (save) renameDoc(doc, value);
    onDone();
  };
  return (
    <Input
      autoFocus
      aria-label="Four-year plan name"
      maxLength={60}
      value={value}
      onChange={(event) => setValue(event.target.value)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => finish(true)}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish(true);
        if (event.key === "Escape") finish(false);
      }}
      className="w-40 font-medium"
    />
  );
}

/**
 * Samples and Import, off the rail (docs/PRODUCT-MODEL.md §2.1): a panel
 * view with Back, and a reading page. The plan's menu is their way in once
 * the plan exists, beside the first visit's.
 */
function openSamples(nav: PlanNav): void {
  nav.go({ tab: "templates", ...CLOSE_DRILL }, { drill: true });
}

function openImport(nav: PlanNav): void {
  nav.go({ tab: "import", ...CLOSE_DRILL });
}

/** The plan menu's ways to add many courses at once. */
function FillItems() {
  const nav = usePlanNav();
  return (
    <>
      <ActionMenuItem
        icon={<LayoutGrid aria-hidden="true" />}
        tooltip="A major's courses by semester, to fill your empty semesters"
        onSelect={() => openSamples(nav)}
      >
        Sample plans
      </ActionMenuItem>
      <ActionMenuItem
        icon={<FileText aria-hidden="true" />}
        tooltip="Add the courses you've taken from Testudo's unofficial transcript"
        onSelect={() => openImport(nav)}
      >
        Import your transcript
      </ActionMenuItem>
    </>
  );
}

function DocMenu({ onRename }: { onRename: () => void }) {
  const { doc, today } = useModel();
  const docs = useFourYear((s) => s.history.present.docs);
  const setActive = useFourYear((s) => s.setActive);
  return (
    <ActionMenu
      title="Four-year plans"
      tooltip="Switch, rename, copy or delete this four-year plan"
      className="w-[240px]"
      trigger={
        <button
          type="button"
          // Rhea's toggle at the bar's one height (a 28px pill, `pr-1.5`
          // beside its chevron, as Schedule's term picker; docs/RULES.md,
          // R1 and L6): a menu of plans, so no selected fill.
          className={cn(
            "flex h-7 min-w-0 items-center gap-1 pr-1.5 pl-2.5 font-medium text-sm transition-colors hover:bg-hover data-popup-open:bg-hover",
            RADIUS.control,
          )}
        >
          <span className="truncate">{doc.name}</span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 text-muted"
          />
        </button>
      }
    >
      {docs.length > 1 ? (
        <>
          <ActionMenuRadioGroup
            label="Your four-year plans"
            value={doc.id}
            onValueChange={setActive}
          >
            {docs.map((d) => (
              <ActionMenuRadioItem
                key={d.id}
                value={d.id}
                icon={<MapIcon aria-hidden="true" />}
              >
                {d.name}
              </ActionMenuRadioItem>
            ))}
          </ActionMenuRadioGroup>
          <ActionMenuSeparator />
        </>
      ) : null}
      {/* Every item has its icon (docs/RULES.md, K5): one label column. */}
      <ActionMenuItem icon={<Pencil aria-hidden="true" />} onSelect={onRename}>
        Rename
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Copy aria-hidden="true" />}
        onSelect={() => duplicateDoc(doc)}
      >
        Duplicate
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Plus aria-hidden="true" />}
        onSelect={() => newDoc(doc.firstTermId)}
      >
        New four-year plan
      </ActionMenuItem>
      <ActionMenuSub
        icon={<CalendarDays aria-hidden="true" />}
        label={`Starts in ${fourYearTermLabel(doc.firstTermId)}`}
        className="w-[180px]"
      >
        <ActionMenuRadioGroup
          value={doc.firstTermId}
          onValueChange={(term) => setFirstTerm(doc, term)}
        >
          {firstTermChoices(today).map((term) => (
            <ActionMenuRadioItem key={term} value={term}>
              {fourYearTermLabel(term)}
            </ActionMenuRadioItem>
          ))}
        </ActionMenuRadioGroup>
      </ActionMenuSub>
      <ActionMenuSeparator />
      <FillItems />
      <ActionMenuSeparator />
      {Object.keys(doc.grades).length > 0 ? (
        <ActionMenuItem
          icon={<Eraser aria-hidden="true" />}
          onSelect={() => removeGrades(doc)}
        >
          Remove grades
        </ActionMenuItem>
      ) : null}
      <ActionMenuItem
        variant="destructive"
        icon={<Trash2 aria-hidden="true" />}
        confirm={`Delete ${doc.name}?`}
        onSelect={() => deleteDoc(doc)}
      >
        Delete
      </ActionMenuItem>
    </ActionMenu>
  );
}

function UndoRedo({ className }: { className?: string }) {
  const history = useFourYear((s) => s.history);
  const undo = useFourYear((s) => s.undo);
  const redo = useFourYear((s) => s.redo);
  return (
    <div className={cn("flex shrink-0 items-center", className)}>
      <WithTooltip label="Undo" shortcut={modKey("Z")}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Undo"
          disabled={!canUndo(history)}
          onClick={undo}
        >
          <Undo2 aria-hidden="true" />
        </Button>
      </WithTooltip>
      <WithTooltip label="Redo" shortcut={modKey("Z", { shift: true })}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Redo"
          disabled={!canRedo(history)}
          onClick={redo}
        >
          <Redo2 aria-hidden="true" />
        </Button>
      </WithTooltip>
    </div>
  );
}

/** Where the plan is saved: the save dot (§6.1). */
function PlanSaveDot({ phone }: { phone: boolean }) {
  const storageFailed = useFourYear((s) => s.storageFailed);
  const { state, sync, retry } = usePlanSaveState(storageFailed);
  return (
    <SaveDot state={state} sync={sync} onRetry={retry} quietWhenSaved={phone} />
  );
}

/**
 * A phone's long form of the dot at the top of the plan sheet (docs/design/
 * phone-parity.md, "Undo, saving and sync"): its sentence, with Sync now
 * while signed in.
 */
function SheetSavedState() {
  const storageFailed = useFourYear((s) => s.storageFailed);
  const { state, retry } = usePlanSaveState(storageFailed);
  return (
    <>
      <ActionMenuText>
        <p data-save-shape={state.shape} className="text-sm">
          {state.detail}
        </p>
      </ActionMenuText>
      {retry && state.reason !== "storage" ? (
        <ActionMenuItem
          keepOpen
          icon={<RefreshCw aria-hidden="true" />}
          tooltip="Check with your account now"
          onSelect={() => retry()}
        >
          Sync now
        </ActionMenuItem>
      ) : null}
      <ActionMenuSeparator />
    </>
  );
}

/** The plan's name and its menu, or the field that renames it. */
function PlanName() {
  const { doc } = useModel();
  const phone = usePhoneMenus();
  const [renaming, setRenaming] = useState(false);
  return renaming ? (
    <RenameField doc={doc} onDone={() => setRenaming(false)} />
  ) : phone ? (
    <DocSheet onRename={() => setRenaming(true)} />
  ) : (
    <DocMenu onRename={() => setRenaming(true)} />
  );
}

/**
 * A phone's four-year plans: the same choices as the ▾ menu, in one sheet,
 * with the first semester as a list of its own at the end.
 */
function DocSheet({ onRename }: { onRename: () => void }) {
  const { doc, today } = useModel();
  const docs = useFourYear((s) => s.history.present.docs);
  const setActive = useFourYear((s) => s.setActive);
  const history = useFourYear((s) => s.history);
  const undo = useFourYear((s) => s.undo);
  const redo = useFourYear((s) => s.redo);
  // Rename puts a field where the button was: the sheet leaves focus there.
  const renaming = useRef(false);
  return (
    <ActionMenu
      title="Four-year plans"
      description={doc.name}
      tooltip="Switch, rename, copy or delete this four-year plan"
      finalFocus={() => {
        const sent = renaming.current;
        renaming.current = false;
        return sent ? false : null;
      }}
      trigger={
        // The plan's name alone: its figures are the canvas's.
        <button
          type="button"
          className={cn(
            "flex h-11 min-w-0 items-center gap-1 pr-2 pl-2.5 text-left transition-colors hover:bg-hover data-popup-open:bg-hover",
            RADIUS.control,
          )}
        >
          <span className="min-w-0 truncate font-medium text-sm">
            {doc.name}
          </span>
          <ChevronDown
            size={14}
            aria-hidden="true"
            className="shrink-0 text-muted"
          />
        </button>
      }
    >
      <SheetSavedState />
      {/* Their lasting place on a phone: the bar's buttons give way to the
          plan's name at large text, and a toast's Undo goes with the toast. */}
      <ActionMenuItem
        icon={<Undo2 aria-hidden="true" />}
        disabled={!canUndo(history)}
        onSelect={undo}
      >
        Undo
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Redo2 aria-hidden="true" />}
        disabled={!canRedo(history)}
        onSelect={redo}
      >
        Redo
      </ActionMenuItem>
      <ActionMenuSeparator />
      {docs.length > 1 ? (
        <>
          <ActionMenuRadioGroup value={doc.id} onValueChange={setActive}>
            {docs.map((d) => (
              <ActionMenuRadioItem
                key={d.id}
                value={d.id}
                icon={<MapIcon aria-hidden="true" />}
              >
                {d.name}
              </ActionMenuRadioItem>
            ))}
          </ActionMenuRadioGroup>
          <ActionMenuSeparator />
        </>
      ) : null}
      <ActionMenuItem
        icon={<Plus aria-hidden="true" />}
        onSelect={() => newDoc(doc.firstTermId)}
      >
        New four-year plan
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Copy aria-hidden="true" />}
        onSelect={() => duplicateDoc(doc)}
      >
        Duplicate
      </ActionMenuItem>
      <ActionMenuItem
        icon={<Pencil aria-hidden="true" />}
        onSelect={() => {
          renaming.current = true;
          onRename();
        }}
      >
        Rename
      </ActionMenuItem>
      <FillItems />
      {Object.keys(doc.grades).length > 0 ? (
        <ActionMenuItem
          icon={<Eraser aria-hidden="true" />}
          onSelect={() => removeGrades(doc)}
        >
          Remove grades
        </ActionMenuItem>
      ) : null}
      <ActionMenuItem
        variant="destructive"
        icon={<Trash2 aria-hidden="true" />}
        confirm={`Delete ${doc.name}?`}
        onSelect={() => deleteDoc(doc)}
      >
        Delete
      </ActionMenuItem>
      <ActionMenuSeparator />
      <ActionMenuRadioGroup
        label="Starts in"
        value={doc.firstTermId}
        onValueChange={(term) => setFirstTerm(doc, term)}
      >
        {firstTermChoices(today).map((term) => (
          <ActionMenuRadioItem key={term} value={term}>
            {fourYearTermLabel(term)}
          </ActionMenuRadioItem>
        ))}
      </ActionMenuRadioGroup>
    </ActionMenu>
  );
}

export function PlanBar({
  compact,
  onOpenProblems,
}: {
  /** A phone's bar, as the scheduler's. */
  compact: boolean;
  onOpenProblems: () => void;
}) {
  const { deptsLoading: checking } = useModel();
  const counts = useProblemCounts();
  // Where an admin's pinned notes are looked up: the view's own path.
  const pathname = useLocation({ select: (l) => l.pathname });
  return (
    <AppBar
      current="plan"
      heading
      compact={compact}
      feedback="plan"
      pathname={pathname}
      context={
        // Undo and Redo fold as one of the bar's parts (5, ~/lib/bar-folds),
        // wherever the bar has no room for them, a phone's as a tablet's
        // at 768px (review round 20: at 390 and 1001px and not at 768).
        // They're in the plan's sheet too (DocSheet). At large text a
        // phone's bar has no room for the plan's name and both: the name
        // keeps it. In rem, so it follows the text size.
        <div className="@container flex min-w-0 flex-1 items-center gap-2">
          <PlanName />
          <UndoRedo className="max-md:@max-[12rem]:hidden [:root[data-bar-crowd~='5']_&]:hidden" />
        </div>
      }
      share={<PlanShare />}
      save={(phone) => <PlanSaveDot phone={phone} />}
      status={
        // The glyph's width below 1536px, as the scheduler's (./top-bar):
        // at 768px the words' slot left the plan's name "My pl…" (review
        // round 4). Its words are its name and in its tooltip. Its room is
        // the widest the count can show at this width, held from the first
        // paint while the count comes, the count at its end (the owner,
        // review round 15: "Reserve one fixed width that holds the widest
        // message the slot can show at that viewport … Don't shrink to fit
        // when the count arrives").
        <ProblemsSlot>
          <div
            data-problems-room=""
            className="grid w-full min-w-0 justify-items-end *:[grid-area:1/1]"
          >
            <ProblemsSizer compact={compact} wordsFrom="fold" always />
            <ProblemsStatus
              held
              counts={counts}
              checking={checking}
              compact={compact}
              wordsFrom="fold"
              shortcut={planToolShortcut("problems")}
              onOpen={onOpenProblems}
            />
          </div>
        </ProblemsSlot>
      }
    />
  );
}
