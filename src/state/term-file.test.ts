import { describe, expect, it } from "vitest";
import { termFileText } from "~/core/catalog/term-file";
import { deptChunkKey } from "~/core/schema";
import { aDeptChunk } from "~/fixtures";
import type { DataSource } from "./data-source";
import { withTermFile } from "./term-file";

const HASH = "a".repeat(16);
const CMSC = aDeptChunk({ dept: "CMSC", courses: [] });
const MATH = aDeptChunk({ dept: "MATH", courses: [] });
const TERM = CMSC.termId;
const keyOf = (dept: string) => deptChunkKey(TERM, dept, HASH);
const lines = termFileText(TERM, [
  { code: "CMSC", hash: HASH, json: JSON.stringify(CMSC) },
  { code: "MATH", hash: HASH, json: JSON.stringify(MATH) },
]).split(/(?<=\n)/);

/** A source whose one file is sent a piece at a time, and which files were read on their own. */
function aSlowSource() {
  const own: string[] = [];
  let out: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      out = controller;
    },
  });
  const source: DataSource = {
    kind: "live",
    readJson: async (key) => {
      own.push(key);
      return { own: key };
    },
    readBinary: async () => new ArrayBuffer(0),
    readStream: async () => body,
  };
  return {
    own,
    read: withTermFile(source, TERM, HASH).readJson,
    send: (text: string) => out?.enqueue(new TextEncoder().encode(text)),
    fail: () => out?.error(new Error("connection lost")),
  };
}

describe("a term read from its one file", () => {
  it("gives each department as its line arrives", async () => {
    const file = aSlowSource();
    const cmsc = file.read(keyOf("CMSC"));
    // [, the head, CMSC.
    file.send(lines.slice(0, 3).join(""));
    expect(await cmsc).toEqual(CMSC);
    file.send(lines.slice(3).join(""));
    expect(await file.read(keyOf("MATH"))).toEqual(MATH);
    expect(file.own).toEqual([]);
  });

  it("reads a department the file doesn't have from its own file, without waiting for the rest", async () => {
    const file = aSlowSource();
    const engl = file.read(keyOf("ENGL"));
    file.send(lines.slice(0, 2).join(""));
    expect(await engl).toEqual({ own: keyOf("ENGL") });
  });

  it("reads what's left from their own files when the connection drops", async () => {
    const file = aSlowSource();
    const both = [file.read(keyOf("CMSC")), file.read(keyOf("MATH"))];
    file.send(lines.slice(0, 3).join(""));
    expect(await both[0]).toEqual(CMSC);
    file.fail();
    expect(await both[1]).toEqual({ own: keyOf("MATH") });
  });

  it("leaves the term's other files alone", async () => {
    const file = aSlowSource();
    expect(await file.read("catalog/terms.json")).toEqual({
      own: "catalog/terms.json",
    });
  });
});
