import { cn } from "cn";
import { ArrowRight } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { MessageText } from "~/components/message-text";
import { PanelBody, SectionHeader } from "~/components/panel";
import { connectionFixes } from "~/core/problems";
import {
  type BuildingCode,
  type Connection,
  type ConnectionEnd,
  type Message,
  parseSectionKey,
} from "~/core/schema";
import { formatTime } from "~/core/time";
import { travelMath, VERDICT_WORDS, verdictMessage } from "~/core/travel";
import { openTab } from "~/features/schedule/actions";
import { useDrillEntry } from "~/features/schedule/drill-entry";
import { currentView, goTo } from "~/features/schedule/schedule-nav";
import { track } from "~/lib/analytics";
import { TEXT } from "~/lib/emphasis";
import { useCampus } from "~/state/data-hooks";
import {
  useCurrentPlan,
  usePlanConnections,
  useTermCatalog,
  useTravel,
} from "~/state/hooks";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import { FixList } from "./fix-list";
import { RouteMap } from "./route-map";
import { useTravelSettingsOpen } from "./settings-store";
import { useBuildings } from "./use-buildings";
import { verdictText } from "./verdict";
import {
  connectionDays,
  daysInWords,
  estimateLine,
  exactFeet,
  MODE_WORDS,
} from "./words";

// Connection details (SPEC §3.7): the verdict in a sentence, where and when
// you leave and arrive, the route on the campus map, the math, and the
// sections that would fix it. Calm even when there isn't enough time: the
// verdict is stated once, plainly, and the fixes are right there.

/** The connection drill-in (`/schedule/connection/$connectionId`). */
export function ConnectionDetails() {
  const entry = useDrillEntry("connection");
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const connections = usePlanConnections();
  const connection = connections.find((c) => c.id === entry.connectionId);
  // Gone from the schedule on screen (another schedule opened or made from
  // here, a fix taken, an old link): the app corrects itself back to the
  // tool it was opened from, in place, rather than standing on a page that says there's nothing
  // (the redesign report: a new schedule made from here landed on "This
  // connection isn't in the schedule anymore").
  const gone = Boolean(catalog?.complete) && !connection;
  useEffect(() => {
    if (gone) goTo({ tab: currentView().tab, drill: null }, { replace: true });
  }, [gone]);

  if (!connection)
    return (
      <PanelBody className="px-4 py-4 text-muted text-xs">
        <DetailsSkeleton />
      </PanelBody>
    );
  return <Details connection={connection} all={connections} />;
}

function Details({
  connection: c,
  all,
}: {
  connection: Connection;
  all: readonly Connection[];
}) {
  const { travel } = useTravel();
  const campusState = useCampus().state;
  const buildings = useBuildings();
  const routesLoading = campusState === "idle" || campusState === "loading";
  const from = parseSectionKey(c.from.sectionKey)?.courseCode ?? "";
  const to = parseSectionKey(c.to.sectionKey)?.courseCode ?? "";
  const days = connectionDays(c, all);
  const math = travelMath(c, travel);

  // Counted once per connection opened (from a pill, the list, Problems, or
  // a restored visit), once its verdict is known.
  const verdict = routesLoading ? null : c.verdict;
  useEffect(() => {
    if (verdict) track("connection_opened", { verdict });
  }, [verdict]);

  const nameOf = (code: BuildingCode) => buildings.get(code)?.name ?? code;

  return (
    <PanelBody className="pb-6">
      <div className="px-4 pt-3">
        <div className="text-muted text-xs">Every {daysInWords(days)}</div>
        <h2 className="emph-title mt-0.5 flex items-center gap-2 text-base">
          <span className="ident">{from}</span>
          <ArrowRight size={14} className="text-muted" aria-label="to" />
          <span className="ident">{to}</span>
        </h2>

        {routesLoading ? (
          <Skeleton className={cn("mt-3 h-14", RADIUS.denseContainer)} />
        ) : (
          // A card: the verdict is one standalone thing (docs/UX-REVIEW.md §2.6).
          <div
            className={cn(
              "mt-3 border border-hairline bg-panel px-3 py-2",
              RADIUS.denseContainer,
            )}
            data-testid="verdict"
            data-verdict={c.verdict}
          >
            <div
              className={cn(
                "font-medium text-sm",
                c.verdict === "ok" ? TEXT.primary : verdictText(c.verdict),
              )}
            >
              {VERDICT_WORDS[c.verdict]}
            </div>
            <p className="tnum mt-0.5 text-xs">
              <MessageText message={verdictBody(c)} />
            </p>
          </div>
        )}

        {c.distanceFeet !== null ? (
          <div className="mt-3">
            <RouteMap connection={c} />
          </div>
        ) : null}

        <dl className="tnum mt-3 grid grid-cols-[5rem_1fr] items-baseline gap-x-2 gap-y-2 text-sm">
          <Row term="Leave">
            <Place end={c.from} name={nameOf(c.from.building)} verb="at" />
          </Row>
          <Row term="Arrive by">
            <Place end={c.to} name={nameOf(c.to.building)} verb="by" />
          </Row>
          {c.distanceFeet !== null ? (
            <Row term="Distance">
              {exactFeet(c.distanceFeet)}{" "}
              <span className="text-muted">
                · {MODE_WORDS[c.mode].toLowerCase()}
              </span>
            </Row>
          ) : null}
          {math ? (
            // The rows' one size: at 12px it read as a footnote beside
            // Distance's 14px (review round 14).
            <Row term="Estimate">{estimateLine(math)}</Row>
          ) : null}
        </dl>

        <WithTooltip label="Open Travel's settings">
          <button
            type="button"
            onClick={() => {
              useTravelSettingsOpen.getState().setOpen(true);
              openTab("travel", "click");
            }}
            className="mt-3 text-muted text-xs underline decoration-hairline-strong underline-offset-2 hover:text-fg hover:decoration-fg"
          >
            Change your pace or use accessible routes
          </button>
        </WithTooltip>
      </div>

      {!routesLoading &&
      (c.verdict === "tight" || c.verdict === "insufficient") ? (
        <Fixes connection={c} />
      ) : null}
    </PanelBody>
  );
}

/**
 * The verdict sentence under its title. The title already says "Not enough
 * time", so the sentence starts after core's "Not enough time: ".
 */
function verdictBody(c: Connection): Message {
  if (c.verdict === "unknown")
    return [
      {
        kind: "text",
        text: "UMD's campus map hasn't measured the walk between these buildings yet, so there's no estimate.",
      },
    ];
  const [first, ...rest] = verdictMessage(c);
  if (first?.kind === "text" && first.text.endsWith(": ")) return rest;
  return first ? [first, ...rest] : [];
}

function Row({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="emph-secondary text-xs">{term}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  );
}

function Place({
  end,
  name,
  verb,
}: {
  end: ConnectionEnd;
  name: string;
  verb: "at" | "by";
}) {
  return (
    <>
      <span className="block">{name}</span>
      <span className="block text-muted text-xs">
        <span className="ident">
          {end.building}
          {end.room ? ` ${end.room}` : ""}
        </span>{" "}
        {verb} {formatTime(end.time)}
      </span>
    </>
  );
}

function Fixes({ connection }: { connection: Connection }) {
  const current = useCurrentPlan();
  const catalog = useTermCatalog(current?.termId ?? null);
  const { travel, campus } = useTravel();
  const [ready, setReady] = useState(false);
  // Trying every section of two courses takes a moment on big courses: let
  // the rest of the details paint first.
  useEffect(() => {
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const fixes = useMemo(
    () =>
      ready && current && catalog?.complete
        ? connectionFixes(
            {
              plan: current.plan,
              index: catalog.index,
              blocks: current.blocks,
              travel,
              campus,
              seats: catalog.seats?.seats ?? null,
              changes: catalog.changes?.changes ?? [],
            },
            connection,
          )
        : null,
    [ready, current, catalog, travel, campus, connection],
  );
  return (
    <section aria-label="Sections that fix this" className="mt-3">
      <SectionHeader
        title="Sections that fix this"
        count={fixes === null ? undefined : fixes.length}
      />
      {fixes === null ? (
        <div className="px-4 py-2">
          <Skeleton className="h-9" />
        </div>
      ) : (
        <FixList
          fixes={fixes}
          readOnly={current?.readOnly ?? true}
          courses={[
            parseSectionKey(connection.to.sectionKey)?.courseCode,
            parseSectionKey(connection.from.sectionKey)?.courseCode,
          ]}
        />
      )}
    </section>
  );
}

function DetailsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading connection"
      className="flex flex-col gap-2"
    >
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-4 w-40" />
      <Skeleton className={cn("mt-2 h-[58px]", RADIUS.denseContainer)} />
      <Skeleton className={cn("aspect-[8/5] w-full", RADIUS.inset)} />
    </div>
  );
}
