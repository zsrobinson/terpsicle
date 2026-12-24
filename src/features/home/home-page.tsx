import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useMemo } from "react";
import { todayTerm } from "~/core/catalog/term-tag";
import {
  homeDay,
  homeShape,
  homeStatusLine,
  homeTitle,
  planMeeting,
} from "~/core/home";
import { mainPlanFor } from "~/core/plans/main-plan";
import type { CourseCode, TermId } from "~/core/schema";
import { DEFAULT_WEEK_START } from "~/core/todo/weeks";
import { EMPTY_CAMPUS } from "~/core/travel";
import { useAccount } from "~/features/auth/account-store";
import { chatUnreadQuery } from "~/features/chat/unread-query";
import { useSyncStatus, useUnreadAccount } from "~/features/sync/status";
import { PageHeader } from "~/ui/page-header";
import { PhraseLine, WrappingPhrase } from "~/ui/phrase-line";
import { ProductPage } from "~/ui/product-page";
import { SplitLayout } from "~/ui/split-layout";
import { SetupGroup, useDismissedCallouts } from "./callouts";
import { ChatSection } from "./chat-section";
import { PlanSection } from "./plan-section";
import { ReviewsSection, useToReview } from "./reviews-section";
import { TermSection } from "./schedule-section";
import { useHoldBelow, useHomeSnapshot, useRememberRows } from "./snapshot";
import { StartSection } from "./start-section";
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
// the installed app opens and the bar's wordmark goes. The date is the title,
// and the line under it says where the term is and how today stands. Then two
// columns, the owner's "2/3 to current stuff and 1/3 to future stuff". Now:
// what your schedule leads with (`homeDay`, ~/core/home: today's classes, the
// next day that has some, or between terms the term to come), this week's
// deadlines class by class, unread chat. Next and beyond, near to far: the
// next term, the four-year plan, instructors to review, and last, what isn't
// set up yet, a row each. A part with nothing to show isn't there. The
// columns never change, so the title is in one place on every visit; on a
// phone they stack in that order.
//
// Which parts show comes from this device (`homeShape`, ~/core/home): the
// plans, the account's last answer, and Home's snapshot of the last visit
// (./snapshot). Whatever loads after fills rows already held for it, and
// what's under a part that could still grow waits until it answers. What
// isn't set up comes last, so a row that only an answer can add (Todo's,
// Chat's) moves nothing either.

/** No courses: Todo's list isn't in yet. */
const NO_CODES: ReadonlySet<CourseCode> = new Set();

export function HomePage() {
  const clock = useHomeClock();
  const local = useHomeLocal();
  const unread = useUnreadAccount();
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
    (termId) => {
      const plan = local && mainPlanFor(termId, local.plans, local.mainPlans);
      const calendar = calendars.find((c) => c.termId === termId) ?? null;
      return plan ? planMeeting(plan, clock.today, calendar) : false;
    },
  );
  const campus = useHomeCampus(
    local?.plans.some(
      (p) =>
        p.termId === todayId || p.termId === tags.now || p.termId === tags.next,
    ) ?? false,
  );
  // Todo's weeks, Monday to Sunday (docs/decisions.md, "Todo is one week").
  const weekStart = DEFAULT_WEEK_START;

  const todo = useHomeTodo(clock.dueToday, live && flags.todo);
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

  // What your schedule leads with: today, the next day with classes, or a
  // term to come.
  const day = useMemo(
    () =>
      local &&
      homeDay({
        today: clock.today,
        minutes: clock.minutes,
        termId: todayId,
        tags,
        calendars,
        planFor: (termId) =>
          mainPlanFor(termId, local.plans, local.mainPlans) ?? null,
        travel: local.travel,
        campus: campus ?? EMPTY_CAMPUS,
      }),
    [local, clock, todayId, tags, calendars, campus],
  );
  const lead = day?.lead ?? null;
  const todayPlan =
    local && todayId
      ? mainPlanFor(todayId, local.plans, local.mainPlans)
      : null;
  const nextPlan =
    local && tags.next
      ? mainPlanFor(tags.next, local.plans, local.mainPlans)
      : null;
  const leadPlan = lead?.kind === "term" ? lead.plan : todayPlan;
  const leadTerm =
    lead?.kind === "term"
      ? lead.plan.termId
      : lead?.kind === "start"
        ? lead.termId
        : null;
  const todoReady = todo.phase === "ready";

  // One color per course across the page: Today's classes, the week's and chat's.
  const codes: CourseCode[] = [
    ...(leadPlan?.courses.map((c) => c.courseCode) ?? []),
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

  // Which parts show (~/core/home's `homeShape`), and Set up's rows.
  const nextPlanned = (nextPlan?.courses.length ?? 0) > 0;
  const shape = homeShape({
    nextLeads:
      tags.next !== null && tags.next === (leadTerm ?? day?.statusTerm),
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
        // Not offered where the account may have one (`useUnreadAccount`).
        flags.plan && local !== null && unread === null
          ? { hasPlan: local.fourYear !== null }
          : null,
      nextTerm: tags.next ? { termId: tags.next, planned: nextPlanned } : null,
      // Outside its classes there's nobody to talk homework with.
      now: day?.phase === "classes" && todayId === tags.now ? tags.now : null,
    },
    account: { signedIn, signInOn: flags.signIn },
    dismissed,
    ready: local !== null && settled && known,
    today: clock.today,
    remembered: snapshot,
  });
  // Not connected: the next visit leaves This week out from its first paint.
  useRememberRows("week", todoReady && !todo.connected ? 0 : null);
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
  // A device with nothing of yours on it, whose account may have plenty: what
  // Home leads with and offers to set up both wait for the account's answer.
  const syncOff = useSyncStatus((s) => s.status === "off");
  const holdAccount = useHoldBelow(
    live &&
      local !== null &&
      local.plans.length === 0 &&
      local.fourYear === null &&
      (syncOff || unread === "reading"),
  );

  const startOf = (termId: TermId) => {
    const calendar = calendars.find((c) => c.termId === termId);
    return calendar?.status === "published" ? calendar.classesStart : null;
  };
  const leadPart =
    local === null || lead === null || day === null ? null : lead.kind ===
      "term" ? (
      <TermSection
        local={local}
        plan={lead.plan}
        next={leadTerm === tags.next}
        lead={{
          first: lead.first,
          begun: lead.begun,
          starts: startOf(lead.plan.termId),
          colors,
        }}
        campus={campus}
        now={clock.now}
        snapshot={snapshot}
      />
    ) : lead.kind === "start" ? (
      <StartSection
        unread={unread}
        termId={lead.termId}
        next={lead.termId !== null && lead.termId === tags.next}
      />
    ) : todayPlan ? (
      <TodaySection
        clock={clock}
        lead={lead}
        plan={todayPlan}
        colors={colors}
      />
    ) : null;
  // Through finals, work that's due is nearer than the term to come.
  const leadLast = day?.phase === "finals";

  return (
    <ProductPage width="wide" footer={false}>
      <PageHeader
        size="reading"
        title={homeTitle(clock.today)}
        status={
          // It waits with the parts for the plans and the terms; a blank
          // line keeps its height meanwhile.
          day === null || holdTerms || holdAccount ? (
            "\u00a0"
          ) : (
            <PhraseLine
              phrases={[
                // Wraps on a phone with large text, not off its side.
                <WrappingPhrase key="status">
                  {homeStatusLine(
                    clock.today,
                    day.statusTerm,
                    calendars,
                    day.meeting,
                  )}
                </WrappingPhrase>,
                ...(day.note ? [day.note] : []),
              ]}
            />
          )
        }
      />
      {/* The device's plans come first (the account's, on a new device), and
          Testudo's terms: until they're read, nothing is drawn below the
          date, so nothing moves when they arrive (the lead needs both). */}
      {local === null || holdTerms || holdAccount ? null : (
        <SplitLayout
          size="reading"
          mainProps={{ "data-home-column": "now" } as ComponentProps<"div">}
          sideProps={
            {
              "data-home-column": "next",
              // Beside Now on a wide screen, it needn't wait; on a phone it's
              // under Now, so it waits there (hidden, not left out, so nothing
              // in it reloads).
              className: holdBelowNow ? "max-lg:hidden" : undefined,
            } as ComponentProps<"div">
          }
          main={
            <>
              {leadLast ? null : leadPart}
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
              {leadLast && !holdBelowNow ? leadPart : null}
            </>
          }
          side={
            <>
              {shape.next.nextTerm && nextPlan ? (
                <TermSection
                  local={local}
                  plan={nextPlan}
                  next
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
              {shape.next.reviews ? (
                <ReviewsSection
                  toReview={toReview}
                  outside={outsideReviews}
                  snapshot={snapshot}
                />
              ) : null}
              {holdSetup ? null : (
                <SetupGroup
                  ids={shape.setup}
                  next={tags.next}
                  chat={chatTerm}
                />
              )}
            </>
          }
        />
      )}
    </ProductPage>
  );
}
