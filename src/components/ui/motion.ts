/**
 * What a script needs of the motion tokens: the durations it plays, and
 * waits for. styles.css's own values, held to them by a test.
 */
export const DUR_MS = { "--dur-glide": 140, "--dur-slow": 280 } as const;

/**
 * A motion token as the Web Animations API wants it, which reads no
 * variables: a duration in ms.
 */
export function durationToken(el: Element, token: keyof typeof DUR_MS): number {
  const raw = getComputedStyle(el).getPropertyValue(token).trim();
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return DUR_MS[token];
  // A minifier writes 140ms as .14s.
  return raw.endsWith("ms") ? n : n * 1000;
}

export function easeToken(el: Element, token: `--ease-${string}`): string {
  return getComputedStyle(el).getPropertyValue(token).trim() || "ease-out";
}

export const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
