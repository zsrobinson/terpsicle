import { Ellipsis, Link2 } from "lucide-react";
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { renamePlan } from "~/features/schedule/actions";
import {
  RenameInput,
  ScheduleActions,
  useFocusAfterRename,
} from "~/features/schedule/plan-tabs";
import { ViewFourYearItem } from "~/features/schedule/term-switcher";
import { UndoItems } from "~/features/schedule/undo-items";
import { copyScheduleLink } from "~/features/share/schedule-link";
import { useIsMobile } from "~/hooks/use-media-query";
import { type CurrentPlan, useHasDrafts, useMainPlan } from "~/state/hooks";
import {
  ActionMenu,
  ActionMenuItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { Button } from "~/ui/button";

/** Renaming the schedule in its own heading: the field, while it's open. */
export function useRename(current: CurrentPlan | null): {
  start: () => void;
  input: ReactNode;
  /** The ⋯ it's started from, where focus goes back to. */
  button: RefObject<HTMLButtonElement | null>;
} {
  const [id, setId] = useState<string | null>(null);
  const plan = current?.source === "own" ? current.plan : null;
  const button = useRef<HTMLButtonElement>(null);
  const focusAfter = useFocusAfterRename(id !== null, () => button.current);
  return {
    button,
    start: () => setId(plan?.id ?? null),
    input:
      plan && id === plan.id ? (
        <RenameInput
          plan={plan}
          onDone={(name, keyed) => {
            if (name !== null) renamePlan(plan.id, name, "menu");
            focusAfter(keyed);
            setId(null);
          }}
        />
      ) : null,
  };
}

/** The Courses header's ⋯: what can be done with the schedule under it. */
export function ScheduleMenu({
  current,
  onRename,
  button,
}: {
  current: CurrentPlan;
  onRename: () => void;
  button: RefObject<HTMLButtonElement | null>;
}) {
  const { plan } = current;
  const main = useMainPlan(plan.termId)?.id === plan.id;
  const drafts = useHasDrafts(plan.termId);
  const renaming = useRef(false);
  const phone = useIsMobile();
  return (
    <ActionMenu
      title={plan.name}
      tooltip={`Actions for ${plan.name}`}
      align="end"
      // The rename field takes focus instead of the button.
      finalFocus={() => {
        const sent = renaming.current;
        renaming.current = false;
        return sent ? false : null;
      }}
      trigger={
        <Button
          ref={button}
          variant="ghost"
          size="icon-sm"
          aria-label={`Actions for ${plan.name}`}
          className="-mr-1.5 text-muted"
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      }
    >
      {phone ? (
        <>
          <UndoItems />
          <ActionMenuSeparator />
        </>
      ) : null}
      <ScheduleActions
        plan={plan}
        main={main}
        drafts={drafts}
        onRename={() => {
          renaming.current = true;
          onRename();
        }}
      >
        <ActionMenuItem
          icon={<Link2 aria-hidden="true" />}
          onSelect={() => void copyScheduleLink(current)}
        >
          Copy share link
        </ActionMenuItem>
        <ViewFourYearItem termId={plan.termId} />
        <ActionMenuSeparator />
      </ScheduleActions>
    </ActionMenu>
  );
}
