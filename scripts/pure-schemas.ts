import { type Plugin, parseAst } from "vite";

// zod builds a schema with calls (`z.object({ … }).optional()`), and a bundler
// has to keep a call nobody marked as pure, used or not. So one schema a page
// needed brought every other one in its file, and whatever those were made of.
//
// This marks what each constant in src/core/schema is made from as pure, so
// one that nothing uses is left out. It's safe because those files only define
// things (docs/decisions.md, "Our modules have no side effects on import").
// Rolldown's `manualPureFunctions: ["z"]` covers `z.object()`, but not a
// schema made from another (`TermIdSchema.nullable()`).

const SCHEMA_FILE = /\/src\/core\/schema\/[^/]+\.ts$/;

/** Made without running anything, so already left out when unused. */
const INERT = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
  "Identifier",
  "Literal",
]);

/** `const A = expr` → `const A = (() => (expr))()`, marked pure. */
export function markPure(code: string): string {
  let out = "";
  let done = 0;
  for (const node of parseAst(code).body) {
    const declaration =
      node.type === "ExportNamedDeclaration" ? node.declaration : node;
    if (declaration?.type !== "VariableDeclaration") continue;
    if (declaration.kind !== "const") continue;
    for (const { init } of declaration.declarations) {
      if (!init || INERT.has(init.type)) continue;
      out += `${code.slice(done, init.start)}/* @__PURE__ */ (() => (${code.slice(init.start, init.end)}))()`;
      done = init.end;
    }
  }
  return out + code.slice(done);
}

/** For the browser's builds, the page's and its workers'. */
export function pureSchemas(): Plugin {
  return {
    name: "terpsicle:pure-schemas",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    // After the types are gone: `parseAst` reads JavaScript.
    enforce: "post",
    transform: {
      filter: { id: SCHEMA_FILE },
      handler: (code) => ({ code: markPure(code), map: null }),
    },
  };
}
