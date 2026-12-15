import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { CalendarDays, ChevronDown } from "lucide-react";
import { useEffect, useRef } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { type TermTags, termTagOf } from "~/core/catalog/term-tag";
import { shortTermName } from "~/core/catalog/terms";
import { mainPlanFor, tabsInTerm } from "~/core/plans";
import type { MainPlans, Plan, Term } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import {
  BAR_TERM_ATTR,
  crowdLevel,
  rememberFrame,
  rememberWidth,
  termWidthKey,
} from "~/lib/boot-hints";
import { crossLinkClicked } from "~/lib/cross-link";
import { useCatalog } from "~/state/catalog-store";
import {
  fourYearLinkDb,
  readFourYearColumn,
  useLiveQuery,
} from "~/state/four-year-link";
import { useActiveTerm, useTermTags } from "~/state/hooks";
import { useShare } from "~/state/share-store";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import {
  ActionMenu,
  ActionMenuLinkItem,
  ActionMenuRadioGroup,
  ActionMenuRadioItem,
  ActionMenuSeparator,
} from "~/ui/action-menu";
import { MainPlanMark, TermTag } from "~/ui/term-tag";
import { switchTerm } from "./actions";
import { TERM_TRIGGER, TermPlaceholder } from "./term-slot";

/**
 * `/ Spring 2027 [Next] ▾`: every term Testudo lists, then archived ones
 * under "Past terms" (SPEC §3.0). Now and Next are tagged (V2 §5.5), and
 * each row names its main plan, so you can see where you stand in every
 * term without opening it. Read-only while a shared plan is open, since the
 * link decides the term.
 */
export function TermSwitcher() {
  const { term, terms } = useActiveTerm();
  const sharing = useShare((s) => s.shared !== null);
  const tags = useTermTags();
  const plans = useWorkspace((s) => s.plans);
  const mainPlans = useWorkspace((s) => s.mainPlans);
  const failed = useCatalog((s) => s.termsState === "error");
  // This browser's saved term is read with its prefs, which can come after
  // the term list: until then the active term is the default one, which
  // the picker must not draw, nor the snapshot keep (review round 9: on
  // another term, "Spring 2027" for a moment, then "Fall 2026" 20px
  // narrower). The snapshot's term holds the slot meanwhile.
  const restored = useUi((s) => s.restored);

  // The frame snapshot's term for the next first paint (~/lib/boot-hints),
  // as the picker draws it: its names and its tag.
  const name = restored ? term?.name : undefined;
  const tag = term ? termTagOf(term.id, tags) : null;
  useEffect(() => {
    if (name)
      rememberFrame({
        term: {
          name,
          short: shortTermName(name),
          ...(tag ? { tag } : {}),
        },
      });
  }, [name, tag]);

  const trigger = useTriggerWidth();

  if (!terms || !term || !restored) return <TermPlaceholder failed={failed} />;
  // A shared plan's term, read-only: the picker's own shape without its
  // chevron, so it lands at its slot's width (./term-slot, sized for a
  // shared link's read-only term) and nothing beside it moves (review
  // round 11: its full name and its own padding grew the slot 10px).
  if (sharing)
    return (
      <span className={cn(TERM_TRIGGER, "pointer-events-none")}>
        <TermFace term={term} tag={termTagOf(term.id, tags)} readOnly />
      </span>
    );

  return (
    <ActionMenu
      title="Terms"
      tooltip="Switch term"
      className="min-w-[240px]"
      trigger={
        <button
          ref={trigger}
          type="button"
          aria-label={term.name}
          className={TERM_TRIGGER}
        >
          <TermFace term={term} tag={termTagOf(term.id, tags)} />
        </button>
      }
    >
      <TermItems
        termId={term.id}
        terms={terms}
        tags={tags}
        plans={plans}
        mainPlans={mainPlans}
      />
      <ViewFourYearItem termId={term.id} />
    </ActionMenu>
  );
}

/**
 * Keeps the picker's width in the frame snapshot, for each of its shapes
 * (the short name or the long, its tag or not), so the next first paint
 * holds its slot at that width (./term-slot): no hole beside it, and
 * nothing moves as it arrives. Not while its slot cuts it short.
 */
/**
 * The picker's width as it draws itself: its name, tag and chevron and its
 * padding. Not its box's: on a first visit the box fills the slot's fixed
 * width (./term-slot), wider than its words once the tag gives way, and
 * the snapshot kept that, so the next visit held the slot 25px too wide,
 * then let it go (review round 9, 3 schedules at 1100px).
 */
function drawnWidth(button: HTMLElement): number {
  const shown = [...button.children]
    .map((child) => child.getBoundingClientRect())
    .filter((box) => box.width > 0);
  const first = shown[0];
  if (!first) return button.getBoundingClientRect().width;
  const left = Math.min(...shown.map((box) => box.left));
  const right = Math.max(...shown.map((box) => box.right));
  const style = getComputedStyle(button);
  return (
    right -
    left +
    Number.parseFloat(style.paddingLeft) +
    Number.parseFloat(style.paddingRight)
  );
}

function useTriggerWidth() {
  const ref = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const button = ref.current;
    if (!button || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const width = drawnWidth(button);
      const cut = [...button.querySelectorAll<HTMLElement>(".truncate")].some(
        (name) => name.scrollWidth > name.clientWidth,
      );
      if (width === 0 || cut) return;
      const fold = crowdLevel(
        document.documentElement.getAttribute(BAR_TERM_ATTR),
      );
      // Whole pixels up, as the picker draws itself (`w-whole`), so the
      // slot it holds on the next first paint puts nothing on a half pixel.
      rememberWidth(termWidthKey(fold), Math.ceil(width - 0.01));
    });
    observer.observe(button);
    // Its parts too: where the box is the slot's, the tag giving way
    // changes them alone.
    for (const part of button.children) observer.observe(part);
    return () => observer.disconnect();
  });
  return ref;
}

/**
 * Every term to pick from, as an action menu's radio items: the ones
 * Testudo lists, then "Past terms". The term switcher's, and the phone's
 * plans sheet's.
 */
export function TermItems({
  termId,
  terms,
  tags,
  plans,
  mainPlans,
  label,
}: {
  termId: string;
  terms: readonly Term[];
  tags: TermTags;
  plans: readonly Plan[];
  mainPlans: Readonly<MainPlans>;
  /** Over the listed terms, where the menu holds more than terms. */
  label?: string;
}) {
  const active = terms.filter((t) => t.status === "active");
  const past = terms.filter((t) => t.status === "archived");
  const pick = (id: string) => {
    const next = terms.find((t) => t.id === id);
    if (next) switchTerm(next);
  };
  const item = (t: Term) => (
    <TermItem
      key={t.id}
      term={t}
      tags={tags}
      plans={plans}
      mainPlans={mainPlans}
    />
  );
  return (
    <>
      <ActionMenuRadioGroup label={label} value={termId} onValueChange={pick}>
        {active.map(item)}
      </ActionMenuRadioGroup>
      {past.length > 0 ? (
        <>
          <ActionMenuSeparator />
          <ActionMenuRadioGroup
            label="Past terms"
            value={termId}
            onValueChange={pick}
          >
            {past.map(item)}
          </ActionMenuRadioGroup>
        </>
      ) : null}
    </>
  );
}

/**
 * The term menu's last item: the way out to the same term at the farthest
 * zoom, the four-year plan (docs/PRODUCT-MODEL.md §1, "Zooming must be
 * visible and two-way"). A semester card there has "View schedule" back.
 * The term menu's and the phone's plans sheet's; as with the Courses tab's
 * four-year line, only for someone with a four-year plan in this browser,
 * or once Plan is listed.
 */
export function ViewFourYearItem({ termId }: { termId: string }) {
  const listed = useAccount((s) => s.flags.plan);
  const column = useLiveQuery(termId, () =>
    readFourYearColumn(fourYearLinkDb(), termId),
  );
  if (!listed && !column?.hasDoc) return null;
  return (
    <>
      <ActionMenuSeparator />
      <ActionMenuLinkItem
        tooltip="This term among all your semesters, in your four-year plan"
        render={
          <Link
            to="/plan"
            search={{ semester: termId }}
            onClick={() => crossLinkClicked("schedule", "plan")}
          />
        }
      >
        <IntegrationLabel product="plan" />
      </ActionMenuLinkItem>
    </>
  );
}

/** "Schedule A, main · 3 schedules", "Schedule A · 5 courses" or "No schedules yet". */
export function termPlansWords(
  plans: readonly Plan[],
  mainPlans: Readonly<MainPlans>,
  termId: string,
): { words: string; marked: boolean } {
  const tabs = tabsInTerm(plans, termId);
  const main = mainPlanFor(termId, plans, mainPlans);
  if (!main) return { words: "No schedules yet", marked: false };
  if (tabs.length > 1)
    return {
      words: `${main.name}, main · ${tabs.length} schedules`,
      marked: true,
    };
  const placed = main.courses.filter((c) => c.sectionCode !== null).length;
  return {
    words: `${main.name} · ${placed} ${placed === 1 ? "course" : "courses"}`,
    marked: false,
  };
}

function TermItem({
  term,
  tags,
  plans,
  mainPlans,
}: {
  term: Term;
  tags: TermTags;
  plans: readonly Plan[];
  mainPlans: Readonly<MainPlans>;
}) {
  const archived = term.status === "archived";
  const { words, marked } = termPlansWords(plans, mainPlans, term.id);
  return (
    <ActionMenuRadioItem
      value={term.id}
      // An icon on every item, so the four-year plan's mark below stands
      // in the same column (docs/RULES.md, K5).
      icon={<CalendarDays aria-hidden="true" className="text-muted" />}
      hint={
        <span className="flex items-center gap-1.5">
          {marked ? <MainPlanMark className="size-1.5" /> : null}
          {archived ? `Seats frozen · ${words}` : words}
        </span>
      }
    >
      <span className="flex items-center gap-2">
        <span className={archived ? "text-muted" : undefined}>{term.name}</span>
        <TermTag tag={termTagOf(term.id, tags)} />
      </span>
    </ActionMenuRadioItem>
  );
}

/**
 * What the term picker draws, and a shared plan's read-only term: its name,
 * in full or short, and its Now or Next tag, as the term's fold has them
 * (./bar-room, `TERM_LADDER`: "Spring 2027 Next", "Spring ’27 Next",
 * "Spring ’27", never less as the window grows; short below 1024px, where
 * only a shared link draws it), and the chevron, at every width. Read-only, no
 * chevron and no room for one: its slot fits it (./term-slot).
 */
function TermFace({
  term,
  tag,
  readOnly = false,
}: {
  term: { name: string };
  tag: ReturnType<typeof termTagOf>;
  readOnly?: boolean;
}) {
  return (
    <>
      {readOnly ? (
        // Read-only, nothing names it (the picker's button has its name as
        // its label): the full name, said once, its drawn words unseen to
        // a screen reader (review round 12: "Summer 2026" was in the page
        // only from 1536px, the short name being aria-hidden).
        <>
          <span className="sr-only">{term.name}</span>
          <span
            aria-hidden="true"
            data-words={term.name}
            className="inline max-lg:hidden [:root[data-bar-term]_&]:hidden min-w-0 truncate whitespace-nowrap before:content-[attr(data-words)]"
          />
        </>
      ) : (
        <span className="inline max-lg:hidden [:root[data-bar-term]_&]:hidden min-w-0 truncate">
          {term.name}
        </span>
      )}
      <span
        aria-hidden="true"
        className="hidden max-lg:inline [:root[data-bar-term]_&]:inline min-w-0 truncate whitespace-nowrap"
      >
        {shortTermName(term.name)}
      </span>
      {tag ? (
        <span
          data-term-tag=""
          // And below 1024px on a shared link, for the shared pill's room
          // (./shared-pill).
          className="flex [:root[data-bar-term~='2']_&]:hidden max-lg:[:root[data-boot-shared]_&]:hidden"
        >
          <TermTag tag={tag} />
        </span>
      ) : null}
      {/* At every width: it's a menu, and one rule for the term at every
          width (review round 12: none at 1280, one at 1680). Read-only,
          none, and no room for one: a hidden chevron's room was a 34px
          hole before the slash (the owner, review round 13). */}
      {readOnly ? null : (
        <ChevronDown data-icon="inline-end" aria-hidden="true" />
      )}
    </>
  );
}
