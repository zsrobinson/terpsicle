import { cn } from "cn";
import { SlidersHorizontal } from "lucide-react";
import { messageToText } from "~/components/message-text";
import {
  GroupHeader,
  ListRow,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import { parseSectionKey } from "~/core/schema";
import { formatDays, formatDuration } from "~/core/time";
import { verdictMessage, walkPhrase } from "~/core/travel";
import { VERDICT_ICON } from "~/features/calendar/walk-face";
import { openDrill, preloadDrill } from "~/features/schedule/schedule-nav";
import { useScheduleView } from "~/features/schedule/schedule-view";
import { usePlanConnections, useTravel } from "~/state/hooks";
import { Button } from "~/ui/button";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { PhraseLine } from "~/ui/phrase-line";
import { WithTooltip } from "~/ui/tooltip";
import { openConnection } from "./actions";
import {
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
  const { travel } = useTravel();
  const top = useScheduleView().drill;
  const openId = top?.kind === "connection" ? top.connectionId : null;
  const groups = groupConnections(connections);
  const near = groups.filter((g) => isBackToBack(g.connection));
  const apart = groups.filter((g) => !isBackToBack(g.connection));

  return (
    <section aria-label="Walks" className={GLIDE_GROUP}>
      <GlideFill />
      <SectionHeader
        title="Walks"
        count={groups.length > 0 ? groups.length : undefined}
        right={<SettingsButton />}
        description={settingsSummary(travel)}
      />
      {groups.length === 0 ? (
        <PanelNote className="pt-1">
          No back-to-back classes in different buildings.
        </PanelNote>
      ) : near.length > 0 && apart.length > 0 ? (
        <>
          <WalkGroup label="Back to back" groups={near} openId={openId} />
          <WalkGroup label="Longer breaks" groups={apart} openId={openId} />
        </>
      ) : (
        <WalkRows groups={groups} openId={openId} />
      )}
    </section>
  );
}

/** The walks' pace and routes, said under "Walks": opens Walk settings. */
function SettingsButton() {
  return (
    <WithTooltip label="Walk settings">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Walk settings"
        className="-mr-1.5 text-muted"
        onClick={() => openDrill({ kind: "walk-settings" })}
        onPointerEnter={() => preloadDrill("walk-settings")}
        onFocus={() => preloadDrill("walk-settings")}
      >
        <SlidersHorizontal aria-hidden="true" />
      </Button>
    </WithTooltip>
  );
}

function WalkGroup({
  label,
  ...rows
}: {
  label: string;
  groups: readonly ConnectionGroup[];
  openId: string | null;
}) {
  return (
    <section aria-label={label}>
      <GroupHeader nested headingLevel={4} title={label} />
      <WalkRows {...rows} />
    </section>
  );
}

function WalkRows({
  groups,
  openId,
}: {
  groups: readonly ConnectionGroup[];
  openId: string | null;
}) {
  return (
    <ul data-divided="">
      {groups.map((group) => (
        <WalkRow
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

function WalkRow({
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
  const Icon = VERDICT_ICON[c.verdict];
  const tone = verdictText(c.verdict);
  return (
    <ListRow
      as="li"
      align="start"
      state={selected ? "current" : undefined}
      lead={
        <span className={cn("flex h-5 items-center", tone)}>
          <Icon aria-hidden="true" className="size-4" />
        </span>
      }
    >
      <button
        type="button"
        onClick={() => openConnection(c)}
        data-verdict={c.verdict}
        // The days in words, and the verdict's whole sentence.
        aria-label={`${from} to ${to}, ${daysInWords(group.days)}: ${sentence}`}
        className="block w-full text-left after:absolute after:inset-0"
      >
        <span className="flex items-baseline gap-3 text-sm">
          <span className="min-w-0 flex-1 truncate">
            <span className="ident font-medium">{from}</span>
            <span className="text-muted"> → </span>
            <span className="ident font-medium">{to}</span>
          </span>
          <span className={cn("shrink-0 text-xs", tone)}>
            {verdictShort(c)}
          </span>
        </span>
        <span className="tnum mt-0.5 block overflow-hidden font-normal text-muted text-xs">
          <PhraseLine
            phrases={[
              formatDays(group.days),
              <>
                <span className="ident">{c.from.building}</span> to{" "}
                <span className="ident">{c.to.building}</span>
              </>,
              // The verdict is across from its courses, so the phrase
              // doesn't say it again.
              c.walkMinutes === null
                ? `${formatDuration(c.gapMinutes)} between`
                : walkPhrase({ minutes: c.walkMinutes, gap: c.gapMinutes }),
            ]}
          />
        </span>
      </button>
    </ListRow>
  );
}
