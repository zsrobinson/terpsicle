/**
 * A motion token (`--dur-slow`, `--ease-out`; styles.css) as the Web
 * Animations API wants it, which reads no variables: a duration in ms.
 */
export function durationToken(
  el: Element,
  token: `--dur-${string}`,
  fallback: number,
): number {
  const raw = getComputedStyle(el).getPropertyValue(token).trim();
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return fallback;
  // A minifier writes 140ms as .14s.
  return raw.endsWith("ms") ? n : n * 1000;
}

export function easeToken(el: Element, token: `--ease-${string}`): string {
  return getComputedStyle(el).getPropertyValue(token).trim() || "ease-out";
}

export const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
