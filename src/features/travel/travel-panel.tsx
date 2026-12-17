import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { useId } from "react";
import { messageToText } from "~/components/message-text";
import {
  ListRow,
  MetaSep,
  PanelBody,
  PanelHeader,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import { ConnectionsSkeleton } from "~/components/workbench/travel-skeleton";
import {
  type Connection,
  parseSectionKey,
  type TravelSettings,
} from "~/core/schema";
import { formatDays, formatDuration } from "~/core/time";
import { verdictMessage } from "~/core/travel";
import { useScheduleView } from "~/features/schedule/schedule-view";
import { TEXT } from "~/lib/emphasis";
import { useCampus } from "~/state/data-hooks";
import {
  useCurrentPlan,
  usePlanConnections,
  useTermCatalog,
  useTravel,
} from "~/state/hooks";
import { Collapse } from "~/ui/collapse";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { RADIUS } from "~/ui/radius";
import { openConnection } from "./actions";
import {
  BACK_TO_BACK_MINUTES,
  type ConnectionGroup,
  groupConnections,
  isBackToBack,
  settingsSummary,
} from "./connection-list";
import { HowEstimate } from "./how-estimate";
import { useTravelSettingsOpen } from "./settings-store";
import { TravelSettingsForm } from "./travel-settings";
import { verdictText } from "./verdict";
import { daysInWords, verdictShort } from "./words";

// The Travel tab (SPEC §3.7, docs/UX-REVIEW.md §4.6): the connections come
// first, since which ones are tight is what people open it for; the settings
// are one line that opens in place.

export function TravelPanel() {
  const { travel } = useTravel();
  const connections = usePlanConnections();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Facts about this plan, as every panel's header says; the list
          and the settings line say what Travel is. */}
      <PanelHeader title="Travel" sub={travelSummary(connections)} />
      <PanelBody className="pb-6">
        <Settings travel={travel} connections={connections} />
        <Connections />
      </PanelBody>
    </div>
  );
}

/** "Typical pace · no extra time · standard routes  Change": opens in place. */
function Settings({
  travel,
  connections,
}: {
  travel: TravelSettings;
  connections: readonly Connection[];
}) {
  const open = useTravelSettingsOpen((s) => s.open);
  const setOpen = useTravelSettingsOpen((s) => s.setOpen);
  const id = useId();
  return (
    // No rule of its own: the label under it draws the one between them
    // (docs/RULES.md, R-D).
    <div>
      {/* A list row of one, as every row in the panel (RULES R2, M1): inset
          8px with the row's corner and the gliding fill, never a square
          band edge to edge (review round 7). */}
      <div className={cn(GLIDE_GROUP, "px-2")}>
        <GlideFill />
        {/* No tooltip: "Typical pace · … Change" says what it opens (RULES K3). */}
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className={cn(
            "flex w-full items-center gap-2 px-2 py-2 text-left text-xs",
            RADIUS.row,
          )}
        >
          {/* Wraps rather than cuts the settings short (a 320px sidebar). */}
          <span className={cn("min-w-0 flex-1 text-pretty", TEXT.secondary)}>
            {settingsSummary(travel)}
          </span>
          <span className="flex shrink-0 items-center gap-1 font-medium">
            {open ? "Done" : "Change"}
            <ChevronDown
              size={13}
              aria-hidden="true"
              className={cn(
                "text-muted transition-transform duration-(--dur-slow) ease-out",
                open && "rotate-180",
              )}
            />
          </span>
        </button>
      </div>
      <Collapse open={open} speed="slow">
        <div id={id} className="pb-3">
          <TravelSettingsForm travel={travel} />
          <HowEstimate connections={connections} travel={travel} />
        </div>
      </Collapse>
    </div>
  );
}

function Connections() {
  const connections = usePlanConnections();
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const campusState = useCampus().state;
  const top = useScheduleView().drill;
  const openId = top?.kind === "connection" ? top.connectionId : null;
  const placed = current?.plan.courses.some((c) => c.sectionCode !== null);
  const loading =
    (placed && !catalog?.complete) ||
    (connections.length > 0 &&
      (campusState === "idle" || campusState === "loading"));

  // In the shape of what loads: a group's label over connection rows.
  if (loading) return <ConnectionsSkeleton />;
  if (connections.length === 0)
    return (
      <section aria-label="Connections">
        <PanelNote className="pt-4">
          {placed
            ? "No back-to-back classes in different buildings."
            : "Add classes to see how long it takes to get between them."}
        </PanelNote>
      </section>
    );

  const groups = groupConnections(connections);
  const near = groups.filter((g) => isBackToBack(g.connection));
  const apart = groups.filter((g) => !isBackToBack(g.connection));
  return (
    // One list, both groups and their labels: hover glides from row to row
    // (~/ui/glide), waiting over a label.
    <section aria-label="Connections" className={GLIDE_GROUP}>
      <GlideFill />
      {near.length > 0 ? (
        <section aria-label="Back to back">
          <SectionHeader title="Back to back" count={near.length} />
          <ConnectionRows groups={near} openId={openId} />
        </section>
      ) : null}
      {apart.length > 0 ? (
        <section aria-label="Longer breaks">
          <SectionHeader
            title="Longer breaks"
            count={apart.length}
            right={
              // No tooltip: its words say it (docs/RULES.md, K3), and
              // between two rows one had nowhere to go but over them.
              <span className="text-muted text-xs">
                Over {BACK_TO_BACK_MINUTES} min · not on the calendar
              </span>
            }
          />
          <ConnectionRows groups={apart} openId={openId} />
        </section>
      ) : null}
    </section>
  );
}

function ConnectionRows({
  groups,
  openId,
}: {
  groups: readonly ConnectionGroup[];
  openId: string | null;
}) {
  return (
    <ul>
      {groups.map((group) => (
        <ConnectionRow
          key={group.ids.join(",")}
          group={group}
          selected={openId !== null && group.ids.includes(openId)}
        />
      ))}
    </ul>
  );
}

function courseOf(key: string): string {
  return parseSectionKey(key)?.courseCode ?? key;
}

export function ConnectionRow({
  group,
  selected,
}: {
  group: ConnectionGroup;
  selected: boolean;
}) {
  const c = group.connection;
  const from = courseOf(c.from.sectionKey);
  const to = courseOf(c.to.sectionKey);
  const sentence = messageToText(verdictMessage(c));
  // "MWF", as the section rows and Courses say days; the row's name says
  // them in words.
  const days = formatDays(group.days);
  return (
    // The status sits at the end of the first line rather than in ListRow's
    // trail column, so the facts line gets the row's full width: the gap is
    // at its end and must not be the part that's cut off.
    <ListRow
      as="li"
      state={selected ? "current" : undefined}
      className="relative"
    >
      {/* No tooltip: the row says it, and its name reads the sentence
          (RULES K3). The list's gliding fill is its hover. */}
      <button
        type="button"
        onClick={() => openConnection(c)}
        data-verdict={c.verdict}
        aria-label={`${from} to ${to}, ${daysInWords(group.days)}: ${sentence}`}
        // The whole row opens the connection.
        className="block w-full text-left after:absolute after:inset-0"
      >
        <span className="flex items-baseline gap-3 text-sm">
          <span className="min-w-0 flex-1 truncate">
            <span className="ident font-semibold">{from}</span>
            <span className="text-muted"> → </span>
            <span className="ident font-semibold">{to}</span>
          </span>
          <span
            className={cn(
              "shrink-0 font-medium text-xs",
              verdictText(c.verdict),
            )}
          >
            {verdictShort(c)}
          </span>
        </span>
        <span className="tnum block truncate text-muted text-xs">
          {days}
          <MetaSep />
          <span className="ident">{c.from.building}</span> →{" "}
          <span className="ident">{c.to.building}</span>
          {c.walkMinutes !== null ? (
            <>
              <MetaSep />
              {/* The day list's words for the same walk (review round 24:
                  "8 min walk · 10 min gap" under "~8 min walk · 10 min
                  between"). */}
              <span aria-hidden="true">~</span>
              <span className="sr-only">About </span>
              {c.walkMinutes} min walk
            </>
          ) : null}
          <MetaSep />
          {formatDuration(c.gapMinutes)} between
        </span>
      </button>
    </ListRow>
  );
}

/**
 * "3 back to back · 1 tight", "Nothing back to back", for the header; nothing
 * while there are no connections (still loading, or none: the list says so).
 */
export function travelSummary(
  connections: readonly Connection[],
): string | undefined {
  if (connections.length === 0) return undefined;
  const near = groupConnections(connections).filter((g) =>
    isBackToBack(g.connection),
  );
  if (near.length === 0) return "Nothing back to back";
  const tight = near.filter(
    (g) =>
      g.connection.verdict === "tight" ||
      g.connection.verdict === "insufficient",
  ).length;
  return `${near.length} back to back${tight > 0 ? ` · ${tight} tight` : ""}`;
}
