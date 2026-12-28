import type { Client } from "../client.js";
import type { ClientEvents } from "../client/events.js";
import type { InteractionHandler } from "../client/handlers.js";
import type { ComponentInteraction } from "../interactions/component.js";
import type { FormInteraction } from "../interactions/form.js";
import type { TaskOptions } from "../tasks/scheduler.js";
import type { CommandOption } from "./options.js";
import type { MessageCommand, SlashCommand, UserCommand } from "./registry.js";

/**
 * What a file for `client.load()` exports as default, alone or in a list. `command()`, `event()`,
 * `component()`, `form()` and `task()` make one, and you can write your own for anything else.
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

/** Something the bot does by itself at certain times, in its own file. See `client.task()`. */
export function task(task: TaskOptions): Setup {
  return (client) => client.task(task);
}

/** Buttons and select menus in their own file, or next to the command they belong to. See `client.component()`. */
export function component(id: string, handler: InteractionHandler<ComponentInteraction>): Setup {
  return (client) => client.component(id, handler);
}

/** Forms in their own file, or next to the command they belong to. See `client.form()`. */
export function form(id: string, handler: InteractionHandler<FormInteraction>): Setup {
  return (client) => client.form(id, handler);
}
