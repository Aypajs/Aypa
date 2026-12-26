import type {
  APIApplicationCommandAutocompleteInteraction,
  APIApplicationCommandInteraction,
  APIApplicationCommandInteractionDataBasicOption,
  APIAttachment,
  APIInteractionDataResolved,
  APIInteractionDataResolvedChannel,
  APIInteractionGuildMember,
  APIMessage,
  APIMessageComponentInteraction,
  APIModalSubmitInteraction,
  APIRole,
} from "discord-api-types/v10";
import type { Client } from "./client.js";
import { modalBody, type ModalOptions } from "./components.js";
import { AypaError } from "./errors.js";
import { Message, messageBody, type AllowedMentions, type MessageOptions } from "./message.js";
import { User } from "./user.js";

const EPHEMERAL = 1 << 6;

/** What `reply()` and `followUp()` accept. */
export interface ReplyOptions extends Omit<MessageOptions, "replyTo"> {
  /** Only show the message to the user who triggered the interaction. */
  ephemeral?: boolean;
}

/** What `editReply()` and `update()` accept. */
export type EditOptions = Omit<ReplyOptions, "ephemeral">;

/** A value a user filled in for a command option. */
export type OptionValue =
  | string
  | number
  | boolean
  | User
  | APIRole
  | APIInteractionDataResolvedChannel
  | APIAttachment
  | undefined;

/** A value to choose from, with a different name to show if you want one. */
export type Choice<T> = T | { name: string; value: T };

/** @internal */
export interface InteractionContext {
  client: Client;
  allowedMentions: AllowedMentions | undefined;
}

type RawInteraction =
  | APIApplicationCommandInteraction
  | APIApplicationCommandAutocompleteInteraction
  | APIMessageComponentInteraction
  | APIModalSubmitInteraction;

/** What every interaction has in common. */
export abstract class BaseInteraction<Raw extends RawInteraction = RawInteraction> {
  /** The data exactly as Discord sent it. */
  readonly raw: Raw;
  /** @internal */
  protected declare readonly context: InteractionContext;
  #user: User | undefined;
  #response: "deferred" | "sent" | undefined;

  /** @internal */
  constructor(context: InteractionContext, raw: Raw) {
    this.raw = raw;
    // Not enumerable, so logging an interaction does not print the whole client.
    Object.defineProperty(this, "context", { value: context });
  }

  get id(): string {
    return this.raw.id;
  }

  /** Null in direct messages. */
  get guildId(): string | null {
    return this.raw.guild_id ?? null;
  }

  get channelId(): string | null {
    return this.raw.channel?.id ?? null;
  }

  /** The user who triggered the interaction. */
  get user(): User {
    return (this.#user ??= new User((this.raw.member?.user ?? this.raw.user)!));
  }

  /** The user's server profile, including their roles and permissions. Null in direct messages. */
  get member(): APIInteractionGuildMember | null {
    return this.raw.member ?? null;
  }

  /** The user's language, e.g. "en-US". */
  get locale(): string {
    return this.raw.locale;
  }

  /** Whether the interaction has been answered or deferred. Discord accepts only one first response. */
  get responded(): boolean {
    return this.#response !== undefined;
  }

  /** @internal */
  protected async respond(type: number, data?: unknown, files?: MessageOptions["files"], deferred = false): Promise<void> {
    if (this.#response === "deferred") {
      throw new AypaError("This interaction was already deferred. Use editReply() instead");
    }
    if (this.#response) {
      throw new AypaError("This interaction was already answered. Use followUp() or editReply() instead");
    }
    // Claimed before the request, so two calls at the same time cannot both be sent.
    this.#response = deferred ? "deferred" : "sent";
    try {
      await this.context.client.rest.post(`/interactions/${this.raw.id}/${this.raw.token}/callback`, {
        body: { type, data },
        files,
      });
    } catch (error) {
      this.#response = undefined;
      throw error;
    }
  }

  /** @internal */
  protected requireResponse(): void {
    if (!this.#response) throw new AypaError("This interaction has no reply yet. Use reply() or defer() first");
    this.#response = "sent";
  }
}

/** An interaction that can be answered with a message. */
export abstract class ReplyableInteraction<Raw extends RawInteraction = RawInteraction> extends BaseInteraction<Raw> {
  /** Answers with a message. Discord allows 3 seconds; call `defer()` first if you need longer. */
  async reply(message: string | ReplyOptions): Promise<void> {
    await this.respond(4, this.body(message), filesOf(message));
  }

  /** Shows "thinking…" and gives you 15 minutes to answer with `editReply()`. */
  async defer(options: { ephemeral?: boolean } = {}): Promise<void> {
    await this.respond(5, { flags: options.ephemeral ? EPHEMERAL : undefined }, undefined, true);
  }

  /** Changes the reply, or fills it in after `defer()`. */
  async editReply(message: string | EditOptions): Promise<Message> {
    this.requireResponse();
    const raw = await this.context.client.rest.patch<APIMessage>(`${this.webhook}/messages/@original`, {
      body: this.body(message),
      files: filesOf(message),
    });
    return this.wrap(raw);
  }

  /** Deletes the reply. */
  async deleteReply(): Promise<void> {
    this.requireResponse();
    await this.context.client.rest.delete(`${this.webhook}/messages/@original`);
  }

  /** Sends another message after the first reply. Works for 15 minutes. */
  async followUp(message: string | ReplyOptions): Promise<Message> {
    this.requireResponse();
    const raw = await this.context.client.rest.post<APIMessage>(this.webhook, {
      body: this.body(message),
      files: filesOf(message),
    });
    return this.wrap(raw);
  }

  /** @internal */
  protected get webhook(): string {
    return `/webhooks/${this.raw.application_id}/${this.raw.token}`;
  }

  /** @internal */
  protected body(message: string | ReplyOptions): object {
    const body = messageBody(message, this.context.allowedMentions);
    if (typeof message !== "string" && message.ephemeral) body.flags = (body.flags ?? 0) | EPHEMERAL;
    return body;
  }

  /** @internal */
  protected wrap(raw: APIMessage): Message {
    return new Message(this.context.client, { ...raw, guild_id: this.raw.guild_id });
  }
}

/** Someone used a slash command, or a user or message command. */
export class CommandInteraction extends ReplyableInteraction<APIApplicationCommandInteraction> {
  #options: Record<string, OptionValue> | undefined;

  /** The command's name, including subcommands: `"roll"` or `"tag add"`. */
  get commandName(): string {
    return commandPath(this.raw.data).name;
  }

  /** The values the user filled in, by option name. */
  get options(): Record<string, OptionValue> {
    if (!this.#options) {
      const { resolved } = this.raw.data as { resolved?: APIInteractionDataResolved };
      this.#options = Object.fromEntries(
        commandPath(this.raw.data).options.map((option) => [option.name, optionValue(option, resolved)]),
      );
    }
    return this.#options;
  }

  /** The user or message that a user or message command was used on. */
  get target(): User | Message | undefined {
    const { data } = this.raw;
    if (data.type === 2) return new User(data.resolved.users[data.target_id]!);
    if (data.type === 3) return this.wrap(data.resolved.messages[data.target_id]!);
    return undefined;
  }

  /** Opens a form. This has to be the first response. Handle the result with `client.modal()`. */
  async showModal(modal: ModalOptions): Promise<void> {
    await this.respond(9, modalBody(modal));
  }
}

/** Someone pressed a button or used a select menu. */
export class ComponentInteraction extends ReplyableInteraction<APIMessageComponentInteraction> {
  get customId(): string {
    return this.raw.data.custom_id;
  }

  /** What was picked in a select menu: the option values, or IDs for user, role and channel menus. */
  get values(): string[] {
    return "values" in this.raw.data ? this.raw.data.values : [];
  }

  /** The message the component is on. */
  get message(): Message {
    return this.wrap(this.raw.message);
  }

  /** Answers by editing the message the component is on, instead of sending a new one. */
  async update(message: string | EditOptions): Promise<void> {
    await this.respond(7, this.body(message), filesOf(message));
  }

  /** Acknowledges without showing anything. Change the message later with `editReply()`. */
  async deferUpdate(): Promise<void> {
    await this.respond(6, undefined, undefined, true);
  }

  /** Opens a form. This has to be the first response. Handle the result with `client.modal()`. */
  async showModal(modal: ModalOptions): Promise<void> {
    await this.respond(9, modalBody(modal));
  }
}

/** Someone submitted a form. */
export class ModalInteraction extends ReplyableInteraction<APIModalSubmitInteraction> {
  get customId(): string {
    return this.raw.data.custom_id;
  }

  /** The text the user entered, by field name. */
  get fields(): Record<string, string> {
    const fields: Record<string, string> = {};
    for (const item of this.raw.data.components) {
      const inputs = "component" in item ? [item.component] : "components" in item ? item.components : [];
      for (const input of inputs) {
        if ("value" in input && typeof input.value === "string") fields[input.custom_id] = input.value;
      }
    }
    return fields;
  }
}

/** Someone is typing in an option that has autocomplete. */
export class AutocompleteInteraction extends BaseInteraction<APIApplicationCommandAutocompleteInteraction> {
  get commandName(): string {
    return commandPath(this.raw.data).name;
  }

  /** The option being typed in, and its text so far. */
  get focused(): { name: string; value: string } {
    const option = commandPath(this.raw.data).options.find((o) => "focused" in o && o.focused);
    return { name: option?.name ?? "", value: String(option?.value ?? "") };
  }

  /** Shows suggestions. Discord displays at most 25, so any more are left out. */
  async suggest(choices: readonly Choice<string | number>[]): Promise<void> {
    await this.respond(8, { choices: choices.slice(0, 25).map(choiceBody) });
  }
}

/** Every kind of interaction. Tell them apart with `instanceof`. */
export type Interaction = CommandInteraction | ComponentInteraction | ModalInteraction | AutocompleteInteraction;

/** @internal */
export function choiceBody(choice: Choice<string | number>): { name: string; value: string | number } {
  return typeof choice === "object" ? choice : { name: String(choice), value: choice };
}

function filesOf(message: string | ReplyOptions): MessageOptions["files"] {
  return typeof message === "string" ? undefined : message.files;
}

type BasicOption = APIApplicationCommandInteractionDataBasicOption;
interface CommandData {
  name: string;
  type: number;
  options?: unknown[];
}

/** Follows subcommands down to the full command name and the options that were filled in. */
function commandPath(data: object): { name: string; options: BasicOption[] } {
  let level = data as CommandData;
  const names = [level.name];
  for (;;) {
    const options = (level.options ?? []) as CommandData[];
    const first = options[0];
    // 1 is a subcommand, 2 is a group of them.
    if (first?.type !== 1 && first?.type !== 2) return { name: names.join(" "), options: options as unknown as BasicOption[] };
    names.push(first.name);
    level = first;
  }
}

function optionValue(option: BasicOption, resolved: APIInteractionDataResolved | undefined): OptionValue {
  const id = String(option.value);
  const user = resolved?.users?.[id];
  switch (option.type as number) {
    case 6:
      return user && new User(user);
    case 7:
      return resolved?.channels?.[id];
    case 8:
      return resolved?.roles?.[id];
    case 9:
      return user ? new User(user) : resolved?.roles?.[id];
    case 11:
      return resolved?.attachments?.[id];
    default:
      return option.value;
  }
}
