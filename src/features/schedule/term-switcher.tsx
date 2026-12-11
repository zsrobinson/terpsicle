import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { useEffect } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { type TermTags, termTagOf } from "~/core/catalog/term-tag";
import { shortTermName } from "~/core/catalog/terms";
import { mainPlanFor, tabsInTerm } from "~/core/plans";
import type { MainPlans, Plan, Term } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { rememberFrame } from "~/lib/boot-hints";
import { crossLinkClicked } from "~/lib/cross-link";
import { useCatalog } from "~/state/catalog-store";
import {
  fourYearLinkDb,
  readFourYearColumn,
  useLiveQuery,
} from "~/state/four-year-link";
import { useActiveTerm, useTermTags } from "~/state/hooks";
import { useShare } from "~/state/share-store";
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

  // The frame snapshot's term for the next first paint (~/lib/boot-hints).
  const name = term?.name;
  useEffect(() => {
    if (name) rememberFrame({ term: { name, short: shortTermName(name) } });
  }, [name]);

  if (!terms || !term) return <TermPlaceholder failed={failed} />;
  // A shared plan's term isn't switched, so it's words, not a menu: the
  // trigger's words, "Spring ’27" until 1536px, on one line.
  if (sharing)
    return (
      <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap px-1.5 text-sm text-muted">
        <span aria-hidden="true" className="min-w-0 truncate 2xl:hidden">
          {shortTermName(term.name)}
        </span>
        <span className="min-w-0 truncate max-2xl:sr-only">{term.name}</span>
        <TermTag tag={termTagOf(term.id, tags)} />
      </span>
    );

  return (
    <ActionMenu
      title="Terms"
      tooltip="Switch term"
      className="min-w-[240px]"
      trigger={
        <button type="button" aria-label={term.name} className={TERM_TRIGGER}>
          {/* "Spring ’27" until the bar is wide (1536px, where the Early
              access chip comes back), so the tag and the plans' names fit. */}
          <span className="hidden min-w-0 truncate 2xl:inline">
            {term.name}
          </span>
          <span
            aria-hidden="true"
            className="min-w-0 truncate whitespace-nowrap 2xl:hidden"
          >
            {shortTermName(term.name)}
          </span>
          <TermTag tag={termTagOf(term.id, tags)} />
          {/* Until 1536px a tagged term ends at its tag: the plan tabs need the room. */}
          <ChevronDown
            size={12}
            aria-hidden="true"
            className={termTagOf(term.id, tags) ? "max-2xl:hidden" : undefined}
          />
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

/** "Plan A, main · 3 plans", "Plan A · 5 courses" or "No plans yet". */
export function termPlansWords(
  plans: readonly Plan[],
  mainPlans: Readonly<MainPlans>,
  termId: string,
): { words: string; marked: boolean } {
  const tabs = tabsInTerm(plans, termId);
  const main = mainPlanFor(termId, plans, mainPlans);
  if (!main) return { words: "No plans yet", marked: false };
  if (tabs.length > 1)
    return { words: `${main.name}, main · ${tabs.length} plans`, marked: true };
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
