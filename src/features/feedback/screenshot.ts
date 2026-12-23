import {
  applyEdits,
  fitImage,
  privateBoxes,
  type Rect,
  screenshotScale,
} from "~/core/feedback/redact";
import {
  FEEDBACK_IMAGE_MAX_BYTES,
  type FeedbackImage,
  type FeedbackImageType,
} from "~/core/schema/feedback";
import { screenshotMaps } from "~/lib/screenshot-maps";

// Feedback screenshots (docs/FEEDBACK.md): the page as the person sees it,
// drawn with modern-screenshot (loaded here, on first use). Every
// `data-private` element (names, initials, other people's words, block
// labels) is hidden in the copy and painted over as a solid box on the
// image, so its pixels never exist. The copy gives the main thread back as
// it goes; if the page changes meanwhile it starts again, so the boxes are
// always where the copy drew what they cover. Our own sheet, tooltips and toasts are
// left out. WebGL maps read back blank, so each is asked for a frame first.

/** What marks the feedback sheet, the picker and the pins: never drawn. */
export const FEEDBACK_UI = "[data-feedback-ui]";

const LEFT_OUT = [
  FEEDBACK_UI,
  '[data-slot="tooltip-content"]',
  "[data-sonner-toaster]",
].join(",");

export const PRIVATE = "[data-private]";

/** A screenshot ready to send, with what the editor needs to redo it. */
export interface Shot {
  /** The image before any edits: the editor starts from this. */
  source: HTMLCanvasElement;
  /** The edits made to it, for the editor to go on from when opened again. */
  crop: Rect | null;
  boxes: readonly Rect[];
  blob: Blob;
  type: FeedbackImageType;
  width: number;
  height: number;
  /** For the thumbnail; revoke with `releaseShot`. */
  url: string;
  edited: boolean;
  /** "Choose an image instead". */
  fromFile: boolean;
}

export class ShotTooBigError extends Error {
  constructor() {
    super("Screenshot too big");
    this.name = "ShotTooBigError";
  }
}

/**
 * On phones the sheet is the kit's (~/ui/sheet): a Base UI portal holding
 * its backdrop beside it, which carries no mark of its own.
 */
const SHEET_PORTAL = "[data-base-ui-portal]";
const OUR_SHEET = `[data-slot="sheet"]${FEEDBACK_UI}`;

/** The page's wrapper, scaled back while a sheet is open (~/ui/sheet-indent). */
const INDENT = "[data-sheet-indent]";

function skipped(node: Node): boolean {
  return (
    node instanceof Element &&
    (node.matches(LEFT_OUT) ||
      (node.matches(SHEET_PORTAL) && node.querySelector(OUR_SHEET) !== null))
  );
}

/** The color of the boxes: the theme's faint ink, solid. */
function boxColor(): string {
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--faint")
    .trim();
  return value || "#8a8a8a";
}

function frameOf(map: ReturnType<typeof screenshotMaps>[number]) {
  return new Promise<string | null>((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 1_000);
    map.once("render", () => {
      window.clearTimeout(timer);
      try {
        resolve(map.getCanvas().toDataURL("image/png"));
      } catch {
        resolve(null);
      }
    });
    map.triggerRepaint();
  });
}

/** A flat "Map" box the size of `canvas`, for a map that won't give a frame. */
function flatMap(canvas: HTMLCanvasElement): string {
  const flat = document.createElement("canvas");
  flat.width = Math.max(1, canvas.width);
  flat.height = Math.max(1, canvas.height);
  const ctx = flat.getContext("2d");
  if (ctx) {
    ctx.fillStyle = boxColor();
    ctx.fillRect(0, 0, flat.width, flat.height);
    ctx.fillStyle = getComputedStyle(document.body).color || "#000";
    ctx.font = `${Math.round(14 * (window.devicePixelRatio || 1))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Map", flat.width / 2, flat.height / 2);
  }
  return flat.toDataURL("image/png");
}

/**
 * Has each map's canvas answer `toDataURL` with a frame taken during a
 * render (or a flat box), which modern-screenshot copies. Returns the undo.
 */
async function freezeMaps(): Promise<() => void> {
  const frozen: HTMLCanvasElement[] = [];
  for (const map of screenshotMaps()) {
    const canvas = map.getCanvas();
    const frame = (await frameOf(map)) ?? flatMap(canvas);
    canvas.toDataURL = () => frame;
    frozen.push(canvas);
  }
  return () => {
    // The own property shadowed the prototype's; deleting restores it.
    for (const canvas of frozen)
      delete (canvas as { toDataURL?: unknown }).toDataURL;
  };
}

function privateRects(): Rect[] {
  return [...document.querySelectorAll(PRIVATE)]
    .filter((el) => !el.closest(LEFT_OUT))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top, width: r.width, height: r.height };
    });
}

/** How long the copy works before it lets a key press through. */
const SLICE_MS = 12;

/**
 * Copying the page's styles node by node is seconds of work on a slow
 * phone: done in one go, it sits between a key press in the sheet and its
 * letter. `check` gives the main thread back once a slice has run.
 */
function timeSlice() {
  let start = performance.now();
  return {
    async check() {
      if (performance.now() - start < SLICE_MS) return;
      await yieldToMain();
      start = performance.now();
    },
  };
}

/** A pause this long in typing is when the copy's last step runs. */
const QUIET_MS = 700;

/** The longest the last step waits for that pause. */
const QUIET_CAP_MS = 2_000;

/**
 * Watches for key and pointer presses from the copy's start. The copy's
 * last step (writing it out and drawing it) can't be sliced: `quiet` holds
 * it for a pause, so it falls between words rather than within one, but
 * never past `QUIET_CAP_MS`, and not at all once `hurry` fires (Send).
 */
function watchTyping(hurry: AbortSignal | undefined) {
  let last = Number.NEGATIVE_INFINITY;
  const pressed = () => {
    last = performance.now();
  };
  const events = ["keydown", "pointerdown"] as const;
  for (const type of events)
    window.addEventListener(type, pressed, { capture: true, passive: true });
  return {
    quiet(signal: AbortSignal | undefined): Promise<void> {
      const started = performance.now();
      return new Promise((resolve, reject) => {
        let timer = 0;
        const done = () => {
          window.clearTimeout(timer);
          hurry?.removeEventListener("abort", done);
          signal?.removeEventListener("abort", stop);
          resolve();
        };
        const stop = () => {
          window.clearTimeout(timer);
          hurry?.removeEventListener("abort", done);
          reject(signal?.reason);
        };
        const check = () => {
          const now = performance.now();
          const wait = Math.min(
            QUIET_MS - (now - last),
            QUIET_CAP_MS - (now - started),
          );
          if (wait <= 0) done();
          else timer = window.setTimeout(check, wait);
        };
        if (signal?.aborted) return stop();
        if (hurry?.aborted) return done();
        hurry?.addEventListener("abort", done, { once: true });
        signal?.addEventListener("abort", stop, { once: true });
        check();
      });
    },
    stop() {
      for (const type of events)
        window.removeEventListener(type, pressed, { capture: true });
    },
  };
}

function yieldToMain(): Promise<void> {
  // `scheduler.yield` resumes ahead of other tasks; elsewhere a new task.
  const scheduler = (
    globalThis as { scheduler?: { yield?: () => Promise<void> } }
  ).scheduler;
  if (typeof scheduler?.yield === "function") return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** modern-screenshot's own hidden frame, which it adds to the page. */
const SANDBOX_ID = /^__SANDBOX__/;

function ours(node: Node): boolean {
  return (
    (node instanceof HTMLIFrameElement && SANDBOX_ID.test(node.id)) ||
    (node instanceof Element
      ? node.closest(LEFT_OUT) !== null
      : (node.parentElement?.closest(LEFT_OUT) ?? null) !== null)
  );
}

/**
 * Whether the page changed while it was copied: an element added, moved or
 * restyled, text changed, or anything scrolled or resized, outside what the
 * copy leaves out. The copy then walked a page that wasn't one page, and
 * the boxes measured at its start may not cover what it drew.
 */
function watchChanges() {
  let changed = false;
  const relevant = (records: MutationRecord[]) =>
    records.some((r) =>
      r.type === "childList"
        ? !ours(r.target) && ![...r.addedNodes, ...r.removedNodes].every(ours)
        : !ours(r.target),
    );
  const observer = new MutationObserver((records) => {
    if (relevant(records)) changed = true;
  });
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  const moved = (e: Event) => {
    if (!(e.target instanceof Node) || !ours(e.target)) changed = true;
  };
  document.addEventListener("scroll", moved, { capture: true, passive: true });
  window.addEventListener("resize", moved, { passive: true });
  return {
    get changed() {
      if (relevant(observer.takeRecords())) changed = true;
      return changed;
    },
    stop() {
      observer.disconnect();
      document.removeEventListener("scroll", moved, { capture: true });
      window.removeEventListener("resize", moved);
    },
  };
}

/** Thrown inside the copy to start it again on a page that moved. */
class PageMoved extends Error {}

/** How many times a copy starts again before it's taken in one go. */
const SLICED_TRIES = 2;

export interface CaptureOptions {
  /** Stops the copy at its next slice: the sheet closed. */
  signal?: AbortSignal;
  /** Send was pressed: stop waiting for a pause in typing. */
  hurry?: AbortSignal;
}

/** One copy at a time: each map's frame is lent to one copy only. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * The viewport as a canvas, private things boxed out, our own UI left out.
 * `scale` is the canvas's pixels per CSS pixel. One at a time: a second
 * waits for the first (aborted or not) to end.
 */
export function captureViewport(options: CaptureOptions = {}): Promise<{
  canvas: HTMLCanvasElement;
  scale: number;
}> {
  const turn = queue.then(
    () => copyViewport(options),
    () => copyViewport(options),
  );
  queue = turn.catch(() => {});
  return turn;
}

async function copyViewport({ signal, hurry }: CaptureOptions): Promise<{
  canvas: HTMLCanvasElement;
  scale: number;
}> {
  signal?.throwIfAborted();
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const wanted = screenshotScale(viewport, window.devicePixelRatio);
  const [lib, thaw] = await Promise.all([
    import("modern-screenshot"),
    freezeMaps(),
  ]);
  const typing = watchTyping(hurry);
  try {
    for (let attempt = 0; ; attempt++) {
      signal?.throwIfAborted();
      // Past its tries, the copy runs in one go. If the tree still changes
      // mid-walk, what holds is `opacity: 0` on each `data-private` clone.
      const sliced = attempt < SLICED_TRIES;
      try {
        const result = await copyOnce(lib, {
          viewport,
          wanted,
          sliced,
          signal,
          quiet: () => typing.quiet(signal),
        });
        return result;
      } catch (error) {
        if (error instanceof PageMoved) continue;
        throw error;
      }
    }
  } finally {
    typing.stop();
    thaw();
  }
}

async function copyOnce(
  {
    createContext,
    destroyContext,
    domToCanvas,
  }: typeof import("modern-screenshot"),
  {
    viewport,
    wanted,
    sliced,
    signal,
    quiet,
  }: {
    viewport: { width: number; height: number };
    wanted: number;
    sliced: boolean;
    signal: AbortSignal | undefined;
    quiet: () => Promise<void>;
  },
): Promise<{ canvas: HTMLCanvasElement; scale: number }> {
  const slice = timeSlice();
  const { scrollX, scrollY } = window;
  const context = await createContext(document.body, {
    width: viewport.width,
    height: viewport.height,
    scale: wanted,
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    filter: (node) => !skipped(node),
    features: { restoreScrollPosition: true },
    // The copy sits at the image's corner (no body margin), moved by the
    // window's own scroll: the copy starts at the page's top.
    style: {
      margin: "0",
      ...(scrollX || scrollY
        ? { transform: `translate(${-scrollX}px, ${-scrollY}px)` }
        : {}),
    },
    onCloneEachNode: async (cloned) => {
      // Hidden in the copy as well as boxed on the image: belt and braces.
      // Opacity, since a child can't undo it the way it can visibility.
      if (cloned instanceof HTMLElement && cloned.matches(PRIVATE))
        cloned.style.opacity = "0";
      // The page as it is, not as it steps back behind our sheet.
      if (cloned instanceof HTMLElement && cloned.matches(INDENT))
        cloned.style.transform = "none";
      if (!sliced) return;
      signal?.throwIfAborted();
      if (changes.changed) throw new PageMoved();
      await slice.check();
    },
    // The copy is whole: from here on the page may change freely.
    onCloneNode: () => {
      signal?.throwIfAborted();
      if (changes.changed) {
        if (sliced) throw new PageMoved();
        // In one go nothing ran between its start and here but the copy's
        // own awaits: where the boxes are now covers what it drew.
        rects.push(...privateRects());
      }
      changes.stop();
    },
    onCreateForeignObjectSvg: () => quiet(),
    timeout: 10_000,
  });
  // The page scrolled while the context was made (it waits for images): the
  // copy would sit at the old scroll and the boxes at the new one.
  if (window.scrollX !== scrollX || window.scrollY !== scrollY) {
    destroyContext(context);
    throw new PageMoved();
  }
  // The boxes painted on top, measured as the copy starts, and from then on
  // any change starts it again.
  const changes = watchChanges();
  const rects = privateRects();
  let canvas: HTMLCanvasElement;
  try {
    canvas = await domToCanvas(context);
  } finally {
    changes.stop();
    destroyContext(context);
  }
  signal?.throwIfAborted();
  const scale = canvas.width / Math.max(1, viewport.width);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  ctx.fillStyle = boxColor();
  for (const box of privateBoxes(rects, viewport, scale))
    ctx.fillRect(box.x, box.y, box.width, box.height);
  return { canvas, scale };
}

function toBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * WebP at 0.85 (0.7 if that's too big), or PNG where the browser can't
 * write WebP. Throws `ShotTooBigError` past the Worker's limit.
 */
export async function encodeCanvas(
  canvas: HTMLCanvasElement,
): Promise<{ blob: Blob; type: FeedbackImageType }> {
  for (const quality of [0.85, 0.7]) {
    const webp = await toBlob(canvas, "image/webp", quality);
    // Safari hands back a PNG when asked for WebP.
    if (webp?.type !== "image/webp") break;
    if (webp.size <= FEEDBACK_IMAGE_MAX_BYTES)
      return { blob: webp, type: "image/webp" };
  }
  const png = await toBlob(canvas, "image/png");
  if (png && png.size <= FEEDBACK_IMAGE_MAX_BYTES)
    return { blob: png, type: "image/png" };
  throw new ShotTooBigError();
}

async function shotFrom(
  source: HTMLCanvasElement,
  image: HTMLCanvasElement,
  {
    fromFile,
    crop = null,
    boxes = [],
  }: { fromFile: boolean; crop?: Rect | null; boxes?: readonly Rect[] },
): Promise<Shot> {
  const { blob, type } = await encodeCanvas(image);
  return {
    source,
    crop,
    boxes,
    blob,
    type,
    width: image.width,
    height: image.height,
    url: URL.createObjectURL(blob),
    edited: crop !== null || boxes.length > 0,
    fromFile,
  };
}

/** A screenshot of the page as it is now. */
export async function takeScreenshot(
  options: CaptureOptions = {},
): Promise<Shot> {
  const { canvas } = await captureViewport(options);
  return shotFrom(canvas, canvas, { fromFile: false });
}

/**
 * "Choose an image instead": the file drawn onto a canvas and encoded
 * again, which leaves its metadata (EXIF, location) behind. Null when the
 * browser can't read it as an image.
 */
export async function shotFromFile(file: File): Promise<Shot | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const size = fitImage({ width: bitmap.width, height: bitmap.height });
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, size.width, size.height);
  bitmap.close();
  return shotFrom(canvas, canvas, { fromFile: true });
}

/** The editor's result: `source` cropped, with boxes painted over it. */
export async function editShot(
  shot: Shot,
  crop: Rect | null,
  boxes: readonly Rect[],
): Promise<Shot> {
  const edits = applyEdits(
    { width: shot.source.width, height: shot.source.height },
    crop,
    boxes,
  );
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(edits.crop.width));
  out.height = Math.max(1, Math.round(edits.crop.height));
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  ctx.drawImage(
    shot.source,
    edits.crop.x,
    edits.crop.y,
    edits.crop.width,
    edits.crop.height,
    0,
    0,
    out.width,
    out.height,
  );
  ctx.fillStyle = "#000";
  for (const b of edits.boxes) ctx.fillRect(b.x, b.y, b.width, b.height);
  return shotFrom(shot.source, out, { fromFile: shot.fromFile, crop, boxes });
}

/** A crop of `canvas` as its own image (a pinned element's close-up). */
export async function cropToImage(
  canvas: HTMLCanvasElement,
  crop: Rect,
): Promise<FeedbackImage | undefined> {
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(crop.width));
  out.height = Math.max(1, Math.round(crop.height));
  out
    .getContext("2d")
    ?.drawImage(
      canvas,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      out.width,
      out.height,
    );
  try {
    const { blob, type } = await encodeCanvas(out);
    return { type, data: await base64Of(blob) };
  } catch {
    return undefined;
  }
}

export function releaseShot(shot: Shot | null): void {
  if (shot) URL.revokeObjectURL(shot.url);
}

/** A blob's bytes as base64, for the JSON body. */
export function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/**
 * The editor's canvas: the image, its boxes in solid black, and the crop
 * (or the one being dragged) with everything outside it dimmed.
 */
export function paintEdits(
  canvas: HTMLCanvasElement,
  source: HTMLCanvasElement,
  crop: Rect | null,
  boxes: readonly Rect[],
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0);
  ctx.fillStyle = "#000";
  for (const b of boxes) ctx.fillRect(b.x, b.y, b.width, b.height);
  if (!crop) return;
  ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
  const { width, height } = canvas;
  ctx.fillRect(0, 0, width, crop.y);
  ctx.fillRect(0, crop.y + crop.height, width, height - crop.y - crop.height);
  ctx.fillRect(0, crop.y, crop.x, crop.height);
  ctx.fillRect(
    crop.x + crop.width,
    crop.y,
    width - crop.x - crop.width,
    crop.height,
  );
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = Math.max(2, width / 600);
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(crop.x, crop.y, crop.width, crop.height);
  ctx.setLineDash([]);
}
