import { z } from "zod";
import {
  ContentHashSchema,
  DeptCodeSchema,
  SCHEMA_VERSIONS,
  TermIdSchema,
} from "~/core/schema";

// A whole term in one file (docs/DATA.md §2.1): a JSON array with one item to
// a line, so a browser reads each department as its line comes instead of
// parsing 5 MB at once. The first line says which departments follow, in order,
// and at which hash; each line after it is that department's file as published.

export const TermFileHeadSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSIONS.catalog),
  termId: TermIdSchema,
  departments: z.array(
    z.object({ code: DeptCodeSchema, hash: ContentHashSchema }),
  ),
});
export type TermFileHead = z.infer<typeof TermFileHeadSchema>;

/** A department's published file: its hash and its JSON, on one line as published. */
export interface TermFileDept {
  code: string;
  hash: string;
  json: string;
}

export function termFileText(
  termId: string,
  departments: readonly TermFileDept[],
): string {
  const head: TermFileHead = {
    schemaVersion: SCHEMA_VERSIONS.catalog,
    termId,
    departments: departments.map(({ code, hash }) => ({ code, hash })),
  };
  const lines = [JSON.stringify(head), ...departments.map((d) => d.json)];
  return `[\n${lines.join(",\n")}\n]`;
}

/**
 * Turns the file's text, in whatever pieces it comes, into its items' JSON:
 * each call returns the lines that piece completes.
 */
export function termFileReader(): (piece: string) => string[] {
  let rest = "";
  return (piece) => {
    const lines = (rest + piece).split("\n");
    rest = lines.pop() ?? "";
    return lines
      .filter((line) => line.startsWith("{"))
      .map((line) => (line.endsWith(",") ? line.slice(0, -1) : line));
  };
}
