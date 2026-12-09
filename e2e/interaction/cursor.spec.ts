import { expect, type Page, test } from "@playwright/test";

// The pointer cursor on everything you can press (docs/RULES.md, P1–P3), on
// every product's first page, signed out, on `pnpm dev:mock`: every
// interactive element shows the pointer, a disabled one shows not-allowed,
// and nothing pressable is a bare div or span with an onclick of its own.
// The rule lives in src/styles.css's base layer; this is what enforces it.

/** The interactive roles styles.css gives the pointer (keep the two in step). */
const INTERACTIVE = [
  "button",
  '[role="button"]',
  "a[href]",
  "select",
  "summary",
  "label[for]",
  "label:has(input[type=checkbox],input[type=radio])",
  "input[type=checkbox]",
  "input[type=radio]",
  "input[type=range]",
  "input[type=file]",
  "input[type=color]",
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="option"]',
  '[role="radio"]',
  '[role="checkbox"]',
  '[role="switch"]',
  '[role="link"]',
  '[data-slot$="trigger"]',
  "[onclick]",
].join(", ");

/**
 * Cursors a control may choose on purpose instead of the pointer: a drag
 * handle's grab, a resize edge's arrows. Never `auto` or `default`.
 */
const DELIBERATE =
  /^(?:grab|grabbing|move|[a-z]{1,4}-resize|col-resize|row-resize)$/;

interface Found {
  what: string;
  cursor: string;
  disabled: boolean;
  textField: boolean;
}

/** Every interactive element on the page, with its computed cursor. */
function collect(page: Page) {
  return page.evaluate((selector) => {
    const textInput =
      /^(?:text|search|email|url|tel|password|number|date|time|datetime-local|month|week)$/;
    return [...document.querySelectorAll<HTMLElement>(selector)].map(
      (el): Found => {
        const label =
          el.getAttribute("aria-label") ??
          el.textContent?.trim().replace(/\s+/g, " ").slice(0, 40) ??
          "";
        const slot = el.dataset.slot ? `[data-slot=${el.dataset.slot}]` : "";
        const role = el.getAttribute("role");
        return {
          what: `<${el.tagName.toLowerCase()}${role ? ` role=${role}` : ""}${slot}> "${label}"`,
          cursor: getComputedStyle(el).cursor,
          disabled: el.matches(
            ':disabled, [aria-disabled="true"], [data-disabled]',
          ),
          textField:
            el instanceof HTMLTextAreaElement ||
            el.isContentEditable ||
            (el instanceof HTMLInputElement && textInput.test(el.type)),
        };
      },
    );
  }, INTERACTIVE);
}

/** What's wrong with each element's cursor, if anything. */
function wrong(found: Found[]): string[] {
  return found.flatMap((f) => {
    const ok = f.disabled
      ? f.cursor === "not-allowed"
      : f.textField
        ? f.cursor === "text" || f.cursor === "auto"
        : f.cursor === "pointer" || DELIBERATE.test(f.cursor);
    return ok ? [] : [`${f.what}: ${f.cursor}`];
  });
}

/** Pressable divs and spans: a bug, they should be buttons or links. */
function pressableNonControls(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("div[onclick], span[onclick]")]
      .filter((el) => !el.closest("[role]"))
      .map((el) => el.outerHTML.slice(0, 120)),
  );
}

/** Opens a page and waits until its interactive elements stop arriving. */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.locator("main").first()).toBeVisible();
  let last = -1;
  await expect
    .poll(
      async () => {
        const count = await page.locator(INTERACTIVE).count();
        const settled = count > 0 && count === last;
        last = count;
        return settled;
      },
      { intervals: [250, 250, 500, 500, 1000] },
    )
    .toBe(true);
}

for (const path of ["/schedule", "/plan", "/chat", "/todo", "/reviews", "/"]) {
  test(`every control on ${path} shows the pointer`, {
    tag: "@critical",
  }, async ({ page }) => {
    await open(page, path);
    const found = await collect(page);
    expect(found.length, "the page has controls to check").toBeGreaterThan(0);
    expect(wrong(found)).toEqual([]);
    expect(await pressableNonControls(page)).toEqual([]);
  });
}

test("a disabled control shows not-allowed, a field the text cursor", {
  tag: "@critical",
}, async ({ page }) => {
  await open(page, "/schedule");
  const cursors = await page.evaluate(() => {
    const host = document.createElement("div");
    host.innerHTML = `
      <button type="button" id="on">On</button>
      <button type="button" id="off" disabled>Off</button>
      <div role="button" id="soft-off" aria-disabled="true">Soft off</div>
      <input type="text" id="field" aria-label="Field" />`;
    document.body.append(host);
    const cursor = (id: string) => {
      const el = document.getElementById(id);
      return el ? getComputedStyle(el).cursor : "missing";
    };
    const out = {
      on: cursor("on"),
      off: cursor("off"),
      softOff: cursor("soft-off"),
      field: cursor("field"),
    };
    host.remove();
    return out;
  });
  expect(cursors).toEqual({
    on: "pointer",
    off: "not-allowed",
    softOff: "not-allowed",
    field: expect.stringMatching(/^(?:text|auto)$/),
  });
});
