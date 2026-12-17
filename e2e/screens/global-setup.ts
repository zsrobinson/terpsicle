import { rm } from "node:fs/promises";
import path from "node:path";

// Every Screens run starts from an empty test-results/screens/: a picture or
// a findings file left by an earlier run (another filter, another tree) was
// read as this run's (review round 15: a summary of stale findings sent the
// fix to three pages that had none). Runs once per invocation, before the
// warm-up and every capture; a CI shard is its own invocation.
export default async function clearScreens(): Promise<void> {
  await rm(path.resolve("test-results/screens"), {
    recursive: true,
    force: true,
  });
}
