import { expect, type Page, test } from "@playwright/test";
import { scheduleCalendar } from "../schedule-calendar";
import { inspectCursors } from "../screens/checks";

// The pointer cursor on everything you can press (docs/RULES.md §7), on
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
  '[data-slot$="trigger"]:not([data-slot="tooltip-trigger"])',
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
          // A tooltip's wrapper around a disabled control is disabled too,
          // and so is a label whose control is (its cursor follows it).
          disabled: [
            el,
            el instanceof HTMLLabelElement && el.htmlFor
              ? document.getElementById(el.htmlFor)
              : null,
          ].some((it) =>
            it?.matches(
              ':disabled, [aria-disabled="true"], [data-disabled], [data-slot$="trigger"]:has(> :disabled, > [aria-disabled="true"])',
            ),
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
      <span data-slot="tooltip-trigger" id="wrapper"><button type="button" disabled>Wrapped</button></span>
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
      wrapper: cursor("wrapper"),
      field: cursor("field"),
    };
    host.remove();
    return out;
  });
  expect(cursors).toEqual({
    on: "pointer",
    off: "not-allowed",
    softOff: "not-allowed",
    wrapper: "not-allowed",
    field: expect.stringMatching(/^(?:text|auto)$/),
  });
});

test("a block form's Add block, disabled until there's a label, shows not-allowed", {
  tag: "@critical",
}, async ({ page }) => {
  await page.goto("/schedule/block/new?demo=1");
  const form = page.getByRole("form", { name: "Add block" });
  const add = form.getByRole("button", { name: "Add block" });
  await expect(add).toBeDisabled();
  // The button and the wrapper that carries its tooltip, and everything
  // between them and the pointer.
  const cursors = await add.evaluate((button) => {
    const out: string[] = [];
    for (
      let el: Element | null = button;
      el && el.tagName !== "FORM";
      el = el.parentElement
    )
      if (el.matches('button, [data-slot$="trigger"]'))
        out.push(getComputedStyle(el).cursor);
    return out;
  });
  expect(cursors.length).toBeGreaterThan(1);
  expect(new Set(cursors)).toEqual(new Set(["not-allowed"]));
  expect(wrong(await collect(page))).toEqual([]);
});

test("words with only a tooltip keep the default cursor", {
  tag: "@critical",
}, async ({ page }) => {
  await open(page, "/schedule");
  const stray = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-slot="tooltip-trigger"]')]
      .filter(
        (el) =>
          !el.matches(
            'button, a[href], input, select, textarea, summary, label, [role], [tabindex]:not([tabindex="-1"]), [data-slot$="trigger"]:has(> :disabled, > [aria-disabled="true"])',
          ),
      )
      .filter((el) => getComputedStyle(el).cursor === "pointer")
      .map((el) => el.outerHTML.slice(0, 100)),
  );
  expect(stray).toEqual([]);
});

test("Generate's labels and the open plan's tab show the pointer edge to edge", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the sidebar and the bar's tabs at 1440");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  await page
    .getByRole("navigation", { name: "Sidebar tabs" })
    .getByRole("button", { name: /^Generate/ })
    .click();
  // A label tied to its control presses it, so it's pointer too.
  const filters = page.getByTestId("gen-filters");
  await expect(filters).toBeVisible({ timeout: 20_000 });
  for (const words of ["No classes before", "Days off"]) {
    const label = filters.locator("label", { hasText: words }).first();
    expect(await label.evaluate((l) => getComputedStyle(l).cursor), words).toBe(
      "pointer",
    );
  }
  // Under More filters, a label whose switch is off-limits says so too.
  await page.getByRole("button", { name: /^More filters/ }).click();
  expect(wrong(await collect(page))).toEqual([]);
  const prefer = page.locator("label", { hasText: /^Prefer$/ });
  expect(await prefer.evaluate((l) => getComputedStyle(l).cursor)).toBe(
    "pointer",
  );
  await prefer.click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");

  // Across the open plan's tab, every x on its middle line lands on
  // something pressable: no strip of it shows the arrow.
  const tab = page
    .locator('[data-slot="app-bar"] li[data-glide-item]')
    .filter({ has: page.locator("[aria-current=true]") })
    .filter({ visible: true })
    .first();
  const dead = await tab.evaluate((li) => {
    const box = li.getBoundingClientRect();
    const out: number[] = [];
    for (const dy of [-6, 0, 6])
      for (let x = Math.ceil(box.left) + 3; x < box.right - 3; x++) {
        const hit = document.elementFromPoint(x, box.top + box.height / 2 + dy);
        if (!hit || getComputedStyle(hit).cursor !== "pointer")
          out.push(Math.round(x - box.left));
      }
    return out;
  });
  expect(dead).toEqual([]);
});

// Review r10 (docs/RULES.md §7): Plan's course rows showed `grab` though a
// click opens the course's details. A row that opens on click shows the
// pointer across it, round its ⋯ too; there's no drag handle to grab.
test("Plan's course rows show the pointer, never grab", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a pointer's cursor, on a desktop");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan?demo=1");
  const rows = page.locator("li[data-entry-id]");
  await expect(rows.first()).toBeVisible();
  const off = await rows.evaluateAll((lis) =>
    lis.slice(0, 6).flatMap((li) => {
      const box = li.getBoundingClientRect();
      const out: string[] = [];
      // Inside the row's 10px corners, every 2px.
      for (const dy of [-6, 0, 6])
        for (let x = Math.ceil(box.left) + 4; x < box.right - 4; x += 2) {
          const hit = document.elementFromPoint(
            x,
            box.top + box.height / 2 + dy,
          );
          const cursor = hit ? getComputedStyle(hit).cursor : "none";
          if (cursor !== "pointer")
            out.push(`${Math.round(x - box.left)},${dy}: ${cursor}`);
        }
      if (getComputedStyle(li).cursor.startsWith("grab"))
        out.push(`row: ${getComputedStyle(li).cursor}`);
      return out;
    }),
  );
  expect(off).toEqual([]);
});

// The Screens gate also looks for words you can press that aren't a control,
// by the click handler React keeps on them (e2e/screens/checks.ts). That's
// React's own private key: here it finds one of each kind, so a change of it
// fails rather than finding nothing to check.
test("the Screens check sees a handler on plain words, and skips what only hears its items", async ({
  page,
}) => {
  await page.goto("/schedule/courses?demo=1");
  await expect(scheduleCalendar(page)).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => {
    const key = Object.keys(document.querySelector("main") ?? {}).find((k) =>
      k.startsWith("__reactProps$"),
    );
    if (!key) throw new Error("React keeps its props under another key");
    const add = (name: string, attributes: Record<string, string>) => {
      const el = document.createElement("div");
      el.textContent = name;
      for (const [k, v] of Object.entries(attributes)) el.setAttribute(k, v);
      Object.assign(el, { [key]: { onClick: () => undefined } });
      document.body.append(el);
    };
    add("Plain words", {});
    add("A menu", { role: "menu" });
    add("A clickable group", { role: "group" });
    add("Only a tooltip", { "data-slot": "tooltip-trigger" });
    add("Pressed, with a tooltip", {
      "data-slot": "tooltip-trigger",
      "data-presses": "",
    });
  });
  const seen = (await page.evaluate(inspectCursors))
    .filter((shown) => shown.handler)
    .map((shown) => shown.element);
  expect(seen).toContain('div "Plain words"');
  expect(seen).toContain('div "Pressed, with a tooltip"');
  // Another container's role is no excuse: a card can have one.
  expect(seen).toContain('div "A clickable group"');
  expect(seen).not.toContain('div "A menu"');
  expect(seen).not.toContain('div "Only a tooltip"');
});
