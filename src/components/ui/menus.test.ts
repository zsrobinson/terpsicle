import { describe, expect, it } from "vitest";

// Menus on a phone are sheets (docs/decisions.md, "Base UI for every
// primitive, styled in Ink", and "Menus are ActionMenus"): feature code
// builds every menu from the kit's ActionMenu (a button's menu) and
// ActionContextMenu (a row's right-click and long-press menu), which are a
// menu from `md` up and a sheet below. A raw dropdown or context menu would
// be a small desktop popup under a finger. The guards read the source, as
// brand/integration-label.test.tsx's do.

/** The app's source, without its tests. */
const SOURCES = import.meta.glob<string>(
  ["/src/**/*.{ts,tsx}", "!/src/**/*.test.{ts,tsx}"],
  { query: "?raw", import: "default", eager: true },
);

const TEST_SOURCES = import.meta.glob<string>("/src/routes/**/*.test.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Code without its comments, which may name the modules freely. */
function code(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
}

/** The function each call of `name` in `text` is written in. */
function callers(text: string, name: string): string[] {
  const source = code(text);
  return [...source.matchAll(new RegExp(`\\b${name}\\(`, "g"))]
    .filter(({ index }) => !source.slice(0, index).endsWith("function "))
    .map(
      ({ index }) =>
        [
          ...source.slice(0, index).matchAll(/^(?:export )?function (\w+)/gm),
        ].at(-1)?.[1] ?? "the module",
    );
}

/** An import of a menu that's the same popup at every width. */
const RAW_MENU =
  /from\s+["'](?:[^"']*\/)?(?:dropdown-menu|context-menu)["']|from\s+["']@base-ui\/react(?:\/(?:menu|context-menu|menubar))?["']/;

const ACTION_MENU = "/src/components/ui/action-menu.tsx";
const DROPDOWN_MENU = "/src/components/ui/dropdown-menu.tsx";

/**
 * Reviews may move to PlanetTerp (the owner is deciding, 2026-10-04), so its
 * "Write a review" menu stays the kit's DropdownMenu until that's settled.
 */
const FROZEN = "/src/features/reviews/";

describe("menus", () => {
  it("finds the files they guard", () => {
    expect(Object.keys(SOURCES)).toContain(ACTION_MENU);
    expect(Object.keys(SOURCES)).toContain(
      "/src/features/chat/message-row.tsx",
    );
    // The pattern catches each way of reaching a raw menu.
    for (const line of [
      'import { DropdownMenu } from "~/ui/dropdown-menu";',
      'import { DropdownMenu } from "./dropdown-menu";',
      'import { Menu } from "@base-ui/react/menu";',
      'import { ContextMenu } from "@base-ui/react/context-menu";',
      'import { Menu } from "@base-ui/react";',
    ])
      expect(line).toMatch(RAW_MENU);
    expect('import { ActionMenu } from "~/ui/action-menu";').not.toMatch(
      RAW_MENU,
    );
  });

  it("are ActionMenus everywhere but the kit's own two", () => {
    const raw = Object.entries(SOURCES)
      .filter(([path]) => path !== ACTION_MENU && path !== DROPDOWN_MENU)
      .filter(([path]) => !path.startsWith(FROZEN))
      .filter(([, text]) => RAW_MENU.test(code(text)))
      .map(([path]) => path);
    expect(raw).toEqual([]);
  });

  // src/features/schedule/README.md, "Speed": measuring the bar lays the page
  // out, and a list has a menu per row. A portal renders its positioner only
  // while the popup is open, so that's the one place it's asked.
  it("measure nothing while they're closed", () => {
    const measuring = Object.entries(SOURCES).flatMap(([path, text]) =>
      callers(text, "underBar").map((caller) => `${path}: ${caller}`),
    );
    expect(measuring.length).toBeGreaterThan(0);
    expect(measuring.filter((m) => !m.endsWith("Positioner"))).toEqual([]);
  });

  // docs/COHESION.md, "Click first, right-click as a shortcut": a right-click
  // menu is an extra for whoever reaches for it, never the only way. Each
  // one's actions are also on something you can see and click, by the same
  // names in the same order. A new right-click menu lands here with where
  // its visible twin is.
  it("each right-click menu has a visible twin", () => {
    const TWINS: Record<string, string> = {
      // The row's ⋯ (CourseMenu), and on a block the tool strip (block-tools).
      "/src/features/courses/course-menu.tsx": "export function CourseMenu",
      // An item's ⋯ on its card or row (TaskMenu).
      "/src/features/todo/task-menu.tsx": "TaskMenuItems",
      // A course row's ⋯ in the week by course (CourseMenu) holds the same
      // CourseMenuItems.
      "/src/features/todo/sidebar.tsx": "function CourseMenu(",
      // The hover toolbar: React, Reply, then ⋯ with the rest.
      "/src/features/chat/message-row.tsx": "function Toolbar",
      // The room's Options in its top bar; opening it marks it read.
      "/src/features/chat/room-menu.tsx": "export function RoomMenu",
      // A Plan course's ⋯ (BlockMenu) holds the same BlockMenuItems. Touch
      // has no ⋯ there: see the next test.
      "/src/features/four-year/block.tsx": "function BlockMenu(",
      // A semester's ⋯ in its header holds the same SemesterMenuItems.
      "/src/features/four-year/board.tsx": "function SemesterMenu(",
      // A schedule tab's: the one ⋯ after the tabs (ScheduleMenu) holds the
      // same ScheduleActions, for the open schedule (the owner, review
      // round 13); right-click on a tab offers them for that tab.
      "/src/features/schedule/plan-tabs.tsx": "function ScheduleMenu(",
      // The kit's own showcase.
      "/src/features/admin/kit-page.tsx": "ActionMenu",
    };
    const users = Object.entries(SOURCES)
      .filter(([path]) => path !== ACTION_MENU)
      .filter(([, text]) => /<ActionContextMenu\b/.test(code(text)))
      .map(([path]) => path)
      .sort();
    expect(users).toEqual(Object.keys(TWINS).sort());
    for (const [path, twin] of Object.entries(TWINS))
      expect(SOURCES[path], `${path}'s visible twin`).toContain(twin);
  });

  // docs/RULES.md §8: touch shows a row's ⋯, unless tapping the row opens a
  // place with the same actions. Whether it does is behavior, so the row's
  // own test opens both and looks for each of the menu's items; a row that
  // hides its ⋯ lands here with that test.
  it("a row with no ⋯ on touch has a test that its tap opens the same actions", () => {
    const TESTS: Record<string, readonly [file: string, test: string]> = {
      "/src/features/four-year/block.tsx": [
        "/src/routes/_app/plan.test.tsx",
        "a tap opens what the row's menu does",
      ],
    };
    const hidden = Object.entries(SOURCES)
      .filter(([, text]) =>
        /data-row-menu=""[^>]*pointer-coarse:hidden/.test(code(text)),
      )
      .map(([path]) => path);
    expect(hidden).toEqual(Object.keys(TESTS));
    for (const [file, test] of Object.values(TESTS))
      expect(TEST_SOURCES[file], file).toContain(test);
  });
});
