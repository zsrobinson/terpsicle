import { describe, expect, it } from "vitest";
import { aCourse, aDeptChunk } from "~/fixtures";
import { TermFileHeadSchema, termFileReader, termFileText } from "./term-file";

const CMSC = aDeptChunk({
  dept: "CMSC",
  // Text that could be taken for the file's own lines.
  courses: [aCourse({ code: "CMSC351", description: 'One\n{"two"},\n]' })],
});
const MATH = aDeptChunk({
  dept: "MATH",
  courses: [aCourse({ code: "MATH140" })],
});
const text = termFileText(CMSC.termId, [
  { code: "CMSC", hash: "a".repeat(16), json: JSON.stringify(CMSC) },
  { code: "MATH", hash: "b".repeat(16), json: JSON.stringify(MATH) },
]);

describe("a whole term in one file", () => {
  it("is JSON, with its departments listed first", () => {
    const [head, ...chunks] = JSON.parse(text);
    expect(TermFileHeadSchema.parse(head).departments).toEqual([
      { code: "CMSC", hash: "a".repeat(16) },
      { code: "MATH", hash: "b".repeat(16) },
    ]);
    expect(chunks).toEqual([CMSC, MATH]);
  });

  it.each([1, 7, 1000])("reads the same in pieces of %i characters", (size) => {
    const read = termFileReader();
    const lines: string[] = [];
    for (let i = 0; i < text.length; i += size)
      lines.push(...read(text.slice(i, i + size)));
    expect(lines.map((line) => JSON.parse(line))).toEqual(JSON.parse(text));
  });
});
