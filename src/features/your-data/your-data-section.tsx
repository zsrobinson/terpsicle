import { cn } from "cn";
import { Download, FileUp } from "lucide-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { track } from "~/lib/analytics";
import { Button } from "~/ui/button";
import { InlineError } from "~/ui/inline-error";
import { ListRow } from "~/ui/list-row";
import { RADIUS } from "~/ui/radius";
import { noteToast, undoToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import type { AppliedImport, DataWho, PreparedImport } from "./actions";

// Settings › Your data (`/settings/your-data`, docs/DATA.md §5.6): download
// everything you've made as one file, add a file back, and (signed in)
// delete your account. The page's title names it, so it has no heading.
// Adding shows what it would do first, inline, never in a dialog; once
// added, Undo takes it out again (DESIGN.md §5).

/** The actions load on the first click: Settings' first load carries none of it. */
const actions = () => import("./actions");

const FAILED = "That didn't go through. Check your connection and try again.";

/** How many of something, in words. */
const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export function YourDataSection({
  who,
  children,
}: {
  who: DataWho;
  /** Rows after these (the page puts Delete account here, signed in). */
  children?: ReactNode;
}) {
  return (
    <div>
      <DownloadRow who={who} />
      <AddRow who={who} />
      {children}
    </div>
  );
}

/**
 * One row of the section: what it does on the left, its button on the
 * right, and under the words what it says back (an error, a preview).
 */
export function DataRow({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: ReactNode;
  action: ReactNode;
  children?: ReactNode;
}) {
  return (
    // A phone stacks the button under the words, which otherwise wrap in
    // 60% of the width beside it.
    <ListRow
      align="start"
      className="mx-0 px-0 max-sm:flex-col max-sm:gap-3"
      trail={action}
    >
      <span className="font-medium text-fg">{title}</span>
      <p className="emph-secondary mt-0.5 text-xs">{description}</p>
      {children}
    </ListRow>
  );
}

function DownloadRow({ who }: { who: DataWho }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const { name, grades } = await (await actions()).downloadData(who);
      track("data_downloaded", { from: who.signedIn ? "account" : "browser" });
      noteToast(`Downloaded ${name}`, {
        id: "your-data",
        description: grades
          ? "Keep it somewhere safe: it has your grades in it."
          : undefined,
      });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <DataRow
      title="Download your data"
      description={
        who.signedIn
          ? `Your schedules, four-year plans with grades, settings, ${who.todo ? "Todo tasks, " : ""}seat watches, notification settings, class chats with the messages you wrote, and your reviews, in one file.`
          : "The schedules, four-year plans and settings in this browser, in one file. Sign in to include your account's too."
      }
      action={
        <WithTooltip label="Downloads a .json file you can add back later">
          <Button
            variant="outline"
            size="sm"
            busy={busy}
            onClick={() => void download()}
          >
            <Download aria-hidden="true" />
            {busy ? "Getting it ready…" : "Download"}
          </Button>
        </WithTooltip>
      }
    >
      {failed ? (
        <InlineError message={FAILED} className="pb-0 text-xs" />
      ) : null}
    </DataRow>
  );
}

type AddState =
  | { kind: "idle" }
  | { kind: "reading" }
  | { kind: "error"; message: string }
  | { kind: "preview"; prepared: Prepared }
  | { kind: "adding"; prepared: Prepared };

/** A file read, and what adding it would do (`prepareImport`). */
type Prepared = Extract<PreparedImport, { status: "ok" }>;

function AddRow({ who }: { who: DataWho }) {
  const [state, setState] = useState<AddState>({ kind: "idle" });
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const where = who.signedIn ? "your account" : "this browser";

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setState({ kind: "reading" });
    try {
      const prepared = await (await actions()).prepareImport(file, who);
      setState(
        prepared.status === "ok"
          ? { kind: "preview", prepared }
          : { kind: "error", message: prepared.message },
      );
    } catch {
      setState({ kind: "error", message: FAILED });
    } finally {
      // The same file can be chosen again.
      if (input.current) input.current.value = "";
    }
  };

  const add = async (prepared: Prepared) => {
    setState({ kind: "adding", prepared });
    try {
      const { applyImport, undoApplied, undoTasks } = await actions();
      const applied = await applyImport(prepared.file, who);
      const counts = {
        plans: applied.plan.added.plans.length,
        fourYear: applied.plan.added.fourYear.length,
        tasks: applied.plan.tasks.length - applied.tasksLeftOut,
      };
      track("data_file_added", counts);
      setState({ kind: "idle" });
      // Undoes, says what's left if it can't finish, and offers to go on.
      const undo = async (step: () => Promise<string[]>): Promise<void> => {
        try {
          const left = await step();
          if (left.length === 0) return track("data_file_undone", {});
          noteToast(
            `${count(left.length, "task", "tasks")} from the file ${left.length === 1 ? "is" : "are"} still in Todo`,
            {
              id: "your-data-undo",
              description: "Check your connection.",
              retry: () => void undo(() => undoTasks(left)),
            },
          );
        } catch {
          noteToast("We couldn't undo that", {
            id: "your-data-undo",
            retry: () => void undo(step),
          });
        }
      };
      undoToast({
        id: "your-data",
        message: addedMessage(counts, applied.plan.settingsChanged),
        description: addedDescription(applied, where),
        tooltip: "Take out what the file added",
        onUndo: () => void undo(() => undoApplied(applied)),
      });
    } catch {
      setState({ kind: "error", message: FAILED });
    }
  };

  const busy = state.kind === "reading" || state.kind === "adding";
  return (
    <>
      {/* Before the button that opens it; the button is its label. */}
      <input
        ref={input}
        id={inputId}
        type="file"
        accept=".json,application/json"
        title="Choose a Terpsicle data file (.json)"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => void choose(event.target.files?.[0])}
      />
      <DataRow
        title="Add a data file"
        description={`Adds the ${who.signedIn && who.todo ? "schedules, four-year plans, settings and Todo tasks" : "schedules, four-year plans and settings"} from a file you downloaded here to ${where}. Nothing you have is replaced: a schedule or plan that's different in the file is added as a copy.`}
        action={
          <WithTooltip label="Choose a Terpsicle data file (.json)">
            <Button
              variant="outline"
              size="sm"
              busy={busy}
              onClick={() => input.current?.click()}
            >
              <FileUp aria-hidden="true" />
              {state.kind === "reading" ? "Reading…" : "Choose file"}
            </Button>
          </WithTooltip>
        }
      >
        {state.kind === "error" ? (
          <InlineError message={state.message} className="pb-0 text-xs" />
        ) : null}
        {state.kind === "preview" || state.kind === "adding" ? (
          <ImportPreview
            prepared={state.prepared}
            where={where}
            adding={state.kind === "adding"}
            onAdd={() => void add(state.prepared)}
            onCancel={() => setState({ kind: "idle" })}
          />
        ) : null}
      </DataRow>
    </>
  );
}

/** "2 schedules and 1 four-year plan are": what's in the file and here already. */
function alreadyHere(same: { plans: number; fourYear: number }): string {
  const parts = [
    same.plans > 0 && count(same.plans, "schedule", "schedules"),
    same.fourYear > 0 &&
      count(same.fourYear, "four-year plan", "four-year plans"),
  ].filter((p): p is string => typeof p === "string");
  return `${parts.join(" and ")} ${same.plans + same.fourYear === 1 ? "is" : "are"}`;
}

function capitalized(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function addedMessage(
  counts: { plans: number; fourYear: number; tasks: number },
  settings: boolean,
): string {
  const parts = [
    counts.plans > 0 && count(counts.plans, "schedule", "schedules"),
    counts.fourYear > 0 &&
      count(counts.fourYear, "four-year plan", "four-year plans"),
    counts.tasks > 0 && count(counts.tasks, "task", "tasks"),
  ].filter((p): p is string => typeof p === "string");
  if (parts.length === 0)
    return settings ? "Added the file's settings" : "Nothing new to add";
  const last = parts.pop();
  return `Added ${parts.length > 0 ? `${parts.join(", ")} and ${last}` : last}`;
}

/** What Undo does, or which tasks didn't come in as the file has them. */
function addedDescription(applied: AppliedImport, where: string): string {
  const { tasksLeftOut, tasksStopped, notMarkedDone } = applied;
  const parts: string[] = [];
  if (notMarkedDone !== null)
    parts.push(
      `We couldn't mark ${notMarkedDone} done, so check it off in Todo.`,
    );
  if (tasksLeftOut > 0) {
    const left = `${count(tasksLeftOut, "task wasn't", "tasks weren't")} added`;
    parts.push(
      tasksStopped
        ? `${left}. Check your connection and add the file again: what's already here is skipped.`
        : `${left}: Todo keeps 500 at most, with dates from 30 days back to a year ahead.`,
    );
  }
  return parts.length > 0
    ? parts.join(" ")
    : `Undo takes it out of ${where} again.`;
}

/** How many names the preview lists before "and n more". */
const SHOWN = 6;

/** What adding the file would do, before it does it. */
function ImportPreview({
  prepared,
  where,
  adding,
  onAdd,
  onCancel,
}: {
  prepared: Prepared;
  where: string;
  adding: boolean;
  onAdd: () => void;
  onCancel: () => void;
}) {
  const { plan, summary, names } = prepared;
  const same = plan.same.plans + plan.same.fourYear;
  const nothing = names.length === 0 && !plan.settingsChanged;
  return (
    <div
      data-private=""
      aria-live="polite"
      className={cn(
        "mt-3 flex flex-col gap-2 border border-hairline px-3 py-2",
        RADIUS.denseContainer,
      )}
    >
      <p className="font-medium text-fg">{summary}</p>
      {names.length > 0 ? (
        <ul className="flex flex-col gap-0.5 text-xs text-muted">
          {names.slice(0, SHOWN).map((name, i) => (
            // Two tasks can share a title; the list never reorders.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <li key={i} className="truncate">
              {name}
            </li>
          ))}
          {names.length > SHOWN ? (
            <li>and {names.length - SHOWN} more</li>
          ) : null}
        </ul>
      ) : null}
      {same > 0 || (plan.settingsChanged && names.length > 0) ? (
        <p className="text-xs text-muted">
          {[
            same > 0 &&
              (nothing
                ? `Its ${alreadyHere(plan.same)} already here.`
                : `${capitalized(alreadyHere(plan.same))} already here, unchanged.`),
            plan.settingsChanged &&
              names.length > 0 &&
              "Settings you don't have yet, like course colors and blocks, are added; yours stay.",
          ]
            .filter(Boolean)
            .join(" ")}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        {nothing ? null : (
          <WithTooltip label={`Adds these to ${where}. Undo takes them out.`}>
            <Button size="sm" disabled={adding} onClick={onAdd}>
              {adding
                ? "Adding…"
                : where === "your account"
                  ? "Add to your account"
                  : "Add to this browser"}
            </Button>
          </WithTooltip>
        )}
        {/* Alone, Done is the one thing to press: outlined, flush with the
            words above, where a ghost's padding would indent it. */}
        <WithTooltip label="Leaves everything as it is">
          <Button
            variant={nothing ? "outline" : "ghost"}
            size="sm"
            disabled={adding}
            onClick={onCancel}
          >
            {nothing ? "Done" : "Cancel"}
          </Button>
        </WithTooltip>
      </div>
    </div>
  );
}
