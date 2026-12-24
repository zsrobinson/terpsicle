import { cn } from "cn";
import {
  type KeyboardEvent,
  memo,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { SectionHeader } from "~/components/panel";
import {
  type EmojiEntry,
  emojiNameWords,
  FULL_REACTIONS_WORDS,
  searchEmoji,
} from "~/core/chat";
import {
  canAddReaction,
  isReactionEmoji,
  MAX_REACTIONS,
  type Reactions,
  reactionCount,
} from "~/core/schema";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { SearchField } from "~/ui/input";
import { RADIUS } from "~/ui/radius";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { EMOJI_GROUPS } from "./emoji-data";
import { readFrequentReactions } from "./frequent-reactions";

// The reaction picker (PRODUCT-MODEL §6.2, 23C): search on top, "Frequently
// used", then Unicode's groups as one scrolling grid with quiet labels. 8
// columns of 32px on a desktop, 7 of 44px on a phone. Arrow keys move, Enter
// picks, Esc closes (the popover or sheet returns focus to the message).
// Its own chunk with the emoji data, loaded on the first React.
//
// A grid is a listbox of options, so each emoji's name is the line under
// it rather than a tooltip apiece (docs/decisions.md, "Tooltips on
// controls, not on menu options"); screen readers hear the name itself.

const BY_EMOJI = new Map(
  EMOJI_GROUPS.flatMap((group) => group.emoji.map((e) => [e.emoji, e])),
);

interface Section {
  id: string;
  label: string;
  emoji: readonly EmojiEntry[];
}

/** The first option of whatever's listed. */
const FIRST = { section: "", index: 0 };

export function EmojiPicker({
  reactions,
  you,
  onPick,
}: {
  /** The message's reactions now: yours are marked, and the cap is checked. */
  reactions: Reactions;
  you: string | null;
  onPick: (emoji: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [hovered, setHovered] = useState<EmojiEntry | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const full = reactionCount(reactions) >= MAX_REACTIONS;
  const sections = useMemo<Section[]>(() => {
    const results = searchEmoji(EMOJI_GROUPS, query);
    if (query.trim() !== "")
      return results.length > 0
        ? [{ id: "results", label: "Results", emoji: results }]
        : [];
    const frequent = readFrequentReactions()
      .filter(isReactionEmoji)
      .map(
        (emoji) =>
          BY_EMOJI.get(emoji) ?? { emoji, name: emoji, words: [emoji] },
      );
    return [
      { id: "frequent", label: "Frequently used", emoji: frequent },
      ...EMOJI_GROUPS,
    ];
  }, [query]);
  // Roving focus: one option is in the tab order, the active one.
  const [active, setActive] = useState(FIRST);
  const first = sections[0];
  const activeSection = sections.some((s) => s.id === active.section)
    ? active
    : { section: first?.id ?? "", index: 0 };
  const shown =
    hovered ??
    sections.find((s) => s.id === activeSection.section)?.emoji[
      activeSection.index
    ] ??
    null;

  /** New results start at their first: a shorter list may not have the last one's place. */
  const search = (words: string) => {
    setQuery(words);
    setHovered(null);
    setActive(FIRST);
  };

  const yours = (emoji: string) =>
    you !== null && (reactions[emoji] ?? []).includes(you);
  // Taking yours back is always allowed; adding a new one needs room.
  const allowed = (emoji: string) =>
    yours(emoji) || canAddReaction(reactions, emoji);

  const options = () =>
    Array.from(
      listRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]') ??
        [],
    );
  const focusOption = (option: HTMLButtonElement | undefined) => {
    if (!option) return;
    setActive({
      section: option.dataset.section ?? "",
      index: Number(option.dataset.index ?? 0),
    });
    option.focus();
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const all = options();
    const current = all.indexOf(event.target as HTMLButtonElement);
    if (current < 0) return;
    let next: HTMLButtonElement | undefined;
    switch (event.key) {
      case "ArrowRight":
        next = all[current + 1];
        break;
      case "ArrowLeft":
        next = all[current - 1];
        break;
      case "ArrowDown":
      case "ArrowUp":
        next = verticalNeighbor(all, current, event.key === "ArrowDown");
        // Up from the top row goes back to the search.
        if (!next && event.key === "ArrowUp") {
          event.preventDefault();
          listRef.current
            ?.closest("[data-emoji-picker]")
            ?.querySelector<HTMLInputElement>("input")
            ?.focus();
          return;
        }
        break;
      case "Home":
        next = all[0];
        break;
      case "End":
        next = all.at(-1);
        break;
      default:
        return;
    }
    event.preventDefault();
    focusOption(next);
  };

  return (
    <div data-emoji-picker="" className="flex min-h-0 flex-col gap-1">
      {full ? null : (
        <SearchField
          value={query}
          onChange={(e) => search(e.target.value)}
          onClear={() => search("")}
          placeholder="Search emoji"
          aria-label="Search emoji"
          aria-controls={listId}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              focusOption(options()[0]);
            } else if (e.key === "Enter") {
              // Enter in the search picks the best match.
              e.preventDefault();
              const best = sections[0]?.emoji[0];
              if (query.trim() !== "" && best && allowed(best.emoji))
                onPick(best.emoji);
            }
          }}
        />
      )}
      {full ? (
        <p className="px-2 py-8 text-center text-muted text-sm">
          {FULL_REACTIONS_WORDS}
        </p>
      ) : (
        <>
          <div
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label="Emoji"
            onKeyDown={onListKeyDown}
            onPointerLeave={() => setHovered(null)}
            className={cn(
              "scroll-thin h-72 overflow-y-auto overscroll-y-contain max-md:h-[min(50dvh,24rem)]",
              GLIDE_GROUP,
            )}
          >
            <GlideFill />
            {sections.length === 0 ? (
              <p className="px-2 py-8 text-center text-muted text-sm">
                No emoji match “{query.trim()}”
              </p>
            ) : (
              sections.map((section) => (
                <EmojiSection
                  key={section.id}
                  section={section}
                  // Only the section holding the active option re-renders
                  // as it moves.
                  activeIndex={
                    section.id === activeSection.section
                      ? activeSection.index
                      : -1
                  }
                  reactions={reactions}
                  you={you}
                  onPick={onPick}
                  onHover={setHovered}
                />
              ))
            )}
          </div>
          <p
            aria-hidden="true"
            className="-mx-1 flex h-9 items-center gap-2 border-hairline border-t px-3 pt-1 text-sm"
          >
            {shown ? (
              <>
                <span className="text-xl leading-none">{shown.emoji}</span>
                <span className="truncate text-muted">
                  {emojiNameWords(shown.name)}
                </span>
              </>
            ) : null}
          </p>
        </>
      )}
    </div>
  );
}

const EmojiSection = memo(function EmojiSection({
  section,
  activeIndex,
  reactions,
  you,
  onPick,
  onHover,
}: {
  section: Section;
  activeIndex: number;
  reactions: Reactions;
  you: string | null;
  onPick: (emoji: string) => void;
  onHover: (entry: EmojiEntry) => void;
}) {
  const labelId = useId();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of options in a listbox; a fieldset is for form fields.
    <div role="group" aria-labelledby={labelId}>
      {/* A listbox holds only groups and options, so the group's name is a
          plain line that names it (aria-labelledby), not a heading. */}
      <div id={labelId} aria-hidden="true" className="sticky top-0 z-[1]">
        <SectionHeader
          title={section.label}
          // On the popover's surface; a phone's sheet paints its own `bg`.
          className="mt-0! px-2 max-md:h-9 md:bg-popover"
        />
      </div>
      <div className="grid grid-cols-8 max-md:grid-cols-7 max-md:justify-items-center">
        {section.emoji.map((entry, index) => {
          const mine =
            you !== null && (reactions[entry.emoji] ?? []).includes(you);
          const allowed = mine || canAddReaction(reactions, entry.emoji);
          return (
            <button
              key={entry.emoji}
              type="button"
              role="option"
              aria-selected={mine}
              aria-label={emojiNameWords(entry.name)}
              aria-disabled={allowed ? undefined : true}
              data-glide-item=""
              data-section={section.id}
              data-index={index}
              tabIndex={index === activeIndex ? 0 : -1}
              onClick={() => {
                if (allowed) onPick(entry.emoji);
              }}
              onPointerEnter={() => onHover(entry)}
              className={cn(
                "flex size-8 items-center justify-center text-xl leading-none outline-none max-md:size-11 max-md:text-2xl",
                RADIUS.row,
                // Yours is selected: pointing at it changes nothing.
                mine ? "bg-hover-weak active:bg-hover" : "hover:bg-hover",
                !allowed && "opacity-40",
              )}
            >
              {entry.emoji}
            </button>
          );
        })}
      </div>
    </div>
  );
});

/**
 * The option in the next row down (or up) nearest across: rows break at
 * each group, so this goes by where they are, not by counting columns.
 */
function verticalNeighbor(
  all: readonly HTMLButtonElement[],
  from: number,
  down: boolean,
): HTMLButtonElement | undefined {
  const start = all[from];
  if (!start) return undefined;
  const here = start.getBoundingClientRect();
  const x = here.left + here.width / 2;
  let rowTop: number | null = null;
  let best: HTMLButtonElement | undefined;
  let bestDistance = Number.POSITIVE_INFINITY;
  const step = down ? 1 : -1;
  for (let i = from + step; i >= 0 && i < all.length; i += step) {
    const option = all[i];
    if (!option) break;
    const rect = option.getBoundingClientRect();
    const sameRow = Math.abs(rect.top - here.top) < here.height / 2;
    if (sameRow) continue;
    if (rowTop === null) rowTop = rect.top;
    else if (Math.abs(rect.top - rowTop) >= here.height / 2) break;
    const distance = Math.abs(rect.left + rect.width / 2 - x);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = option;
    }
  }
  return best;
}

/** A phone's picker: the same picker in a sheet. */
export function EmojiPickerSheet({
  open,
  onOpenChange,
  ...picker
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
} & Parameters<typeof EmojiPicker>[0]) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <div className="flex min-h-0 flex-col gap-2 px-4 pt-1 pb-6">
        <SheetTitle className="font-semibold text-base tracking-tight">
          Add a reaction
        </SheetTitle>
        <EmojiPicker {...picker} />
      </div>
    </Sheet>
  );
}
