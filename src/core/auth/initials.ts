/**
 * "Testudo Terrapin" → "TT"; one word → its first letter. The account's
 * mark (no pictures, ever: docs/decisions.md), and what the frame snapshot
 * keeps so the bar draws it before /api/me answers (src/lib/boot-hints.ts).
 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0]?.[0] ?? "";
  const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : "";
  return `${first}${last}`.toUpperCase();
}

/**
 * Whether `value` is something `initials` could have made: one to three
 * letters or digits. The snapshot is read back from storage, which anything
 * on this device can write, so what goes into the bar's CSS is checked.
 */
export function isInitials(value: unknown): value is string {
  return typeof value === "string" && /^[\p{L}\p{N}]{1,3}$/u.test(value);
}
