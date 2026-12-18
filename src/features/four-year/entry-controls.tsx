import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { PanelFooter } from "~/components/panel";
import { entriesInTerm, fourYearTermLabel } from "~/core/four-year/terms";
import type { FourYearEntry, FourYearTerm } from "~/core/schema/four-year";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { entryName, moveEntry } from "./actions";
import { moveTargets, removeFromSemester } from "./block";
import {
  CreditChoices,
  countsAsWords,
  GenEdChoices,
  useCreditChoices,
  useCreditsText,
  useOrGenEds,
} from "./entry-choices";
import { useModel } from "./model";
import { restDrawer } from "./workbench-store";

// What a row's ⋯ does, in the panel the row opens: its semester, its place
// in it, its credits, what it counts as, and Remove. Touch has no ⋯ on a row
// (./block.tsx), so a course, a placeholder and a transfer credit each have
// all of its actions where a tap lands (src/routes/plan.test.tsx, "a tap
// opens what the row's menu does").

/** Where it is, and the way to move it: the term itself, as a quiet select. */
export function TermField({
  entry,
  className,
}: {
  entry: FourYearEntry;
  className?: string;
}) {
  const { doc, columns } = useModel();
  const { extra } = moveTargets(columns, entry);
  const what = entryName(entry);
  const name = fourYearTermLabel(entry.term);
  const item = (term: FourYearTerm) => (
    <ActionMenuRadioItem key={term} value={term}>
      {fourYearTermLabel(term)}
    </ActionMenuRadioItem>
  );
  return (
    <ActionMenu
      title={`Move ${what} to`}
      tooltip={`Move ${what} to another semester`}
      align="start"
      className="w-[200px]"
      trigger={
        <Button
          variant="ghost"
          size="sm"
          aria-label={`${name}. Move ${what}`}
          className={className}
        >
          {name}
          <ChevronDown aria-hidden="true" className="text-muted" />
        </Button>
      }
    >
      <ActionMenuRadioGroup
        value={entry.term}
        onValueChange={(value) => {
          const term = [...columns, ...extra].find((t) => t === value);
          if (term && term !== entry.term) moveEntry(doc, entry, term, "menu");
        }}
      >
        {columns.map(item)}
        {extra.length > 0 ? <ActionMenuSeparator /> : null}
        {extra.map(item)}
      </ActionMenuRadioGroup>
    </ActionMenu>
  );
}

/**
 * Up and down within its semester, beside the semester's name; nothing for
 * an entry alone there. At an end the way on is dimmed but keeps the focus,
 * so pressing Up to the top doesn't drop the keyboard out of the panel.
 */
export function OrderButtons({ entry }: { entry: FourYearEntry }) {
  const { doc } = useModel();
  const siblings = entriesInTerm(doc, entry.term);
  if (siblings.length < 2) return null;
  const at = siblings.findIndex((e) => e.id === entry.id);
  const step = (by: -1 | 1, word: "up" | "down", icon: ReactNode) => {
    const to = at + by;
    const end = to < 0 || to >= siblings.length;
    return (
      <WithTooltip label={`Move ${word} in ${fourYearTermLabel(entry.term)}`}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Move ${entryName(entry)} ${word}`}
          aria-disabled={end}
          className="text-muted aria-disabled:opacity-50"
          onClick={() => {
            if (!end) moveEntry(doc, entry, entry.term, "menu", to);
          }}
        >
          {icon}
        </Button>
      </WithTooltip>
    );
  };
  return (
    <span className="flex items-center max-md:gap-2">
      {step(-1, "up", <ArrowUp aria-hidden="true" />)}
      {step(1, "down", <ArrowDown aria-hidden="true" />)}
    </span>
  );
}

/** A choice in words, "3 credits", that opens its list. */
function ChoiceField({
  name,
  tooltip,
  words,
  className,
  children,
}: {
  /** What it's for, with the words it shows: "ANTH358A, 1–3 credits". */
  name: string;
  tooltip: string;
  words: string;
  /** The list's width. */
  className: string;
  children: ReactNode;
}) {
  return (
    <ActionMenu
      title={name}
      tooltip={tooltip}
      align="start"
      className={className}
      trigger={
        <Button
          variant="outline"
          size="sm"
          aria-label={name}
          className="max-md:min-h-11"
        >
          {words}
          <ChevronDown aria-hidden="true" className="text-muted" />
        </Button>
      }
    >
      {children}
    </ActionMenu>
  );
}

/** Its credits, where they're yours to pick. */
export function CreditsField({ entry }: { entry: FourYearEntry }) {
  const choices = useCreditChoices(entry);
  const credits = useCreditsText(entry);
  if (choices.length === 0) return null;
  const what = entryName(entry);
  const words = `${credits} ${credits === "1" ? "credit" : "credits"}`;
  return (
    <ChoiceField
      name={`${what}, ${words}`}
      tooltip={`Change how many credits ${what} counts`}
      words={words}
      className="w-[160px]"
    >
      <CreditChoices entry={entry} />
    </ChoiceField>
  );
}

/** What it counts as, for each of its GenEds with an "or". */
export function CountsAsGenEdFields({ entry }: { entry: FourYearEntry }) {
  const what = entryName(entry);
  return useOrGenEds(entry).map((genEd) => (
    <ChoiceField
      key={genEd.index}
      name={`${what}, ${countsAsWords(genEd)}`}
      tooltip={`Change the GenEd ${what} counts as`}
      words={countsAsWords(genEd)}
      className="w-[240px]"
    >
      <GenEdChoices entry={entry} genEd={genEd} />
    </ChoiceField>
  ));
}

/**
 * The foot of what a row opens: Remove from plan, in words, with Undo in its
 * toast. With nothing left to show, `onGone` closes the panel and a phone's
 * drawer goes down to the semester it left. A course in the plan twice says
 * which semester.
 */
export function RemoveFooter({
  entries,
  onGone,
}: {
  entries: readonly FourYearEntry[];
  onGone: () => void;
}) {
  const { doc } = useModel();
  if (entries.length === 0) return null;
  return (
    <PanelFooter className="flex-wrap">
      {entries.map((entry) => (
        <Button
          key={entry.id}
          variant="ghost"
          size="sm"
          className="text-error first:-ml-3 hover:text-error"
          onClick={() => {
            removeFromSemester(doc, entry);
            if (entries.length > 1) return;
            restDrawer();
            onGone();
          }}
        >
          {entries.length === 1
            ? "Remove from plan"
            : `Remove from ${fourYearTermLabel(entry.term)}`}
        </Button>
      ))}
    </PanelFooter>
  );
}
