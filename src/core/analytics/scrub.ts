import type { AutomaticEvents, SafeException } from "./automatic";
import {
  isUnderRoute,
  NO_AUTOCAPTURE_ROUTES,
  noAutocaptureUrlPatterns,
} from "./routes";
import { scrubPath, scrubUrl } from "./url";

export * from "./url";

/** Longest text one of our own event properties may hold. */
export const MAX_PROPERTY_LENGTH = 200;

/** The part of PostHog's event this module reads and rewrites. */
export interface ScrubbableEvent {
  event: string;
  properties: Record<string, unknown>;
  $set?: Record<string, unknown>;
  $set_once?: Record<string, unknown>;
}

/** Events that carry the clicked element's text and attributes. */
const ELEMENT_EVENTS: ReadonlySet<string> = new Set<
  keyof AutomaticEvents | "$copy_autocapture"
>(["$autocapture", "$rageclick", "$dead_click", "$copy_autocapture"]);

/** PostHog's own properties without a `$`, left to PostHog. */
const POSTHOG_PLAIN_KEYS: ReadonlySet<string> = new Set([
  "token",
  "distinct_id",
]);

const PRIVATE_URLS = noAutocaptureUrlPatterns();
const URL_KEY = /(url|referrer)$/i;
const PATH_KEY = /pathname$/i;
/** `title`, and any `$…_title` PostHog may add beside it. */
const TITLE_KEY = /^(\$|\$.*_)?title$/i;

/** Session recording data. Terpsicle never records sessions. */
export const RECORDING_EVENT = "$snapshot";

/**
 * The event as it may leave the browser, or null to drop it:
 * - every URL and path property scrubbed (`scrubUrl`, `scrubPath`), at any
 *   depth PostHog nests them (web vitals carry their own `$current_url`),
 *   plus link hrefs in the clicked element's chain;
 * - the page's title dropped from every event, at any depth: it can carry
 *   the name someone gave a schedule or a plan (~/core/seo/tab-title). Where
 *   the event was sent from can't say whose title it is: PostHog reads
 *   `document.title` at `pushState`, while it's still the page before's;
 * - session recording data always dropped: recordings are off in
 *   `posthog.init`, and this makes sure none ever leaves, whatever the
 *   PostHog project says;
 * - on click events, any text or attribute that contains `privateText` (the
 *   page's `data-private` text) removed, and copied text never sent;
 * - exceptions rebuilt from a small set of diagnostics and asset coordinates;
 * - our own events dropped if a property holds more than 200 characters of
 *   text: a backstop against pasted or typed text.
 */
export function scrubEvent<E extends ScrubbableEvent>(
  event: E,
  options: {
    /** The page's `data-private` text; read only for clicks and exceptions. */
    privateText?: () => readonly string[];
  } = {},
): E | null {
  if (event.event === RECORDING_EVENT) return null;
  const properties = scrubProperties(event.properties, 0);
  if (!event.event.startsWith("$") && hasLongText(properties)) return null;
  if (event.event === "$exception") {
    const out = {
      ...event,
      properties: exceptionProperties(
        properties,
        options.privateText?.() ?? [],
      ),
    };
    delete out.$set;
    delete out.$set_once;
    return out;
  }
  if (ELEMENT_EVENTS.has(event.event)) {
    // The dead click observer has its own selector list and no URL list.
    const url = properties.$current_url;
    const path = properties.$pathname;
    if (
      (typeof url === "string" &&
        PRIVATE_URLS.some((pattern) => pattern.test(url))) ||
      (typeof path === "string" &&
        NO_AUTOCAPTURE_ROUTES.some((route) => isUnderRoute(path, route)))
    )
      return null;
    removePrivateText(properties, options.privateText?.() ?? []);
  }

  const out: E = { ...event, properties };
  if (event.$set) out.$set = scrubProperties(event.$set, 0);
  if (event.$set_once) out.$set_once = scrubProperties(event.$set_once, 0);
  return out;
}

// Error messages can quote anything, including values no longer on screen.
// Keep only known browser diagnostics. An error's type can be custom too.
const DIAGNOSTICS = new Set([
  "Failed to fetch",
  "Load failed",
  "NetworkError when attempting to fetch resource.",
  "Maximum call stack size exceeded",
  "ResizeObserver loop completed with undelivered notifications.",
  "Script error.",
]);
const ERROR_TYPE =
  /^(?:Type|Range|Reference|Syntax|URI|Eval|Aggregate|Abort|Network|QuotaExceeded|Timeout|ChunkLoad)?Error$/;

// Build the payload from scratch. Raw stacks, function names, causes,
// breadcrumbs and extra fields on rejected objects can all contain text.
function safeException(
  item: Record<string, unknown>,
  isPrivate: (text: string) => boolean,
): SafeException {
  const { type, value, stacktrace } = item;
  const result: SafeException = {
    type: typeof type === "string" && ERROR_TYPE.test(type) ? type : "Error",
  };
  if (
    typeof value === "string" &&
    value.length <= MAX_PROPERTY_LENGTH &&
    DIAGNOSTICS.has(value) &&
    !isPrivate(value)
  )
    result.value = value;

  if (isRecord(stacktrace) && Array.isArray(stacktrace.frames)) {
    const frames: NonNullable<SafeException["stacktrace"]>["frames"] = [];
    for (const frame of stacktrace.frames) {
      if (!isRecord(frame) || typeof frame.filename !== "string") continue;
      const filename = scrubUrl(frame.filename).split("?")[0];
      if (
        !filename ||
        !/^(?:https:\/\/terpsicle\.com)?\/assets\/[\w.$-]+\.js$/.test(
          filename,
        ) ||
        isPrivate(filename)
      )
        continue;
      frames.push({
        platform: "web:javascript",
        filename,
        lineno: typeof frame.lineno === "number" ? frame.lineno : undefined,
        colno: typeof frame.colno === "number" ? frame.colno : undefined,
      });
    }
    if (frames.length) result.stacktrace = { type: "raw", frames };
  }
  return result;
}

const EXCEPTION_KEYS = new Set([
  "token",
  "distinct_id",
  "$cookieless_mode",
  "$process_person_profile",
  "$host",
  "$raw_user_agent",
  "$lib",
  "$lib_version",
  "app_version",
  "viewport",
  "theme",
  "signed_in",
  "installed",
]);

function exceptionProperties(
  properties: Record<string, unknown>,
  privateText: readonly string[],
): Record<string, unknown> {
  const texts = privateText.map((v) => v.trim().toLowerCase()).filter(Boolean);
  const isPrivate = (text: string) =>
    texts.some((v) => text.toLowerCase().includes(v));
  const safe = Object.fromEntries(
    Object.entries(properties).filter(([key]) => EXCEPTION_KEYS.has(key)),
  );
  for (const key of ["$current_url", "$pathname"]) {
    const url = properties[key];
    if (
      typeof url !== "string" ||
      !/^(?:https:\/\/terpsicle\.com)?\//.test(url)
    )
      continue;
    try {
      if (!isPrivate(decodeURIComponent(url))) safe[key] = url;
    } catch {
      // Omit malformed paths.
    }
  }
  const list = properties.$exception_list;
  safe.$exception_list = Array.isArray(list)
    ? list.filter(isRecord).map((item) => safeException(item, isPrivate))
    : [];
  safe.$exception_level = "error";
  return safe;
}

function scrubProperties(
  properties: Record<string, unknown>,
  depth: number,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (TITLE_KEY.test(key)) continue;
    if (key === "$elements" && Array.isArray(value) && depth < 3)
      out[key] = value
        .filter(isRecord)
        .map((element) => scrubProperties(element, depth + 1));
    else if (
      typeof value === "string" &&
      (URL_KEY.test(key) || /(^|_)href$/.test(key))
    )
      out[key] = scrubUrl(value);
    else if (typeof value === "string" && PATH_KEY.test(key))
      out[key] = scrubPath(value);
    else if (typeof value === "string" && key === "$elements_chain")
      out[key] = scrubChainHrefs(value);
    else if (isRecord(value) && depth < 3)
      out[key] = scrubProperties(value, depth + 1);
    else out[key] = value;
  }
  return out;
}

function hasLongText(properties: Record<string, unknown>): boolean {
  return Object.entries(properties).some(
    ([key, value]) =>
      !key.startsWith("$") &&
      !POSTHOG_PLAIN_KEYS.has(key) &&
      (isLong(value) || (Array.isArray(value) && value.some(isLong))),
  );
}

function isLong(value: unknown): boolean {
  return typeof value === "string" && value.length > MAX_PROPERTY_LENGTH;
}

/** `key="value"` pairs in PostHog's `$elements_chain`; `\"` escapes quotes. */
const CHAIN_PAIR = /([\w-]+)="((?:[^"\\]|\\.)*)"/g;

function scrubChainHrefs(chain: string): string {
  return chain.replace(CHAIN_PAIR, (pair, key: string, value: string) =>
    /(^|_)href$/.test(key)
      ? `${key}="${scrubUrl(unescapeChain(value))}"`
      : pair,
  );
}

function removePrivateText(
  properties: Record<string, unknown>,
  privateText: readonly string[],
): void {
  delete properties.$selected_content;
  const matchers = privateMatchers(privateText);
  if (matchers.length === 0) return;
  const isPrivate = (value: unknown) =>
    typeof value === "string" && matchers.some((m) => m.test(value));

  if (isPrivate(properties.$el_text)) delete properties.$el_text;
  const chain = properties.$elements_chain;
  if (typeof chain === "string")
    properties.$elements_chain = chain.replace(
      CHAIN_PAIR,
      (pair, _key: string, value: string) =>
        isPrivate(unescapeChain(value)) ? "" : pair,
    );
  const elements = properties.$elements;
  if (Array.isArray(elements))
    properties.$elements = elements.map((element: unknown) =>
      isRecord(element)
        ? Object.fromEntries(
            Object.entries(element).filter(([, value]) => !isPrivate(value)),
          )
        : element,
    );
}

/**
 * One whole-word, case-insensitive matcher per distinct private text of two
 * characters or more ("Therapy" matches "Edit Therapy", "me" doesn't match
 * "Remove").
 */
function privateMatchers(privateText: readonly string[]): RegExp[] {
  const texts = new Set(
    privateText
      .map((text) => text.replace(/\s+/g, " ").trim())
      .filter((text) => text.length >= 2),
  );
  return [...texts].map(
    (text) =>
      new RegExp(
        `(?<![\\p{L}\\p{N}])${text
          .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
          .replace(/ /g, "\\s+")}(?![\\p{L}\\p{N}])`,
        "iu",
      ),
  );
}

function unescapeChain(value: string): string {
  return value.replace(/\\(.)/g, "$1");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
