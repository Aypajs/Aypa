import type { Client } from "../client.js";
import { AypaError } from "../errors.js";

/** What a file for `client.load()` exports as default. */
export type Setup = (client: Client) => unknown;

/** Runs the default export of every file in a folder and its subfolders, in alphabetical order. */
export async function loadFolder(client: Client, folder: string | URL): Promise<void> {
  // Imported here, so that the package also loads where there is no file system.
  const [{ readdir }, { join, resolve }, { fileURLToPath, pathToFileURL }] = await Promise.all([
    import("node:fs/promises"),
    import("node:path"),
    import("node:url"),
  ]);
  const root = typeof folder === "string" ? resolve(folder) : fileURLToPath(folder);
  const names = new Set(await readdir(root, { recursive: true }));
  // TypeScript may put the compiled file right next to the source.
  const files = [...names].filter((name) => isCode(name) && !(name.endsWith("ts") && names.has(name.replace(/ts$/, "js")))).sort();
  if (!files.length) throw new AypaError(`There are no files to load in "${root}"`);
  for (const name of files) {
    const file = join(root, name);
    try {
      const module = (await import(pathToFileURL(file).href)) as { default?: Setup | { default?: Setup } };
      // CommonJS files that were compiled from TypeScript have their default export one level deeper.
      const setup = typeof module.default === "object" ? module.default?.default : module.default;
      if (typeof setup !== "function") throw new AypaError("the default export has to be a function that takes the client");
      await setup(client);
    } catch (error) {
      throw new AypaError(`Could not load "${file}": ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }
}

/** Leaves out type declarations, and everything whose own name or folder starts with "_". */
function isCode(name: string): boolean {
  return /\.[cm]?[jt]s$/.test(name) && !/\.d\.[cm]?ts$/.test(name) && !/(^|[\\/])_/.test(name);
}
