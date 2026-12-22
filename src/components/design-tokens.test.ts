import { describe, expect, it } from "vitest";
import { COURSE_PALETTE } from "~/core/color";
import { readTokens, type Theme } from "~/lib/brand/css-tokens";
import { hasKeyline, MARK_IDS, type MarkId } from "~/lib/brand/marks";
import { TAB_BAR_HEIGHT } from "~/lib/drawer-heights";
import { READING_ROW_TEXT } from "~/ui/list-row";
import { DUR_MS } from "~/ui/motion";
import { PAGE_TITLE } from "~/ui/page-header";
import { PAGE_PROSE, PAGE_SECTION_TITLE } from "~/ui/page-section";

// The design system as a test (docs/UX-REVIEW.md §2): every UI file uses the
// type scale, the spacing rhythm and the color tokens, so a panel built next
// month looks like the ones built this month. When this fails, use the token
// the message names; don't widen the allowlists to get green.

const SOURCES = import.meta.glob<string>(
  [
    "/src/{features,components,hooks,lib,routes}/**/*.{ts,tsx}",
    "!/src/**/*.test.{ts,tsx}",
  ],
  { query: "?raw", import: "default", eager: true },
);

const STYLESHEETS = import.meta.glob<string>(["/src/**/*.css"], {
  query: "?raw",
  import: "default",
  eager: true,
});

const strip = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

/** A time other than 0, or a curve by keyword or function. `var()`s are out. */
const RAW_TIME = /(?<![\w.-])(?!0*\.?0+m?s\b)[\d.]+m?s\b/;
const RAW_CURVE =
  /\b(?:cubic-bezier|linear|steps)\(|(?<![\w-])(?:ease(?:-in|-out|-in-out)?|linear|step-(?:start|end))(?![\w(-])/;

/**
 * Where motion is named, and the only file that may: the app's tokens, and
 * the landing page's own (src/features/marketing/marketing.css says why).
 */
const MOTION_NAMES: readonly { name: RegExp; file: string }[] = [
  { name: /^--(?:dur|ease)-/, file: "/src/styles.css" },
  { name: /^--mk-/, file: "/src/features/marketing/marketing.css" },
];

/** Each block's own declarations, the nested blocks' apart. */
function cssBlocks(css: string): [name: string, value: string][][] {
  const blocks: [string, string][][] = [[]];
  const open = [blocks[0] ?? []];
  let text = "";
  for (const part of strip(css).split(/([{};])/)) {
    if (part === "{") {
      const block: [string, string][] = [];
      blocks.push(block);
      open.push(block);
    } else if (part === ";" || part === "}") {
      const [, name, value] = /^\s*([\w-]+)\s*:\s*([\s\S]*)$/.exec(text) ?? [];
      if (name && value) open.at(-1)?.push([name, value]);
      if (part === "}") open.pop();
    } else {
      text = part;
      continue;
    }
    text = "";
  }
  return blocks;
}

/**
 * Every declaration in a stylesheet that names a duration or a curve itself:
 * in `transition`, `animation` and their longhands, and in a variable made to
 * hold one, unless the variable is a name its file may define. `0s` is no
 * motion, so a part that takes no time may name a curve; an animation that
 * follows the scroll has no time to take.
 */
function rawMotion(css: string, file = "/src/a.css"): string[] {
  const found: string[] = [];
  for (const block of cssBlocks(css)) {
    const scrolls = block.some(([name]) => name === "animation-timeline");
    for (const [name, value] of block) {
      const named = MOTION_NAMES.find((n) => n.name.test(name));
      const motion = /^(?:transition|animation)(?!-(?:property|name)$)/;
      if (named ? named.file === file : !/^--/.test(name) && !motion.test(name))
        continue;
      const raw = value.split(/,(?![^()]*\))/).some((part) => {
        const rest = part.replace(/var\([^()]*\)/g, "");
        if (RAW_TIME.test(rest)) return true;
        // A part's first time is how long it takes; the second is its delay.
        const [time] = /var\((?!--(?:mk-)?ease)[^()]*\)|[\d.]+m?s\b/.exec(
          part,
        ) ?? [""];
        const still = motion.test(name) && /^[0.]+m?s$/.test(time);
        const byScroll = scrolls && name.startsWith("animation");
        return !still && !byScroll && RAW_CURVE.test(rest);
      });
      if (named || raw)
        found.push(`${name}: ${value.replace(/\s+/g, " ").trim()}`);
    }
  }
  return found;
}

/** The arguments of every `.animate(…)` in a source, as written. */
function animateCalls(source: string): string[] {
  return [...source.matchAll(/\.animate\(/g)].map((call) => {
    const from = call.index + call[0].length;
    let depth = 1;
    let at = from;
    while (depth > 0 && at < source.length) {
      const c = source[at++] ?? "";
      if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) depth--;
    }
    return source.slice(from, at - 1);
  });
}
/** A duration or a curve written in the call: `{ duration: 200 }`, `…, 200)`. */
const rawAnimate = (args: string) =>
  /\b(?:duration|delay):\s*[\d.]|\beasing:\s*["'`]|[\])\w]\s*,\s*[\d.]+\s*,?\s*$/.test(
    args,
  );

interface Rule {
  pattern: RegExp;
  /** Class names and colors live in components; .ts files hold logic. */
  tsxOnly?: boolean;
  allow?: (match: string) => boolean;
  /** `false`: skip comment lines, where a rule's words are prose. */
  comments?: boolean;
}

const SPACING_SCALE = new Set([
  "0",
  "0.5",
  "1",
  "1.5",
  "2",
  "3",
  "4",
  "6",
  "8",
]);
// Inside controls only: a button's or chip's sides, a menu item's check column.
const CONTROL_PADDING = /^(?:px|pl|pr)-2\.5$|^pr-7$/;
const SPACING =
  "p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|gap|gap-x|gap-y|space-x|space-y";
const PALETTE =
  "white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";

const RULES = {
  /** text-[12.5px]: use text-2xs … text-xl. */
  typeScale: { pattern: /\btext-\[\d+(?:\.\d+)?(?:px|rem|em)\]/g },
  /** mt-5, gap-2.5: use 1, 1.5, 2, 3, 4, 6 (0.5 to nudge a line). */
  spacingSteps: {
    pattern: new RegExp(
      `(?<=[\\s"'\`:])-?(?:${SPACING})-\\d+(?:\\.\\d+)?\\b(?![.\\d])`,
      "g",
    ),
    tsxOnly: true,
    allow: (m: string) => {
      const cls = m.replace(/^-/, "");
      const step = cls.split("-").pop() ?? "";
      return SPACING_SCALE.has(step) || CONTROL_PADDING.test(cls);
    },
  },
  /** gap-[3px]: arbitrary pixels skip the rhythm entirely. */
  spacingArbitrary: {
    pattern: new RegExp(`\\b(?:${SPACING})-\\[\\d+(?:\\.\\d+)?px\\]`, "g"),
    tsxOnly: true,
  },
  /**
   * mt-[0.8rem], gap-[2%]: an arbitrary length of its own. A value built
   * from tokens (`var(--safe-bottom)`, `--spacing(3)`, `env(…)`) is fine.
   */
  spacingArbitraryRaw: {
    pattern: new RegExp(`\\b(?:${SPACING})-\\[[^\\]\\s"'\`]+\\]`, "g"),
    tsxOnly: true,
    allow: (m: string) => /var\(|--spacing\(|env\(/.test(m),
  },
  /**
   * bg-[#fff], text-[rgb(0_0_0)], shadow-[0_0_0_1px_#000], bg-[white]: a
   * color written into an arbitrary value skips the tokens, and the hex
   * rule (which wants a quote or space before the #) can't see it.
   * `bg-[color-mix(in_oklab,var(--fg),…)]` mixes tokens and is fine.
   */
  arbitraryColor: {
    pattern: /\b[a-z][\w-]*-\[[^\]\s"'`]+\]/g,
    tsxOnly: true,
    allow: (m: string) =>
      !(
        /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/.test(
          m,
        ) ||
        /^(?:bg|text|border|fill|stroke|ring|outline|decoration)-\[(?:white|black|red|green|blue|yellow|orange|purple|gray|grey|pink)\]$/.test(
          m,
        )
      ),
  },
  /**
   * duration-150, ease-[cubic-bezier(…)], transition-all: motion takes its
   * duration and curve from the tokens (docs/PRODUCT-MODEL.md §5; styles.css),
   * and names what moves. `duration-0` (no motion at all) is fine, and so is
   * a value built from the tokens (`duration-[calc(var(--dur-sheet)*…)]`).
   */
  motionValue: {
    pattern:
      /\b(?:duration|delay)-(?:\d+|\[[^\]\s"'`]*\])|\bease-\[[^\]\s"'`]*\]|\bcubic-bezier\(|\btransition-all\b/g,
    tsxOnly: true,
    allow: (m: string) =>
      m === "duration-0" ||
      m === "delay-0" ||
      (/var\(--(?:dur|ease)-/.test(m) &&
        !/\d(?:ms|s)\b/.test(m.replace(/var\([^)]*\)/g, ""))),
  },
  /** #e21833: use a token (bg-logo, text-muted, …). */
  hexColor: {
    pattern: /(?<=["'`\s(:])#(?:[0-9a-fA-F]{3}){1,2}(?:[0-9a-fA-F]{2})?\b/g,
    tsxOnly: true,
  },
  /** rgb(…), oklch(…): define it in styles.css as a token. */
  colorFunction: {
    pattern: /\b(?:rgba?|hsla?|oklch|oklab)\(/g,
    tsxOnly: true,
  },
  /** bg-red-500, text-white: Tailwind's palette isn't ours; both themes break. */
  paletteClass: {
    pattern: new RegExp(
      `\\b(?:bg|text|border|ring|fill|stroke|outline|decoration|divide|from|via|to)-(?:${PALETTE})(?:-\\d{2,3})?\\b`,
      "g",
    ),
    tsxOnly: true,
  },
  /**
   * max-w-[720px], max-w-4xl as a page's column: pick a width from the kit
   * (ProductPage width="text" | "wide" | "note" | "app" | "full"; PAGE_WIDTH).
   * The widths are the ones docs/cohesion-inventory.md §11 found, and any
   * step of the spacing scale from 400px up (`max-w-120`).
   */
  pageWidth: {
    pattern:
      /(?<![\w-])max-w-(?:\[(?:440|560|720|1040|1120|1600)px\]|[2-7]xl|screen-[a-z0-9]+|[1-9]\d{2,})(?![\w-])/g,
    tsxOnly: true,
  },
  /**
   * <h1>: a page's one title comes from the kit, PageHeader (or EmptyState
   * on a first visit), so every product's title looks and reads the same.
   */
  pageTitle: { pattern: /<h1\b/g, tsxOnly: true },
  /**
   * "font-medium text-muted": bold but light, the look of a heading lighter
   * than what it heads (docs/DESIGN.md §7.8). Use a level: `emph-heading`,
   * `emph-label`, or `emph-secondary` for a line that supports. A control's
   * resting state (a tab, a quiet link) may be, since it darkens as you use
   * it: its string says so with a hover, aria-, data- or transition class.
   */
  lightBold: {
    pattern: /(["'`])[^"'`\n]*\1/g,
    tsxOnly: true,
    allow: (m: string) =>
      !(
        /\bfont-(?:medium|semibold|bold)\b/.test(m) &&
        /\btext-(?:muted|faint)\b/.test(m)
      ) || /\b(?:hover|aria-\S+|data-\S+|group-\S+):|\btransition/.test(m),
  },
  /**
   * rounded-md, max-md:rounded-2xl: a corner written by hand. Features and
   * routes take theirs by role from the kit, `RADIUS.row` and the rest
   * (~/ui/radius), or from a kit component (docs/RULES.md §3).
   */
  radiusByHand: {
    pattern: /(?<=^|[\s"'`:])(?:[\w-]+:)*rounded(?:-[^\s"'`]*)?(?=$|[\s"'`])/g,
    tsxOnly: true,
    comments: false,
  },
  /**
   * rounded-full: only what's round by nature (docs/RULES.md §3): avatars,
   * dots, switches, counters, drawer handles, the phone tab bar's capsule.
   * Outside the kit files that draw those, it's `RADIUS.dot`.
   */
  roundFull: {
    pattern: /(?<=^|[\s"'`:])(?:[\w-]+:)*rounded-full(?=$|[\s"'`])/g,
    comments: false,
  },
  /**
   * bg-product-chat-soft, aria-[current=page]:bg-product-plan-soft: a
   * product's tint as a fill. Selected has two looks only (docs/RULES.md
   * §5, §8): the hover's own fill with medium words, or a segment lifted
   * onto paper. A tint is neither, so it marks nothing selected; it may
   * only paint a surface of its own (TINT_SURFACE_FILES).
   */
  tintFill: {
    pattern: /(?<=^|[\s"'`:])(?:[\w-]+:)*bg-product-[a-z]+-soft(?=$|[\s"'`])/g,
    tsxOnly: true,
    comments: false,
  },
  /**
   * focus-visible:ring-3, has-[input:focus-visible]:border-ring: a focus ring
   * by hand. There's one, `focus-ring` (styles.css): on its own the halo is
   * 1.5:1, which nobody sees (docs/RULES.md §8).
   */
  ringByHand: {
    pattern:
      /(?<=[\s"'`:])(?:(?:focus|focus-visible|focus-within)|(?:has|group-has)-\[[^\]\s]*:focus[^\]\s]*\]):(?:ring|border)(?=[-\s"'`])/g,
    comments: false,
  },
  /** rounded-[7px]: an arbitrary corner is off the ladder. */
  radiusArbitrary: {
    pattern: /(?<=^|[\s"'`:])(?:[\w-]+:)*rounded(?:-[a-z]+)?-\[[^\]]*\]/g,
    comments: false,
  },
} satisfies Record<string, Rule>;

/**
 * The kit files that may write `rounded-full`: the corners by role, the
 * switch's track and thumb, the sheet's handle, a dot's skeleton, and the
 * phone's current-tab capsule (the tab bar's and the drawer strip's, one
 * `SlidingPill`).
 */
const ROUND_FULL_FILES = new Set([
  "/src/components/ui/radius.ts",
  "/src/components/ui/switch.tsx",
  "/src/components/ui/sheet.tsx",
  "/src/components/ui/skeleton.tsx",
  "/src/components/ui/sliding-pill.tsx",
  "/src/components/ui/tab-bar-item.tsx",
  "/src/components/workbench/tool-strip.tsx",
]);

/**
 * The section label (docs/RULES.md §4), medium and muted: the one thing
 * that looks like it.
 */
const SECTION_LABEL_FILE = "/src/components/panel.tsx";

/** Todo's week: its day names are past, today or ahead, in three inks. */
const TODO_WEEK_FILE = "/src/features/todo/calendar.tsx";

/**
 * Where a product's tint paints a surface or a mark, never a selection:
 * the marketing story's Plan card. Never add a
 * selected or current item here.
 */
const TINT_SURFACE_FILES = new Set([
  "/src/features/marketing/story/pieces.tsx",
]);

/** Features and routes: where corners come only from the kit. */
const PAGES_AND_FEATURES = (sources: Record<string, string>) =>
  Object.fromEntries(
    Object.entries(sources).filter(([file]) =>
      /^\/src\/(features|routes)\//.test(file),
    ),
  );

/**
 * A hand-written heading (`<h2>`…`<h6>`, `<legend>`) takes its ink from the
 * emphasis ladder: `emph-title`, `emph-heading` or `emph-label`, never
 * `text-muted` or a raw weight (docs/DESIGN.md §7.8). The kit's own headings
 * (PageHeader, PageSection, SectionHeader, EmptyState) already do. Headings
 * with no class inherit, and the marketing page's `mk-` headings have their
 * own design.
 */
const HEADING =
  /<(h[2-6]|legend)\b[^>]*?className=(?:"([^"]*)"|\{cn\(([\s\S]*?)\)\s*\})/g;

/** "file: <h3 class>" for every heading off the ladder. */
function headingsOffTheLadder(sources: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [file, source] of Object.entries(sources)) {
    if (!file.endsWith(".tsx")) continue;
    for (const m of source.matchAll(HEADING)) {
      const classes = m[2] ?? m[3] ?? "";
      // On the ladder, and never dimmed, not even for some of its rows (a
      // day that isn't today is still a heading).
      if (
        /\b(?:emph-(?:title|heading|label)|sr-only|mk-[\w-]+)\b/.test(
          classes,
        ) &&
        !/\btext-(?:muted|faint)\b|\bfont-(?:normal|light)\b/.test(classes)
      )
        continue;
      found.push(`${file}: <${m[1]} "${classes}">`);
    }
  }
  return found;
}

/**
 * Pages that set their own column today (docs/cohesion-inventory.md §11).
 * Each moves onto ProductPage in its product's Phase 3 PR, which deletes it
 * here. Never add to this list: a new page picks a kit width.
 */
const OWN_PAGE_WIDTH = new Set<string>([]);

/**
 * Where an `<h1>` is written out today: the kit's PageHeader, the marketing
 * page's hero (its own design), and the top bar's unseen one for the
 * scheduler and Plan, which have no page title (it was a variable tag the
 * scan couldn't see). Every page is on the kit now: never add to it.
 */
const OWN_H1 = new Set([
  "/src/components/ui/page-header.tsx",
  "/src/features/marketing/hero.tsx",
  "/src/components/app-bar.tsx",
]);

/**
 * The filled look, painted at rest: a product's hue, the ink, the accent or
 * a status color as a control's background, or the words that go on one.
 */
const FILLED =
  /^(?:bg-(?:primary|fg|accent|error|ok|warn|hue-[a-z]+|product-[a-z]+)|text-primary-fg)$/;

/**
 * Where an opening tag ends: its `>`, past any `{…}`, quoted strings and
 * comments.
 */
function tagEnd(source: string, from: number): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (depth > 0 && source.startsWith("//", i)) {
      // A comment inside an expression: its apostrophes aren't quotes.
      i = source.indexOf("\n", i);
      if (i < 0) break;
    } else if (depth > 0 && source.startsWith("/*", i)) {
      i = source.indexOf("*/", i) + 1;
      if (i < 1) break;
    } else if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return i;
  }
  return source.length;
}

/**
 * "file:line: <button class>" for every raw `<button>` or `<a>` outside the
 * kit that paints itself filled, and every `buttonVariants()` call outside
 * the kit that asks for the filled ("default") look. The kit's `Button`
 * marks its look (`data-variant`), which e2e/screens counts: at most one
 * filled button per view (docs/QUALITY-GATE.md). A hand-made one would
 * dodge that count.
 */
function filledOutsideTheKit(sources: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [file, source] of Object.entries(sources)) {
    if (!file.endsWith(".tsx") || file.startsWith("/src/components/ui/"))
      continue;
    const line = (at: number) => source.slice(0, at).split("\n").length;
    for (const m of source.matchAll(/<(button|a)\b/g)) {
      const start = m.index + m[0].length;
      const attrs = source.slice(start, tagEnd(source, start));
      const className = /\bclassName=/.exec(attrs);
      if (!className) continue;
      // The class strings, not what other props say.
      const strings = [
        ...attrs.slice(className.index).matchAll(/"([^"]*)"|`([^`]*)`/g),
      ].flatMap((s) => (s[1] ?? s[2] ?? "").split(/\s+/));
      const filled = strings.filter((c) => FILLED.test(c));
      if (filled.length > 0)
        found.push(`${file}:${line(m.index)}: <${m[1]} ${filled.join(" ")}>`);
    }
    for (const m of source.matchAll(/\bbuttonVariants\(([^)]*)\)/g)) {
      const args = m[1] ?? "";
      if (!/variant:/.test(args) || /variant:\s*"default"/.test(args))
        found.push(`${file}:${line(m.index)}: buttonVariants(${args.trim()})`);
    }
  }
  return found;
}

/** The source with its comments blank, line for line: prose isn't code. */
const withoutComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, (c) =>
    c.replace(/[^\n]/g, " "),
  );

/** Red words or a red fill, under a hover or any other variant. */
const RED = /[\w:-]*\b(?:text|bg)-error(?:-soft)?\b/g;
/** Red that comes with a pointer or the keyboard: only a control has it. */
const RED_WHEN_PRESSED =
  /\b(?:hover|focus|focus-visible|active|data-highlighted|data-popup-open):(?:text|bg)-error\b/g;

/** A `const`'s name, its value's text, and where it can be read. */
interface Const {
  name: string;
  value: string;
  from: number;
  to: number;
  exported: boolean;
}

/** Where the bracket depth at `from` first drops below zero: its block's end. */
function blockEnd(source: string, from: number): number {
  let depth = 0;
  for (let i = from; i < source.length; i++) {
    const c = source[i] ?? "";
    if ("{([".includes(c)) depth++;
    else if ("})]".includes(c) && --depth < 0) return i;
  }
  return source.length;
}

/** Every `const name = …;`, whole: past the `;`s in a function's body. */
function consts(source: string): Const[] {
  return [
    ...source.matchAll(
      /(^|\n|[;{}]\s*)([ \t]*)(export )?const (\w+)(?::[^=]+)? =(?!=)/g,
    ),
  ].map((m) => {
    const from = m.index + m[0].length;
    const scope = blockEnd(source, from);
    let depth = 0;
    let end = from;
    for (; end < scope; end++) {
      const c = source[end] ?? "";
      if ("{([".includes(c)) depth++;
      else if ("})]".includes(c)) depth--;
      else if (c === ";" && depth === 0) break;
    }
    return {
      name: m[4] ?? "",
      value: source.slice(from, end),
      from,
      to: scope,
      exported: m[3] !== undefined,
    };
  });
}

/** Markup, so a component or an element, not classes: `n < 1` isn't. */
const MARKUP = /<\/?[A-Za-z][\w.]*(?=[\s>/])|<>/;

/**
 * Red that says how things stand, not what a press does: the bar's problem
 * count, red while there's an error, which opens Problems; and the badge on
 * a walk there isn't time for, which opens the route.
 */
const STATUS_REDS = new Set([
  "/src/features/calendar/walk-face.tsx BADGE_TONE",
  "/src/components/workbench/problems-face.ts PROBLEMS_TONE_CLASS",
]);

/** A class constant in red, or a function that answers with one. */
const isRedClass = (c: Const, file: string) =>
  !MARKUP.test(c.value) &&
  !!c.value.match(RED) &&
  !STATUS_REDS.has(`${file} ${c.name}`);

/** The file an import in `file` reads, as this scan names it, without its extension. */
function importPath(file: string, from: string): string | null {
  if (from.startsWith("~/ui/"))
    return from.replace("~/ui/", "/src/components/ui/");
  if (from.startsWith("~/")) return from.replace("~/", "/src/");
  if (!from.startsWith(".")) return null;
  return new URL(from, `file://${file}`).pathname;
}

/**
 * `name` read in `text` as a value: not an attribute's name (`title=`), a
 * property (`props.title`), or a word in a string.
 */
const reads = (text: string, name: string) =>
  new RegExp(`(?<![\\w.$-])${name}\\b(?!:|\\s*=(?!=))`).test(
    text.replace(/"[^"\n]*"/g, '""'),
  );

/**
 * "file:line: what" for every control outside the kit that writes its own
 * red: on a `Button`, a plain `button` or a menu item, beside
 * `buttonVariants`, through a class constant any of them wears (this file's,
 * where it can be read, or one it imports), or as a hover on anything. Red
 * is a delete's (docs/RULES.md §7), and the kit has both looks:
 * `destructive` and, for words alone, `ghost-destructive`.
 */
function redButtonsByClass(sources: Record<string, string>): string[] {
  const files = Object.entries(sources)
    .filter(
      ([file]) =>
        /\.tsx?$/.test(file) && !file.startsWith("/src/components/ui/"),
    )
    .map(([file, raw]) => {
      const source = withoutComments(raw);
      return {
        file,
        source,
        reds: consts(source).filter((c) => isRedClass(c, file)),
      };
    });
  // By path, what each file gives away in red.
  const given = new Map(
    files.map(({ file, reds }) => [
      file.replace(/\.tsx?$/, ""),
      reds.filter((c) => c.exported).map((c) => c.name),
    ]),
  );
  const found: string[] = [];
  for (const { file, source, reds } of files) {
    const at = (index: number, what: string) =>
      found.push(
        `${file}:${source.slice(0, index).split("\n").length}: ${what}`,
      );
    const worn = reds.map((c) => ({ name: c.name, from: c.from, to: c.to }));
    for (const m of source.matchAll(
      /\bimport (?:type )?\{([^}]*)\} from "([^"]+)"/g,
    )) {
      const red = given.get(importPath(file, m[2] ?? "") ?? "") ?? [];
      for (const part of (m[1] ?? "").split(",")) {
        const [name = "", as = name] = part.trim().split(/ as /);
        if (red.includes(name))
          worn.push({ name: as, from: 0, to: source.length });
      }
    }
    const redIn = (start: number, end: number) => {
      const text = source.slice(start, end);
      return [
        ...(text.match(RED) ?? []),
        ...worn
          .filter((c) => c.from <= start && end <= c.to && reads(text, c.name))
          .map((c) => c.name),
      ];
    };
    const tags: { start: number; end: number }[] = [];
    for (const m of source.matchAll(
      /<(Button|button|(?:Action|Dropdown|Context)Menu\w*Item)\b/g,
    )) {
      const start = m.index + m[0].length;
      const end = tagEnd(source, start);
      tags.push({ start, end });
      const red = redIn(start, end);
      if (red.length > 0) at(m.index, `<${m[1]} ${red.join(" ")}>`);
    }
    // A link dressed as a button: what's in the same className.
    for (const m of source.matchAll(/className=\{/g)) {
      const start = m.index + "className=".length;
      const end = braceEnd(source, start);
      if (!/\bbuttonVariants\(/.test(source.slice(start, end))) continue;
      const red = redIn(start, end);
      if (red.length > 0) at(m.index, `buttonVariants ${red.join(" ")}`);
    }
    // On a button it's been said.
    for (const m of source.matchAll(RED_WHEN_PRESSED))
      if (!tags.some((t) => t.start < m.index && m.index < t.end))
        at(m.index, m[0]);
  }
  return found;
}

/** Where the `{` at `from` closes. */
function braceEnd(source: string, from: number): number {
  let depth = 0;
  for (let i = from; i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}" && --depth === 0) return i + 1;
  }
  return source.length;
}

/**
 * "file:line: words" for every menu item whose look and act disagree: one in
 * red (the kit's destructive item) that doesn't say Delete, or one that says
 * Delete and isn't. Remove, Leave, Hide, Clear and Sign out are undone by
 * doing the other thing, so they stay in ink.
 */
function menuItemsMiscolored(sources: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [file, raw] of Object.entries(sources)) {
    if (!file.endsWith(".tsx") || file.startsWith("/src/components/ui/"))
      continue;
    const source = withoutComments(raw);
    for (const m of source.matchAll(
      /<((?:Action|Dropdown)Menu(?:Link)?Item)\b/g,
    )) {
      const start = m.index + m[0].length;
      const end = tagEnd(source, start);
      const close = source.indexOf(`</${m[1]}>`, end);
      if (close < 0) continue;
      const words = source
        .slice(end + 1, close)
        .replace(/\s+/g, " ")
        .trim();
      // `variant="destructive"`, or DropdownMenuItem's `destructive`.
      const red = /\bdestructive\b(?!=\{false\})/.test(
        source.slice(start, end),
      );
      if (red !== /^Delete\b/.test(words))
        found.push(
          `${file}:${source.slice(0, start).split("\n").length}: ${words}`,
        );
    }
  }
  return found;
}

/**
 * Google's "G", by its first path and its color tokens, and the old file
 * it lived in: a third party's mark is drawn by its component, never copied.
 */
const GOOGLE_MARK = /M24 9\.5c3\.54|--google-g-|google-g\.svg/g;
/** The one file that draws it. */
const GOOGLE_BUTTON = "/src/components/ui/google-button.tsx";

/** Who may draw `GoogleButton`: the sign-in helpers and the empty state's action. */
const GOOGLE_BUTTON_IMPORTERS = new Set([
  "/src/components/ui/empty-state.tsx",
  "/src/features/auth/sign-in-panel.tsx",
]);
/** Sign-in as an `EmptyState`'s action: the signed-out template's alone. */
const SIGN_IN_ACTION = new Set([
  "/src/features/auth/sign-in-panel.tsx",
  "/src/features/auth/signed-out-page.tsx",
]);
/**
 * Google's button inside a page that isn't a signed-out page: /signin's
 * own panel and the one sign-in callout of a page that works signed out.
 */
const SIGN_IN_CALLOUTS = new Set([
  "/src/features/auth/sign-in-panel.tsx",
  "/src/features/auth/signin-page.tsx",
  "/src/features/auth/settings-account.tsx",
  "/src/features/settings/section-page.tsx",
  "/src/features/home/callouts.tsx",
  "/src/features/sync/save-dot.tsx",
  "/src/features/course-details/seat-bell.tsx",
  "/src/features/reviews/review-box.tsx",
  "/src/features/reviews/sign-in-prompt.tsx",
]);

/** Every source under src/, and the public folder's pictures. */
const EVERYTHING = {
  ...import.meta.glob<string>(
    ["/src/**/*.{ts,tsx}", "!/src/**/*.test.{ts,tsx}"],
    { query: "?raw", import: "default", eager: true },
  ),
  ...import.meta.glob<string>("/public/**/*.svg", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
};

/** "file:line: match" for every offending match in `sources`. */
function scan(sources: Record<string, string>, rule: Rule): string[] {
  const found: string[] = [];
  for (const [file, source] of Object.entries(sources)) {
    if (rule.tsxOnly && !file.endsWith(".tsx")) continue;
    source.split("\n").forEach((line, i) => {
      if (rule.comments === false && /^\s*(?:\/\/|\/\*|\*|\{\/\*)/.test(line))
        return;
      for (const m of line.matchAll(rule.pattern)) {
        const match = m[0].trim();
        if (!rule.allow?.(match)) found.push(`${file}:${i + 1}: ${match}`);
      }
    });
  }
  return found;
}

/**
 * `lightBold` written in pieces: the words of each `cn(…)` call put
 * together, its own strings with each one a condition picks in turn. The
 * week's day names said "font-medium text-xs" in one string and
 * "text-muted" in the next, which is the section label's look.
 */
function lightBoldInPieces(sources: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [file, source] of Object.entries(sources)) {
    if (!file.endsWith(".tsx")) continue;
    for (const m of source.matchAll(/\bcn\(/g)) {
      const end = callEnd(source, m.index + 2);
      const args = source.slice(m.index + 3, end);
      const always: string[] = [];
      const picked: string[] = [];
      for (const part of topLevelArgs(args)) {
        const own = /^\s*(["'`])([^"'`]*)\1\s*$/.exec(part)?.[2];
        if (own !== undefined) always.push(own);
        else
          for (const s of part.matchAll(/(["'`])([^"'`\n]*)\1/g))
            picked.push(s[2] ?? "");
      }
      for (const one of ["", ...picked]) {
        const words = `"${[...always, one].join(" ").trim()}"`;
        if (/\btext-xs\b/.test(words) && !RULES.lightBold.allow(words)) {
          const line = source.slice(0, m.index).split("\n").length;
          found.push(`${file}:${line}: ${words}`);
          break;
        }
      }
    }
  }
  return found;
}

/** Where the call whose `(` is at `from` closes. */
function callEnd(source: string, from: number): number {
  let depth = 0;
  for (let i = from; i < source.length; i++) {
    if (source[i] === "(") depth++;
    else if (source[i] === ")" && --depth === 0) return i;
  }
  return source.length;
}

/** A call's arguments, split at the commas outside any bracket or string. */
function topLevelArgs(args: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < args.length; i++) {
    const c = args[i] ?? "";
    if (quote) {
      if (c === quote) quote = null;
    } else if (args.startsWith("//", i)) {
      // A comment's apostrophes aren't quotes.
      const to = args.indexOf("\n", i);
      if (to < 0) break;
      args = args.slice(0, i) + " ".repeat(to - i) + args.slice(to);
    } else if (/["'`]/.test(c)) quote = c;
    else if (/[([{]/.test(c)) depth++;
    else if (/[)\]}]/.test(c)) depth--;
    else if (c === "," && depth === 0) {
      out.push(args.slice(start, i));
      start = i + 1;
    }
  }
  return [...out, args.slice(start)];
}

describe("the rules", () => {
  // The rules themselves, on made-up lines: a rule that matches nothing
  // would pass forever.
  const bad = (line: string, rule: Rule) =>
    scan({ "x.tsx": line }, rule).length;

  it("catch what they're for and leave the tokens alone", () => {
    expect(bad(`className="text-[12.5px]"`, RULES.typeScale)).toBe(1);
    expect(bad(`className="text-xs text-muted"`, RULES.typeScale)).toBe(0);

    expect(bad(`className="mt-5 gap-2.5 px-7"`, RULES.spacingSteps)).toBe(3);
    expect(
      bad(
        `className="mt-0.5 gap-1.5 px-4 -ml-1 px-2.5 pr-7"`,
        RULES.spacingSteps,
      ),
    ).toBe(0);
    expect(bad(`className="gap-[3px]"`, RULES.spacingArbitrary)).toBe(1);

    expect(bad(`style={{ color: "#e21833" }}`, RULES.hexColor)).toBe(1);
    expect(bad(`href="#main" id={\`#\${id}\`}`, RULES.hexColor)).toBe(0);
    expect(
      bad(`style={{ background: "rgb(0 0 0)" }}`, RULES.colorFunction),
    ).toBe(1);
    expect(bad(`className="bg-red-500 text-white"`, RULES.paletteClass)).toBe(
      2,
    );
    expect(bad(`className="bg-error-soft text-fg"`, RULES.paletteClass)).toBe(
      0,
    );

    expect(
      bad(
        `className="mx-auto max-w-[720px] max-w-4xl max-w-screen-lg"`,
        RULES.pageWidth,
      ),
    ).toBe(3);

    expect(bad(`<h1 className="text-lg">Todo</h1>`, RULES.pageTitle)).toBe(1);
    expect(bad(`<h2>Todo</h2> <h1x /> headingLevel={1}`, RULES.pageTitle)).toBe(
      0,
    );
    expect(
      bad(`className="max-w-[460px] max-w-xs max-w-[7200px]"`, RULES.pageWidth),
    ).toBe(0);

    expect(
      bad(
        `<h3 className="font-semibold text-muted text-xs"> <p className="text-faint font-medium">`,
        RULES.lightBold,
      ),
    ).toBe(2);
    expect(
      bad(
        `"font-medium text-muted hover:text-fg" "font-medium aria-[current=page]:text-fg text-muted" "emph-heading text-muted-x" "font-semibold text-fg" "text-muted text-xs"`,
        RULES.lightBold,
      ),
    ).toBe(0);
  });

  it("catch the section label's look in pieces", () => {
    const pieces = (source: string) =>
      lightBoldInPieces({ "x.tsx": source }).length;
    // The week's day names, as they were.
    expect(
      pieces(
        `className={cn(
           "flex px-2 font-medium text-xs",
           day === today ? "text-fg" : "text-muted",
         )}`,
      ),
    ).toBe(1);
    expect(pieces(`cn("text-muted text-xs", on && "font-medium")`)).toBe(1);
    // A control, which darkens as you use it; another size; either alone.
    expect(
      pieces(`cn("font-medium text-xs hover:text-fg", !on && "text-muted")`),
    ).toBe(0);
    expect(pieces(`cn("font-medium text-sm", !on && "text-muted")`)).toBe(0);
    expect(
      pieces(`cn("text-xs", on ? "font-medium text-fg" : "text-muted")`),
    ).toBe(0);
  });

  it("catch arbitrary spacing and colors, and leave token-built values alone", () => {
    expect(
      bad(
        `className="mt-[0.8rem] gap-[2%] -ml-[3px]"`,
        RULES.spacingArbitraryRaw,
      ),
    ).toBe(3);
    expect(
      bad(
        `className="pb-[max(var(--safe-bottom),var(--tab-bar-space))] pt-[calc(--spacing(3)+env(safe-area-inset-top))]"`,
        RULES.spacingArbitraryRaw,
      ),
    ).toBe(0);
    expect(
      bad(
        `className="bg-[#fff] text-[rgb(0_0_0)] shadow-[0_0_0_1px_#0003] bg-[white]"`,
        RULES.arbitraryColor,
      ),
    ).toBe(4);
    expect(
      bad(
        `className="hover:bg-[color-mix(in_oklab,var(--primary),var(--fg)_10%)] w-[54px] bg-[var(--x)]"`,
        RULES.arbitraryColor,
      ),
    ).toBe(0);
  });

  it("catch a focus ring by hand, and pass a hairline that gives way to one", () => {
    expect(
      bad(
        `"focus-visible:ring-3 focus-visible:border-ring has-[input:focus-visible]:ring-ring/30"`,
        RULES.ringByHand,
      ),
    ).toBe(3);
    expect(
      bad(
        `"focus-ring aria-checked:not-focus-visible:ring-1 focus-visible:-outline-offset-2"`,
        RULES.ringByHand,
      ),
    ).toBe(0);
  });

  it("catch a product's tint used as a fill", () => {
    expect(
      bad(
        `"aria-[current=page]:bg-product-schedule-soft", "bg-product-chat-soft data-highlighted:bg-product-chat-soft"`,
        RULES.tintFill,
      ),
    ).toBe(3);
    expect(
      bad(
        `className="bg-hover-weak text-product-plan-text bg-product-plan-line"`,
        RULES.tintFill,
      ),
    ).toBe(0);
  });

  it("catch corners written by hand, round ones and arbitrary ones", () => {
    expect(
      bad(
        `className="rounded-md max-md:rounded-2xl rounded before:rounded-t-sm"`,
        RULES.radiusByHand,
      ),
    ).toBe(4);
    expect(
      bad(
        `className={cn("px-2", RADIUS.row)} roundedCorners={2}`,
        RULES.radiusByHand,
      ),
    ).toBe(0);
    expect(bad(`  // its corners are rounded-xl`, RULES.radiusByHand)).toBe(0);
    expect(
      bad(`"size-2 rounded-full" "after:rounded-full"`, RULES.roundFull),
    ).toBe(2);
    expect(bad(`"rounded-2xl" RADIUS.dot`, RULES.roundFull)).toBe(0);
    expect(
      bad(`"rounded-[7px] rounded-t-[3px] rounded-2xl"`, RULES.radiusArbitrary),
    ).toBe(2);
  });

  it("catch raw motion values and leave the tokens alone", () => {
    for (const line of [
      'className="transition-opacity duration-150"',
      'className="ease-[cubic-bezier(.2,.8,.2,1)]"',
      'className="transition-all"',
      'className="duration-[280ms]"',
      'className="duration-[calc(var(--x)*400ms)]"',
      'className="delay-75"',
    ]) {
      expect(bad(line, RULES.motionValue), line).toBe(1);
    }
    for (const line of [
      'className="duration-(--dur-base) ease-out"',
      'className="group-pressed:duration-0"',
      'className="duration-[calc(var(--drawer-swipe-strength,1)*var(--dur-indent))]"',
      'className="transition-[opacity,scale]"',
    ]) {
      expect(bad(line, RULES.motionValue), line).toBe(0);
    }
  });

  it("find filled buttons made outside the kit", () => {
    const filled = (source: string) =>
      filledOutsideTheKit({ "/src/features/x.tsx": source }).length;
    expect(
      filled(
        `<button type="button" className="rounded-2xl bg-primary px-3 text-primary-fg">Go</button>`,
      ),
    ).toBe(1);
    expect(
      filled(
        `<a href="/x" className={cn("px-3", on && "bg-accent")}>Go</a> buttonVariants({ size: "sm" })`,
      ),
    ).toBe(2);
    expect(
      filled(
        `<button className="bg-accent-soft hover:bg-primary checked:bg-primary" /> <Button>Go</Button> buttonVariants({ variant: "outline" }) <span className="bg-error" />`,
      ),
    ).toBe(0);
    expect(
      filledOutsideTheKit({
        "/src/components/ui/button.tsx": `<button className="bg-primary" />`,
      }),
    ).toEqual([]);
  });

  it("find a button that writes its own red", () => {
    const red = (source: string) =>
      redButtonsByClass({ "/src/features/x.tsx": source });
    expect(
      red(
        `<Button\n  variant="ghost"\n  className="-ml-3 text-error hover:text-error"\n>\n  Remove\n</Button>`,
      ),
    ).toEqual(["/src/features/x.tsx:1: <Button text-error hover:text-error>"]);
    expect(
      red(`<Button className={cn(armed && "text-error")} />`),
    ).toHaveLength(1);
    expect(
      red(
        `<Button variant="ghost-destructive">Delete</Button> <p className="text-error">No</p>`,
      ),
    ).toEqual([]);
    // A plain button, as the week's tool strip had.
    expect(
      red(`<button type="button" className="text-muted hover:text-error" />`),
    ).toHaveLength(1);
    // A class constant, on a button or with a hover of its own.
    expect(
      red(
        `const QUIET = "text-error";\nconst a = <Button className={QUIET} />;`,
      ),
    ).toHaveLength(1);
    expect(red(`const QUIET = "hover:text-error";`)).toHaveLength(1);
    expect(
      red(
        `<a className={cn(buttonVariants({ variant: "ghost" }), "text-error")} />`,
      ),
    ).toHaveLength(1);
    expect(
      red(
        `const WRONG = "text-error";\nconst a = <p className={WRONG}><Button /></p>;`,
      ),
    ).toEqual([]);
    // One worked out with a comparison, or by a function.
    expect(
      red(
        `const tone = cn("p-1", n < 1 && "text-error");\nconst a = <button className={tone} />;`,
      ),
    ).toHaveLength(1);
    expect(
      red(
        `const tone = (n: number) => (n < 1 ? "text-error" : "text-fg");\nconst a = <Button className={tone(n)} />;`,
      ),
    ).toHaveLength(1);
    // A menu's item, which has `variant="destructive"`.
    expect(
      red(`<ActionMenuItem className="text-error">Leave</ActionMenuItem>`),
    ).toHaveLength(1);
    // One from another file, under another name or its own.
    const across = (used: string) =>
      redButtonsByClass({
        "/src/features/a/looks.ts": `export const QUIET_RED = "text-error";\nexport const CALM = "text-fg";`,
        "/src/features/a/x.tsx": used,
      });
    expect(
      across(
        `import { CALM, QUIET_RED as LOOK } from "./looks";\nconst a = <Button className={LOOK} />;`,
      ),
    ).toEqual(["/src/features/a/x.tsx:2: <Button LOOK>"]);
    expect(
      across(
        `import { QUIET_RED } from "~/features/a/looks";\nconst a = <button className={cn(QUIET_RED)} />;`,
      ),
    ).toHaveLength(1);
    expect(
      across(
        `import { CALM } from "./looks";\nconst a = <Button className={CALM} />;`,
      ),
    ).toEqual([]);
    // One named like a prop is only the buttons' that read it.
    expect(
      red(
        `function Wrong() {\n  const className = "text-error";\n  return <p className={className}><Button className="p-1" title="className" /></p>;\n}\nfunction Fine({ className }) {\n  return <Button className={className} />;\n}`,
      ),
    ).toEqual([]);
    expect(
      red(
        `function Wrong() {\n  const className = "text-error";\n  return <Button className={className} />;\n}`,
      ),
    ).toHaveLength(1);
  });

  it("find a menu item red for anything but a delete", () => {
    const off = (source: string) =>
      menuItemsMiscolored({ "/src/features/x.tsx": source }).length;
    expect(
      off(
        `<ActionMenuItem variant="destructive" onSelect={() => go()}>\n  Remove\n</ActionMenuItem>`,
      ),
    ).toBe(1);
    expect(
      off(
        `<DropdownMenuItem destructive onClick={go}>Leave</DropdownMenuItem> <DropdownMenuItem onClick={go}>Delete</DropdownMenuItem>`,
      ),
    ).toBe(2);
    expect(off(`<ActionMenuItem onSelect={go}>Delete</ActionMenuItem>`)).toBe(
      1,
    );
    expect(
      off(
        `<ActionMenuItem variant="destructive">Delete {name}</ActionMenuItem> <ActionMenuItem>Leave</ActionMenuItem>`,
      ),
    ).toBe(0);
  });

  it("find headings off the emphasis ladder", () => {
    const off = (source: string) =>
      headingsOffTheLadder({ "x.tsx": source }).length;
    expect(off(`<h2 className="font-medium text-muted text-xs">A</h2>`)).toBe(
      1,
    );
    expect(off(`<h3\n  id={id}\n  className="font-semibold">A</h3>`)).toBe(1);
    expect(off(`<legend className={cn("text-muted", x)}>A</legend>`)).toBe(1);
    expect(
      off(`<h2 className={cn("emph-heading", !today && "text-muted")}>A</h2>`),
    ).toBe(1);
    expect(
      off(
        `<h2 className="emph-heading text-sm">A</h2> <h3 className="sr-only">B</h3> <h2 className="mk-display mk-h2">C</h2> <h4>D</h4> <legend className="emph-label">E</legend>`,
      ),
    ).toBe(0);
  });
});

describe("the UI", () => {
  it("is all being scanned", () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(50);
  });

  it("sizes text only with the type scale (text-2xs … text-lg)", () => {
    expect(scan(SOURCES, RULES.typeScale)).toEqual([]);
  });

  it("draws no focus ring but the one", () => {
    expect(scan(SOURCES, RULES.ringByHand)).toEqual([]);
  });

  it("spaces things on the 4px rhythm", () => {
    expect(scan(SOURCES, RULES.spacingSteps)).toEqual([]);
    expect(scan(SOURCES, RULES.spacingArbitrary)).toEqual([]);
  });

  it("moves only on the motion tokens, never a raw duration or curve", () => {
    expect(scan(SOURCES, RULES.motionValue)).toEqual([]);
    // The stylesheets too, whichever feature keeps one. Vitest hands back a
    // stylesheet its config doesn't include as an empty one.
    expect(STYLESHEETS).toHaveProperty([
      "/src/features/marketing/marketing.css",
    ]);
    for (const [file, css] of Object.entries(STYLESHEETS))
      expect(css.length, file).toBeGreaterThan(0);
    const raw = Object.entries(STYLESHEETS).flatMap(([file, css]) =>
      rawMotion(css, file).map((line) => `${file} ${line}`),
    );
    expect(raw).toEqual([]);
    // The landing page names its own once, at the top, and only there.
    const marketing =
      STYLESHEETS["/src/features/marketing/marketing.css"] ?? "";
    const naming = cssBlocks(marketing).filter((block) =>
      block.some(([name]) => /^--mk-(?:dur|ease)\b/.test(name)),
    );
    expect(naming).toEqual([cssBlocks(marketing)[1]]);
  });

  it("finds a raw duration or curve wherever a stylesheet hides one", () => {
    for (const css of [
      "a { transition: transform 300ms var(--ease-out), visibility 0s; }",
      "a { transition: opacity var(--dur-quick) ease; }",
      "a { animation: pop var(--dur-quick) cubic-bezier(0, 0, 1, 1); }",
      "a { transition-delay: .2s }",
      "a { --spring: cubic-bezier(0.2, 0.8, 0.2, 1); }",
      "a { --spring: linear(0, 0.5 20%, 1); }",
      "a { --curve: ease-in; }",
      "a { --wait: 200ms; }",
      // The tokens' names are theirs to define, and the landing page's its own.
      "a { --dur-quick: 80ms; }",
      "a { --ease-out: var(--ease-spring); }",
      "a { --mk-dur-fade: var(--dur-slow); }",
      // `0s` is this one's delay, not how long it takes.
      "a { transition: opacity var(--dur-quick) ease 0s; }",
      "a { animation: pop linear both; }",
      "a { animation: pop var(--dur-quick) ease; }",
      "a { &:hover { color: red } transition: opacity 200ms; }",
      "a { &:hover { transition: opacity 200ms } }",
      "a { transition: opacity 200ms }",
    ])
      expect(rawMotion(css), css).toHaveLength(1);
    for (const css of [
      "a { transition: opacity var(--dur-quick) var(--ease-out), visibility 0s; }",
      "a { transition-duration: 0s; transition-property: scale; }",
      "a { transition: visibility 0s linear var(--dur-base); }",
      "a { animation: fade linear both; animation-timeline: scroll(self); }",
      "/* transition: all 2s */ a { color: red }",
    ])
      expect(rawMotion(css), css).toEqual([]);
    const tokens = ":root { --dur-quick: 120ms; --ease-out: linear(0, 1); }";
    expect(rawMotion(tokens, "/src/styles.css")).toEqual([]);
    expect(rawMotion(tokens)).toHaveLength(2);
    expect(rawAnimate("frames, 200")).toBe(true);
    expect(rawAnimate("[{ scale: 0 }], { duration: 200 }")).toBe(true);
    expect(rawAnimate("frames, { duration: ms, easing: 'ease' }")).toBe(true);
    expect(rawAnimate("frames, { duration: ms, easing }")).toBe(false);
  });

  it("gives an unnamed duration and curve the tokens, not Tailwind's", () => {
    // `transition-colors` alone ran 150ms on Tailwind's own curve.
    const css = Object.values(STYLESHEETS).join("\n");
    expect(css).toContain("--default-transition-duration: var(--dur-quick);");
    expect(css).toContain(
      "--default-transition-timing-function: var(--ease-out);",
    );
  });

  it("animates from a script on the tokens too", () => {
    const raw = Object.entries(SOURCES).flatMap(([file, source]) =>
      animateCalls(source)
        .filter(rawAnimate)
        .map(() => file),
    );
    // Reduce Motion's stand-in for confetti: a slow flash of color, seen
    // rather than waited for, with no moment of its own in the table.
    expect(raw).toEqual(["/src/components/ui/confetti.ts"]);
  });

  it("knows the tokens a script plays by their values in the stylesheet", () => {
    for (const [token, ms] of Object.entries(DUR_MS))
      expect(STYLESHEETS["/src/styles.css"]).toContain(`${token}: ${ms}ms;`);
  });

  it("colors only with tokens (bg-panel, text-muted, …), never raw values", () => {
    expect(scan(SOURCES, RULES.hexColor)).toEqual([]);
    expect(scan(SOURCES, RULES.colorFunction)).toEqual([]);
    expect(scan(SOURCES, RULES.paletteClass)).toEqual([]);
  });

  // docs/COHESION.md §1.4: a new page picks a layout; it doesn't invent a
  // width. The kit (src/components/ui) is where the widths live.
  it("sets a page's width only through the kit (ProductPage)", () => {
    const pages = Object.fromEntries(
      Object.entries(SOURCES).filter(
        ([file]) =>
          /^\/src\/(features|routes)\//.test(file) && !OWN_PAGE_WIDTH.has(file),
      ),
    );
    expect(scan(pages, RULES.pageWidth)).toEqual([]);
  });

  it("titles every page with the kit's heading", () => {
    const pages = Object.fromEntries(
      Object.entries(SOURCES).filter(([file]) => !OWN_H1.has(file)),
    );
    expect(scan(pages, RULES.pageTitle)).toEqual([]);
  });

  // docs/DESIGN.md §7.8: more important is darker and bolder, and a heading
  // is never lighter than what it heads, in every product.
  it("puts every heading on the emphasis ladder", () => {
    expect(headingsOffTheLadder(SOURCES)).toEqual([]);
  });

  // docs/RULES.md §3: corners by role, from the kit.
  it("takes every corner in features and routes from the kit (RADIUS)", () => {
    expect(scan(PAGES_AND_FEATURES(SOURCES), RULES.radiusByHand)).toEqual([]);
  });

  // Round is for a few things, each named.
  it("writes rounded-full only in the kit files that draw round things", () => {
    const elsewhere = Object.fromEntries(
      Object.entries(SOURCES).filter(([file]) => !ROUND_FULL_FILES.has(file)),
    );
    expect(scan(elsewhere, RULES.roundFull)).toEqual([]);
    for (const file of ROUND_FULL_FILES)
      expect(SOURCES[file], `${file} is gone: delete it`).toBeDefined();
  });

  // The ladder, not a corner of its own.
  it("writes no arbitrary corner outside the kit", () => {
    const outside = Object.fromEntries(
      Object.entries(SOURCES).filter(
        ([file]) => !file.startsWith("/src/components/ui/"),
      ),
    );
    expect(scan(outside, RULES.radiusArbitrary)).toEqual([]);
  });

  it("spaces with tokens only, never a length of its own in brackets", () => {
    expect(scan(SOURCES, RULES.spacingArbitraryRaw)).toEqual([]);
  });

  it("writes no color into an arbitrary value", () => {
    expect(scan(SOURCES, RULES.arbitraryColor)).toEqual([]);
  });

  // docs/QUALITY-GATE.md: the filled look comes only from the kit's Button,
  // which marks it, so the screens gate can count one per view.
  it("fills a button only through the kit's Button", () => {
    expect(filledOutsideTheKit(SOURCES)).toEqual([]);
  });

  // docs/RULES.md §7: red is for deleting, and the kit draws it.
  it("keeps red buttons and menu items for deletes", () => {
    expect(redButtonsByClass(SOURCES)).toEqual([]);
    expect(menuItemsMiscolored(SOURCES)).toEqual([]);
  });

  // A third party's mark is drawn by its component and nowhere else
  // (Google's branding guidelines: never recolored, never on a tint).
  it("draws Google's G only in GoogleButton", () => {
    const elsewhere = Object.entries(EVERYTHING).flatMap(([file, source]) =>
      file === GOOGLE_BUTTON
        ? []
        : [...source.matchAll(GOOGLE_MARK)].map((m) => `${file}: ${m[0]}`),
    );
    expect(elsewhere).toEqual([]);
    expect(EVERYTHING[GOOGLE_BUTTON]).toMatch(GOOGLE_MARK);
  });

  it("gives GoogleButton no variant or className to restyle it with", () => {
    const source = EVERYTHING[GOOGLE_BUTTON] ?? "";
    const props = /export type GoogleButtonProps = \{([\s\S]*?)\n\};/.exec(
      source,
    )?.[1];
    expect(props).toBeDefined();
    expect(props).not.toMatch(/\b(?:className|variant|size|style)\??:/);
  });

  // A signed-out page is one template, `SignedOutPage`
  // (docs/PRODUCT-MODEL.md §4.4 rule 12): Google's button reaches a page of
  // its own only through it or /signin. Everywhere else it's one sign-in
  // callout inside a page that works signed out (Home's, Settings', a seat
  // watch's), listed here.
  it("draws Google's button on a signed-out page only through SignedOutPage or /signin", () => {
    const offenders = Object.entries(SOURCES).flatMap(([file, source]) => {
      const found: string[] = [];
      if (
        /from "[^"]*google-button"/.test(source) &&
        !GOOGLE_BUTTON_IMPORTERS.has(file)
      )
        found.push(`${file}: imports GoogleButton`);
      if (/\buseSignInAction\(/.test(source) && !SIGN_IN_ACTION.has(file))
        found.push(`${file}: useSignInAction (use SignedOutPage)`);
      if (
        /<(?:GoogleSignIn|SignInPanel)\b/.test(source) &&
        !SIGN_IN_CALLOUTS.has(file)
      )
        found.push(`${file}: a sign-in callout that isn't listed`);
      return found;
    });
    expect(offenders).toEqual([]);
    for (const file of SIGN_IN_CALLOUTS)
      expect(SOURCES[file], `${file} is gone: delete it`).toBeDefined();
  });

  it("marks nothing selected with a product's tint (two selected looks only)", () => {
    const sources = Object.fromEntries(
      Object.entries(SOURCES).filter(([file]) => !TINT_SURFACE_FILES.has(file)),
    );
    expect(scan(sources, RULES.tintFill)).toEqual([]);
    for (const file of TINT_SURFACE_FILES) {
      expect(SOURCES[file], `${file} is gone: delete it`).toBeDefined();
      expect(
        scan({ [file]: SOURCES[file] ?? "" }, RULES.tintFill),
        `${file} has no tint: delete it from TINT_SURFACE_FILES`,
      ).not.toEqual([]);
    }
  });

  it("keeps medium, muted words for the one section label", () => {
    const { [SECTION_LABEL_FILE]: label = "", ...rest } = SOURCES;
    expect(scan(rest, RULES.lightBold)).toEqual([]);
    expect(scan({ [SECTION_LABEL_FILE]: label }, RULES.lightBold)).toHaveLength(
      1,
    );
    // Todo's week is the one exception: its day names say past, today and
    // ahead by weight of ink, which a section label doesn't.
    const { [TODO_WEEK_FILE]: week = "", ...others } = rest;
    expect(lightBoldInPieces(others)).toEqual([]);
    expect(
      lightBoldInPieces({ [TODO_WEEK_FILE]: week }),
      `${TODO_WEEK_FILE} no longer needs its exception: delete it`,
    ).toHaveLength(1);
  });

  it("keeps the list of pages with their own h1 honest", () => {
    for (const file of OWN_H1) {
      const source = SOURCES[file];
      expect(source, `${file} is gone: delete it from OWN_H1`).toBeDefined();
      expect(
        scan({ [file]: source ?? "" }, RULES.pageTitle),
        `${file} no longer writes an <h1>: delete it from OWN_H1`,
      ).not.toEqual([]);
    }
  });

  it("keeps the list of pages with their own width honest", () => {
    // A page that moved onto the kit leaves the list in the same PR.
    for (const file of OWN_PAGE_WIDTH) {
      const source = SOURCES[file];
      expect(
        source,
        `${file} is gone: delete it from OWN_PAGE_WIDTH`,
      ).toBeDefined();
      expect(
        scan({ [file]: source ?? "" }, RULES.pageWidth),
        `${file} no longer sets a width: delete it from OWN_PAGE_WIDTH`,
      ).not.toEqual([]);
    }
  });
});

// The palette itself (docs/DESIGN.md §7): every text color clears WCAG AA on
// every surface it sits on, in both themes, and the course colors stay
// distinguishable. Values come straight from src/styles.css.

const STYLES =
  Object.values(
    import.meta.glob<string>("/src/styles.css", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  )[0] ?? "";
const THEMES = readTokens(STYLES);
/** The `@theme` blocks: where the type scale's steps are set. */
const THEME = [...STYLES.matchAll(/@theme[^{]*\{([\s\S]*?)\n\}/g)]
  .map((m) => m[1])
  .join("\n");
const MODES: Theme[] = ["light", "dark"];
/** The five products, in color order. */
const PRODUCTS = MARK_IDS.filter((id) => id !== "umbrella");

function hex(value: string | undefined): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(value ?? "");
  if (!m?.[1]) throw new Error(`Not a #rrggbb color: ${value}`);
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const linear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const toByte = (v: number) =>
  Math.round(
    Math.min(
      1,
      Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055),
    ) * 255,
  );
function luminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map(linear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x, y] = [luminance(hex(a)), luminance(hex(b))].sort((p, q) => q - p);
  return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05);
}
function oklab(value: string): [number, number, number] {
  const [r, g, b] = hex(value).map(linear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
/** `color-mix(in oklab, a share%, b)`, as the calendar's ghosts use it. */
function mix(a: string, share: number, b: string): string {
  const [A, B] = [oklab(a), oklab(b)];
  const [L, x, y] = A.map((v, i) => v * share + (B[i] ?? 0) * (1 - share)) as [
    number,
    number,
    number,
  ];
  const l = (L + 0.3963377774 * x + 0.2158037573 * y) ** 3;
  const m = (L - 0.1055613458 * x - 0.0638541728 * y) ** 3;
  const s = (L - 0.0894841775 * x - 1.291485548 * y) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(toByte);
  return `#${rgb.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
/** `a` at `opacity` over `b`: the browser blends in sRGB. */
function over(a: string, opacity: number, b: string): string {
  const [x, y] = [hex(a), hex(b)];
  return `#${x
    .map((c, i) =>
      Math.round(c * opacity + (y[i] ?? 0) * (1 - opacity))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}
function hue(value: string): number {
  const [, a, b] = oklab(value);
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}

/** "light fg on panel 4.21" for each pair under `min`. */
function lowContrast(pairs: [string, string][], min: number): string[] {
  return MODES.flatMap((mode) => {
    const t = THEMES[mode];
    return pairs.flatMap(([fg, bg]) => {
      const ratio = contrast(t[fg] ?? "", t[bg] ?? "");
      return ratio < min ? [`${mode} ${fg} on ${bg} ${ratio.toFixed(2)}`] : [];
    });
  });
}

describe("the palette", () => {
  it("is read from styles.css", () => {
    expect(THEMES.light.bg).toMatch(/^#/);
    expect(THEMES.dark.bg).not.toBe(THEMES.light.bg);
  });

  it("keeps text at 4.5:1 on every surface, in both themes", () => {
    const text = ["fg", "muted", "faint", "ok", "warn", "error"];
    const surfaces = [
      "bg",
      "panel",
      "band",
      "band-soft",
      "raised",
      "hover",
      "accent-soft",
    ];
    expect(
      lowContrast(
        text.flatMap((fg) => surfaces.map((bg): [string, string] => [fg, bg])),
        4.5,
      ),
    ).toEqual([]);
  });

  it("keeps status words, buttons and the shared pill readable on their fills", () => {
    expect(
      lowContrast(
        [
          ["ok", "ok-soft"],
          ["warn", "warn-soft"],
          ["error", "error-soft"],
          ["shared", "shared-soft"],
          ["accent-fg", "accent"],
          ["fg", "accent-soft"],
        ],
        4.5,
      ),
    ).toEqual([]);
  });

  it("keeps the menu's text readable on product fills", () => {
    expect(
      lowContrast(
        PRODUCTS.flatMap((p): [string, string][] => [
          ["fg", `product-${p}-soft`],
          ["muted", `product-${p}-soft`],
        ]),
        4.5,
      ),
    ).toEqual([]);
  });

  // A glyph is a graphic, not text, so its bar is 3:1 (WCAG 1.4.11).
  it("keeps the marks' glyphs at 3:1 on their tiles", () => {
    expect(
      lowContrast(
        [
          ["umbrella-glyph", "umbrella-tile"],
          ...PRODUCTS.map((p): [string, string] => [
            `product-${p}-fg`,
            `product-${p}`,
          ]),
        ],
        3,
      ),
    ).toEqual([]);
  });

  it("keeps a glyph's 50% tone apart from both its tile and its 100% tone", () => {
    const tiles = [
      ["umbrella-tile", "umbrella-glyph"],
      ...PRODUCTS.map((p) => [`product-${p}`, `product-${p}-fg`]),
    ];
    const low = MODES.flatMap((mode) => {
      const t = THEMES[mode];
      return tiles.flatMap(([tileName = "", glyphName = ""]) => {
        const tile = t[tileName] ?? "";
        const glyph = t[glyphName] ?? "";
        const half = over(glyph, 0.5, tile);
        const ratios = [contrast(half, tile), contrast(half, glyph)];
        return ratios.some((r) => r < 1.5)
          ? [`${mode} ${tileName} ${ratios.map((r) => r.toFixed(2))}`]
          : [];
      });
    });
    expect(low).toEqual([]);
  });

  it("paints every glyph white, as the owner's marks are", () => {
    for (const mode of MODES) {
      const t = THEMES[mode];
      for (const name of [
        "umbrella-glyph",
        ...PRODUCTS.map((p) => `product-${p}-fg`),
      ])
        expect(t[name]?.toLowerCase(), `${mode} ${name}`).toBe("#ffffff");
    }
  });

  it("stands every tile off the page at 3:1: on its own, or by its keyline", () => {
    // A tile has no offset since the hybrid; one under 3:1 on the page gets
    // a 1px keyline in that theme, and one that clears it gets none.
    for (const mode of MODES) {
      const t = THEMES[mode];
      const tiles: [MarkId, string][] = [
        ["umbrella", t["umbrella-tile"] ?? ""],
        ...PRODUCTS.map((p): [MarkId, string] => [p, t[`product-${p}`] ?? ""]),
      ];
      for (const [id, tile] of tiles) {
        const own = contrast(tile, t.bg ?? "") >= 3;
        expect(hasKeyline(id, mode), `${mode} ${id}`).toBe(!own);
      }
      expect(
        contrast(t["umbrella-keyline"] ?? "", t.bg ?? ""),
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps product-colored words readable, and the marketing page's lines visible", () => {
    expect(
      lowContrast(
        PRODUCTS.flatMap((p): [string, string][] => [
          [`product-${p}-text`, "bg"],
          [`product-${p}-text`, `product-${p}-soft`],
        ]),
        4.5,
      ),
    ).toEqual([]);
    expect(
      lowContrast(
        PRODUCTS.map((p): [string, string] => [`product-${p}-line`, "bg"]),
        3,
      ),
    ).toEqual([]);
  });

  it("keeps a marketing step's words readable all the way through its fade", () => {
    // Its words go between ink and the product's color while the page goes
    // between any other fill (a step button can skip past some) and its own:
    // one time and one curve for both (marketing.css), so one `t`. The tokens
    // are hex, and browsers transition those in sRGB, not oklab: `over` mixes
    // as they do.
    let worst = Number.POSITIVE_INFINITY;
    for (const mode of MODES) {
      const t = (name: string) => THEMES[mode][name] ?? "";
      for (const product of PRODUCTS)
        for (const other of ["bg", ...PRODUCTS.map((p) => `product-${p}-soft`)])
          for (let at = 0; at <= 1; at += 0.02)
            worst = Math.min(
              worst,
              contrast(
                over(t(`product-${product}-text`), at, t("fg")),
                over(t(`product-${product}-soft`), at, t(other)),
              ),
            );
    }
    expect(worst).toBeGreaterThanOrEqual(4.5);
  });

  it("never lets the selected row look like an error or a hover", () => {
    for (const mode of MODES) {
      const t = THEMES[mode];
      expect(t["accent-soft"], mode).not.toBe(t["error-soft"]);
      expect(t["accent-soft"], mode).not.toBe(t.hover);
      // Neutral: no more chroma than Flexoki's grays.
      const [, a, b] = oklab(t["accent-soft"] ?? "");
      expect(Math.hypot(a, b), mode).toBeLessThan(0.02);
    }
  });

  it("names no token after a variable sonner sets on each toast", () => {
    // `@theme inline` resolves a shadow's var() where the class is used, so a
    // token sharing a name with sonner's per-toast `--offset` (its place in
    // the stack) drew a dark bar under the front toast when three stacked.
    const SONNER = [
      "offset",
      "gap",
      "width",
      "index",
      "z-index",
      "lift",
      "lift-amount",
      "scale",
      "initial-height",
      "front-toast-height",
      "toasts-before",
      "mobile-offset",
      "swipe-amount-x",
      "swipe-amount-y",
    ];
    const used = [...STYLES.matchAll(/var\(--([\w-]+)\)/g)].map((m) => m[1]);
    expect(used.filter((name) => SONNER.includes(name ?? ""))).toEqual([]);
  });

  it("sizes the tab bar in CSS, in rem, as the drawer's heights do", () => {
    const bar = /--tab-bar-height:\s*([\d.]+)rem;/.exec(STYLES)?.[1];
    expect(Number(bar) * 16).toBe(TAB_BAR_HEIGHT);
    // No other phone height is in px: the bar's is the one the drawer and
    // toasts rest on.
    expect(STYLES).not.toMatch(/--tab-bar-height:\s*[1-9]\d*px/);
  });

  it("rests toasts near the bottom over a full drawer, where the tab bar has stepped aside", () => {
    const full =
      /:root:has\(\[data-workbench-drawer\]\[data-snap="full"\]\) \{\s*--toast-lift:\s*([^;]+);/.exec(
        STYLES,
      );
    // Over the panel's pinned footer, where it has one.
    expect(full?.[1]?.replace(/\s+/g, " ")).toBe(
      "calc( var(--panel-footer-height, 0px) + var(--safe-bottom) + 16px )",
    );
    // After the resting and half rules, so it wins over them.
    const at = (needle: string) => STYLES.indexOf(needle);
    expect(at('[data-snap="full"]) {\n  --toast-lift')).toBeGreaterThan(
      at(':not([data-snap="full"])) {'),
    );
  });

  it("rests toasts over a raised drawer's foot, above its footer and the tab bar", () => {
    const half =
      /:root:has\(\[data-workbench-drawer\]:not\(\[data-snap="full"\]\)\) \{\s*--toast-lift:\s*([^;]+);/.exec(
        STYLES,
      );
    expect(half?.[1]?.replace(/\s+/g, " ")).toBe(
      "calc( var(--panel-footer-height, 0px) + var(--tab-bar-height) + var(--safe-bottom) + 8px )",
    );
  });

  // A checkbox's or a radio's outline is the control itself, so it's held
  // to 3:1 (WCAG 1.4.11) wherever one sits, hovered rows too. A card's or a
  // menu's ring (`keyline`) only draws an edge.
  it("outlines controls at 3:1 on every surface, and the umbrella's tile off the page", () => {
    expect(
      lowContrast(
        [
          ...["bg", "panel", "raised", "hover", "band", "accent-soft"].map(
            (bg): [string, string] => ["control-line", bg],
          ),
          ["umbrella-keyline", "bg"],
        ],
        3,
      ),
    ).toEqual([]);
  });

  // developers.google.com/identity/branding-guidelines: Google's own
  // fill, stroke and words in each theme, and its words readable on its fill.
  it("draws the Google button in Google's colors, readable in both themes", () => {
    const google = (mode: Theme) => {
      const t = THEMES[mode];
      return [t["google-fill"], t["google-stroke"], t["google-text"]].map((v) =>
        v?.toLowerCase(),
      );
    };
    expect(google("light")).toEqual(["#ffffff", "#747775", "#1f1f1f"]);
    expect(google("dark")).toEqual(["#131314", "#8e918f", "#e3e3e3"]);
    expect(lowContrast([["google-text", "google-fill"]], 4.5)).toEqual([]);
    // The stroke is the button's edge on our page (WCAG 1.4.11).
    expect(
      lowContrast(
        [
          ["google-stroke", "bg"],
          ["google-stroke", "raised"],
        ],
        3,
      ),
    ).toEqual([]);
  });

  it("fills each product's primary actions in a hue its words read on, in both themes", () => {
    expect(
      lowContrast(
        PRODUCTS.map((p): [string, string] => ["hue-fg", `hue-${p}`]),
        4.5,
      ),
    ).toEqual([]);
  });

  // The credit meter's segments and the dots beside a requirement's words
  // (~/features/four-year/status-mark): each off the empty track, the page
  // and a hovered row. Three can't also be 3:1 from each other (that takes
  // 27:1 of the track), so the page shows between two segments.
  it("keeps complete, in progress and planned at 3:1 on the page and the track", () => {
    expect(
      lowContrast(
        ["status-complete", "status-in-progress", "status-planned"].flatMap(
          (fg) =>
            ["bg", "panel", "raised", "hover"].map((on): [string, string] => [
              fg,
              on,
            ]),
        ),
        3,
      ),
    ).toEqual([]);
  });

  it("keeps a filled hue apart from the page and the cards it sits on (3:1)", () => {
    expect(
      lowContrast(
        PRODUCTS.flatMap((p): [string, string][] => [
          [`hue-${p}`, "bg"],
          [`hue-${p}`, "raised"],
        ]),
        3,
      ),
    ).toEqual([]);
  });

  it("sets words in a product's hue at 4.5:1 on every surface, never in yellow's fill", () => {
    const surfaces = ["bg", "panel", "raised", "hover"];
    expect(
      lowContrast(
        PRODUCTS.flatMap((p) =>
          surfaces.map((bg): [string, string] => [`product-${p}-text`, bg]),
        ),
        4.5,
      ),
    ).toEqual([]);
    // Todo's fill is yellow; its words are a darker step in light.
    expect(THEMES.light["product-todo-text"]).not.toBe(
      THEMES.light["hue-todo"],
    );
  });

  it("puts a course's ink and the muted words on its tint at 4.5:1", () => {
    expect(
      lowContrast(
        COURSE_PALETTE.flatMap((id): [string, string][] => [
          [`course-${id}-fg`, `course-${id}-bg`],
          ["muted", `course-${id}-bg`],
          ["faint", `course-${id}-bg`],
        ]),
        4.5,
      ),
    ).toEqual([]);
  });

  it("keeps calendar text readable on placed, ghost and dimmed blocks", () => {
    const low = MODES.flatMap((mode) => {
      const t = THEMES[mode];
      const page = t.bg ?? "";
      return COURSE_PALETTE.flatMap((id) => {
        const fill = t[`course-${id}-bg`] ?? "";
        const fg = t[`course-${id}-fg`] ?? "";
        // src/features/calendar/tint.ts: ghosts 55% fill, dimmed 40% + muted.
        // entries.tsx draws a block's secondary lines at 70–80% opacity.
        const ghost = mix(fill, 0.55, page);
        const checks: [string, string, string][] = [
          ["placed", fg, fill],
          ["placed, 70% line", over(fg, 0.7, fill), fill],
          ["ghost", fg, ghost],
          ["ghost, 70% line", over(fg, 0.7, ghost), ghost],
          ["dimmed", t.muted ?? "", mix(fill, 0.4, page)],
        ];
        return checks.flatMap(([what, a, b]) => {
          const ratio = contrast(a, b);
          return ratio < 4.5
            ? [`${mode} ${id} ${what} ${ratio.toFixed(2)}`]
            : [];
        });
      });
    });
    expect(low).toEqual([]);
  });

  it("keeps the six course colors at least 40° of hue apart", () => {
    const hues = COURSE_PALETTE.map((id) => ({
      id,
      h: hue(THEMES.light[`course-${id}-border`] ?? ""),
    })).sort((a, b) => a.h - b.h);
    const close = hues.flatMap((c, i) => {
      const next = hues[(i + 1) % hues.length] ?? c;
      const gap = (next.h - c.h + 360) % 360;
      return gap < 40 ? [`${c.id}–${next.id} ${gap.toFixed(0)}°`] : [];
    });
    expect(close).toEqual([]);
  });
});

// A reading page's hierarchy is its type (docs/DESIGN.md §7.8): the page's
// title is larger than its sections' titles, and those are larger than their
// content. Sizes come straight from styles.css's type scale.

/**
 * Each `--text-*` step in styles.css, in px at the default 16px rem:
 * `{ sm: 14, base: 16, … }`.
 */
const TYPE_SCALE: Record<string, number> = Object.fromEntries(
  [...STYLES.matchAll(/--text-([a-z0-9]+):\s*(\d+(?:\.\d+)?)rem;/g)].map(
    (m) => [m[1], Number(m[2]) * 16],
  ),
);

/** The px size a class list sets with the type scale (`text-base` → 16). */
function typeSize(classes: string): number {
  const step = /\btext-(2xs|xs|sm|base|lg|xl|2xl|3xl|prose)\b/.exec(
    classes,
  )?.[1];
  const px = step === undefined ? undefined : TYPE_SCALE[step];
  if (px === undefined) throw new Error(`No type-scale size in "${classes}"`);
  return px;
}

/**
 * What a section's content is set in: an app page's 14px body (`text-sm`);
 * on a page of words, its rows' 16px main line (Home, Settings, Reviews)
 * or the 16px prose of a long-form page (Privacy, AI agents).
 */
const BODY = TYPE_SCALE.sm ?? 0;
const READING_ROW = typeSize(READING_ROW_TEXT);
const PROSE = TYPE_SCALE.prose ?? 0;

describe("what the browser looks at again when the page changes", () => {
  // `.part:is(.group:has(…) *)` is "anything on the page" to a browser: with
  // `<html>`'s own `:has()` rules, one element added anywhere restyled the
  // whole document, three times a keystroke (styles.css, `@custom-variant`).
  // And `.part:is(.group:active *)` the same: a press marks every element
  // around it, so each tap restyled the page (`group-pressed:`).
  // A swipe starts at the finger's touch-down: `user-select` is inherited, so
  // switching it then restyled all that the drawer holds, as a group variant did.
  it("reads a group's state with the app's variants, never Tailwind's `group-has-*`, `group-active:` or `group-data-swiping`, and selects no differently while swiping", () => {
    const found = Object.entries(SOURCES).flatMap(([file, source]) =>
      (
        source.match(
          /\b(?:group|peer)-(?:has-[[\w-]+|active(?=[:/])|data-swiping)|\bdata-swiping:(?:[\w-]+:)*select-/g,
        ) ?? []
      ).map(
        (name) => `${file}: ${name}`,
      ),
    );
    expect(found).toEqual([]);
  });

  it("ends no selector that has a `:has()` in a bare `*`", () => {
    const found = Object.entries(STYLESHEETS).flatMap(([file, css]) =>
      (strip(css).match(/[^{};]*:has\([^{};]*\s\*\s*(?=[,{)])/g) ?? []).map(
        (selector) => `${file}: ${selector.trim()}`,
      ),
    );
    expect(found).toEqual([]);
  });
});

describe("a reading page's hierarchy", () => {
  it("has no step under 10px: text-2xs is the floor (owner, review round 10)", () => {
    const small = Object.entries(TYPE_SCALE).filter(([, px]) => px < 10);
    expect(small).toEqual([]);
  });

  it("sizes every step of the type scale in rem, so text follows the person's setting", () => {
    const steps = [...THEME.matchAll(/--text-[a-z0-9]+:\s*([^;]+);/g)].map(
      (m) => m[1],
    );
    expect(steps.length).toBeGreaterThanOrEqual(9);
    expect(steps.filter((v) => !/rem$/.test(v ?? ""))).toEqual([]);
  });

  // docs/decisions.md, "The bars stop growing with large text": the family
  // bar and the tab bar, as a phone's own bars, and nothing else; each step
  // still grows at least 10% past the person's setting.
  it("lets only the two bars stop a step growing, and not before 110%", () => {
    const outside = STYLES.replace(/@theme[^{]*\{[\s\S]*?\n\}/g, "");
    const caps = [...outside.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(
      ([, selector, body]) =>
        [...(body ?? "").matchAll(/--text-([a-z0-9]+):\s*([^;]+);/g)].map(
          ([, step, value]) => ({
            where: (selector ?? "").replace(/\/\*[\s\S]*?\*\//g, "").trim(),
            step,
            value,
          }),
        ),
    );
    expect(caps.length).toBeGreaterThan(0);
    const wrong = caps.filter(({ where, value }) => {
      const m = /^min\(([\d.]+)rem,\s*([\d.]+)px\)$/.exec(value ?? "");
      const bar =
        where === '[data-slot="app-bar"]' || where === "[data-tab-bar]";
      return !bar || !m || Number(m[2]) < Number(m[1]) * 16 * 1.1;
    });
    expect(wrong).toEqual([]);
  });

  it("reads the type scale from styles.css", () => {
    expect(BODY).toBe(14);
    expect(READING_ROW).toBe(16);
    expect(PROSE).toBe(16);
    expect(typeSize("emph-heading text-base")).toBe(16);
  });

  it("sets a section's title larger than its content", () => {
    expect(typeSize(PAGE_SECTION_TITLE.page)).toBeGreaterThan(BODY);
    expect(typeSize(PAGE_SECTION_TITLE.reading)).toBeGreaterThan(READING_ROW);
    // A long-form page's words are the 16px step (docs/RULES.md §4).
    expect(typeSize(PAGE_PROSE)).toBe(PROSE);
    expect(typeSize(PAGE_SECTION_TITLE.prose)).toBeGreaterThan(PROSE);
  });

  it("sets a page's title larger than its sections' titles", () => {
    expect(typeSize(PAGE_TITLE.page)).toBeGreaterThan(
      typeSize(PAGE_SECTION_TITLE.page),
    );
    expect(typeSize(PAGE_TITLE.reading)).toBeGreaterThan(
      typeSize(PAGE_SECTION_TITLE.prose),
    );
    expect(typeSize(PAGE_TITLE.reading)).toBeGreaterThan(
      typeSize(PAGE_SECTION_TITLE.reading),
    );
  });

  it("keeps a nested section's title under its parent's, never under its content", () => {
    // Its content's size, so weight alone sets it apart: on the ladder, at 600.
    expect(typeSize(PAGE_SECTION_TITLE.nested)).toBeLessThan(
      typeSize(PAGE_SECTION_TITLE.page),
    );
    expect(typeSize(PAGE_SECTION_TITLE.nested)).toBeGreaterThanOrEqual(BODY);
    for (const classes of Object.values(PAGE_SECTION_TITLE))
      expect(classes).toMatch(/\bemph-(?:title|heading)\b/);
  });
});
