# shadcn/ui "Rhea" (base-rhea): source-of-truth summary

Fetched 2026-12-09. Everything below is copied from files in `rhea/raw/`. Computed px values assume a 16px root font size. Anything I could not read is marked **UNREAD**.

## Sources and fetch status

| What | URL | Result |
|---|---|---|
| 35 components + `label`, `utils`, `style`, `index` | `https://ui.shadcn.com/r/styles/base-rhea/<name>.json` | all HTTP 200 |
| Registry index | `https://ui.shadcn.com/r/styles/base-rhea/registry.json` | 200 (221 items) |
| Global index | `https://ui.shadcn.com/r/index.json` | 200 |
| Luma / Nova comparisons (button, card, input, badge, style, index) | `https://ui.shadcn.com/r/styles/base-{luma,nova}/<name>.json` | all 200 |
| Theme as the CLI installs it | `https://ui.shadcn.com/init?base=base&style=rhea&baseColor=neutral&theme=neutral&iconLibrary=lucide&font=inter&menuAccent=subtle&menuColor=default&radius=default&template=next` | 200 → `raw/base-rhea/init.json` |
| Font | `https://ui.shadcn.com/r/styles/base-rhea/font-inter.json` | 200 |
| Upstream style CSS (the `cn-*` class map per slot) | `github.com/shadcn-ui/ui` `apps/v4/registry/styles/style-{rhea,luma,nova}.css` | 200 |
| Preset config, radius scale | `apps/v4/registry/config.ts`, `themes.ts`, `styles.tsx`, `packages/registry/src/updaters/update-css-vars.ts`, `packages/shadcn/src/tailwind.css` | 200 |
| Launch notes | `apps/v4/content/docs/changelog/2026-05-rhea.mdx` | 200 |

The CLI step (`npx shadcn view/add --dry-run`) wasn't needed; the registry served everything.

Files: raw JSON is in `rhea/raw/base-{rhea,luma,nova}/` and GitHub files are in `rhea/raw/github/`. The component `.tsx` extracted from the JSON is in `rhea/src/`, and the per-slot class dumps are in `rhea/extracted/`.

## 0. The owner's preset: `b27GcrRo`

Decoded 2026-12-10 with shadcn's own codec, `decodePreset` in `packages/registry/src/preset/preset.ts` (github.com/shadcn-ui/ui, last commit to that file `05e734641b76aec67a1bed32b0ef9fee28a02047`; copied to `raw/github/preset.ts`). The leading `b` is format v2; the rest is base62 for a bit-packed integer, one field after another in `PRESET_FIELDS_V2` order. Re-encoding the decoded config with `encodePreset` gives `b27GcrRo` again.

| Option | Value | Where it comes from |
|---|---|---|
| style | `rhea` | the preset code |
| base | `base` (so `base-rhea`) | not in the code: `/create` reads `?base=` and defaults to `"base"` (`apps/v4/app/(app)/(create)/lib/parse-config.ts`, copied to `raw/github/create-parse-config.ts`) |
| baseColor | `neutral` | the preset code |
| theme | `neutral` | the preset code |
| chartColor | `neutral` | the preset code |
| radius | **`default`** (the theme's `--radius: 0.625rem`) | the preset code |
| menuAccent | `subtle` | the preset code |
| menuColor | `default` | the preset code |
| font | `inter` | the preset code |
| fontHeading | `inherit` | the preset code |
| iconLibrary | `lucide` | the preset code |
| pointer | `false` | not in the code: `/create` reads `?pointer=true`, and it's off otherwise |

This is exactly shadcn/create's `base-rhea` preset (section 1). The radius is `default`, so our `--radius` stays 0.625rem. Terpsicle turns the pointer on anyway, as a deliberate choice (docs/RULES.md, P1).

## 1. Style entry and theme (cssVars)

- **The `style` / `index` registry:style item has `"cssVars": {}`, so it is empty.** It only adds `@import "tw-animate-css"`, `@import "shadcn/tailwind.css"`, plus `@layer base { * { @apply border-border outline-ring/50 } body { @apply bg-background text-foreground } }`.
- The theme comes from the **preset** instead (`config.ts`, `PRESETS` → `base-rhea`): `baseColor: "neutral"`, `theme: "neutral"`, `chartColor: "neutral"`, `iconLibrary: "lucide"`, `font: "inter"`, `fontHeading: "inherit"`, `menuAccent: "subtle"`, `menuColor: "default"`, `radius: "default"`. Rhea is also the `DEFAULT_CONFIG` style for shadcn/create (`base: "base", style: "rhea"`).
- `/init` payload `cssVars`, copied exactly:
  - `theme`: `--font-heading: var(--font-sans)`
  - `light`: `background: oklch(1 0 0)`, `foreground: oklch(0.145 0 0)`, `card: oklch(1 0 0)`, `card-foreground: oklch(0.145 0 0)`, `popover: oklch(1 0 0)`, `popover-foreground: oklch(0.145 0 0)`, `primary: oklch(0.205 0 0)`, `primary-foreground: oklch(0.985 0 0)`, `secondary: oklch(0.97 0 0)`, `secondary-foreground: oklch(0.205 0 0)`, `muted: oklch(0.97 0 0)`, `muted-foreground: oklch(0.556 0 0)`, `accent: oklch(0.97 0 0)`, `accent-foreground: oklch(0.205 0 0)`, `destructive: oklch(0.577 0.245 27.325)`, `border: oklch(0.922 0 0)`, `input: oklch(0.922 0 0)`, `ring: oklch(0.708 0 0)`, `chart-1..5: oklch(0.87 0 0) / oklch(0.556 0 0) / oklch(0.439 0 0) / oklch(0.371 0 0) / oklch(0.269 0 0)`, **`radius: 0.625rem`**, `sidebar: oklch(0.985 0 0)`, `sidebar-foreground: oklch(0.145 0 0)`, `sidebar-primary: oklch(0.205 0 0)`, `sidebar-primary-foreground: oklch(0.985 0 0)`, `sidebar-accent: oklch(0.97 0 0)`, `sidebar-accent-foreground: oklch(0.205 0 0)`, `sidebar-border: oklch(0.922 0 0)`, `sidebar-ring: oklch(0.708 0 0)`
  - `dark`: `background: oklch(0.145 0 0)`, `foreground: oklch(0.985 0 0)`, `card: oklch(0.205 0 0)`, `card-foreground: oklch(0.985 0 0)`, `popover: oklch(0.205 0 0)`, `popover-foreground: oklch(0.985 0 0)`, `primary: oklch(0.922 0 0)`, `primary-foreground: oklch(0.205 0 0)`, `secondary: oklch(0.269 0 0)`, `secondary-foreground: oklch(0.985 0 0)`, `muted: oklch(0.269 0 0)`, `muted-foreground: oklch(0.708 0 0)`, `accent: oklch(0.269 0 0)`, `accent-foreground: oklch(0.985 0 0)`, `destructive: oklch(0.704 0.191 22.216)`, `border: oklch(1 0 0 / 10%)`, `input: oklch(1 0 0 / 15%)`, `ring: oklch(0.556 0 0)`, `chart-1..5` same as light, `sidebar: oklch(0.205 0 0)`, `sidebar-foreground: oklch(0.985 0 0)`, `sidebar-primary: oklch(0.488 0.243 264.376)`, `sidebar-primary-foreground: oklch(0.985 0 0)`, `sidebar-accent: oklch(0.269 0 0)`, `sidebar-accent-foreground: oklch(0.985 0 0)`, `sidebar-border: oklch(1 0 0 / 10%)`, `sidebar-ring: oklch(0.556 0 0)`
- **Font:** `font-inter` → `family: 'Inter Variable', sans-serif`, `variable: --font-sans`, dependency `@fontsource-variable/inter`. Headings inherit `--font-sans`; components mark headings with the `cn-font-heading` class.
- **Spacing:** the style overrides no `--spacing`, so the Tailwind default scale applies (1 unit = 0.25rem = 4px). The changelog says this was deliberate: compactness comes from component sizes, not from `--spacing`.
- **Radius options** in create (`RADII`): default (theme value, 0.625rem) / none `0` / small `0.45rem` / medium `0.625rem` / large `0.875rem`. Rhea uses `default`, so `--radius` is 0.625rem (10px).
- **Pointer cursor option:** `pointer` defaults to `false`. When true, the CLI adds `button:not(:disabled), [role="button"]:not(:disabled) { cursor: pointer }` to `@layer base`. The base-rhea preset does not enable it.

### Radius mapping (from `update-css-vars.ts`, written into `@theme inline`)

| Utility | Source definition | px at `--radius: 0.625rem` |
|---|---|---|
| `rounded-sm` | `calc(var(--radius) * 0.6)` | 6px |
| `rounded-md` | `calc(var(--radius) * 0.8)` | 8px |
| `rounded-lg` | `var(--radius)` | 10px |
| `rounded-xl` | `calc(var(--radius) * 1.4)` | 14px |
| `rounded-2xl` | `calc(var(--radius) * 1.8)` | 18px |
| `rounded-3xl` | `calc(var(--radius) * 2.2)` | 22px |
| `rounded-4xl` | `calc(var(--radius) * 2.6)` | 26px |
| `rounded-[min(var(--radius-4xl),24px)]` | arbitrary | min(26, 24) = **24px** |
| `rounded-[5px]`, `rounded-[2px]` | arbitrary | 5px, 2px |
| `rounded-full` | Tailwind default | 9999px |

**Sidebar caveat:** `SidebarHeader` and `SidebarContent` set `[--radius:var(--radius-xl)]`, which sets `--radius` to 14px inside them. So `rounded-xl` there is 14 × 1.4 = **19.6px**, and `SidebarFooter` (no override) stays at 14px. I worked that out from the CSS; I didn't see it rendered. On the 28–32px-tall sidebar rows, both values render as a full pill.

**Effective shape.** CSS clamps a corner radius to half the box height, so many Rhea controls render as full pills without using `rounded-full`:

- Button, input, select trigger, native select, toggle, tabs list and menubar are all `rounded-2xl` (18px) and 32px tall or less, so they render as pills.
- Badges are 20px tall, so they are pills.
- Menu, select and combobox items are `rounded-xl` (14px) at a `min-h-7` (28px) single line, so they are pills too.

## 2. Per-component radius and size (summary; verbatim classes are in section 8)

| Component / slot | Radius class → px | Size facts (verbatim tokens) |
|---|---|---|
| Button root | `rounded-2xl` → 18px | `text-sm font-medium`, default icon `size-4` (16px). **default** `h-8 gap-1.5 px-3` (32px / 6px / 12px; next to an inline icon pr/pl-2.5 = 10px). **xs** `h-6 gap-1 px-2.5 text-xs`, icon `size-3` (24px / 4px / 10px / 12px icon; pr/pl-2 next to icon). **sm** `h-7 gap-1 px-3` (28px; pr/pl-2). **lg** `h-9 gap-1.5 px-4` (36px / 16px; pr/pl-3). **icon** `size-8`, **icon-xs** `size-6` (icon `size-3`), **icon-sm** `size-7`, **icon-lg** `size-9` |
| Input | `rounded-2xl` → 18px | `h-8 px-2.5 py-1 text-base md:text-sm`, fill `bg-input/50`, transparent border |
| Textarea | `rounded-2xl` → 18px | `min-h-16 px-2.5 py-2 text-base md:text-sm`, `resize-none` |
| Select trigger | `rounded-2xl` → 18px | `gap-1.5 px-3 py-2 text-sm`, `data-[size=default]:h-8`, `data-[size=sm]:h-7`, icon `size-4` |
| Select content | `rounded-2xl` → 18px | `min-w-36`, `shadow-lg ring-1 ring-foreground/5`; the group carries the padding (`p-1`) |
| Select item | `rounded-xl` → 14px | `min-h-7 gap-2 py-1.5 pr-8 pl-2 text-sm`, icon `size-4` |
| Native select | `rounded-2xl` → 18px | `h-8 py-1 pr-8 pl-2.5 text-sm`, `data-[size=sm]:h-7`; chevron `right-2.5 size-4` |
| Combobox content / item | 18px / `rounded-xl` 14px | content `min-w-[calc(var(--anchor-width)+--spacing(7))]`, list `p-1`; item `min-h-7 gap-2 py-1.5 pr-8 pl-2 text-sm` |
| Combobox chips / chip | 18px / 18px | chips `min-h-8 gap-1 px-2.5 py-1`; chip `h-[calc(--spacing(5.25))]` (21px) `px-1.5 text-xs font-medium` |
| Card | `rounded-[min(var(--radius-4xl),24px)]` → 24px | `--card-spacing: --spacing(5)` (20px), `data-[size=sm]` gives 16px; gap and py = card spacing; `shadow-sm ring-1 ring-foreground/5`; title `text-base font-medium` |
| Badge | `rounded-2xl` → 18px (pill at h-5) | `h-5 gap-1 px-2 py-0.5 text-xs font-medium`, icon `size-3!` |
| Toggle | `rounded-2xl` → 18px | default `h-8 min-w-8 px-2.5`; sm `h-7 min-w-7 px-2.5`; lg `h-9 min-w-9 px-2.5`; `gap-1 text-sm font-medium`, icon `size-4` |
| Toggle group | `rounded-2xl` on the outer ends when `spacing=0` | gap = `--spacing(var(--gap))` |
| Tabs list / trigger | `rounded-2xl` → 18px / 18px | list `h-8 p-[3px]` (vertical `p-1`); trigger `h-[calc(100%-1px)] gap-1.5 px-1.5 py-0.5 text-sm font-medium`, icon `size-4`; `line` variant is `rounded-none` |
| Dropdown / context / menubar content | `rounded-2xl` → 18px | `p-1`; dropdown `min-w-32`, context and menubar `min-w-36`, sub-content `min-w-[96px]` (menubar sub `min-w-32`) |
| Menu items (all three menus) | `rounded-xl` → 14px | `min-h-7 gap-2 px-2 py-1.5 text-sm`, icon `size-4`; inset `pl-7`; label `px-2 py-1 text-xs` (menubar label is `text-sm`); shortcut `text-xs tracking-widest` |
| Popover | `rounded-3xl` → 22px | `w-72 gap-4 p-4 text-sm` |
| Tooltip | `rounded-xl` → 14px | `gap-1.5 px-3 py-1.5 text-xs`, `bg-foreground text-background`; arrow `size-2.5 rounded-[2px]`; kbd inside `rounded-lg` |
| Dialog | 24px | `gap-6 p-6 sm:max-w-md`, overlay `bg-black/30` + `backdrop-blur-sm`; close is Button `variant="ghost" size="icon-sm"` with `absolute top-4 right-4 bg-secondary` |
| Sheet | none on the panel | header and footer `p-6`; close is ghost `icon-sm` at `top-4 right-4 bg-secondary` |
| Drawer | 24px | inset `--spacing(2)` (8px); header `p-4 pb-0`; footer `p-4 pt-0`; handle `after:rounded-full` |
| Sidebar | buttons `rounded-xl` (19.6px inside header/content); floating container and inset `rounded-2xl` → 18px | menu button default `h-8 text-sm px-3 py-2 gap-2`, sm `h-7 text-xs`, lg `h-12`; menu `gap-0.5`; group `p-2`; group label `h-8 px-3 text-xs`; sub-button `h-7 px-3` |
| Separator | none | `h-px` / `w-px`, `bg-border` |
| Checkbox | `rounded-[5px]` → 5px | `size-4`, check icon `size-3.5` (14px) |
| Radio item | `rounded-2xl` (renders as a circle at size-4) | `size-4`; dot `size-2` (`dark:size-2.5`) `rounded-full` |
| Switch | `rounded-2xl` (pill) | default `h-5 w-8`, thumb `size-4`; sm `h-4 w-6`, thumb `size-3`; `border-2` |
| Item | `rounded-2xl` → 18px | default `gap-3.5 px-4 py-3.5`; sm `gap-3.5 px-3.5 py-3`; xs `gap-2 px-2.5 py-2`; media image `size-10` (sm `size-8`, xs `size-6`), `rounded-xl` 14px (xs `rounded-lg` 10px) |
| Field | label card `rounded-2xl` → 18px | set and group `gap-6`; field `gap-3`; content `gap-1`; label-card inner `p-4` |
| Input group | `rounded-2xl` → 18px | `h-8`; addon `gap-2 py-1.5 text-sm`, inline `pl-2`/`pr-2`; button `rounded-2xl`, xs `h-6 rounded-xl px-1.5`, icon-xs `size-6 rounded-xl`, icon-sm `size-8` |
| Scroll area | thumb `rounded-full` | bar `w-2.5` / `h-2.5`, `p-px` |
| Accordion | `rounded-2xl` → 18px, outer bordered container | trigger `gap-6 p-4 text-sm font-medium`, icon `size-4`; content `px-4`, inner `pb-4` |
| Avatar | `rounded-full` | default `size-8`, sm `size-6`, lg `size-10` |
| Skeleton | `rounded-2xl` → 18px | n/a |
| Kbd | `rounded-lg` → 10px (pill at h-5) | `h-5 min-w-5 gap-1 px-1 text-xs font-medium`, icon `size-3` |
| Empty | `rounded-3xl` → 22px, `border-dashed` | `gap-4 p-12`; icon media `size-10 rounded-xl`, icon `size-5`; title `text-lg` |
| Alert | `rounded-2xl` → 18px | `gap-0.5 px-4 py-3 text-sm`, icon `size-4`, `gap-x-2.5` |
| Menubar | `rounded-2xl` → 18px | `h-8 p-[3px]`, bordered; trigger `px-1.5 py-[2px] text-sm font-medium rounded-2xl` |
| Collapsible | n/a | **No classes at all**: it's a pure primitive wrapper |

## 3. `rounded-full` (true pills) vs not

- **Literal `rounded-full`:** Avatar (root `after:` ring, image, fallback, badge), AvatarGroupCount, the RadioGroup indicator dot, the ScrollArea thumb, the Drawer swipe handle (`after:rounded-full`).
- **Not `rounded-full` but rendering as pills or circles** because the radius is at least half the height: Button (all sizes), Input, Select trigger, NativeSelect, InputGroup, Combobox chips and chip, Badge, Toggle, TabsList and TabsTrigger, Menubar and its trigger, Switch (`rounded-2xl`), Radio item (`rounded-2xl` on `size-4`), Kbd (`rounded-lg` on h-5), menu, select and combobox items (`rounded-xl` at 28px min height), sidebar menu buttons, and Tooltip (14px on a ~28px single line).
- **Clearly rounded rectangles:** Card, Dialog, Drawer (24px), Popover and Empty (22px), select, menu and combobox content panels, Alert, Accordion, Item, Skeleton and Textarea (18px), Checkbox (5px).
- **Square:** Sheet panel (no radius class), Separator.

## 4. `cursor-pointer`

- **`cursor-pointer` appears nowhere** in the 35 base-rhea component sources (grep of `rhea/src/` returns 0 hits), and nowhere in `style-rhea.css`.
- `cursor-default` is used on select, combobox, dropdown, context and menubar items, sub-triggers, and the select scroll buttons.
- `cursor-not-allowed` is used on disabled input, textarea, select trigger, native select, checkbox, radio, switch and label (`peer-disabled`), and on combobox chips that contain a disabled control.
- Other cursors: `cursor-text` on InputGroupAddon; `cursor-grab` / `active:cursor-grabbing` on the Drawer handle; `cursor-w-resize` / `cursor-e-resize` on SidebarRail.
- A pointer cursor exists only through the create-level `pointer` option (off by default; see section 1).

## 5. How groups are separated

- **Dropdown, context and menubar menus use lines:** `-mx-1 my-1 h-px bg-border/50` (half-opacity border colour, bleeding to the content edges past the `p-1`). Groups (`DropdownMenuGroup` etc.) carry no classes, so separation only happens where you place a Separator.
- **Select and combobox use full-opacity lines:** `-mx-1 my-1 h-px bg-border`. Each SelectGroup carries `scroll-my-1.5 p-1`.
- **Sidebar uses spacing, not lines:** SidebarContent `gap-2`, each SidebarGroup `p-2`, SidebarMenu `gap-0.5`. SidebarSeparator (`mx-2 w-auto bg-sidebar-border`) exists but you have to add it yourself. Sub-menus get a vertical line: `border-l border-sidebar-border`, plus `mx-3.5 px-2.5 py-0.5 gap-1`. On desktop the sidebar container has `border-r` (or `border-l`) except in floating and inset variants.
- **Item uses spacing:** ItemGroup `gap-4` (`gap-2.5` with sm, `gap-2` with xs). ItemSeparator is the Separator with `my-2`, and you add it yourself.
- **Accordion uses lines:** `not-last:border-b` between items inside a bordered `rounded-2xl` container, and the open item gets `bg-muted/50`.
- **Field uses spacing** (`gap-6`, nested groups `gap-4`). FieldSeparator is a line with optional centred text (`-my-2 h-5`).
- **Card:** a header or footer with `.border-b` / `.border-t` gets card-spacing padding. There's no built-in divider.

## 6. Selected and checked indicators

- **Toggle** shows selection with a fill, not an icon: `aria-pressed:bg-muted` (hover is also `bg-muted`). The outline variant adds `border border-input`.
- **ToggleGroupItem** adds `data-[state=on]:bg-muted`. That is a Radix attribute; under Base UI the fill comes from `aria-pressed:bg-muted` in `toggleVariants`. Whether Base UI also emits `data-state="on"` is **UNREAD** (I didn't check Base UI's source).
- **Dropdown and context menu checkbox and radio items** both show a **`CheckIcon`** (lucide) at the right: indicator `pointer-events-none absolute right-2`, item `pr-8`. The radio item uses a check, not a dot. The checked item gets no background change; only focus is filled (`focus:bg-accent`).
- **Menubar checkbox and radio items** show a **`CheckIcon` on the left:** `absolute left-1.5 flex size-4`, item `pl-7 pr-1.5`.
- **Select and combobox items** show a `CheckIcon` at the right (`absolute right-2 flex size-4`, item `pr-8`). Highlight is `focus:bg-accent` (select) or `data-highlighted:bg-accent` (combobox).
- **Checkbox:** unchecked is `bg-input/90` with a transparent border; checked is `bg-primary border-primary text-primary-foreground` with `CheckIcon` `size-3.5`.
- **Radio:** unchecked is `bg-input/90`; checked is `bg-primary` with a `bg-primary-foreground` dot (`size-2`, dark mode `size-2.5`, `rounded-full`).
- **Switch:** the track goes from `data-unchecked:bg-input/90` to `data-checked:bg-primary border-primary`; the thumb is `bg-background` (dark mode: `bg-foreground` unchecked, `bg-primary-foreground` checked) and translates `calc(100%-4px)`.
- **Tabs:** the active trigger is `data-active:bg-background text-foreground` (dark mode: `bg-input/30 border-input`). In the `line` variant an `after:` underline (`h-0.5 bg-foreground`, `bottom-[-5px]`) shows at `opacity-100`.
- **Sidebar menu button:** `data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground`.
- **Field label card:** `has-data-checked:bg-input/30`.

## 7. How Rhea differs from Luma and Nova

Rhea is literally "Luma but compact". The changelog says so ("A more compact Luma. Smaller spacing. Denser surfaces"), and `styles.tsx` describes it as "Like Luma but compact."

**Rhea vs Luma.**

- **Same surface treatment:**
  - Filled `bg-input/50` fields with transparent borders.
  - `ring-foreground/5` popovers with `shadow-lg`.
  - A `/30` focus ring.
  - The same neutral theme and 0.625rem `--radius`.
- **Every control is one step shorter:**
  - Button and input `h-9` → `h-8`.
  - Button sm `h-8` → `h-7`, lg `h-10` → `h-9`.
  - Icon buttons `size-9` → `size-8`, and so on.
- **Menus are tighter:**
  - Content `p-1.5` → `p-1`.
  - Items `px-3 py-2` → `px-2 py-1.5 min-h-7`.
- **The radius scale steps down one notch:**
  - Button `rounded-4xl` → `rounded-2xl`.
  - Input and badge `rounded-3xl` → `rounded-2xl`.
  - Menu items `rounded-2xl` → `rounded-xl`.
  - Menu panels `rounded-3xl` → `rounded-2xl`.
  - Card `rounded-4xl` (26px) → `min(radius-4xl, 24px)`, with `shadow-md` → `shadow-sm` and card spacing 24px → 20px.

The pill look survives because the controls got shorter too.

**Rhea vs Nova.** Nova shares Rhea's 32px default height (`h-8`). It differs mainly in shape and surface:

- **Radius:**
  - Nova buttons are `rounded-lg` (10px, with `xs`/`sm` capped at `min(radius-md, …)`) and inputs `rounded-lg`, so they read as rounded rectangles, not pills.
  - Nova menu items are `rounded-md`, panels `rounded-lg`, popover `rounded-lg p-2.5`, and cards `rounded-xl` with `ring-foreground/10` and no shadow.
- **Inputs:** Nova inputs are outlined (`border-input bg-transparent`), not filled.
- **Focus ring:** Nova uses `ring-ring/50`, where Rhea uses `/30`.
- **Padding:**
  - Nova is slightly tighter horizontally: button `px-2.5` vs Rhea `px-3`; lg `px-2.5` vs `px-4`.
  - Nova's menu items are smaller still: `px-1.5 py-1`.

So Rhea is "Nova-sized controls with Luma's soft pill shapes and filled surfaces". Only button, card, input and badge were fetched as registry JSON for Luma and Nova; the menu, popover, tabs and sidebar comparisons come from the upstream `style-luma.css` and `style-nova.css`.

## 8. Verbatim className strings per component (base-rhea registry JSON)

Each entry is a component function or cva definition, with its `data-slot` values and the lucide icons it renders. Under it are the class strings exactly as they appear in the registry file's `content`, keyed by variant name where the string comes from a cva variant. Script-generated from `rhea/src/base-rhea/*.tsx` (`rhea/extracted/base-rhea/*.md`).

Notes:

- `cn-menu-target`, `cn-menu-translucent`, `cn-font-heading` and `cn-rtl-flip` are hook classes left in the shipped source. Upstream, `.cn-menu-translucent` is defined in `style-rhea.css` (`bg-popover/70` plus `backdrop-blur-2xl`) for the "translucent" menuColor. With the preset's `menuColor: "default"` I did not verify whether the CLI strips or rewrites these at install time: **UNREAD**.
- Badge and Toggle classes all live in their `*Variants`.
- Menubar items extend the dropdown-menu components, so the menubar strings are additions on top of the DropdownMenu classes. Its checkbox and radio items are its own.

### accordion

#### `Accordion`  (data-slot: accordion)
- `flex w-full flex-col overflow-hidden rounded-2xl border`
#### `AccordionItem`  (data-slot: accordion-item)
- `not-last:border-b data-open:bg-muted/50`
#### `AccordionTrigger`  (data-slot: accordion-trigger, accordion-trigger-icon)  icons: ChevronDownIcon, ChevronUpIcon
- `flex`
- `group/accordion-trigger relative flex flex-1 items-start justify-between gap-6 border border-transparent p-4 text-left text-sm font-medium transition-all outline-none hover:underline aria-disabled:pointer-events-none aria-disabled:opacity-50 **:data-[slot=accordion-trigger-icon]:ml-auto **:data-[slot=accordion-trigger-icon]:size-4 **:data-[slot=accordion-trigger-icon]:text-muted-foreground`
- `pointer-events-none shrink-0 group-aria-expanded/accordion-trigger:hidden`
- `pointer-events-none hidden shrink-0 group-aria-expanded/accordion-trigger:inline`
#### `AccordionContent`  (data-slot: accordion-content)
- `overflow-hidden px-4 text-sm data-open:animate-accordion-down data-closed:animate-accordion-up`
- `h-(--accordion-panel-height) pt-0 pb-4 data-ending-style:h-0 data-starting-style:h-0 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4`

### alert

#### `alertVariants`
- `group/alert relative grid w-full gap-0.5 rounded-2xl border px-4 py-3 text-left text-sm has-data-[slot=alert-action]:relative has-data-[slot=alert-action]:pr-18 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2.5 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4`
- default: `bg-card text-card-foreground`
- destructive: `bg-card text-destructive *:data-[slot=alert-description]:text-destructive/90 *:[svg]:text-current`
#### `AlertTitle`  (data-slot: alert-title)
- `font-medium group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground`
#### `AlertDescription`  (data-slot: alert-description)
- `text-sm text-balance text-muted-foreground md:text-pretty [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4`
#### `AlertAction`  (data-slot: alert-action)
- `absolute top-2.5 right-3`

### avatar

#### `Avatar`  (data-slot: avatar)
- `group/avatar relative flex size-8 shrink-0 rounded-full select-none after:absolute after:inset-0 after:rounded-full after:border after:border-border after:mix-blend-darken data-[size=lg]:size-10 data-[size=sm]:size-6 dark:after:mix-blend-lighten`
#### `AvatarImage`  (data-slot: avatar-image)
- `aspect-square size-full rounded-full object-cover`
#### `AvatarFallback`  (data-slot: avatar-fallback)
- `flex size-full items-center justify-center rounded-full bg-muted text-sm text-muted-foreground group-data-[size=sm]/avatar:text-xs`
#### `AvatarBadge`  (data-slot: avatar-badge)
- `absolute right-0 bottom-0 z-10 inline-flex items-center justify-center rounded-full bg-primary text-primary-foreground bg-blend-color ring-2 ring-background select-none`
- `group-data-[size=sm]/avatar:size-2 group-data-[size=sm]/avatar:[&>svg]:hidden`
- `group-data-[size=default]/avatar:size-2.5 group-data-[size=default]/avatar:[&>svg]:size-2`
- `group-data-[size=lg]/avatar:size-3 group-data-[size=lg]/avatar:[&>svg]:size-2`
#### `AvatarGroup`  (data-slot: avatar-group)
- `group/avatar-group flex -space-x-2 *:data-[slot=avatar]:ring-2 *:data-[slot=avatar]:ring-background`
#### `AvatarGroupCount`  (data-slot: avatar-group-count)
- `relative flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-sm text-muted-foreground ring-2 ring-background group-has-data-[size=lg]/avatar-group:size-10 group-has-data-[size=sm]/avatar-group:size-6 [&>svg]:size-4 group-has-data-[size=lg]/avatar-group:[&>svg]:size-5 group-has-data-[size=sm]/avatar-group:[&>svg]:size-3`

### badge

#### `badgeVariants`
- `group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-2xl border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!`
- default: `bg-primary text-primary-foreground [a]:hover:bg-primary/80`
- secondary: `bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80`
- destructive: `bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20`
- outline: `border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground`
- ghost: `hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50`
- link: `text-primary underline-offset-4 hover:underline`

### button

#### `buttonVariants`
- `group/button inline-flex shrink-0 items-center justify-center rounded-2xl border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- default: `bg-primary text-primary-foreground hover:bg-primary/80`
- outline: `border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:bg-transparent dark:hover:bg-input/30`
- secondary: `bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground`
- ghost: `hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50`
- destructive: `bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40`
- link: `text-primary underline-offset-4 hover:underline`
- default: `h-8 gap-1.5 px-3 has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5`
- xs: `h-6 gap-1 px-2.5 text-xs has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3`
- sm: `h-7 gap-1 px-3 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2`
- lg: `h-9 gap-1.5 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3`
- icon: `size-8`
- icon-xs: `size-6 [&_svg:not([class*='size-'])]:size-3`
- icon-sm: `size-7`
- icon-lg: `size-9`

### card

#### `Card`  (data-slot: card)
- `group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-[min(var(--radius-4xl),24px)] bg-card py-(--card-spacing) text-sm text-card-foreground shadow-sm ring-1 ring-foreground/5 [--card-spacing:--spacing(5)] has-[>img:first-child]:pt-0 data-[size=sm]:[--card-spacing:--spacing(4)] dark:ring-foreground/10 *:[img:first-child]:rounded-t-[min(var(--radius-4xl),24px)] *:[img:last-child]:rounded-b-[min(var(--radius-4xl),24px)]`
#### `CardHeader`  (data-slot: card-header)
- `group/card-header @container/card-header grid auto-rows-min items-start gap-1.5 rounded-t-[min(var(--radius-4xl),24px)] px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)`
#### `CardTitle`  (data-slot: card-title)
- `cn-font-heading text-base font-medium`
#### `CardDescription`  (data-slot: card-description)
- `text-sm text-muted-foreground`
#### `CardAction`  (data-slot: card-action)
- `col-start-2 row-span-2 row-start-1 self-start justify-self-end`
#### `CardContent`  (data-slot: card-content)
- `px-(--card-spacing)`
#### `CardFooter`  (data-slot: card-footer)
- `flex items-center rounded-b-[min(var(--radius-4xl),24px)] px-(--card-spacing) [.border-t]:pt-(--card-spacing)`

### checkbox

#### `Checkbox`  (data-slot: checkbox, checkbox-indicator)  icons: CheckIcon
- `peer relative flex size-4 shrink-0 items-center justify-center rounded-[5px] border border-transparent bg-input/90 transition-shadow outline-none group-has-disabled/field:opacity-50 group-has-[:focus-visible]/field-label:ring-0 group-has-[:focus-visible]/field-label:not-data-checked:border-transparent after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 aria-invalid:aria-checked:border-primary dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground group-has-[:focus-visible]/field-label:data-checked:border-primary dark:data-checked:bg-primary`
- `grid place-content-center text-current transition-none [&>svg]:size-3.5`

### collapsible

(No className strings: `Collapsible`, `CollapsibleTrigger`, `CollapsibleContent` only set data-slot.)

### combobox

#### `ComboboxTrigger`  (data-slot: combobox-trigger)  icons: ChevronDownIcon
- `[&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none size-4 text-muted-foreground`
#### `ComboboxClear`  (data-slot: combobox-clear)  icons: XIcon
- `pointer-events-none`
#### `ComboboxInput`  (data-slot: input-group-button)
- `w-auto`
- `group-has-data-[slot=combobox-clear]/input-group:hidden data-pressed:bg-transparent`
#### `ComboboxContent`  (data-slot: combobox-content)
- `isolate z-50`
- `cn-menu-target cn-menu-translucent group/combobox-content relative max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) min-w-[calc(var(--anchor-width)+--spacing(7))] origin-(--transform-origin) overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[chips=true]:min-w-(--anchor-width) data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 *:data-[slot=input-group]:m-1 *:data-[slot=input-group]:mb-0 *:data-[slot=input-group]:h-8 *:data-[slot=input-group]:border-input/30 *:data-[slot=input-group]:bg-input/50 *:data-[slot=input-group]:shadow-none dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`
#### `ComboboxList`  (data-slot: combobox-list)
- `no-scrollbar max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--available-height)---spacing(9)))] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0`
#### `ComboboxItem`  (data-slot: combobox-item)  icons: CheckIcon
- `relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2 flex size-4 items-center justify-center`
- `pointer-events-none`
#### `ComboboxLabel`  (data-slot: combobox-label)
- `px-2 py-1.5 text-xs text-muted-foreground`
#### `ComboboxEmpty`  (data-slot: combobox-empty)
- `hidden w-full justify-center py-2 text-center text-sm text-muted-foreground group-data-empty/combobox-content:flex`
#### `ComboboxSeparator`  (data-slot: combobox-separator)
- `-mx-1 my-1 h-px bg-border`
#### `ComboboxChips`  (data-slot: combobox-chips)
- `flex min-h-8 flex-wrap items-center gap-1 rounded-2xl border border-transparent bg-input/50 bg-clip-padding px-2.5 py-1 text-sm transition-[color,box-shadow] duration-200 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30 has-aria-invalid:border-destructive has-aria-invalid:ring-3 has-aria-invalid:ring-destructive/20 has-data-[slot=combobox-chip]:px-1 dark:has-aria-invalid:border-destructive/50 dark:has-aria-invalid:ring-destructive/40`
#### `ComboboxChip`  (data-slot: combobox-chip, combobox-chip-remove)  icons: XIcon
- `flex h-[calc(--spacing(5.25))] w-fit items-center justify-center gap-1 rounded-2xl bg-input px-1.5 text-xs font-medium whitespace-nowrap text-foreground has-disabled:pointer-events-none has-disabled:cursor-not-allowed has-disabled:opacity-50 has-data-[slot=combobox-chip-remove]:pr-0.5 dark:bg-input/60`
- `-ml-0.5 size-4.5 opacity-50 hover:opacity-100 aria-disabled:pointer-events-none`
- `pointer-events-none`
#### `ComboboxChipsInput`  (data-slot: combobox-chip-input)
- `min-w-16 flex-1 outline-none`

### context-menu

#### `ContextMenuTrigger`  (data-slot: context-menu-trigger)
- `select-none`
#### `ContextMenuContent`  (data-slot: context-menu-content)
- `isolate z-50 outline-none`
- `cn-menu-target cn-menu-translucent z-50 max-h-(--available-height) min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`
#### `ContextMenuLabel`  (data-slot: context-menu-label)
- `px-2 py-1 text-xs text-muted-foreground data-inset:pl-7`
#### `ContextMenuItem`  (data-slot: context-menu-item)
- `group/context-menu-item relative flex min-h-7 cursor-default items-center gap-2 rounded-xl px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 focus:*:[svg]:text-accent-foreground data-[variant=destructive]:*:[svg]:text-destructive`
#### `ContextMenuSubTrigger`  (data-slot: context-menu-sub-trigger)  icons: ChevronRightIcon
- `flex min-h-7 cursor-default items-center rounded-xl px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-open:bg-accent data-open:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `cn-rtl-flip ml-auto`
#### `ContextMenuSubContent`  (data-slot: context-menu-sub-content)
- `cn-menu-target cn-menu-translucent shadow-lg`
#### `ContextMenuCheckboxItem`  (data-slot: context-menu-checkbox-item)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2`
#### `ContextMenuRadioItem`  (data-slot: context-menu-radio-item)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2`
#### `ContextMenuSeparator`  (data-slot: context-menu-separator)
- `-mx-1 my-1 h-px bg-border/50`
#### `ContextMenuShortcut`  (data-slot: context-menu-shortcut)
- `ml-auto text-xs tracking-widest text-muted-foreground group-focus/context-menu-item:text-accent-foreground`

### dialog

#### `DialogOverlay`  (data-slot: dialog-overlay)
- `fixed inset-0 isolate z-50 bg-black/30 duration-100 supports-backdrop-filter:backdrop-blur-sm data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0`
#### `DialogContent`  (data-slot: dialog-content, dialog-close)  icons: XIcon
- `fixed top-1/2 left-1/2 z-50 grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-6 rounded-[min(var(--radius-4xl),24px)] bg-popover p-6 text-sm text-popover-foreground shadow-xl ring-1 ring-foreground/5 duration-100 outline-none sm:max-w-md dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`
- `absolute top-4 right-4 bg-secondary`
- `sr-only`
#### `DialogHeader`  (data-slot: dialog-header)
- `flex flex-col gap-1.5`
#### `DialogFooter`  (data-slot: dialog-footer)
- `flex flex-col-reverse gap-2 sm:flex-row sm:justify-end`
- `outline`
#### `DialogTitle`  (data-slot: dialog-title)
- `cn-font-heading text-base leading-none font-medium`
#### `DialogDescription`  (data-slot: dialog-description)
- `text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground`

### drawer

#### `DrawerOverlay`  (data-slot: drawer-overlay)
- `fixed inset-0 z-50 min-h-dvh bg-black/30 opacity-[max(var(--drawer-overlay-min-opacity,0),calc(1-var(--drawer-swipe-progress)))] transition-opacity duration-450 ease-[cubic-bezier(0.32,0.72,0,1)] select-none data-ending-style:pointer-events-none data-ending-style:opacity-0 data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)] data-snap-points:[--drawer-overlay-min-opacity:0.5] data-starting-style:opacity-0 data-swiping:duration-0 supports-backdrop-filter:backdrop-blur-sm supports-[-webkit-touch-callout:none]:absolute`
#### `DrawerSwipeHandle`  (data-slot: drawer-swipe-handle)
- `relative z-10 flex shrink-0 cursor-grab transition-opacity duration-200 group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-[swipe-axis=x]/drawer-popup:h-full group-data-[swipe-axis=x]/drawer-popup:w-3 group-data-[swipe-axis=x]/drawer-popup:items-center group-data-[swipe-axis=y]/drawer-popup:h-3 group-data-[swipe-axis=y]/drawer-popup:w-full group-data-[swipe-axis=y]/drawer-popup:justify-center group-data-[swipe-direction=down]/drawer-popup:items-end group-data-[swipe-direction=left]/drawer-popup:order-last group-data-[swipe-direction=left]/drawer-popup:justify-start group-data-[swipe-direction=right]/drawer-popup:justify-end group-data-[swipe-direction=up]/drawer-popup:order-last group-data-[swipe-direction=up]/drawer-popup:items-start after:block after:shrink-0 after:rounded-full after:bg-muted group-data-[swipe-axis=x]/drawer-popup:after:h-[100px] group-data-[swipe-axis=x]/drawer-popup:after:w-1.5 group-data-[swipe-axis=y]/drawer-popup:after:h-1.5 group-data-[swipe-axis=y]/drawer-popup:after:w-[100px] active:cursor-grabbing`
#### `DrawerContent`  (data-slot: drawer-portal, drawer-viewport, drawer-popup, drawer-content)
- `pointer-events-none fixed inset-0 z-50 select-none data-[modal=true]:pointer-events-auto`
- `group/drawer-popup pointer-events-auto fixed z-50 m-(--drawer-inset,0px) flex h-(--drawer-content-height) max-h-(--drawer-content-max-height,none) min-h-0 w-(--drawer-content-width,auto) transform-[translate3d(var(--translate-x,0px),var(--translate-y,0px),0)_scale(var(--stack-scale))] flex-col rounded-[min(var(--radius-4xl),24px)] border border-popover bg-popover text-sm text-popover-foreground shadow-xl transition-[transform,height,opacity,filter] duration-450 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform outline-none select-none [--drawer-bleed-background:transparent] [--drawer-inset:--spacing(2)] [--drawer-stacked-shadow:0_-20px_25px_-5px_rgb(0_0_0/0.1),0_-8px_10px_-6px_rgb(0_0_0/0.1)] [interpolate-size:allow-keywords] data-[swipe-direction=down]:data-nested-drawer-open:shadow-(--drawer-stacked-shadow) dark:border-border`
- `data-nested-drawer-open:overflow-hidden data-nested-drawer-open:brightness-95`
- `after:pointer-events-none after:absolute after:bg-(--drawer-bleed-background,var(--color-popover)) data-[swipe-axis=x]:after:inset-y-0 data-[swipe-axis=x]:after:w-(--bleed) data-[swipe-axis=y]:after:inset-x-0 data-[swipe-axis=y]:after:h-(--bleed) data-[swipe-direction=down]:after:top-full data-[swipe-direction=left]:after:right-full data-[swipe-direction=right]:after:left-full data-[swipe-direction=up]:after:bottom-full`
- `[--drawer-content-height:var(--drawer-height,auto)] data-[swipe-axis=x]:[--drawer-content-width:75%] data-[swipe-axis=y]:[--drawer-content-max-height:calc(100dvh-6rem)] data-[swipe-axis=y]:data-snap-points:[--drawer-content-height:100dvh] data-[swipe-axis=x]:sm:[--drawer-content-width:24rem]`
- `[--bleed:3rem] [--peek:1rem] [--stack-height:var(--drawer-frontmost-height,var(--drawer-height,0px))] [--stack-peek-offset:max(0px,calc((var(--nested-drawers)-var(--stack-progress))*var(--peek)))] [--stack-progress:clamp(0,var(--drawer-swipe-progress),1)] [--stack-scale-base:max(0,calc(1-(var(--nested-drawers)*var(--stack-step))))] [--stack-scale:clamp(0,calc(var(--stack-scale-base)+(var(--stack-step)*var(--stack-progress))),1)] [--stack-shrink:calc(1-var(--stack-scale))] [--stack-step:0.05]`
- `data-ending-style:transform-(--closed-transform) data-ending-style:opacity-[0.9999] data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)] data-nested-drawer-swiping:duration-0 data-ending-style:data-nested-drawer-swiping:duration-[calc(var(--drawer-swipe-strength)*400ms)] data-starting-style:transform-(--closed-transform) data-swiping:duration-0 data-ending-style:data-swiping:duration-[calc(var(--drawer-swipe-strength)*400ms)]`
- `data-[swipe-axis=y]:inset-x-0 data-[swipe-axis=y]:data-nested-drawer-open:h-(--stack-height)`
- `data-[swipe-axis=x]:inset-y-0 data-[swipe-axis=x]:flex-row`
- `data-[swipe-direction=down]:bottom-0 data-[swipe-direction=down]:origin-bottom data-[swipe-direction=down]:[--closed-transform:translate3d(0,calc(100%+var(--drawer-inset,0px)+2px),0)] data-[swipe-direction=down]:[--translate-y:calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)-var(--stack-peek-offset)-(var(--stack-shrink)*var(--stack-height)))]`
- `data-[swipe-direction=up]:top-0 data-[swipe-direction=up]:origin-top data-[swipe-direction=up]:[--closed-transform:translate3d(0,calc(-100%-var(--drawer-inset,0px)-2px),0)] data-[swipe-direction=up]:[--translate-y:calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)+var(--stack-peek-offset)+(var(--stack-shrink)*var(--stack-height)))]`
- `data-[swipe-direction=left]:left-0 data-[swipe-direction=left]:origin-left data-[swipe-direction=left]:[--closed-transform:translate3d(calc(-100%-var(--drawer-inset,0px)-2px),0,0)] data-[swipe-direction=left]:[--translate-x:calc(var(--drawer-swipe-movement-x)+var(--stack-peek-offset)+(var(--stack-shrink)*100%))]`
- `data-[swipe-direction=right]:right-0 data-[swipe-direction=right]:origin-right data-[swipe-direction=right]:[--closed-transform:translate3d(calc(100%+var(--drawer-inset,0px)+2px),0,0)] data-[swipe-direction=right]:[--translate-x:calc(var(--drawer-swipe-movement-x)-var(--stack-peek-offset)-(var(--stack-shrink)*100%))]`
- `flex min-h-0 flex-1 flex-col overflow-hidden overscroll-contain rounded-[inherit] transition-opacity duration-300 ease-[cubic-bezier(0.45,1.005,0,1.005)] select-text group-data-nested-drawer-open/drawer-popup:opacity-0 group-data-nested-drawer-swiping/drawer-popup:opacity-100 group-data-swiping/drawer-popup:select-none`
#### `DrawerHeader`  (data-slot: drawer-header)
- `flex shrink-0 flex-col gap-0.5 p-4 pb-0 group-data-[swipe-axis=y]/drawer-popup:text-center md:gap-1.5 md:text-left`
#### `DrawerFooter`  (data-slot: drawer-footer)
- `mt-auto flex shrink-0 flex-col gap-2 p-4 pt-0`
#### `DrawerTitle`  (data-slot: drawer-title)
- `cn-font-heading text-base font-medium text-foreground`
#### `DrawerDescription`  (data-slot: drawer-description)
- `text-sm text-balance text-muted-foreground`

### dropdown-menu

#### `DropdownMenuContent`  (data-slot: dropdown-menu-content)
- `isolate z-50 outline-none`
- `cn-menu-target cn-menu-translucent z-50 max-h-(--available-height) w-(--anchor-width) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95`
#### `DropdownMenuLabel`  (data-slot: dropdown-menu-label)
- `px-2 py-1 text-xs text-muted-foreground data-inset:pl-7`
#### `DropdownMenuItem`  (data-slot: dropdown-menu-item)
- `group/dropdown-menu-item relative flex min-h-7 cursor-default items-center gap-2 rounded-xl px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive`
#### `DropdownMenuSubTrigger`  (data-slot: dropdown-menu-sub-trigger)  icons: ChevronRightIcon
- `flex min-h-7 cursor-default items-center gap-2 rounded-xl px-2 py-1.5 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-popup-open:bg-accent data-popup-open:text-accent-foreground data-open:bg-accent data-open:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `cn-rtl-flip ml-auto`
#### `DropdownMenuSubContent`  (data-slot: dropdown-menu-sub-content)
- `cn-menu-target cn-menu-translucent w-auto min-w-[96px] rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`
#### `DropdownMenuCheckboxItem`  (data-slot: dropdown-menu-checkbox-item, dropdown-menu-checkbox-item-indicator)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2 flex items-center justify-center`
#### `DropdownMenuRadioItem`  (data-slot: dropdown-menu-radio-item, dropdown-menu-radio-item-indicator)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute right-2 flex items-center justify-center`
#### `DropdownMenuSeparator`  (data-slot: dropdown-menu-separator)
- `-mx-1 my-1 h-px bg-border/50`
#### `DropdownMenuShortcut`  (data-slot: dropdown-menu-shortcut)
- `ml-auto text-xs tracking-widest text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground`

### empty

#### `Empty`  (data-slot: empty)
- `flex w-full min-w-0 flex-1 flex-col items-center justify-center gap-4 rounded-3xl border-dashed p-12 text-center text-balance`
#### `EmptyHeader`  (data-slot: empty-header)
- `flex max-w-sm flex-col items-center gap-2`
#### `emptyMediaVariants`
- `mb-2 flex shrink-0 items-center justify-center [&_svg]:pointer-events-none [&_svg]:shrink-0`
- default: `bg-transparent`
- icon: `flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground [&_svg:not([class*='size-'])]:size-5`
#### `EmptyTitle`  (data-slot: empty-title)
- `cn-font-heading text-lg font-medium tracking-tight`
#### `EmptyDescription`  (data-slot: empty-description)
- `text-sm/relaxed text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary`
#### `EmptyContent`  (data-slot: empty-content)
- `flex w-full max-w-sm min-w-0 flex-col items-center gap-4 text-sm text-balance`

### field

#### `FieldSet`  (data-slot: field-set)
- `flex flex-col gap-6 has-[>[data-slot=checkbox-group]]:gap-3 has-[>[data-slot=radio-group]]:gap-3`
#### `FieldLegend`  (data-slot: field-legend)
- `mb-3 font-medium data-[variant=label]:text-sm data-[variant=legend]:text-base`
#### `FieldGroup`  (data-slot: field-group)
- `group/field-group @container/field-group flex w-full flex-col gap-6 data-[slot=checkbox-group]:gap-3 *:data-[slot=field-group]:gap-4`
#### `fieldVariants`
- `group/field flex w-full gap-3 data-[invalid=true]:text-destructive`
- vertical: `flex-col *:w-full [&>.sr-only]:w-auto`
- horizontal: `flex-row items-center has-[>[data-slot=field-content]]:items-start *:data-[slot=field-label]:flex-auto has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px`
- responsive: `flex-col *:w-full @md/field-group:flex-row @md/field-group:items-center @md/field-group:*:w-auto @md/field-group:has-[>[data-slot=field-content]]:items-start @md/field-group:*:data-[slot=field-label]:flex-auto [&>.sr-only]:w-auto @md/field-group:has-[>[data-slot=field-content]]:[&>[role=checkbox],[role=radio]]:mt-px`
#### `Field`  (data-slot: field)
- `group`
#### `FieldContent`  (data-slot: field-content)
- `group/field-content flex flex-1 flex-col gap-1 leading-snug`
#### `FieldLabel`  (data-slot: field-label)
- `group/field-label peer/field-label flex w-fit gap-2 leading-snug group-data-[disabled=true]/field:opacity-50 has-data-checked:bg-input/30 has-[>[data-slot=field]]:rounded-2xl has-[>[data-slot=field]]:border has-[>[data-slot=field]]:not-has-[:disabled,[data-disabled]]:hover:bg-input/40 has-[>[data-slot=field]]:has-[:focus-visible]:border-ring has-[>[data-slot=field]]:has-[:focus-visible]:ring-3 has-[>[data-slot=field]]:has-[:focus-visible]:ring-ring/50 *:data-[slot=field]:p-4`
- `has-[>[data-slot=field]]:w-full has-[>[data-slot=field]]:flex-col`
#### `FieldTitle`  (data-slot: field-label)
- `flex w-fit items-center gap-2 text-sm font-medium group-data-[disabled=true]/field:opacity-50`
#### `FieldDescription`  (data-slot: field-description)
- `text-left text-sm leading-normal font-normal text-muted-foreground group-has-data-horizontal/field:text-balance [[data-variant=legend]+&]:-mt-1.5`
- `last:mt-0 nth-last-2:-mt-1`
- `[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary`
#### `FieldSeparator`  (data-slot: field-separator, field-separator-content)
- `relative -my-2 h-5 text-sm group-data-[variant=outline]/field-group:-mb-2`
- `absolute inset-0 top-1/2`
- `relative mx-auto block w-fit bg-background px-2 text-muted-foreground`
#### `FieldError`  (data-slot: field-error)
- `ml-4 flex list-disc flex-col gap-1`
- `text-sm font-normal text-destructive`

### input-group

#### `InputGroup`  (data-slot: input-group)
- `group`
- `group/input-group relative flex h-8 w-full min-w-0 items-center rounded-2xl border border-transparent bg-input/50 transition-[color,box-shadow] duration-200 outline-none in-data-[slot=combobox-content]:focus-within:border-inherit in-data-[slot=combobox-content]:focus-within:ring-0 has-[>[data-align=block-end]]:h-auto has-[>[data-align=block-end]]:flex-col has-[>[data-align=block-start]]:h-auto has-[>[data-align=block-start]]:flex-col has-[>textarea]:h-auto has-[[data-slot=input-group-control]:focus-visible]:[&:not(:has([popover]_[data-slot=input-group-control]:focus-visible))]:border-ring has-[[data-slot=input-group-control]:focus-visible]:[&:not(:has([popover]_[data-slot=input-group-control]:focus-visible))]:ring-3 has-[[data-slot=input-group-control]:focus-visible]:[&:not(:has([popover]_[data-slot=input-group-control]:focus-visible))]:ring-ring/30 has-[[data-slot][aria-invalid=true]]:[&:not(:has([popover]_[data-slot][aria-invalid=true]))]:border-destructive has-[[data-slot][aria-invalid=true]]:[&:not(:has([popover]_[data-slot][aria-invalid=true]))]:ring-3 has-[[data-slot][aria-invalid=true]]:[&:not(:has([popover]_[data-slot][aria-invalid=true]))]:ring-destructive/20 dark:has-[[data-slot][aria-invalid=true]]:[&:not(:has([popover]_[data-slot][aria-invalid=true]))]:ring-destructive/40 has-[>[data-align=block-end]]:[&>input]:pt-3 has-[>[data-align=block-start]]:[&>input]:pb-3 has-[>[data-align=inline-end]]:[&>input]:pr-1.5 has-[>[data-align=inline-start]]:[&>input]:pl-1.5`
#### `inputGroupAddonVariants`
- `flex h-auto cursor-text items-center justify-center gap-2 py-1.5 text-sm font-medium text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 **:data-[slot=kbd]:rounded-2xl **:data-[slot=kbd]:bg-muted-foreground/10 **:data-[slot=kbd]:px-1.5 [&>svg:not([class*='size-'])]:size-4`
- inline-start: `order-first pl-2 has-[>button]:ml-[-0.3rem] has-[>kbd]:ml-[-0.15rem]`
- inline-end: `order-last pr-2 has-[>button]:mr-[-0.3rem] has-[>kbd]:mr-[-0.15rem]`
- block-start: `order-first w-full justify-start px-2.5 pt-2 group-has-[>input]/input-group:pt-2 [.border-b]:pb-2`
- block-end: `order-last w-full justify-start px-2.5 pb-2 group-has-[>input]/input-group:pb-2 [.border-t]:pt-2`
#### `InputGroupAddon`  (data-slot: input-group-addon)
- `group`
#### `inputGroupButtonVariants`
- `flex items-center gap-2 rounded-2xl text-sm shadow-none`
- xs: `h-6 gap-1 rounded-xl px-1.5 [&>svg:not([class*='size-'])]:size-3.5`
- icon-xs: `size-6 rounded-xl p-0 has-[>svg]:p-0`
- icon-sm: `size-8 p-0 has-[>svg]:p-0`
#### `InputGroupText`
- `flex items-center gap-2 text-sm text-muted-foreground [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4`
#### `InputGroupInput`  (data-slot: input-group-control)
- `flex-1 rounded-none border-0 bg-transparent shadow-none ring-0 focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent`
#### `InputGroupTextarea`  (data-slot: input-group-control)
- `flex-1 resize-none rounded-none border-0 bg-transparent py-2 shadow-none ring-0 focus-visible:ring-0 aria-invalid:ring-0 dark:bg-transparent`

### input

#### `Input`  (data-slot: input)
- `h-8 w-full min-w-0 rounded-2xl border border-transparent bg-input/50 px-2.5 py-1 text-base transition-[color,box-shadow] duration-200 outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40`

### item

#### `ItemGroup`  (data-slot: item-group)
- `group/item-group flex w-full flex-col gap-4 has-data-[size=sm]:gap-2.5 has-data-[size=xs]:gap-2`
#### `ItemSeparator`  (data-slot: item-separator)
- `my-2`
#### `itemVariants`
- `group/item flex w-full flex-wrap items-center rounded-2xl border text-sm transition-colors duration-100 outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 [a]:transition-colors [a]:hover:bg-muted`
- default: `border-transparent`
- outline: `border-border`
- muted: `border-transparent bg-muted/50`
- default: `gap-3.5 px-4 py-3.5`
- sm: `gap-3.5 px-3.5 py-3`
- xs: `gap-2 px-2.5 py-2 in-data-[slot=dropdown-menu-content]:p-0 in-data-[slot=menu-content]:p-0`
#### `itemMediaVariants`
- `flex shrink-0 items-center justify-center gap-2 group-has-data-[slot=item-description]/item:translate-y-0.5 group-has-data-[slot=item-description]/item:self-start [&_svg]:pointer-events-none`
- default: `bg-transparent`
- icon: `[&_svg:not([class*='size-'])]:size-4`
- image: `size-10 overflow-hidden rounded-xl group-data-[size=sm]/item:size-8 group-data-[size=xs]/item:size-6 group-data-[size=xs]/item:rounded-lg [&_img]:size-full [&_img]:object-cover`
#### `ItemContent`  (data-slot: item-content)
- `flex flex-1 flex-col gap-1 group-data-[size=xs]/item:gap-0.5 [&+[data-slot=item-content]]:flex-none`
#### `ItemTitle`  (data-slot: item-title)
- `line-clamp-1 flex w-fit items-center gap-2 text-sm leading-snug font-medium underline-offset-4`
#### `ItemDescription`  (data-slot: item-description)
- `line-clamp-2 text-left text-sm font-normal text-muted-foreground [&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary`
#### `ItemActions`  (data-slot: item-actions)
- `flex items-center gap-2`
#### `ItemHeader`  (data-slot: item-header)
- `flex basis-full items-center justify-between gap-2`
#### `ItemFooter`  (data-slot: item-footer)
- `flex basis-full items-center justify-between gap-2`

### kbd

#### `Kbd`  (data-slot: kbd)
- `pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-lg bg-muted px-1 font-sans text-xs font-medium text-muted-foreground select-none in-data-[slot=input-group]:bg-input in-data-[slot=tooltip-content]:bg-background/20 in-data-[slot=tooltip-content]:text-background dark:in-data-[slot=tooltip-content]:bg-background/10 [&_svg:not([class*='size-'])]:size-3`
#### `KbdGroup`  (data-slot: kbd-group)
- `inline-flex items-center gap-1`

### label

#### `Label`  (data-slot: label)
- `flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50`

### menubar

#### `Menubar`  (data-slot: menubar)
- `flex h-8 items-center rounded-2xl border p-[3px]`
#### `MenubarTrigger`  (data-slot: menubar-trigger)
- `flex items-center rounded-2xl px-1.5 py-[2px] text-sm font-medium outline-hidden select-none hover:bg-muted aria-expanded:bg-muted`
#### `MenubarContent`  (data-slot: menubar-content)
- `cn-menu-target cn-menu-translucent min-w-36 rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95`
#### `MenubarItem`  (data-slot: menubar-item)
- `group/menubar-item min-h-7 gap-2 rounded-xl px-2 py-1.5 text-sm focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/20 data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4 data-[variant=destructive]:*:[svg]:text-destructive!`
#### `MenubarCheckboxItem`  (data-slot: menubar-checkbox-item)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-1.5 pl-7 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0`
- `pointer-events-none absolute left-1.5 flex size-4 items-center justify-center [&_svg:not([class*='size-'])]:size-4`
#### `MenubarRadioItem`  (data-slot: menubar-radio-item)  icons: CheckIcon
- `relative flex min-h-7 cursor-default items-center gap-2 rounded-xl py-1.5 pr-1.5 pl-7 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground focus:**:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none absolute left-1.5 flex size-4 items-center justify-center [&_svg:not([class*='size-'])]:size-4`
#### `MenubarLabel`  (data-slot: menubar-label)
- `px-2 py-1 text-sm text-muted-foreground data-inset:pl-7`
#### `MenubarSeparator`  (data-slot: menubar-separator)
- `-mx-1 my-1 h-px bg-border/50`
#### `MenubarShortcut`  (data-slot: menubar-shortcut)
- `ml-auto text-xs tracking-widest text-muted-foreground group-focus/menubar-item:text-accent-foreground`
#### `MenubarSubTrigger`  (data-slot: menubar-sub-trigger)
- `min-h-7 gap-2 rounded-xl px-2 py-1.5 text-sm focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-open:bg-accent data-open:text-accent-foreground [&_svg:not([class*='size-'])]:size-4`
#### `MenubarSubContent`  (data-slot: menubar-sub-content)
- `cn-menu-target cn-menu-translucent min-w-32 rounded-2xl bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`

### native-select

#### `NativeSelect`  (data-slot: native-select-wrapper, native-select, native-select-icon)  icons: ChevronDownIcon
- `group/native-select relative w-fit has-[select:disabled]:opacity-50`
- `h-8 w-full min-w-0 appearance-none rounded-2xl border border-transparent bg-input/50 py-1 pr-8 pl-2.5 text-sm transition-[color,box-shadow] duration-200 outline-none select-none selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-[size=sm]:h-7 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40`
- `pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground select-none`
#### `NativeSelectOption`  (data-slot: native-select-option)
- `bg-[Canvas] text-[CanvasText]`
#### `NativeSelectOptGroup`  (data-slot: native-select-optgroup)
- `bg-[Canvas] text-[CanvasText]`

### popover

#### `PopoverContent`  (data-slot: popover-content)
- `isolate z-50`
- `z-50 flex w-72 origin-(--transform-origin) flex-col gap-4 rounded-3xl bg-popover p-4 text-sm text-popover-foreground shadow-lg ring-1 ring-foreground/5 outline-hidden duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`
#### `PopoverHeader`  (data-slot: popover-header)
- `flex flex-col gap-1 text-sm`
#### `PopoverTitle`  (data-slot: popover-title)
- `text-base font-medium`
#### `PopoverDescription`  (data-slot: popover-description)
- `text-muted-foreground`

### radio-group

#### `RadioGroup`  (data-slot: radio-group)
- `grid w-full gap-3`
#### `RadioGroupItem`  (data-slot: radio-group-item, radio-group-indicator)
- `group/radio-group-item peer relative flex aspect-square size-4 shrink-0 rounded-2xl border border-transparent bg-input/90 outline-none group-has-[:focus-visible]/field-label:border-transparent group-has-[:focus-visible]/field-label:ring-0 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:bg-primary data-checked:text-primary-foreground dark:data-checked:bg-primary`
- `flex size-4 items-center justify-center`
- `absolute top-1/2 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-foreground dark:size-2.5`

### scroll-area

#### `ScrollArea`  (data-slot: scroll-area, scroll-area-viewport)
- `relative`
- `size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1`
#### `ScrollBar`  (data-slot: scroll-area-scrollbar, scroll-area-thumb)
- `flex touch-none p-px transition-colors select-none data-horizontal:h-2.5 data-horizontal:flex-col data-horizontal:border-t data-horizontal:border-t-transparent data-vertical:h-full data-vertical:w-2.5 data-vertical:border-l data-vertical:border-l-transparent`
- `relative flex-1 rounded-full bg-border`

### select

#### `SelectGroup`  (data-slot: select-group)
- `scroll-my-1.5 p-1`
#### `SelectValue`  (data-slot: select-value)
- `flex flex-1 text-left`
#### `SelectTrigger`  (data-slot: select-trigger)  icons: ChevronDownIcon
- `flex w-fit items-center justify-between gap-1.5 rounded-2xl border border-transparent bg-input/50 px-3 py-2 text-sm whitespace-nowrap transition-[color,box-shadow] duration-200 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground data-[size=default]:h-8 data-[size=sm]:h-7 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `pointer-events-none size-4 text-muted-foreground`
#### `SelectContent`  (data-slot: select-content)
- `isolate z-50`
- `cn-menu-target cn-menu-translucent relative isolate z-50 max-h-(--available-height) w-(--anchor-width) min-w-36 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-2xl bg-popover text-popover-foreground shadow-lg ring-1 ring-foreground/5 duration-100 data-[align-trigger=true]:animate-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 dark:ring-foreground/10 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`
#### `SelectLabel`  (data-slot: select-label)
- `px-2 py-1 text-xs text-muted-foreground`
#### `SelectItem`  (data-slot: select-item)  icons: CheckIcon
- `relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-xl py-1.5 pr-8 pl-2 text-sm outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2`
- `flex flex-1 shrink-0 gap-2 whitespace-nowrap`
- `pointer-events-none absolute right-2 flex size-4 items-center justify-center`
- `pointer-events-none`
#### `SelectSeparator`  (data-slot: select-separator)
- `pointer-events-none -mx-1 my-1 h-px bg-border`
#### `SelectScrollUpButton`  (data-slot: select-scroll-up-button)  icons: ChevronUpIcon
- `top-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4`
#### `SelectScrollDownButton`  (data-slot: select-scroll-down-button)  icons: ChevronDownIcon
- `bottom-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 [&_svg:not([class*='size-'])]:size-4`

### separator

#### `Separator`  (data-slot: separator)
- `shrink-0 bg-border data-horizontal:h-px data-horizontal:w-full data-vertical:w-px data-vertical:self-stretch`

### sheet

#### `SheetOverlay`  (data-slot: sheet-overlay)
- `fixed inset-0 z-50 bg-black/30 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0 supports-backdrop-filter:backdrop-blur-sm`
#### `SheetContent`  (data-slot: sheet-content, sheet-close)  icons: XIcon
- `fixed z-50 flex flex-col bg-popover bg-clip-padding text-sm text-popover-foreground shadow-xl transition duration-200 ease-in-out data-ending-style:opacity-0 data-starting-style:opacity-0 data-[side=bottom]:inset-x-0 data-[side=bottom]:bottom-0 data-[side=bottom]:h-auto data-[side=bottom]:border-t data-[side=bottom]:data-ending-style:translate-y-[2.5rem] data-[side=bottom]:data-starting-style:translate-y-[2.5rem] data-[side=left]:inset-y-0 data-[side=left]:left-0 data-[side=left]:h-full data-[side=left]:w-3/4 data-[side=left]:border-r data-[side=left]:data-ending-style:translate-x-[-2.5rem] data-[side=left]:data-starting-style:translate-x-[-2.5rem] data-[side=right]:inset-y-0 data-[side=right]:right-0 data-[side=right]:h-full data-[side=right]:w-3/4 data-[side=right]:border-l data-[side=right]:data-ending-style:translate-x-[2.5rem] data-[side=right]:data-starting-style:translate-x-[2.5rem] data-[side=top]:inset-x-0 data-[side=top]:top-0 data-[side=top]:h-auto data-[side=top]:border-b data-[side=top]:data-ending-style:translate-y-[-2.5rem] data-[side=top]:data-starting-style:translate-y-[-2.5rem] data-[side=left]:sm:max-w-sm data-[side=right]:sm:max-w-sm`
- `absolute top-4 right-4 bg-secondary`
- `sr-only`
#### `SheetHeader`  (data-slot: sheet-header)
- `flex flex-col gap-1.5 p-6`
#### `SheetFooter`  (data-slot: sheet-footer)
- `mt-auto flex flex-col gap-2 p-6`
#### `SheetTitle`  (data-slot: sheet-title)
- `cn-font-heading text-base font-medium text-foreground`
#### `SheetDescription`  (data-slot: sheet-description)
- `text-sm text-muted-foreground`

### sidebar

#### `SidebarProvider`  (data-slot: sidebar-wrapper)
- `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`
- `group/sidebar-wrapper flex min-h-svh w-full has-data-[variant=inset]:bg-sidebar`
#### `Sidebar`  (data-slot: sidebar, sidebar-gap, sidebar-container, sidebar-inner)
- `inset`
- `flex h-full w-(--sidebar-width) flex-col bg-sidebar text-sidebar-foreground`
- `w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground [&>button]:hidden`
- `sr-only`
- `flex h-full w-full flex-col`
- `group peer hidden text-sidebar-foreground md:block`
- `relative w-(--sidebar-width) bg-transparent transition-[width] duration-200 ease-linear`
- `group-data-[collapsible=offcanvas]:w-0`
- `group-data-[side=right]:rotate-180`
- `inset`
- `group-data-[collapsible=icon]:w-(--sidebar-width-icon)`
- `fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) transition-[left,right,width] duration-200 ease-linear data-[side=left]:left-0 data-[side=left]:group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)] data-[side=right]:right-0 data-[side=right]:group-data-[collapsible=offcanvas]:right-[calc(var(--sidebar-width)*-1)] md:flex`
- `inset`
- `p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]`
- `group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l`
- `flex size-full flex-col bg-sidebar group-data-[variant=floating]:rounded-2xl group-data-[variant=floating]:shadow-sm group-data-[variant=floating]:ring-1 group-data-[variant=floating]:ring-sidebar-border`
#### `SidebarTrigger`  (data-slot: sidebar-trigger)  icons: PanelLeftIcon
- `cn-rtl-flip`
- `sr-only`
#### `SidebarRail`  (data-slot: sidebar-rail)
- `absolute inset-y-0 z-20 hidden w-4 transition-all ease-linear group-data-[side=left]:-right-4 group-data-[side=right]:left-0 after:absolute after:inset-y-0 after:start-1/2 after:w-[2px] hover:after:bg-sidebar-border sm:flex ltr:-translate-x-1/2 rtl:-translate-x-1/2`
- `in-data-[side=left]:cursor-w-resize in-data-[side=right]:cursor-e-resize`
- `[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize`
- `group-data-[collapsible=offcanvas]:translate-x-0 group-data-[collapsible=offcanvas]:after:left-full hover:group-data-[collapsible=offcanvas]:bg-sidebar`
- `[[data-side=left][data-collapsible=offcanvas]_&]:-right-2`
- `[[data-side=right][data-collapsible=offcanvas]_&]:-left-2`
#### `SidebarInset`  (data-slot: sidebar-inset)
- `relative flex w-full flex-1 flex-col bg-background md:peer-data-[variant=inset]:m-2 md:peer-data-[variant=inset]:ml-0 md:peer-data-[variant=inset]:rounded-2xl md:peer-data-[variant=inset]:shadow-sm md:peer-data-[variant=inset]:peer-data-[state=collapsed]:ml-2`
#### `SidebarInput`  (data-slot: sidebar-input)
- `h-8 w-full bg-input/50 shadow-none`
#### `SidebarHeader`  (data-slot: sidebar-header)
- `flex flex-col gap-2 p-2 [--radius:var(--radius-xl)]`
#### `SidebarFooter`  (data-slot: sidebar-footer)
- `flex flex-col gap-2 p-2`
#### `SidebarSeparator`  (data-slot: sidebar-separator)
- `mx-2 w-auto bg-sidebar-border`
#### `SidebarContent`  (data-slot: sidebar-content)
- `no-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-auto [--radius:var(--radius-xl)] group-data-[collapsible=icon]:overflow-hidden`
#### `SidebarGroup`  (data-slot: sidebar-group)
- `group`
- `relative flex w-full min-w-0 flex-col p-2`
#### `SidebarGroupLabel`
- `flex h-8 shrink-0 items-center rounded-xl px-3 text-xs font-medium text-sidebar-foreground/70 ring-sidebar-ring outline-hidden transition-[margin,opacity] duration-200 ease-linear group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0 focus-visible:ring-3 [&>svg]:size-4 [&>svg]:shrink-0`
- slot: `sidebar-group-label`
- sidebar: `group-label`
#### `SidebarGroupAction`
- `absolute top-3.5 right-3 flex aspect-square w-5 items-center justify-center rounded-xl p-0 text-sidebar-foreground ring-sidebar-ring outline-hidden transition-transform group-data-[collapsible=icon]:hidden after:absolute after:-inset-2 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0`
- slot: `sidebar-group-action`
- sidebar: `group-action`
#### `SidebarGroupContent`  (data-slot: sidebar-group-content)
- `group-content`
- `w-full text-sm`
#### `SidebarMenu`  (data-slot: sidebar-menu)
- `flex w-full min-w-0 flex-col gap-0.5`
#### `SidebarMenuItem`  (data-slot: sidebar-menu-item)
- `group/menu-item relative`
#### `sidebarMenuButtonVariants`
- `peer/menu-button group/menu-button flex w-full items-center gap-2 overflow-hidden rounded-xl px-3 py-2 text-left text-sm whitespace-nowrap ring-sidebar-ring outline-hidden transition-[width,height,padding] duration-200 group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:p-2! hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 has-[>svg:first-child]:pl-2.5 has-[>svg:last-child]:pr-2.5 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-open:hover:bg-sidebar-accent data-open:hover:text-sidebar-accent-foreground data-active:bg-sidebar-accent data-active:font-medium data-active:text-sidebar-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0 [&>span:last-child]:truncate`
- default: `hover:bg-sidebar-accent hover:text-sidebar-accent-foreground`
- outline: `bg-background shadow-[0_0_0_1px_hsl(var(--sidebar-border))] hover:bg-sidebar-accent hover:text-sidebar-accent-foreground hover:shadow-[0_0_0_1px_hsl(var(--sidebar-accent))]`
- default: `h-8 text-sm`
- sm: `h-7 text-xs`
- lg: `h-12 px-3 text-sm group-data-[collapsible=icon]:p-0!`
#### `SidebarMenuAction`
- `absolute top-1.5 right-1 flex aspect-square w-5 items-center justify-center rounded-xl p-0 text-sidebar-foreground ring-sidebar-ring outline-hidden transition-transform group-data-[collapsible=icon]:hidden peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[size=default]/menu-button:top-1.5 peer-data-[size=lg]/menu-button:top-2.5 peer-data-[size=sm]/menu-button:top-1 after:absolute after:-inset-2 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 md:after:hidden [&>svg]:size-4 [&>svg]:shrink-0`
- `group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 peer-data-active/menu-button:text-sidebar-accent-foreground aria-expanded:opacity-100 md:opacity-0`
#### `SidebarMenuBadge`  (data-slot: sidebar-menu-badge)
- `pointer-events-none absolute right-1 flex h-5 min-w-5 items-center justify-center rounded-xl px-1 text-xs font-medium text-sidebar-foreground tabular-nums select-none group-data-[collapsible=icon]:hidden peer-hover/menu-button:text-sidebar-accent-foreground peer-data-[size=default]/menu-button:top-1.5 peer-data-[size=lg]/menu-button:top-2.5 peer-data-[size=sm]/menu-button:top-1 peer-data-active/menu-button:text-sidebar-accent-foreground`
#### `SidebarMenuSkeleton`  (data-slot: sidebar-menu-skeleton)
- `flex h-8 items-center gap-2 rounded-xl px-2`
- `size-4 rounded-xl`
- `h-4 max-w-(--skeleton-width) flex-1`
#### `SidebarMenuSub`  (data-slot: sidebar-menu-sub)
- `mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-l border-sidebar-border px-2.5 py-0.5 group-data-[collapsible=icon]:hidden`
#### `SidebarMenuSubItem`  (data-slot: sidebar-menu-sub-item)
- `group/menu-sub-item relative`
#### `SidebarMenuSubButton`
- `flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-xl px-3 text-sidebar-foreground ring-sidebar-ring outline-hidden group-data-[collapsible=icon]:hidden hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 active:bg-sidebar-accent active:text-sidebar-accent-foreground disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-[size=md]:text-sm data-[size=sm]:text-xs data-active:bg-sidebar-accent data-active:text-sidebar-accent-foreground [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-sidebar-accent-foreground`

### skeleton

#### `Skeleton`  (data-slot: skeleton)
- `animate-pulse rounded-2xl bg-muted`

### switch

#### `Switch`  (data-slot: switch, switch-thumb)
- `peer group/switch relative inline-flex shrink-0 items-center rounded-2xl border-2 transition-all outline-none group-has-[:focus-visible]/field-label:ring-0 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-[size=default]:h-5 data-[size=default]:w-8 data-[size=sm]:h-4 data-[size=sm]:w-6 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 data-checked:border-primary data-checked:bg-primary group-has-[:focus-visible]/field-label:data-checked:border-primary data-unchecked:border-transparent data-unchecked:bg-input/90 group-has-[:focus-visible]/field-label:data-unchecked:border-transparent data-disabled:cursor-not-allowed data-disabled:opacity-50`
- `pointer-events-none block rounded-2xl bg-background shadow-sm ring-0 transition-transform not-dark:bg-clip-padding group-data-[size=default]/switch:size-4 group-data-[size=sm]/switch:size-3 data-checked:translate-x-[calc(100%-4px)] dark:data-checked:bg-primary-foreground data-unchecked:translate-x-0 dark:data-unchecked:bg-foreground`

### tabs

#### `Tabs`  (data-slot: tabs)
- `group/tabs flex gap-2 data-horizontal:flex-col`
#### `tabsListVariants`
- `group/tabs-list inline-flex w-fit items-center justify-center rounded-2xl p-[3px] text-muted-foreground group-data-horizontal/tabs:h-8 group-data-vertical/tabs:h-fit group-data-vertical/tabs:flex-col group-data-vertical/tabs:p-1 data-[variant=line]:rounded-none`
- default: `bg-muted`
- line: `gap-1 bg-transparent`
#### `TabsTrigger`  (data-slot: tabs-trigger)
- `relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-transparent! px-1.5 py-0.5 text-sm font-medium whitespace-nowrap text-foreground/60 transition-all group-data-vertical/tabs:w-full group-data-vertical/tabs:justify-start group-data-vertical/tabs:px-3 group-data-vertical/tabs:py-0.5 hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- `group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent`
- `data-active:bg-background data-active:text-foreground dark:data-active:border-input dark:data-active:bg-input/30 dark:data-active:text-foreground`
- `after:absolute after:bg-foreground after:opacity-0 after:transition-opacity group-data-horizontal/tabs:after:inset-x-0 group-data-horizontal/tabs:after:bottom-[-5px] group-data-horizontal/tabs:after:h-0.5 group-data-vertical/tabs:after:inset-y-0 group-data-vertical/tabs:after:-right-1 group-data-vertical/tabs:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100`
#### `TabsContent`  (data-slot: tabs-content)
- `flex-1 text-sm outline-none`

### textarea

#### `Textarea`  (data-slot: textarea)
- `flex field-sizing-content min-h-16 w-full resize-none rounded-2xl border border-transparent bg-input/50 px-2.5 py-2 text-base transition-[color,box-shadow] duration-200 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40`

### toggle-group

#### `ToggleGroup`  (data-slot: toggle-group)
- `group/toggle-group flex w-fit flex-row items-center gap-[--spacing(var(--gap))] data-[spacing=0]:data-[variant=outline]:rounded-2xl data-vertical:flex-col data-vertical:items-stretch`
#### `ToggleGroupItem`  (data-slot: toggle-group-item)
- `shrink-0 group-data-[spacing=0]/toggle-group:rounded-none group-data-[spacing=0]/toggle-group:px-2 group-data-[spacing=0]/toggle-group:shadow-none focus:z-10 focus-visible:z-10 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-end]:pr-1.5 group-data-[spacing=0]/toggle-group:has-data-[icon=inline-start]:pl-1.5 group-data-horizontal/toggle-group:data-[spacing=0]:first:rounded-l-2xl group-data-vertical/toggle-group:data-[spacing=0]:first:rounded-t-2xl group-data-horizontal/toggle-group:data-[spacing=0]:last:rounded-r-2xl group-data-vertical/toggle-group:data-[spacing=0]:last:rounded-b-2xl data-[state=on]:bg-muted group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:border-l-0 group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:border-t-0 group-data-horizontal/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-l group-data-vertical/toggle-group:data-[spacing=0]:data-[variant=outline]:first:border-t`

### toggle

#### `toggleVariants`
- `group/toggle inline-flex items-center justify-center gap-1 rounded-2xl text-sm font-medium whitespace-nowrap transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:bg-muted dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`
- default: `bg-transparent`
- outline: `border border-input bg-transparent hover:bg-muted`
- default: `h-8 min-w-8 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2`
- sm: `h-7 min-w-7 px-2.5 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5`
- lg: `h-9 min-w-9 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2`

### tooltip

#### `TooltipContent`  (data-slot: tooltip-content)
- `isolate z-50`
- `z-50 inline-flex w-fit max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-xl bg-foreground px-3 py-1.5 text-xs text-background has-data-[slot=kbd]:pr-1.5 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 **:data-[slot=kbd]:rounded-lg data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95`
- `z-50 size-2.5 translate-y-[calc(-50%-2px)] rotate-45 rounded-[2px] bg-foreground fill-foreground data-[side=bottom]:top-1 data-[side=inline-end]:top-1/2! data-[side=inline-end]:-left-1 data-[side=inline-end]:translate-x-[1.5px] data-[side=inline-end]:-translate-y-1/2 data-[side=inline-start]:top-1/2! data-[side=inline-start]:-right-1 data-[side=inline-start]:translate-x-[-1.5px] data-[side=inline-start]:-translate-y-1/2 data-[side=left]:top-1/2! data-[side=left]:-right-1 data-[side=left]:translate-x-[-1.5px] data-[side=left]:-translate-y-1/2 data-[side=right]:top-1/2! data-[side=right]:-left-1 data-[side=right]:translate-x-[1.5px] data-[side=right]:-translate-y-1/2 data-[side=top]:-bottom-2.5`

