import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { emojiGroups, type RawEmoji } from "../src/core/chat/emoji-catalog";
import { onlyFieldsRead } from "./emoji-fields";

it("gives the picker the same emoji as the whole file", () => {
  const whole = readFileSync(
    "node_modules/emojibase-data/en/data.json",
    "utf8",
  );
  const cut = onlyFieldsRead(whole);
  expect(cut.length).toBeLessThan(whole.length / 2);
  const groups = emojiGroups(JSON.parse(cut) as RawEmoji[]);
  expect(groups).toEqual(emojiGroups(JSON.parse(whole) as RawEmoji[]));
  expect(groups.flatMap((g) => g.emoji).length).toBeGreaterThan(1500);
});
