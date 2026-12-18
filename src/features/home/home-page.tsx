import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { type ComponentProps, useMemo } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { Mark } from "~/components/brand/mark";
import { termLabel } from "~/core/catalog/terms";
import {
  type CalloutId,
  homeStatusLine,
  homeTitle,
  isHomeEmpty,
  registeringTerm,
  setupCallouts,
  showsSignIn,
} from "~/core/home";
import { mainPlanFor } from "~/core/plans/main-plan";
import type { CourseCode, TermId } from "~/core/schema";
import { DEFAULT_WEEK_START } from "~/core/todo/weeks";
import { useAccount } from "~/features/auth/account-store";
import { chatUnreadQuery } from "~/features/chat/unread-query";
import { SitePage } from "~/features/site/site-page";
import { listedProducts } from "~/lib/products";
import { Button } from "~/ui/button";
import { EmptyState } from "~/ui/empty-state";
import { ListRow } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { SplitLayout } from "~/ui/split-layout";
import { WithTooltip } from "~/ui/tooltip";
import { SetupGroup, useDismissedCallouts } from "./callouts";
import { ChatSection } from "./chat-section";
import { PlanSection } from "./plan-section";
import { ReviewsSection, useToReview } from "./reviews-section";
import { NextPlanSection } from "./schedule-section";
import { HOME_ROW, HomeSection, homeLinkClicked } from "./section";
import {
  reservedRows,
  useHoldBelow,
  useHomeSnapshot,
  useRememberRows,
} from "./snapshot";
import { TodaySection } from "./today-section";
import {
  useHomeAccount,
  useHomeCampus,
  useHomeClock,
  useHomeColors,
  useHomeLocal,
  useHomeTerms,
  useHomeTodo,
} from "./use-home";
import { WeekSection } from "./week-section";

// Home (docs/PRODUCT-MODEL.md §3, "/home"): Terpsicle's first place, where
// the installed app opens and the bar's wordmark goes. It's "today": what
// you have today and what needs you. The date is the title. Now (today's
// classes, this week's deadlines class by class, unread chat), then Next
// and beyond, near to far (the next term's plan, the four-year plan,
// instructors to review), and last, what isn't set up yet, a row each.
// A product that isn't set up has no part of its own, and a part with
// nothing to show isn't there (review round 2). Two columns, the owner's
// "2/3 to current stuff and 1/3 to future stuff", only when Next and
// beyond has two parts or more to show; otherwise one 720px column with
// the parts stacked, so a lone heading never sits beside a wide column.
// Everything keeps the column's left edge. With no plan anywhere on this
// device, signed out, Home is the kit's empty state; signed in, Today is
// one row that starts your schedule, and the week and chat follow it.
//
// Its shape is settled before the first paint, from this device: the
// plans, the account's last answer, and Home's snapshot of the last visit
// (./snapshot), so whatever loads after fills rows already held for it and
// pushes nothing. What isn't set up comes last, so a row that only an
// answer can add (Todo's, Chat's) moves nothing either.

export function HomePage() {
  const clock = useHomeClock();
  const local = useHomeLocal();
  const { tags, calendars, settled } = useHomeTerms(clock.today);
  const snapshot = useHomeSnapshot();
  const { signedIn, known, flags } = useHomeAccount();
  // Laid out from the last answer; asked for once /api/me says so.
  const live = useAccount((s) => s.status === "signed-in");
  // Walking times are worth the routes file only with a plan for this term
  // (today's walks) or the next (its problems: a tight connection is one,
  // so Next counted without them said 14 where the bar said 18).
  const campus = useHomeCampus(
    local?.plans.some((p) => p.termId === tags.now || p.termId === tags.next) ??
      false,
  );
  // Todo's weeks, Monday to Sunday (docs/decisions.md, "Todo is one week").
  const weekStart = DEFAULT_WEEK_START;

  const todo = useHomeTodo(clock.today, live && flags.todo);
  const chatTerm = tags.now ?? tags.next;
  const chatShown = signedIn && flags.chat !== "off" && chatTerm !== null;
  // Chat's own copy of the counts, asked for every minute while Home is on
  // screen; a Chat page earlier in this visit already has it.
  const rooms = useQuery({
    ...chatUnreadQuery(chatTerm),
    enabled: live && chatShown,
  });
  const dismissed = useDismissedCallouts();
  const outsideReviews = !flags.reviewsPages;
  const toReview = useToReview({
    local,
    today: clock.today,
    outside: outsideReviews,
    signedIn: live,
  });

  const nowPlan =
    local && tags.now
      ? mainPlanFor(tags.now, local.plans, local.mainPlans)
      : null;
  const nextPlan =
    local && tags.next
      ? mainPlanFor(tags.next, local.plans, local.mainPlans)
      : null;
  const empty = local !== null && isHomeEmpty(local);
  const todoReady = todo.phase === "ready";
  // This week shows once Todo has an ELMS calendar; until Todo answers, the
  // last visit's word (no rows remembered: it wasn't connected).
  const todoShown =
    signedIn &&
    flags.todo &&
    (todoReady ? todo.connected : snapshot.rows?.week !== 0);

  // One color per course across the page: Today's classes, the week's and chat's.
  const codes: CourseCode[] = [
    ...(nowPlan?.courses.map((c) => c.courseCode) ?? []),
    ...(todoReady
      ? todo.items.flatMap((i) => {
          const code = todo.course(i).code;
          return code ? [code] : [];
        })
      : []),
    ...(rooms.data?.map((r) => r.courseCode) ?? []),
  ];
  const colors = useHomeColors(codes, todo.scheduler);

  // What isn't set up yet, each once it's known, in a fixed order so one
  // that arrives late joins the end. Signed out, signing in leads.
  const nextPlanned = (nextPlan?.courses.length ?? 0) > 0;
  const setupReady = local !== null && settled && dismissed !== null && known;
  const setup = useMemo((): CalloutId[] => {
    if (local === null || !setupReady || dismissed === null) return [];
    const ids: CalloutId[] = [];
    if (showsSignIn({ signedIn, signInOn: flags.signIn }, dismissed))
      ids.push("sign-in");
    const ranked = setupCallouts(
      {
        todo:
          live && flags.todo
            ? { connected: todoReady ? todo.connected : null }
            : null,
        chat:
          live && chatShown
            ? { active: rooms.isSuccess ? rooms.data.length > 0 : null }
            : null,
        plan: flags.plan ? { hasPlan: local.fourYear !== null } : null,
        nextTerm: tags.next
          ? { termId: tags.next, planned: nextPlanned }
          : null,
        now: tags.now,
      },
      dismissed,
      clock.today,
    );
    // Known at the first paint first; Todo's and Chat's, which wait on an
    // answer, join the end.
    const late = (id: CalloutId) => id === "todo" || id === "chat";
    // With no plan, the empty state is already the way to the next term's.
    const shown = ranked.filter((id) => !(empty && id === "next-term"));
    ids.push(...shown.filter((id) => !late(id)), ...shown.filter(late));
    return ids;
  }, [
    local,
    setupReady,
    dismissed,
    signedIn,
    live,
    flags,
    todoReady,
    todo.connected,
    chatShown,
    rooms.isSuccess,
    rooms.data,
    tags,
    nextPlanned,
    empty,
    clock.today,
  ]);

  const registering = registeringTerm(tags);

  // A first visit on this device knows no row count for the week or chat,
  // so until the one still loading settles, what's under it waits.
  const weekUnknown =
    todoShown &&
    snapshot.rows?.week === undefined &&
    todo.phase !== "ready" &&
    todo.phase !== "failed";
  const chatUnknown =
    chatShown &&
    snapshot.rows?.chat === undefined &&
    rooms.data === undefined &&
    !rooms.isError;
  // Not connected: the next visit leaves This week out from its first paint.
  useRememberRows("week", todoReady && !todo.connected ? 0 : null);
  const holdChat = useHoldBelow(weekUnknown);
  const holdBelowNow = useHoldBelow(weekUnknown || chatUnknown);
  useRememberRows("setup", setupReady ? setup.length : null);

  // Which parts have something to show. One still loading counts as the
  // last visit left it, so the columns are settled from the first paint.
  const nextShown = tags.next !== null && nextPlanned;
  const planShown = flags.plan && local !== null && local.fourYear !== null;
  const reviewsShown = toReview.rows
    ? toReview.rows.length > 0
    : reservedRows(snapshot, "review") > 0;
  const setupShown = setupReady
    ? setup.length > 0
    : (snapshot.rows?.setup ?? (!signedIn && flags.signIn ? 1 : 0)) > 0;
  // Nothing unread last time: left out until something is.
  const chatListed =
    chatShown && !(rooms.data === undefined && snapshot.rows?.chat === 0);
  const twoColumns =
    [nextShown, planShown, reviewsShown, setupShown].filter(Boolean).length >=
    2;
  const emptyPage = local !== null && empty && !signedIn;

  const nowParts =
    local === null ? null : (
      <>
        {empty ? (
          <StartToday registering={registering} />
        ) : (
          <TodaySection
            clock={clock}
            plan={nowPlan}
            now={tags.now}
            calendars={calendars}
            campus={campus ?? null}
            travel={local.travel}
            signedIn={signedIn}
            colors={colors}
          />
        )}
        {todoShown ? (
          <WeekSection
            clock={clock}
            todo={todo}
            weekStart={weekStart}
            colors={colors}
            termId={tags.now}
            snapshot={snapshot}
          />
        ) : null}
        {chatListed && chatTerm && !holdChat ? (
          <ChatSection
            termId={chatTerm}
            rooms={rooms}
            colors={colors}
            now={clock.now}
            snapshot={snapshot}
          />
        ) : null}
      </>
    );
  // On a phone, and in one column, Next and beyond is under Now, so it
  // waits with it.
  const nextParts =
    local === null || holdBelowNow ? null : (
      <>
        {nextShown ? (
          <NextPlanSection
            local={local}
            next={tags.next}
            campus={campus}
            now={clock.now}
            snapshot={snapshot}
          />
        ) : null}
        {planShown && local.fourYear !== null ? (
          <PlanSection
            doc={local.fourYear}
            today={clock.today}
            calendars={calendars}
          />
        ) : null}
        {reviewsShown ? (
          <ReviewsSection
            toReview={toReview}
            outside={outsideReviews}
            snapshot={snapshot}
          />
        ) : null}
        <SetupGroup
          ids={setup}
          today={clock.today}
          next={tags.next}
          now={tags.now}
        />
      </>
    );

  return (
    <SitePage layout={emptyPage || twoColumns ? "wide" : "text"} footer={false}>
      <PageHeader
        size="reading"
        title={homeTitle(clock.today)}
        status={homeStatusLine(clock.today, tags, calendars)}
      />
      {/* The device's plans come first: until they're read, nothing is
          drawn below the date, so nothing moves when they arrive. */}
      {local === null ? null : emptyPage ? (
        <HomeEmpty registering={registering} plan={flags.plan} />
      ) : twoColumns ? (
        <SplitLayout
          size="reading"
          mainProps={{ "data-home-column": "now" } as ComponentProps<"div">}
          sideProps={{ "data-home-column": "next" } as ComponentProps<"div">}
          main={nowParts}
          side={nextParts}
        />
      ) : (
        <div className="flex flex-col gap-8">
          <div data-home-column="now" className="flex flex-col gap-8">
            {nowParts}
          </div>
          <div data-home-column="next" className="flex flex-col gap-8">
            {nextParts}
          </div>
        </div>
      )}
    </SitePage>
  );
}

/**
 * Today with no plan anywhere on this device, signed in: one row that
 * starts your schedule, on the column's edge like every other part's rows.
 * The button stacks under the words on a phone.
 */
function StartToday({ registering }: { registering: TermId | null }) {
  const term = registering ? termLabel(registering) : null;
  return (
    <HomeSection
      product="schedule"
      title="Today"
      to="/schedule"
      tooltip="Plan your classes"
      // The row's button is the way to Schedule.
      link={false}
    >
      <ListRow
        size="reading"
        className={cn(
          HOME_ROW,
          "max-md:flex-wrap max-md:[&>div:last-child]:basis-full max-md:[&>div:last-child]:pl-8 max-md:[&>div:last-child]:text-left md:[&>div:last-child]:self-center",
        )}
        // The mark on the first line, however the words wrap.
        align="start"
        lead={
          <span className="mt-0.5 flex">
            <IntegrationLabel product="schedule" iconOnly />
          </span>
        }
        secondary="Pick your classes, and Home shows your day here."
        trail={
          <WithTooltip
            label={term ? `Open Schedule for ${term}` : "Open Schedule"}
          >
            <Button
              render={
                <Link
                  to="/schedule"
                  search={registering ? { term: registering } : undefined}
                  onClick={() => homeLinkClicked("schedule")}
                />
              }
            >
              Build your schedule
            </Button>
          </WithTooltip>
        }
      >
        <span className="font-medium text-fg">
          {term ? `Build your ${term} schedule` : "Build your schedule"}
        </span>
      </ListRow>
    </HomeSection>
  );
}

/**
 * No plan anywhere on this device: what Terpsicle is, the one way in, and
 * the other four products as a quiet row under it.
 */
function HomeEmpty({
  registering,
  plan,
}: {
  registering: TermId | null;
  plan: boolean;
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 pb-8">
      <StartSchedule registering={registering} className="m-0" />
      <nav
        aria-label="The other products"
        className="flex flex-wrap justify-center gap-x-6 gap-y-2"
      >
        {listedProducts({ plan }, null)
          .filter((p) => p.id !== "schedule")
          .map((p) => (
            <WithTooltip key={p.id} label={p.hint}>
              <Link
                to={p.to}
                onClick={() => homeLinkClicked(p.id)}
                className="hit flex items-center gap-2 text-muted text-sm transition-colors hover:text-fg"
              >
                <IntegrationLabel product={p.id} iconOnly />
                {p.label}
              </Link>
            </WithTooltip>
          ))}
      </nav>
    </div>
  );
}

/** The kit's empty state: what Terpsicle is, and the one way in. */
function StartSchedule({
  registering,
  className,
}: {
  registering: TermId | null;
  className: string;
}) {
  return (
    <EmptyState
      className={className}
      mark={<Mark id="schedule" size={40} />}
      title={
        registering
          ? `Build your ${termLabel(registering)} schedule`
          : "Build your schedule"
      }
      line="Terpsicle keeps your classes, deadlines, class chats and four-year plan in one place. Start with your schedule, and Home shows your day."
      primary={{
        label: "Build your schedule",
        hint: registering
          ? `Open Schedule for ${termLabel(registering)}`
          : "Open Schedule",
        to: "/schedule",
        search: registering ? { term: registering } : undefined,
      }}
    />
  );
}
