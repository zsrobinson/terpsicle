import { cn } from "cn";
import { Layers, Search } from "lucide-react";
import { Mark } from "~/components/brand/mark";
import { tabById } from "~/features/schedule/tabs";
import { Card } from "~/ui/card";
import { type EmptyAction, EmptyState } from "~/ui/empty-state";

// An empty schedule's card, apart from what it reads of the plan and the
// account (./first-visit): the Worker draws it before the page's code, for a
// browser with nothing in its schedule (~/features/site/first-visit).

/** An empty schedule's two ways in (SPEC §3.2). */
export function waysIn(choose: (path: "build" | "generate") => void): {
  search: EmptyAction;
  generate: EmptyAction;
} {
  return {
    search: {
      label: "Search for a course",
      icon: <Search aria-hidden="true" />,
      hint: "Open Search",
      shortcut: "/",
      onClick: () => choose("build"),
    },
    generate: {
      label: "Generate schedules",
      icon: <Layers aria-hidden="true" />,
      hint: "Open Generate",
      shortcut: tabById("generate").shortcut,
      onClick: () => choose("generate"),
    },
  };
}

export function EmptySchedule({
  name,
  line = "Search for a course, or tell Generate what you need.",
  primary,
  secondary,
  ready = true,
}: {
  /** The schedule's name. */
  name: string;
  line?: string;
  primary: EmptyAction;
  secondary: EmptyAction;
  /** Unseen until it's at its final size. */
  ready?: boolean;
}) {
  return (
    // On the kit's card, so the week's column rules behind it never run through
    // its words.
    <Card
      data-testid="first-visit"
      data-ready={ready ? "" : undefined}
      className={cn(
        "pointer-events-auto max-w-md short:[--card-spacing:--spacing(3)] shorter:[--card-spacing:--spacing(2)]",
        !ready && "invisible",
      )}
    >
      <EmptyState
        headingLevel={2}
        mark={<Mark id="schedule" size={40} />}
        title={`${name} is empty`}
        line={line}
        primary={primary}
        secondary={secondary}
      />
    </Card>
  );
}
