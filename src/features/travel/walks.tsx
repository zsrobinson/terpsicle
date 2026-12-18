import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { messageToText } from "~/components/message-text";
import {
  GroupHeader,
  ListRow,
  MetaSep,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import { parseSectionKey } from "~/core/schema";
import { formatDays, formatDuration } from "~/core/time";
import { verdictMessage } from "~/core/travel";
import { openDrill, preloadDrill } from "~/features/schedule/schedule-nav";
import { useScheduleView } from "~/features/schedule/schedule-view";
import { TEXT } from "~/lib/emphasis";
import { useCurrentPlan, usePlanConnections, useTravel } from "~/state/hooks";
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
import { verdictText } from "./verdict";
import { daysInWords, verdictShort } from "./words";

// Problems' second group (SPEC §3.7; docs/PRODUCT-MODEL.md §2.1): every walk
// between two classes, fine ones too, under the settings they're worked out
// with. A walk opens its connection's details; the settings, their form
// (walk-settings.tsx).

/** The panel draws it once the walks are worked out, so it never loads. */
export function Walks() {
  const connections = usePlanConnections();
  const current = useCurrentPlan();
  const top = useScheduleView().drill;
  const openId = top?.kind === "connection" ? top.connectionId : null;
  const placed = current?.plan.courses.some((c) => c.sectionCode !== null);
  const groups = groupConnections(connections);
  const near = groups.filter((g) => isBackToBack(g.connection));
  const apart = groups.filter((g) => !isBackToBack(g.connection));

  return (
    <section aria-label="Walks" className="pb-6">
      <SectionHeader
        sticky
        title="Walks"
        count={groups.length > 0 ? groups.length : undefined}
      />
      <SettingsRow />
      {groups.length === 0 ? (
        <PanelNote>
          {placed
            ? "No back-to-back classes in different buildings."
            : "Add classes to see how long it takes to get between them."}
        </PanelNote>
      ) : (
        // One list, both groups and their labels: hover glides from row to
        // row (~/ui/glide), waiting over a label.
        <div className={GLIDE_GROUP}>
          <GlideFill />
          {near.length > 0 ? (
            <section aria-label="Back to back">
              <GroupHeader nested headingLevel={4} title="Back to back" />
              <ConnectionRows groups={near} openId={openId} />
            </section>
          ) : null}
          {apart.length > 0 ? (
            <section aria-label="Longer breaks">
              <GroupHeader
                nested
                headingLevel={4}
                title="Longer breaks"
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
        </div>
      )}
    </section>
  );
}

/** "Typical pace · no extra time · standard routes  Change": opens Walk settings. */
function SettingsRow() {
  const { travel } = useTravel();
  return (
    // A list row of one, as every row in the panel (RULES R2, M1): inset 8px
    // with the row's corner and the gliding fill, never a square band edge
    // to edge (review round 7).
    <div className={cn(GLIDE_GROUP, "px-2")}>
      <GlideFill />
      {/* No tooltip: "Typical pace · … Change" says what it opens (RULES K3). */}
      <button
        type="button"
        onClick={() => openDrill({ kind: "walk-settings" })}
        onPointerEnter={() => preloadDrill("walk-settings")}
        onFocus={() => preloadDrill("walk-settings")}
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
          Change
          <ChevronRight size={13} aria-hidden="true" className="text-muted" />
        </span>
      </button>
    </div>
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

function ConnectionRow({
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
