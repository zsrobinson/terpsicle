import { cn } from "cn";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { EasternMark } from "~/components/eastern-mark";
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
import { VERDICT_ICON } from "~/features/calendar/walk-face";
import { useDrillEntry } from "~/features/schedule/drill-entry";
import { currentView, goTo, openDrill } from "~/features/schedule/schedule-nav";
import { track } from "~/lib/analytics";
import { useCampus } from "~/state/data-hooks";
import {
  useCurrentPlan,
  usePlanConnections,
  useTermCatalog,
  useTravel,
} from "~/state/hooks";
import { RADIUS } from "~/ui/radius";
import { RowSkeleton, Skeleton } from "~/ui/skeleton";
import { FixList } from "./fix-list";
import { RouteMap } from "./route-map";
import { useBuildings } from "./use-buildings";
import { verdictText } from "./verdict";
import { connectionDays, daysInWords, estimateLine, MODE_WORDS } from "./words";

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

  const Icon = VERDICT_ICON[c.verdict];
  const calm = c.verdict !== "tight" && c.verdict !== "insufficient";

  return (
    <PanelBody className="pb-6">
      <div className="flex flex-col gap-4 px-4 pt-4">
        <div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h2 className="emph-title text-base">
              <span className="ident">{from}</span>
              <span aria-hidden="true" className="text-muted">
                {" → "}
              </span>
              <span className="sr-only"> to </span>
              <span className="ident">{to}</span>
            </h2>
            <span className="emph-meta">Every {daysInWords(days)}</span>
          </div>
          {routesLoading ? (
            // Its two lines' room, so the map under it never moves.
            <div className="mt-2 flex flex-col">
              <Skeleton className="my-1 h-3 w-24" />
              <Skeleton className="my-1 h-2.5 w-3/4" />
            </div>
          ) : (
            <div
              className="mt-2 flex gap-3"
              data-testid="verdict"
              data-verdict={c.verdict}
            >
              <Icon
                aria-hidden="true"
                className={cn(
                  "my-0.5 size-4 shrink-0",
                  calm ? "text-muted" : verdictText(c.verdict),
                )}
              />
              <div>
                <div
                  className={cn(
                    "font-medium text-sm",
                    !calm && verdictText(c.verdict),
                  )}
                >
                  {VERDICT_WORDS[c.verdict]}
                </div>
                <p className="tnum text-muted text-xs">
                  <MessageText message={verdictBody(c)} />
                </p>
              </div>
            </div>
          )}
        </div>

        {c.distanceFeet !== null ? <RouteMap connection={c} /> : null}

        <div>
          <dl className="tnum grid grid-cols-[5rem_1fr] items-baseline gap-2 text-sm">
            <Row term="Leave">
              <Place end={c.from} name={nameOf(c.from.building)} verb="at" />
            </Row>
            <Row term="Arrive by">
              <Place end={c.to} name={nameOf(c.to.building)} verb="by" />
            </Row>
            {math ? (
              <Row term="Walk">
                {estimateLine(math)}
                <span className="block text-muted text-xs">
                  {MODE_WORDS[c.mode]}
                </span>
              </Row>
            ) : null}
          </dl>
          <button
            type="button"
            onClick={() => openDrill({ kind: "walk-settings" })}
            className="mt-3 text-muted text-xs underline decoration-hairline-strong underline-offset-2 hover:text-fg hover:decoration-fg"
          >
            Change your pace or use accessible routes
          </button>
        </div>
      </div>

      {!routesLoading && !calm ? <Fixes connection={c} /> : null}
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
        <EasternMark />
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
    <section aria-label="Sections that fix this">
      <SectionHeader
        title="Sections that fix this"
        count={fixes === null ? undefined : fixes.length}
      />
      {fixes === null ? (
        <RowSkeleton rows={2} label="Looking for sections" />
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
    <div role="status" aria-label="Loading connection">
      <Skeleton className="my-1 h-4 w-44" />
      <Skeleton className="mt-3 mb-1 h-3 w-24" />
      <Skeleton className="my-1 h-2.5 w-3/4" />
      <Skeleton className={cn("mt-4 aspect-[8/5] w-full", RADIUS.container)} />
    </div>
  );
}
