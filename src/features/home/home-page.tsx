import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ComponentProps, type ReactNode, useState } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { Mark } from "~/components/brand/mark";
import { todayTerm } from "~/core/catalog/term-tag";
import { termLabel } from "~/core/catalog/terms";
import {
  homeShape,
  homeStatusLine,
  homeTitle,
  isHomeEmpty,
  registeringTerm,
} from "~/core/home";
import { mainPlanFor } from "~/core/plans/main-plan";
import type { CourseCode, TermId } from "~/core/schema";
import { DEFAULT_WEEK_START } from "~/core/todo/weeks";
import { useAccount } from "~/features/auth/account-store";
import { chatUnreadQuery } from "~/features/chat/unread-query";
import { listedProducts } from "~/lib/products";
import { Button } from "~/ui/button";
import { EmptyState } from "~/ui/empty-state";
import { ListRow, RowList } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { ProductPage } from "~/ui/product-page";
import { SplitLayout } from "~/ui/split-layout";
import { WithTooltip } from "~/ui/tooltip";
import { SetupGroup, useDismissedCallouts } from "./callouts";
import { ChatSection } from "./chat-section";
import { PlanSection } from "./plan-section";
import { ReviewsSection, useToReview } from "./reviews-section";
import { NextPlanSection } from "./schedule-section";
import { HOME_ROW, HomeSection, homeLinkClicked } from "./section";
import {
  useHoldBelow,
  useHomeSnapshot,
  useRememberColumns,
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
// nothing to show isn't there (review round 2), but for To review. Two columns, the owner's
// "2/3 to current stuff and 1/3 to future stuff", only when Next and
// beyond has two parts or more to show; otherwise one 720px column with
// the parts stacked, so a lone heading never sits beside a wide column.
// Everything keeps the column's left edge. With no plan anywhere on this
// device, signed out, Home is the kit's empty state; signed in, Today is
// one row that starts your schedule, and the week and chat follow it.
//
// Its shape comes from this device (`homeShape`, ~/core/home): the plans,
// the account's last answer, and Home's snapshot of the last visit
// (./snapshot). The columns are chosen when the parts first paint and kept
// for the visit; whatever loads after fills rows already held for it, and
// what's under a part that could still grow waits until it answers. What
// isn't set up comes last, so a row that only an answer can add (Todo's,
// Chat's) moves nothing either. To review is always there: a way into
// Reviews beside its tab.

/** No courses: Todo's list isn't in yet. */
const NO_CODES: ReadonlySet<CourseCode> = new Set();

export function HomePage() {
  const clock = useHomeClock();
  const local = useHomeLocal();
  const {
    tags,
    calendars,
    listed,
    chatTerm,
    settled,
    known: termsKnown,
  } = useHomeTerms(clock.today, local);
  const snapshot = useHomeSnapshot();
  const { signedIn, known, flags } = useHomeAccount();
  // Laid out from the last answer; asked for once /api/me says so.
  const live = useAccount((s) => s.status === "signed-in");
  // Walking times are worth the routes file only with a plan for this term
  // (today's walks) or the next (its problems: a tight connection is one,
  // so Next counted without them said 14 where the bar said 18).
  // Today's term: the one its words name and its link opens. Between terms
  // it's the next to start, so a plan for it counts as one for this term.
  const todayId = todayTerm(
    clock.today,
    tags,
    calendars,
    listed,
    (termId) =>
      local?.plans.some((p) => p.termId === termId && p.courses.length > 0) ??
      false,
  );
  const campus = useHomeCampus(
    local?.plans.some(
      (p) =>
        p.termId === todayId || p.termId === tags.now || p.termId === tags.next,
    ) ?? false,
  );
  // Todo's weeks, Monday to Sunday (docs/decisions.md, "Todo is one week").
  const weekStart = DEFAULT_WEEK_START;

  const todo = useHomeTodo(clock.today, live && flags.todo);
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

  const todayPlan =
    local && todayId
      ? mainPlanFor(todayId, local.plans, local.mainPlans)
      : null;
  const nextPlan =
    local && tags.next
      ? mainPlanFor(tags.next, local.plans, local.mainPlans)
      : null;
  const empty = local !== null && isHomeEmpty(local);
  const todoReady = todo.phase === "ready";

  // One color per course across the page: Today's classes, the week's and chat's.
  const codes: CourseCode[] = [
    ...(todayPlan?.courses.map((c) => c.courseCode) ?? []),
    ...(todoReady
      ? todo.items.flatMap((i) => {
          const code = todo.course(i).code;
          return code ? [code] : [];
        })
      : []),
    ...(rooms.data?.map((r) => r.courseCode) ?? []),
  ];
  const colors = useHomeColors(
    codes,
    todoReady ? todo.colorCodes : NO_CODES,
    todo.scheduler,
  );

  // The page's shape (~/core/home's `homeShape`): which parts show, Set
  // up's rows, and the columns, chosen at the first paint and kept for the
  // visit, so nothing painted moves as the rest comes in.
  const nextPlanned = (nextPlan?.courses.length ?? 0) > 0;
  const [decided, setDecided] = useState<1 | 2 | null>(null);
  const shape = homeShape({
    empty,
    nextPlanned: tags.next !== null && nextPlanned,
    fourYear: flags.plan && local !== null && local.fourYear !== null,
    week:
      signedIn && flags.todo
        ? {
            state: todoReady
              ? todo.connected
                ? "connected"
                : "none"
              : todo.phase === "failed"
                ? "failed"
                : "loading",
          }
        : null,
    chat: chatShown
      ? {
          rows: rooms.data
            ? rooms.data.length
            : rooms.isError
              ? "failed"
              : "loading",
        }
      : null,
    review: toReview.rows
      ? toReview.rows.length
      : !outsideReviews && toReview.reviewed.isError
        ? "failed"
        : "loading",
    callouts: {
      todo:
        live && flags.todo
          ? { connected: todoReady ? todo.connected : null }
          : null,
      chat:
        live && chatShown
          ? { active: rooms.isSuccess ? rooms.data.length > 0 : null }
          : null,
      plan:
        flags.plan && local !== null
          ? { hasPlan: local.fourYear !== null }
          : null,
      nextTerm: tags.next ? { termId: tags.next, planned: nextPlanned } : null,
      now: tags.now,
    },
    account: { signedIn, signInOn: flags.signIn },
    dismissed,
    ready: local !== null && settled && known,
    today: clock.today,
    remembered: snapshot,
    decided,
  });
  // The title paints at once, so the first render decides the columns: the
  // last visit's, which every part had answered (Home's snapshot), as the
  // plans and the terms aren't read yet. Kept for the visit; a part that
  // turns up later (a plan for the next term once the calendars say which
  // term that is) fills the columns there are, and the next visit has it.
  if (decided === null) setDecided(shape.columns);

  const registering = registeringTerm(tags);

  // Not connected: the next visit leaves This week out from its first paint.
  useRememberRows("week", todoReady && !todo.connected ? 0 : null);
  useRememberRows("setup", shape.remember.setup);
  useRememberColumns(shape.remember.columns);
  // On a first visit This week waits too, not only what's under it: its
  // placeholder would leave if Todo isn't connected, and what waited under
  // it would then land in the space it left.
  const holdWeek = useHoldBelow(shape.unsettled.week);
  const holdBelowNow = useHoldBelow(
    shape.unsettled.week || shape.unsettled.chat,
  );
  const holdSetup = useHoldBelow(shape.unsettled.review);
  // Today's term, and Now and Next, settle once the terms and their
  // calendars are known. A return visit has the last visit's (Home's
  // snapshot) and paints at once; a first visit waits for them, never
  // longer than its hold.
  const holdTerms = useHoldBelow(!termsKnown);
  const twoColumns = shape.columns === 2;
  const emptyPage = local !== null && empty && !signedIn;
  // In two columns, Next and beyond is beside Now on a wide screen and
  // needn't wait; on a phone it's under Now, so it waits there (hidden,
  // not left out, so nothing in it reloads).
  const holdNext = holdBelowNow && !twoColumns;
  const sideHeld = holdBelowNow && twoColumns;

  const nowParts =
    local === null ? null : (
      <>
        {empty ? (
          <StartToday registering={registering} />
        ) : (
          <TodaySection
            clock={clock}
            plan={todayPlan}
            termId={todayId}
            calendars={calendars}
            campus={campus ?? null}
            travel={local.travel}
            signedIn={signedIn}
            colors={colors}
          />
        )}
        {shape.now.week && !holdWeek ? (
          <WeekSection
            clock={clock}
            todo={todo}
            weekStart={weekStart}
            colors={colors}
            termId={tags.now}
            snapshot={snapshot}
          />
        ) : null}
        {shape.now.chat && chatTerm && !holdWeek ? (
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
  // In one column Next and beyond is under Now, so it waits with it.
  const nextParts =
    local === null || holdNext ? null : (
      <>
        {shape.next.nextTerm && nextPlan ? (
          <NextPlanSection
            local={local}
            plan={nextPlan}
            campus={campus}
            now={clock.now}
            snapshot={snapshot}
          />
        ) : null}
        {shape.next.plan && local.fourYear !== null ? (
          <PlanSection
            doc={local.fourYear}
            today={clock.today}
            calendars={calendars}
          />
        ) : null}
        <ReviewsSection
          toReview={toReview}
          outside={outsideReviews}
          snapshot={snapshot}
        />
        {holdSetup ? null : (
          <SetupGroup
            ids={shape.setup}
            today={clock.today}
            next={tags.next}
            now={tags.now}
          />
        )}
      </>
    );

  return (
    <ProductPage width={twoColumns ? "wide" : "text"} footer={false}>
      <PageHeader
        size="reading"
        title={homeTitle(clock.today)}
        status={
          // About Today's term, so it waits with Today for the plans and
          // the terms; a blank line keeps its height meanwhile.
          local === null || holdTerms
            ? "\u00a0"
            : homeStatusLine(clock.today, todayId, calendars)
        }
      />
      {/* The device's plans come first, and Testudo's terms: until
          they're read, nothing is drawn below the date, so nothing moves
          when they arrive (Today's term needs both). */}
      {local === null || holdTerms ? null : emptyPage ? (
        <HomeEmpty registering={registering} plan={flags.plan}>
          {/* The phone's only way to Reviews, here too. */}
          <ReviewsSection
            toReview={toReview}
            outside={outsideReviews}
            snapshot={snapshot}
          />
        </HomeEmpty>
      ) : twoColumns ? (
        <SplitLayout
          size="reading"
          mainProps={{ "data-home-column": "now" } as ComponentProps<"div">}
          sideProps={
            {
              "data-home-column": "next",
              className: sideHeld ? "max-lg:hidden" : undefined,
            } as ComponentProps<"div">
          }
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
    </ProductPage>
  );
}

/**
 * Today with no plan anywhere on this device, signed in: one row that
 * starts your schedule, on the column's edge like every other part's rows.
 * The heading wears Schedule's mark, so the row doesn't; the button says
 * what to do, the words what you'll get. On a phone the button goes under
 * them.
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
      <RowList edge="column" glide={false}>
        <ListRow
          className={HOME_ROW}
          stack
          secondary="Home shows each day's classes and the walks between them."
          trail={
            <Button
              render={
                <Link
                  to="/schedule"
                  search={registering ? { term: registering } : undefined}
                  onClick={() => homeLinkClicked("schedule")}
                />
              }
            >
              {term ? `Build your ${term} schedule` : "Build your schedule"}
            </Button>
          }
        >
          <span className="font-medium text-fg">No classes planned yet</span>
        </ListRow>
      </RowList>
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
  children,
}: {
  registering: TermId | null;
  plan: boolean;
  /** What follows, at the empty state's width. */
  children: ReactNode;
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
      <div className="mt-6 w-full max-w-sm">{children}</div>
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
