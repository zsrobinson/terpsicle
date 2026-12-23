import { cn } from "cn";
import {
  ChevronDown,
  ClipboardCheck,
  Ellipsis,
  Heart,
  List,
  type LucideIcon,
  Plus,
  Search,
  TriangleAlert,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { PanelHeader, SectionHeader } from "~/components/panel";
import {
  CountBadge,
  RailButton,
  railHint,
  WorkbenchRail,
} from "~/components/workbench/rail";
import { ProblemsCount } from "~/components/workbench/status";
import { TONE_FILL } from "~/lib/emphasis";
import { ActionMenu, ActionMenuItem } from "~/ui/action-menu";
import { Badge } from "~/ui/badge";
import { BAR_BUTTON, BAR_ICON_BUTTON, BAR_PICKER, Button } from "~/ui/button";
import { CARD_SURFACE } from "~/ui/card";
import { Checkbox } from "~/ui/checkbox";
import { Chip } from "~/ui/chip";
import { ChipRadioGroup } from "~/ui/chip-radio-group";
import { FittingLine } from "~/ui/fitting-line";
import { Kbd } from "~/ui/kbd";
import { ListRow, RowList } from "~/ui/list-row";
import { PageSection } from "~/ui/page-section";
import { POPUP_CARD } from "~/ui/popup";
import { RADIUS } from "~/ui/radius";
import { TermTag } from "~/ui/term-tag";
import { noteToast, undoToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";

// The kit's basics (docs/RULES.md §3–§8): the type scale, the surfaces, the
// corner ladder, every button, chip and label, a list's forms, and the
// frame's own pieces. The bigger pieces are the page's other parts.

export function BasicParts() {
  return (
    <>
      <TypeAndColor />
      <Shape />
      <Buttons />
      <Chips />
      <Labels />
      <Lists />
      <Frame />
    </>
  );
}

function Panel({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("min-w-0 overflow-hidden", CARD_SURFACE, className)}>
      {children}
    </div>
  );
}

function Caption({ children }: { children: ReactNode }) {
  return <span className="emph-meta">{children}</span>;
}

const TYPE = [
  ["text-xl", "20/28", "Nothing on Monday yet", "emph-title text-xl"],
  ["text-lg", "18/24", "Notification settings", "emph-title text-lg"],
  ["text-base", "16/24", "Problems", "emph-title text-base"],
  ["text-sm", "14/20", "Introduction to Computer Systems", "text-sm"],
  ["text-xs", "12/16", "Synced 14 minutes ago", "emph-meta"],
  ["text-2xs", "10/13", "Courses", "text-2xs text-muted"],
] as const;

const SURFACES = [
  ["Chrome", "bg-chrome"],
  ["Paper", "bg-bg"],
  ["Popover", "bg-popover"],
  ["Hover", "bg-hover-weak"],
] as const;

function TypeAndColor() {
  return (
    <PageSection title="Type and color">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="flex flex-col gap-3 p-4">
          {TYPE.map(([name, size, words, look]) => (
            <div key={name} className="flex items-baseline gap-4">
              <span className="emph-meta w-24 shrink-0">
                {name} {size}
              </span>
              <span className={cn("min-w-0 truncate", look)}>{words}</span>
            </div>
          ))}
        </Panel>
        <Panel className="flex flex-col gap-4 p-4">
          <div className="grid grid-cols-4 gap-2">
            {SURFACES.map(([name, fill]) => (
              <div key={name} className="flex flex-col gap-1">
                <span
                  className={cn(
                    "h-12 ring-1 ring-hairline",
                    RADIUS.control,
                    fill,
                  )}
                />
                <Caption>{name}</Caption>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <span>Primary text</span>
            <span className="text-muted">Secondary text</span>
            <span className="text-faint">Faint text</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge className={TONE_FILL.warn}>
              <TriangleAlert aria-hidden="true" />
              Tight connection
            </Badge>
            <Badge className={TONE_FILL.error}>Overlaps ENGL393</Badge>
            <Badge className={TONE_FILL.ok}>Fits</Badge>
          </div>
        </Panel>
      </div>
    </PageSection>
  );
}

const CORNERS = [
  ["4", "Marks", "size-12", RADIUS.mark],
  ["6", "Blocks, tags", "size-12", RADIUS.tag],
  ["8", "Controls, rows", "size-12", RADIUS.control],
  ["12", "Cards, menus", "size-12", RADIUS.container],
  ["16", "Dialogs", "size-12", RADIUS.dialog],
] as const;

function Shape() {
  return (
    <PageSection title="Corners">
      <Panel className="flex flex-wrap gap-6 p-4">
        {CORNERS.map(([px, role, size, corner]) => (
          <div key={px} className="flex items-center gap-2">
            <span className={cn("bg-hover", size, corner)} />
            <span className="flex flex-col">
              <span className="tnum font-medium text-sm">{px}px</span>
              <Caption>{role}</Caption>
            </span>
          </div>
        ))}
      </Panel>
    </PageSection>
  );
}

const VARIANTS = [
  "default",
  "outline",
  "ghost",
  "destructive",
  "ghost-destructive",
] as const;
const SIZES = [
  ["lg", "36"],
  ["default", "32"],
  ["sm", "28"],
  ["xs", "24"],
] as const;

function Buttons() {
  return (
    <PageSection title="Buttons">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="flex flex-col gap-3 p-4">
          {SIZES.map(([size, px]) => (
            <div key={size} className="flex flex-wrap items-center gap-2">
              <span className="emph-meta w-8">{px}</span>
              {VARIANTS.map((variant) => (
                <Button key={variant} variant={variant} size={size}>
                  {variant === "default"
                    ? "Add section"
                    : variant === "outline"
                      ? "Compare"
                      : variant === "ghost"
                        ? "Not now"
                        : "Delete"}
                </Button>
              ))}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <span className="emph-meta w-8">Off</span>
            {VARIANTS.map((variant) => (
              <Button key={variant} variant={variant} disabled>
                Save
              </Button>
            ))}
          </div>
        </Panel>
        <Panel className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            {(["icon-lg", "icon", "icon-sm", "icon-xs"] as const).map(
              (size) => (
                <WithTooltip key={size} label="New schedule">
                  <Button
                    variant="outline"
                    size={size}
                    aria-label={`New schedule (${size})`}
                  >
                    <Plus aria-hidden="true" />
                  </Button>
                </WithTooltip>
              ),
            )}
            <Button variant="outline">
              <Search aria-hidden="true" />
              Search
            </Button>
          </div>
          {/* A bar's own controls, on the chrome. */}
          <div
            className={cn(
              "flex flex-wrap items-center gap-1 bg-chrome p-2",
              RADIUS.control,
            )}
          >
            <button type="button" className={BAR_PICKER}>
              Spring 2027
              <TermTag tag="next" />
              <ChevronDown data-icon="inline-end" aria-hidden="true" />
            </button>
            <button type="button" className={cn(BAR_BUTTON, "text-muted")}>
              Feedback
            </button>
            <WithTooltip label="Schedule options">
              <button
                type="button"
                aria-label="Schedule options, in a bar"
                className={BAR_ICON_BUTTON}
              >
                <Ellipsis aria-hidden="true" />
              </button>
            </WithTooltip>
            <ProblemsCount counts={{ error: 0, warning: 5, info: 0 }} />
            <ProblemsCount counts={{ error: 0, warning: 0, info: 0 }} />
          </div>
        </Panel>
      </div>
    </PageSection>
  );
}

function Chips() {
  const [open, setOpen] = useState(true);
  const [online, setOnline] = useState(false);
  const [saved, setSaved] = useState(true);
  const [preset, setPreset] = useState("work");
  return (
    <PageSection title="Chips, checks and toasts">
      <Panel className="flex flex-wrap items-center gap-x-6 gap-y-3 p-4">
        <div className="flex flex-wrap gap-1">
          <Chip on={open} aria-pressed={open} onClick={() => setOpen(!open)}>
            Open seats
          </Chip>
          <Chip
            on={online}
            aria-pressed={online}
            onClick={() => setOnline(!online)}
          >
            Online
          </Chip>
          <Chip
            on={saved}
            icon={<Heart aria-hidden="true" />}
            aria-pressed={saved}
            onClick={() => setSaved(!saved)}
          >
            Bookmarked
          </Chip>
          <Chip on={false} disabled>
            Honors
          </Chip>
        </div>
        <ChipRadioGroup
          label="Presets"
          value={preset}
          onValueChange={setPreset}
          options={[
            { value: "work", label: "Work" },
            { value: "lunch", label: "Lunch" },
            { value: "gym", label: "Gym" },
          ]}
        />
        <div className="flex items-center gap-3">
          <Checkbox tooltip="Mark done" aria-label="Project 2" defaultChecked />
          <Checkbox tooltip="Mark done" aria-label="Problem set 4" />
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              undoToast({
                id: "kit",
                message: "Removed CMSC351",
                onUndo: () => undefined,
              })
            }
          >
            Show an undo
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => noteToast("Link copied")}
          >
            Show a note
          </Button>
        </div>
      </Panel>
    </PageSection>
  );
}

function Labels() {
  return (
    <PageSection title="Tags, badges and keys">
      <Panel className="flex flex-wrap items-center gap-4 p-4">
        <TermTag tag="now" />
        <TermTag tag="next" />
        <Badge>Main schedule</Badge>
        <span className="flex items-center gap-1">
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </span>
        {(["warn", "error", "accent"] as const).map((tone) => (
          <span key={tone} className="relative flex size-8 items-center">
            <List aria-hidden="true" className="size-5 text-muted" />
            <CountBadge count={tone === "accent" ? "9+" : 5} tone={tone} />
          </span>
        ))}
      </Panel>
    </PageSection>
  );
}

const ROWS = [
  ["0101", "Grace Kowalczyk", "MWF 10–10:50am · CSI 1115", "Full"],
  ["0201", "Keiko Ashdown", "TuTh 9:30–10:45am · IRB 0324", "3 left"],
  ["0301", "Kemi Adeyemi", "TuTh 2–3:15pm · ESJ 0202", "12 left"],
] as const;

function RowMenu({ name }: { name: string }) {
  return (
    <ActionMenu
      title={name}
      tooltip="Section options"
      trigger={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`${name} options`}
          className="text-muted"
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      }
    >
      <ActionMenuItem>Watch for a seat</ActionMenuItem>
      <ActionMenuItem>View on map</ActionMenuItem>
    </ActionMenu>
  );
}

function Lists() {
  return (
    <PageSection title="Panels and lists">
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel>
          <PanelHeader title="Sections" facts={["3 of 14 fit"]} />
          <SectionHeader title="Open seats" count="3" />
          <RowList divided>
            {ROWS.map(([id, who, when, seats], i) => (
              <ListRow
                key={id}
                align="start"
                state={i === 1 ? "current" : undefined}
                secondary={when}
                trail={<span className="text-muted">{seats}</span>}
                menu={<RowMenu name={id} />}
              >
                <span className="ident font-medium">{id}</span> {who}
              </ListRow>
            ))}
          </RowList>
        </Panel>
        <Panel>
          <PanelHeader
            title="Bookmarked"
            right={
              <WithTooltip label="Search courses">
                <Button variant="ghost" size="icon-sm" aria-label="Search all">
                  <Search aria-hidden="true" />
                </Button>
              </WithTooltip>
            }
          />
          <RowList className="pt-2">
            {["Algorithms", "Compilers", "Computer Networks"].map((name, i) => (
              <ListRow
                key={name}
                density="compact"
                choice
                state={i === 0 ? "current" : undefined}
              >
                {name}
              </ListRow>
            ))}
          </RowList>
          {/* A line that says the longest of its forms that fits. */}
          <div className="px-4 pt-2 text-muted text-xs">
            <FittingLine
              forms={[
                { words: "Tight: about 8 min walk from IRB, 10 min between" },
                { words: "Tight: about 8 min walk, 10 min between" },
                { words: "Tight: about 8 min walk" },
              ]}
            />
          </div>
          <SectionHeader title="Past terms" />
          <RowList>
            {["Fall 2026", "Summer 2026"].map((name) => (
              <ListRow key={name} density="compact">
                {name}
              </ListRow>
            ))}
          </RowList>
        </Panel>
        <div className={cn("flex h-fit flex-col p-1", POPUP_CARD)}>
          <RowList>
            {["Rename", "Duplicate", "Make main schedule"].map((name) => (
              <button
                key={name}
                type="button"
                className={cn(
                  "flex h-8 w-full items-center px-2 text-left text-sm",
                  RADIUS.row,
                )}
              >
                {name}
              </button>
            ))}
          </RowList>
        </div>
      </div>
    </PageSection>
  );
}

const TOOLS: readonly (readonly [string, LucideIcon])[] = [
  ["Courses", List],
  ["Search", Search],
  ["Problems", TriangleAlert],
  ["Register", ClipboardCheck],
];

function Frame() {
  const [tool, setTool] = useState("Courses");
  return (
    <PageSection title="Rail and sheet">
      <div
        className={cn(
          "flex h-72 bg-chrome pt-2 ring-1 ring-hairline",
          RADIUS.container,
        )}
      >
        <WorkbenchRail label="Sample tools">
          {TOOLS.map(([label, icon], i) => (
            <RailButton
              key={label}
              icon={icon}
              label={label}
              hint={railHint(label, {
                current: label === tool,
                open: true,
                drilled: false,
              })}
              shortcut={String(i + 1)}
              current={label === tool}
              open
              controls="kit-sheet"
              onClick={() => setTool(label)}
              badge={
                label === "Problems" ? (
                  <CountBadge count={5} tone="warn" />
                ) : null
              }
            />
          ))}
        </WorkbenchRail>
        <div
          id="kit-sheet"
          className={cn(
            "mr-2 mb-2 flex min-w-0 flex-1 border border-hairline bg-bg",
            RADIUS.container,
          )}
        >
          <div className="w-64 border-hairline border-r">
            <PanelHeader title={tool} />
          </div>
        </div>
      </div>
    </PageSection>
  );
}
