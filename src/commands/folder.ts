import type { Client } from "../client.js";
import type { ClientEvents } from "../client/events.js";
import type { InteractionHandler } from "../client/handlers.js";
import { AypaError } from "../errors.js";
import type { ComponentInteraction } from "../interactions/component.js";
import type { FormInteraction } from "../interactions/form.js";
import type { CommandOption } from "./options.js";
import type { MessageCommand, SlashCommand, UserCommand } from "./registry.js";

/**
 * What a file for `client.load()` exports as default, alone or in a list. `command()`, `event()`,
 * `component()` and `form()` make one, and you can write your own for anything else.
 */
export type Setup = (client: Client) => unknown;

/** A command in its own file, with the same settings as `client.command()`. */
export function command<const O extends Record<string, CommandOption> = {}>(command: SlashCommand<O>): Setup;
export function command(command: UserCommand | MessageCommand): Setup;
export function command(command: SlashCommand<{}> | UserCommand | MessageCommand): Setup {
  return (client) => client.command(command as SlashCommand<{}>);
}

export interface EventOptions<K extends keyof ClientEvents> {
  /** The event, such as `memberAdd`. */
  name: K;
  /** Only run the first time. Default: false. */
  once?: boolean;
  /** Gets the client, and then the same as with `client.on()`. */
  run(client: Client, ...args: ClientEvents[K]): unknown;
}

/** An event in its own file. */
export function event<K extends keyof ClientEvents>({ name, once = false, run }: EventOptions<K>): Setup {
  return (client) => {
    // Returning the result lets async errors reach the "error" event.
    const listener = (...args: unknown[]) => run(client, ...(args as ClientEvents[K]));
    client[once ? "once" : "on"](name as "ready", listener);
  };
}

/** Buttons and select menus in their own file, or next to the command they belong to. See `client.component()`. */
export function component(id: string, handler: InteractionHandler<ComponentInteraction>): Setup {
  return (client) => client.component(id, handler);
}

/** Forms in their own file, or next to the command they belong to. See `client.form()`. */
export function form(id: string, handler: InteractionHandler<FormInteraction>): Setup {
  return (client) => client.form(id, handler);
}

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
      let { default: content } = (await import(pathToFileURL(file).href)) as { default?: unknown };
      // CommonJS files that were compiled from TypeScript have their default export one level deeper.
      if (typeof content === "object" && content && "default" in content) content = content.default;
      const setups: unknown[] = Array.isArray(content) ? content : [content];
      for (const setup of setups) {
        if (typeof setup !== "function") throw new AypaError("the default export has to be a command(), an event(), a function that takes the client, or a list of these");
        await (setup as Setup)(client);
      }
    } catch (error) {
      throw new AypaError(`Could not load "${file}": ${error instanceof Error ? error.message : String(error)}`, { cause: error });
    }
  }
}

/** Leaves out type declarations, and everything whose own name or folder starts with "_". */
function isCode(name: string): boolean {
  return /\.[cm]?[jt]s$/.test(name) && !/\.d\.[cm]?ts$/.test(name) && !/(^|[\\/])_/.test(name);
}
