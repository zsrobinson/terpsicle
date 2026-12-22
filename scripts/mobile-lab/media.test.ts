import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cornerColor } from "./media";

/** A one-pixel PNG (its checksums left empty: nothing here reads them). */
function aPng(type: number, depth: number, samples: number[]): Buffer {
  const chunk = (name: string, data: Buffer) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, Buffer.from(name), data, Buffer.alloc(4)]);
  };
  const header = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, depth, type, 0, 0, 0]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, ...samples]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("cornerColor", () => {
  it("reads the first pixel, 8 or 16 bits a sample", () => {
    expect(cornerColor(aPng(6, 8, [16, 15, 15, 255]))).toEqual([16, 15, 15]);
    expect(cornerColor(aPng(2, 16, [255, 1, 252, 2, 240, 3]))).toEqual([
      255, 252, 240,
    ]);
  });

  it("says nothing about a picture it can't read", () => {
    expect(cornerColor(aPng(3, 8, [0]))).toBeNull();
    expect(cornerColor(Buffer.from("not a png"))).toBeNull();
  });
});
