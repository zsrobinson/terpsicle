import { findLinks, hostOf } from "../moderation/links";

// Links in a message (V2.md §8.6): its text in pieces, each link with the
// address it opens, so the row can make links clickable while what someone
// wrote still renders as plain text, never as HTML. The same finder the
// rules use, so "a link" means one thing everywhere.

export type TextPiece = {
  /** Where the piece starts in the text: a stable key. */
  readonly at: number;
  readonly text: string;
  /** For a link: the web address it opens (http or https only). */
  readonly href?: string;
  /** For a link: its site, for the tooltip ("docs.google.com"). */
  readonly host?: string;
};

/**
 * A message's text as plain pieces and links. A link without a scheme
 * ("terpsicle.com/schedule") opens over https; anything that doesn't parse
 * as an http or https address stays text.
 */
export function linkPieces(text: string): TextPiece[] {
  const pieces: TextPiece[] = [];
  let at = 0;
  for (const { span } of findLinks(text)) {
    const [start, end] = span;
    const raw = text.slice(start, end);
    let url: URL;
    try {
      url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
      continue;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") continue;
    if (start > at) pieces.push({ at, text: text.slice(at, start) });
    pieces.push({ at: start, text: raw, href: url.href, host: hostOf(raw) });
    at = end;
  }
  if (at < text.length) pieces.push({ at, text: text.slice(at) });
  return pieces;
}
