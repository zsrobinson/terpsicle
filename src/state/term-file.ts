import {
  type TermFileHead,
  TermFileHeadSchema,
  termFileReader,
} from "~/core/catalog/term-file";
import {
  type ContentHash,
  deptChunkKey,
  type TermId,
  termFileKey,
} from "~/core/schema";
import type { DataSource } from "./data-source";

/**
 * `source`, with a term's departments read out of its one file
 * (~/core/catalog/term-file) instead of from about 200 of their own. The file
 * is asked for once, by the first department that needs the network, and each
 * department has its data as soon as its line is in.
 *
 * A department the file doesn't have at the hash asked for (the seats job
 * publishes a changed one before the next file is written), or that it never
 * got to, is read from its own file.
 */
export function withTermFile(
  source: DataSource,
  termId: TermId,
  hash: ContentHash,
  onRead: () => void = () => {},
): DataSource {
  const { readStream } = source;
  if (!readStream) return source;
  let file: ReturnType<typeof openTermFile> | undefined;
  return {
    ...source,
    readJson: async (key, options) => {
      if (!key.startsWith(`catalog/${termId}/dept/`))
        return source.readJson(key, options);
      file ??= openTermFile(readStream(termFileKey(termId, hash), options));
      const text = await file(key);
      if (text === null) return source.readJson(key, options);
      onRead();
      return JSON.parse(text) as unknown;
    },
  };
}

/** Reads the file to its end; the result gives a key's JSON once it's in, or null if it won't be. */
function openTermFile(opening: Promise<ReadableStream<Uint8Array>>) {
  /** What's been read and not asked for yet. */
  const arrived = new Map<string, string>();
  const waiting = new Map<string, (text: string | null) => void>();
  /** The keys still to come; null until the first line says. */
  let coming: Set<string> | null = null;
  let ended = false;

  const giveUp = (gone: (key: string) => boolean) => {
    for (const [key, give] of waiting)
      if (gone(key)) {
        waiting.delete(key);
        give(null);
      }
  };
  const read = async () => {
    const reader = (await opening).getReader();
    const decoder = new TextDecoder();
    const linesOf = termFileReader();
    let order: string[] | null = null;
    let next = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      for (const line of linesOf(decoder.decode(value, { stream: true }))) {
        if (!order) {
          order = keysOf(TermFileHeadSchema.parse(JSON.parse(line)));
          const listed = new Set(order);
          coming = listed;
          giveUp((key) => !listed.has(key));
          continue;
        }
        const key = order[next++];
        if (key === undefined) return;
        coming?.delete(key);
        const give = waiting.get(key);
        if (give) {
          waiting.delete(key);
          give(line);
        } else arrived.set(key, line);
      }
    }
  };
  // However it ends, what's still waited for is read from its own file, which
  // says what's wrong if that fails too.
  void read()
    .catch(() => {})
    .finally(() => {
      ended = true;
      giveUp(() => true);
    });

  return (key: string): Promise<string | null> => {
    const text = arrived.get(key);
    if (text !== undefined) {
      arrived.delete(key);
      return Promise.resolve(text);
    }
    if (ended || (coming && !coming.has(key))) return Promise.resolve(null);
    return new Promise((give) => waiting.set(key, give));
  };
}

const keysOf = ({ termId, departments }: TermFileHead): string[] =>
  departments.map((d) => deptChunkKey(termId, d.code, d.hash));
