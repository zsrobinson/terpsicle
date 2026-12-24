import { describe, expect, it } from "vitest";
import { importMapText } from "./import-map";

describe("importMapText", () => {
  it("can't end the script it's put in, and means the same", () => {
    const map = '{"imports":{"/a</script>.js":"/b.js"}}';
    const text = importMapText(new TextEncoder().encode(map));
    expect(text).not.toContain("<");
    expect(JSON.parse(text)).toEqual(JSON.parse(map));
  });
});
