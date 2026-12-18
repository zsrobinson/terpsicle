import type { CSSProperties } from "react";
import { courseColorTokens } from "~/core/color";
import type { CourseColor } from "~/core/schema";

// Course tints as inline CSS variables. Tailwind can't see class names built
// from a palette id, so each id maps to its theme tokens (src/styles.css)
// here, and both themes follow automatically.

const cssVar = (token: string) => `var(--${token})`;

/**
 * A placed class (docs/design/hybrid.md §1): the soft tint, its readable
 * ink, and a 1px ring a step past the tint. No accent bar down the left
 * edge: the owner finds it reads as generic (docs/decisions.md, "No
 * accent bars down a block's left edge").
 */
export function tintStyle(color: CourseColor): CSSProperties {
  const t = courseColorTokens(color);
  return {
    backgroundColor: cssVar(t.bg),
    borderColor: cssVar(t.ring),
    color: cssVar(t.fg),
  };
}

/** The open course's own blocks: a ring in its hue, for a `ring-2`. */
export function ringStyle(color: CourseColor): CSSProperties {
  return {
    "--tw-ring-color": cssVar(courseColorTokens(color).border),
    borderColor: "transparent",
  } as CSSProperties;
}

/**
 * A ghost: the course's outline and words on the page itself. Opaque, so
 * what lies under it in a narrow day doesn't show through its words.
 */
export function ghostStyle(color: CourseColor): CSSProperties {
  const t = courseColorTokens(color);
  return {
    backgroundColor: "var(--bg)",
    // Halfway from the ring to the hue: the ring alone is lost on paper.
    borderColor: `color-mix(in oklab, ${cssVar(t.border)} 50%, ${cssVar(t.ring)})`,
    color: cssVar(t.fg),
  };
}

/** The course dot (lists, the hint strip, the color picker). */
export function dotStyle(color: CourseColor): CSSProperties {
  return { backgroundColor: cssVar(courseColorTokens(color).dot) };
}

/**
 * A class just removed (./removed-in-place): only its dashed border, in the
 * course's own border color, on the page itself, so it reads as a place
 * left empty, not as a section to pick.
 */
export function removedStyle(color: CourseColor): CSSProperties {
  return {
    backgroundColor: "var(--bg)",
    borderColor: cssVar(courseColorTokens(color).border),
  };
}
