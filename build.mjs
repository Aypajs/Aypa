// Packs the code into a few files, because Node.js takes long to open more than a hundred.
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { build } from "rolldown";

/** What bots import or start. */
const parts = ["index", "voice/index", "processes/index", "reload/index", "storage/index", "testing/index", "cli", "doctor/preload"];

const options = {
  platform: "node",
  external: ["@snazzah/davey"],
  // "sideEffects" in package.json is about the packed files, not about the sources.
  treeshake: { moduleSideEffects: true },
};
const output = { format: "esm", comments: false };

rmSync("dist", { recursive: true, force: true });
// Checks the types too, and ends the build if something is wrong.
execFileSync(process.execPath, ["node_modules/typescript/bin/tsc", "--emitDeclarationOnly"], { stdio: "inherit" });
await build([
  {
    ...options,
    input: Object.fromEntries(parts.map((name) => [name, `src/${name}.ts`])),
    // Shared code is one folder deep, like the parts, so that ".." is always "dist".
    output: { ...output, dir: "dist", chunkFileNames: "shared/[name]-[hash].js" },
  },
  // create-aypa is a package of its own, and asks its questions with the same code.
  { ...options, input: "src/prompts.ts", output: { ...output, file: "create-aypa/prompts.js" } },
]);
