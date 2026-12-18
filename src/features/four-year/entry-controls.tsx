import { ChevronDown } from "lucide-react";
import { PanelFooter } from "~/components/panel";
import { fourYearTermLabel } from "~/core/four-year/terms";
import type { FourYearEntry, FourYearTerm } from "~/core/schema/four-year";
import {
  ActionMenu,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { entryName, moveEntry } from "./actions";
import { moveTargets, removeFromSemester } from "./block";
import { useModel } from "./model";
import { restDrawer } from "./workbench-store";

// What a row's ⋯ does most, in the panel the row opens: its semester and
// Remove. Touch has no ⋯ on a row (./block.tsx), so a course, a placeholder
// and a transfer credit each have these where a tap lands.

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
