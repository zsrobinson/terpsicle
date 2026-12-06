import {
  drawMark,
  type MarkId,
  type MarkLayer,
  type MarkRole,
} from "~/lib/brand/marks";

// A mark in the page, colored by tokens, so it follows the theme (every
// tile keeps its color; the dark-only keylines change). The drawing is in ~/lib/brand/marks. Each glyph has its own paint token
// (`product-<id>-fg`, `umbrella-glyph`), and a keyline drawn in one theme
// only hides in the other. Pixels stay pixels: the glyph has no
// anti-aliasing, so a mark is crisp at 20, 30 and 40px; only the tile's
// rounded corners are smooth.

/** Fill (and, for the keyline, stroke) classes per mark and role. */
const PAINT: Record<
  MarkId,
  Record<MarkRole, { fill: string; stroke: string }>
> = {
  umbrella: {
    tile: { fill: "fill-umbrella-tile", stroke: "stroke-umbrella-tile" },
    glyph: { fill: "fill-umbrella-glyph", stroke: "stroke-umbrella-glyph" },
    keyline: {
      fill: "fill-umbrella-keyline",
      stroke: "stroke-umbrella-keyline",
    },
    offset: { fill: "fill-umbrella-offset", stroke: "stroke-umbrella-offset" },
  },
  schedule: {
    tile: { fill: "fill-product-schedule", stroke: "stroke-product-schedule" },
    glyph: {
      fill: "fill-product-schedule-fg",
      stroke: "stroke-product-schedule-fg",
    },
    // The tile's dark edge: the umbrella's keyline ink (base-600, 3.7:1).
    keyline: {
      fill: "fill-umbrella-keyline",
      stroke: "stroke-umbrella-keyline",
    },
    offset: { fill: "fill-mark-offset", stroke: "stroke-mark-offset" },
  },
  reviews: {
    tile: { fill: "fill-product-reviews", stroke: "stroke-product-reviews" },
    glyph: {
      fill: "fill-product-reviews-fg",
      stroke: "stroke-product-reviews-fg",
    },
    // The tile's dark edge: the umbrella's keyline ink (base-600, 3.7:1).
    keyline: {
      fill: "fill-umbrella-keyline",
      stroke: "stroke-umbrella-keyline",
    },
    offset: { fill: "fill-mark-offset", stroke: "stroke-mark-offset" },
  },
  chat: {
    tile: { fill: "fill-product-chat", stroke: "stroke-product-chat" },
    glyph: {
      fill: "fill-product-chat-fg",
      stroke: "stroke-product-chat-fg",
    },
    // The tile's dark edge: the umbrella's keyline ink (base-600, 3.7:1).
    keyline: {
      fill: "fill-umbrella-keyline",
      stroke: "stroke-umbrella-keyline",
    },
    offset: { fill: "fill-mark-offset", stroke: "stroke-mark-offset" },
  },
  plan: {
    tile: { fill: "fill-product-plan", stroke: "stroke-product-plan" },
    glyph: {
      fill: "fill-product-plan-fg",
      stroke: "stroke-product-plan-fg",
    },
    // The tile's dark edge: the umbrella's keyline ink (base-600, 3.7:1).
    keyline: {
      fill: "fill-umbrella-keyline",
      stroke: "stroke-umbrella-keyline",
    },
    offset: { fill: "fill-mark-offset", stroke: "stroke-mark-offset" },
  },
  todo: {
    tile: { fill: "fill-product-todo", stroke: "stroke-product-todo" },
    glyph: {
      fill: "fill-product-todo-fg",
      stroke: "stroke-product-todo-fg",
    },
    // The tile's dark edge: the umbrella's keyline ink (base-600, 3.7:1).
    keyline: {
      fill: "fill-umbrella-keyline",
      stroke: "stroke-umbrella-keyline",
    },
    offset: { fill: "fill-mark-offset", stroke: "stroke-mark-offset" },
  },
};

/** A layer drawn in one theme only hides in the other. */
const ONLY_IN = { light: "dark:hidden", dark: "hidden dark:inline" } as const;

/**
 * One of the six marks at `size` px (20, 30 or 40 keeps it crisp). With a
 * `label` it's an image with that name; without one it's decoration beside
 * words that already say it.
 */
export function Mark({
  id,
  size,
  label,
  className,
}: {
  id: MarkId;
  size: number;
  label?: string;
  className?: string;
}) {
  const { viewBox, layers } = drawMark(id, size);
  const paint = PAINT[id];
  const shapes = layers.map((layer, i) => (
    <Layer
      // The layers of one mark never reorder.
      // biome-ignore lint/suspicious/noArrayIndexKey: see above
      key={i}
      layer={layer}
      paint={paint[layer.role]}
    />
  ));
  const common = { width: size, height: size, viewBox, className };
  return label ? (
    <svg role="img" aria-label={label} data-mark={id} {...common}>
      {shapes}
    </svg>
  ) : (
    <svg aria-hidden="true" data-mark={id} {...common}>
      {shapes}
    </svg>
  );
}

function Layer({
  layer,
  paint,
}: {
  layer: MarkLayer;
  paint: { fill: string; stroke: string };
}) {
  switch (layer.kind) {
    case "rect":
      return (
        <rect
          x={layer.x}
          y={layer.y}
          width={layer.size}
          height={layer.size}
          rx={layer.radius}
          shapeRendering={layer.radius ? undefined : "crispEdges"}
          className={paint.fill}
        />
      );
    case "outline":
      return (
        <rect
          x={layer.x}
          y={layer.y}
          width={layer.size}
          height={layer.size}
          rx={layer.radius}
          fill="none"
          strokeWidth={layer.width}
          className={
            layer.only ? `${paint.stroke} ${ONLY_IN[layer.only]}` : paint.stroke
          }
        />
      );
    case "path":
      return (
        <path
          d={layer.d}
          shapeRendering="crispEdges"
          opacity={layer.opacity < 1 ? layer.opacity : undefined}
          className={paint.fill}
        />
      );
  }
}
