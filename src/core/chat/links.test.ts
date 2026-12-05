import { describe, expect, it } from "vitest";
import { linkPieces } from "./links";

describe("linkPieces", () => {
  it("splits a message into text and links, keeping every character", () => {
    const text =
      "notes: https://www.cs.umd.edu/class/cmsc351/notes.pdf, and terpsicle.com/schedule too.";
    const pieces = linkPieces(text);
    expect(pieces.map((p) => p.text).join("")).toBe(text);
    expect(pieces.filter((p) => p.href)).toEqual([
      {
        at: 7,
        text: "https://www.cs.umd.edu/class/cmsc351/notes.pdf",
        href: "https://www.cs.umd.edu/class/cmsc351/notes.pdf",
        host: "cs.umd.edu",
      },
      {
        at: 59,
        text: "terpsicle.com/schedule",
        href: "https://terpsicle.com/schedule",
        host: "terpsicle.com",
      },
    ]);
  });

  it("leaves plain text alone, emails and file names included", () => {
    for (const text of [
      "see you at office hours",
      "email me at testudo@terpmail.umd.edu",
      "the lecture09.pdf and Node.js setup",
    ])
      expect(linkPieces(text)).toEqual([{ at: 0, text }]);
  });

  it("never makes anything but a web address clickable", () => {
    const pieces = linkPieces("javascript:alert(1) and data:text/html,hi");
    expect(pieces.every((p) => p.href === undefined)).toBe(true);
  });

  it("opens a bare www address over https", () => {
    expect(linkPieces("www.youtube.com/watch?v=abc")[0]?.href).toBe(
      "https://www.youtube.com/watch?v=abc",
    );
  });
});
