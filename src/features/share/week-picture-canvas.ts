import { courseColorTokens } from "~/core/color";
import {
  WEEK_PICTURE,
  type WeekPictureClass,
  type WeekPictureLayout,
} from "~/core/share";

// Paints core's week layout (~/core/share/week-picture) onto a canvas and
// returns a PNG. Colors and the font come from the page's own CSS variables
// at the moment of painting, so the picture is in whichever theme is on
// screen, and in the same paper and ink as the calendar.

/**
 * The page's value for a color token, as the browser resolves it: whatever
 * form the stylesheet writes it in, a probe's computed color is one a canvas
 * takes.
 */
function themeColors(tokens: readonly string[]): Map<string, string> {
  const probe = document.createElement("span");
  probe.style.display = "none";
  document.body.append(probe);
  const out = new Map<string, string>();
  for (const token of tokens) {
    probe.style.color = `var(--${token})`;
    out.set(token, getComputedStyle(probe).color);
  }
  probe.remove();
  return out;
}

/** The page's own type (Geist), as the body sets it. */
function themeFont(): string {
  return getComputedStyle(document.body).fontFamily || "system-ui, sans-serif";
}

/** The picture's sharpness: at least twice its CSS size, so it stays crisp when zoomed or pasted on a phone. */
function pixelRatio(): number {
  return Math.max(2, Math.ceil(window.devicePixelRatio || 1));
}

/** Paints the week and encodes it as a PNG. */
export async function paintWeekPicture(
  layout: WeekPictureLayout,
): Promise<Blob> {
  // Geist is a web font: a canvas draws with a fallback until it's loaded.
  await document.fonts?.ready;
  const courseTokens = [...new Set(layout.classes.map((c) => c.color))].flatMap(
    (color) => {
      const t = courseColorTokens(color);
      return [t.bg, t.ring, t.fg];
    },
  );
  const colors = themeColors([
    "bg",
    "fg",
    "muted",
    "hairline",
    ...courseTokens,
  ]);
  const color = (token: string) => colors.get(token) ?? "CanvasText";
  const family = themeFont();
  const font = (size: number, weight = 400) => `${weight} ${size}px ${family}`;

  const ratio = pixelRatio();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(layout.width * ratio);
  canvas.height = Math.round(layout.height * ratio);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser can't draw on a canvas.");
  ctx.scale(ratio, ratio);

  const P = WEEK_PICTURE;
  ctx.fillStyle = color("bg");
  ctx.fillRect(0, 0, layout.width, layout.height);

  // The plan's name, then its term in the muted ink.
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  ctx.fillStyle = color("fg");
  ctx.font = font(P.titleSize, 600);
  ctx.fillText(layout.title, P.padding, layout.titleBaseline);
  const titleWidth = ctx.measureText(layout.title).width;
  ctx.fillStyle = color("muted");
  ctx.font = font(P.titleSize - 2);
  ctx.fillText(
    `· ${layout.subtitle}`,
    P.padding + titleWidth + 8,
    layout.titleBaseline,
  );

  // Day names over their columns.
  ctx.font = font(P.daySize, 500);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const day of layout.days)
    ctx.fillText(
      day.label,
      day.x + day.width / 2,
      day.y + P.dayHeaderHeight / 2,
    );

  // Hairlines: one per hour across the grid, and one between columns.
  const { grid } = layout;
  ctx.strokeStyle = color("hairline");
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const hour of layout.hours) {
    const y = Math.round(hour.y) + 0.5;
    ctx.moveTo(grid.x, y);
    ctx.lineTo(grid.x + grid.width, y);
  }
  for (const day of layout.days.slice(1)) {
    const x = Math.round(day.x) + 0.5;
    ctx.moveTo(x, grid.y);
    ctx.lineTo(x, grid.y + grid.height);
  }
  ctx.stroke();

  // Hour labels, right-aligned in the gutter, centered on their line.
  ctx.fillStyle = color("muted");
  ctx.font = font(P.hourSize);
  ctx.textAlign = "right";
  for (const hour of layout.hours) ctx.fillText(hour.label, grid.x - 8, hour.y);

  for (const block of layout.classes) paintClass(ctx, block, color, font);

  if (layout.footer) {
    ctx.fillStyle = color("muted");
    ctx.font = font(P.footerSize);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(
      layout.footer,
      grid.x,
      grid.y + grid.height + P.footerHeight / 2 + 2,
    );
  }

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("The picture came out empty.")),
      "image/png",
    ),
  );
}

/** A class as the calendar draws one: its tint, a ring, its ink. */
function paintClass(
  ctx: CanvasRenderingContext2D,
  block: WeekPictureClass,
  color: (token: string) => string,
  font: (size: number, weight?: number) => string,
) {
  const P = WEEK_PICTURE;
  const t = courseColorTokens(block.color);
  ctx.beginPath();
  ctx.roundRect(
    block.x + 0.5,
    block.y + 0.5,
    block.width - 1,
    block.height - 1,
    P.blockRadius,
  );
  ctx.fillStyle = color(t.bg);
  ctx.fill();
  ctx.strokeStyle = color(t.ring);
  ctx.lineWidth = 1;
  ctx.stroke();

  // Words that don't fit a narrow box are cut at its edge, not spilled.
  ctx.save();
  ctx.clip();
  ctx.fillStyle = color(t.fg);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const x = block.x + P.blockPadding;
  const top =
    block.height < P.codeSize + 2 * P.blockPadding ? 1 : P.blockPadding;
  ctx.font = font(P.codeSize, 600);
  ctx.fillText(block.code, x, block.y + top);
  if (block.time) {
    ctx.font = font(P.timeSize);
    ctx.fillText(block.time, x, block.y + top + P.codeSize + 3);
  }
  ctx.restore();
}
