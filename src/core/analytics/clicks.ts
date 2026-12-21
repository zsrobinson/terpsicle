import { scrubUrl } from "./url";

// Only fixed, public control markers. Other test IDs include course codes,
// section keys and grant IDs. Never infer a safe value from its spelling.
const MARKERS = new Map<string, readonly string[]>([
  [
    "attr__role",
    [
      "button",
      "checkbox",
      "combobox",
      "link",
      "menuitem",
      "menuitemcheckbox",
      "menuitemradio",
      "option",
      "radio",
      "slider",
      "switch",
      "tab",
      "tablist",
      "textbox",
    ],
  ],
  [
    "attr__type",
    ["button", "submit", "reset", "checkbox", "radio", "search", "text"],
  ],
  [
    "attr__data-slot",
    [
      "app-bar",
      "button",
      "chip",
      "action-menu",
      "action-sheet",
      "dropdown-menu-item",
      "dropdown-menu-trigger",
      "google-button",
      "input",
      "popover-trigger",
      "search-field",
      "select-item",
      "select-trigger",
      "switch",
      "textarea",
      "tooltip-trigger",
    ],
  ],
  [
    "attr__data-variant",
    [
      "default",
      "outline",
      "secondary",
      "ghost",
      "destructive",
      "ghost-destructive",
      "link",
    ],
  ],
  [
    "attr__data-testid",
    [
      "add-from",
      "coffee-button",
      "feedback-button",
      "gen-filters",
      "gen-include",
      "gen-prefer",
      "notifications-bell",
      "results-bar",
      "search-filters",
      "sections",
    ],
  ],
]);

const CLASSES = new Set([
  "link",
  "row",
  "group/button",
  "hit",
  "focus-ring",
  "lucide",
  "lucide-plus",
  "lucide-x",
  "lucide-search",
  "lucide-chevron-down",
  "lucide-ellipsis",
  "lucide-trash-2",
  "lucide-pencil",
  "lucide-copy",
]);
const TAG = /^[a-z][a-z0-9-]*$/;

function attribute(key: string, value: string): string | undefined {
  if (key === "href" || key === "attr__href") {
    // External links (including mailto and calendar feeds) may be personal.
    if (/^(?:https:\/\/terpsicle\.com)?\/(?!\/)/.test(value))
      return scrubUrl(value);
  } else if (key === "nth-child" || key === "nth-of-type") {
    if (/^\d+$/.test(value)) return value;
  } else if (MARKERS.get(key)?.includes(value)) return value;
  return undefined;
}

export function clickElement(
  element: Record<string, unknown>,
): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(element)) {
    if (key === "classes" && Array.isArray(value)) {
      safe.classes = value.filter((c) => CLASSES.has(c));
    } else if (
      (key === "nth_child" || key === "nth_of_type") &&
      Number.isInteger(value)
    ) {
      safe[key] = value;
    } else if (typeof value === "string") {
      if (key === "tag_name" && TAG.test(value)) safe.tag_name = value;
      else if (key.startsWith("attr__")) {
        const kept = attribute(key, value);
        if (kept !== undefined) safe[key] = kept;
      }
    }
  }
  return safe;
}

// PostHog also sends a compact chain, sometimes alone. Read it from left
// to right: a semicolon inside quoted text isn't an element boundary.
// Discard an unparseable chain rather than forwarding any unmatched text.
export function clickChain(chain: string): string | undefined {
  const header = /([a-z][a-z0-9-]*)(\.[^";]*?)?:(?=[\w-]+="|;|$)/y;
  const pair = /([\w-]+)="((?:[^"\\]|\\.)*)"/y;
  const elements: string[] = [];
  let index = 0;
  while (index < chain.length) {
    header.lastIndex = index;
    const head = header.exec(chain);
    if (!head) return undefined;
    index = header.lastIndex;
    const classes = (head[2] ?? "").split(".").filter((c) => CLASSES.has(c));
    let element = `${[head[1], ...classes].join(".")}:`;
    while (index < chain.length && chain[index] !== ";") {
      pair.lastIndex = index;
      const match = pair.exec(chain);
      if (!match?.[1] || match[2] === undefined) return undefined;
      index = pair.lastIndex;
      const kept = attribute(match[1], match[2].replace(/\\(.)/g, "$1"));
      if (kept !== undefined) element += `${match[1]}="${kept}"`;
    }
    elements.push(element);
    index++;
  }
  return elements.join(";");
}
