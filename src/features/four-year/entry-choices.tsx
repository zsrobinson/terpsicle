import { entryCredits } from "~/core/four-year/credits";
import { GEN_ED_LABELS, type GenEdGroup } from "~/core/schema";
import { type FourYearEntry, WILDCARD_CREDITS } from "~/core/schema/four-year";
import { useAccount } from "~/features/auth/account-store";
import { ActionMenuRadioGroup, ActionMenuRadioItem } from "~/ui/action-menu";
import { setCredits, setGenEdChoice } from "./actions";
import { useModel } from "./model";

// What you can pick for an entry: its credits, and what a GenEd with an "or"
// counts as. Drawn in a row's ⋯ menu (./block.tsx) and in the panel the row
// opens (./entry-controls.tsx) from one list each, so the two offer the
// same. Its grade is ./grade-picker.tsx's.

/** Our Reviews pages, rather than PlanetTerp's, while they're on. */
export function useReviewsOn(): boolean {
  return useAccount((s) => s.flags.reviewsPages && s.flags.reviews !== "off");
}

function range(min: number, max: number): number[] {
  const out: number[] = [];
  for (let n = Math.ceil(min); n <= max; n++) out.push(n);
  return out;
}

/** The credits an entry can be set to: none for a course worth a fixed number. */
export function useCreditChoices(entry: FourYearEntry): readonly number[] {
  const { lookup } = useModel();
  if (entry.kind === "wildcard")
    return range(WILDCARD_CREDITS.min, WILDCARD_CREDITS.max);
  if (entry.kind === "credit") return [];
  const credits = lookup.courses.get(entry.code)?.credits;
  return credits && credits.min !== credits.max
    ? range(credits.min, credits.max)
    : [];
}

/** "4", a variable course's "1–3" until you pick. */
export function useCreditsText(entry: FourYearEntry): string {
  const { lookup } = useModel();
  const unset =
    entry.kind === "course" && entry.credits === null
      ? lookup.courses.get(entry.code)?.credits
      : undefined;
  return unset && unset.min !== unset.max
    ? `${unset.min}–${unset.max}`
    : String(entryCredits(entry, lookup));
}

export function CreditChoices({ entry }: { entry: FourYearEntry }) {
  const { doc } = useModel();
  const choices = useCreditChoices(entry);
  return (
    <ActionMenuRadioGroup
      // Nothing is picked while it says the course's range.
      value={useCreditsText(entry)}
      onValueChange={(value) => setCredits(doc, entry, Number(value))}
    >
      {choices.map((n) => (
        <ActionMenuRadioItem key={n} value={String(n)}>
          {n} {n === 1 ? "credit" : "credits"}
        </ActionMenuRadioItem>
      ))}
    </ActionMenuRadioGroup>
  );
}

/** A course's GenEd with an "or": its place in the course's list, its options, and the code it counts as now. */
export type OrGenEd = {
  readonly index: number;
  readonly group: GenEdGroup;
  readonly counted: string | null;
};

export function useOrGenEds(entry: FourYearEntry): readonly OrGenEd[] {
  const { lookup, genEds } = useModel();
  if (entry.kind !== "course") return [];
  const picks = genEds.picks.get(entry.id) ?? [];
  return (lookup.courses.get(entry.code)?.genEds ?? [])
    .map((group, index) => ({
      group,
      index,
      counted: picks.find((p) => p.group === index)?.code ?? null,
    }))
    .filter(({ group }) => group.length > 1);
}

/** "Counts as DSNS": the menu's item and the panel's control. */
export function countsAsWords({ counted }: OrGenEd): string {
  return `Counts as ${counted ?? "…"}`;
}

const AUTO = "auto";

export function GenEdChoices({
  entry,
  genEd: { group, index },
}: {
  entry: FourYearEntry;
  genEd: OrGenEd;
}) {
  const { doc } = useModel();
  const chosen =
    entry.kind === "course" ? entry.genEdChoices[String(index)] : null;
  return (
    <ActionMenuRadioGroup
      value={chosen ?? AUTO}
      onValueChange={(value) => {
        const code = group.find((option) => option.code === value)?.code;
        setGenEdChoice(doc, entry, index, code ?? null);
      }}
    >
      <ActionMenuRadioItem value={AUTO}>
        Where it helps most
      </ActionMenuRadioItem>
      {group.map((option) => (
        <ActionMenuRadioItem
          key={option.code}
          value={option.code}
          hint={option.condition ?? GEN_ED_LABELS[option.code]}
        >
          <span className="ident">{option.code}</span>
        </ActionMenuRadioItem>
      ))}
    </ActionMenuRadioGroup>
  );
}
