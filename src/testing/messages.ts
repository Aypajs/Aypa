import type { RawButton, RawFormField, RawMenuItem, RawMessage, RawSelect } from "../types/index.js";

/** A file that was sent. */
export interface SentFile {
  /** The name of the file. */
  name: string;
  /** The content of the file. */
  data: Uint8Array | Blob | string;
  /** What is in the picture, for people who cannot see it. */
  description?: string;
  /** Whether it is hidden until someone clicks on it. */
  spoiler?: boolean;
}

/** A button, or an action in an overflow menu. */
export interface TestButton {
  /** Undefined for links. */
  id: string | undefined;
  /** The text on the button. */
  label: string | undefined;
  /** The link to the button. */
  url: string | undefined;
  /** Whether it is grayed out and cannot be used. */
  disabled: boolean;
}

/** A select menu. */
export interface TestMenu {
  /** The ID of the menu. */
  id: string;
  /** The gray text that shows while nothing is filled in. */
  placeholder: string | undefined;
  /** What can be picked. Empty for menus of users, roles or channels. */
  options: string[];
  /** Whether it is grayed out and cannot be used. */
  disabled: boolean;
}

/** A form that opened. */
export interface TestForm {
  /** The ID of the form. */
  id: string;
  /** The title of the form. */
  title: string;
  /** The fields by name, as they were sent to Discord. */
  fields: Record<string, RawFormField & { label: string }>;
}

/** A message in the imitation of Discord. */
export interface StoredMessage {
  raw: RawMessage;
  files: SentFile[];
  deleted: boolean;
  /** Who reacted, and with what. */
  reacted?: Set<string>;
  /** Who used the command that this answers. */
  userId?: string;
}

/** What Discord knows about a command, click or form. */
export interface StoredReply {
  /** The interaction, as Discord describes it in the messages that answer it. */
  metadata: NonNullable<RawMessage["interaction_metadata"]>;
  userId: string;
  message?: StoredMessage;
  /** Whether the person sees "thinking…". */
  thinking: boolean;
  form?: TestForm;
  followUps: StoredMessage[];
  choices?: { name: string; value: string | number }[];
  activityId?: string;
}

type AnyPart = Record<string, unknown> & { type?: number };

/** Everything in a message that has a type, however deep it is. */
export function* partsOf(value: unknown): Generator<AnyPart> {
  if (typeof value !== "object" || value === null) return;
  if (!Array.isArray(value) && typeof (value as AnyPart).type === "number") yield value as AnyPart;
  for (const inner of Object.values(value)) yield* partsOf(inner);
}

/** A message your bot sent. Shows how it looks now, so it changes when the bot edits the message. */
export class TestMessage {
  readonly #stored: StoredMessage;

  /** @internal */
  constructor(stored: StoredMessage) {
    this.#stored = stored;
  }

  /** The message as Discord would send it. */
  get raw(): RawMessage {
    return this.#stored.raw;
  }

  /** The ID of the message. */
  get id(): string {
    return this.raw.id;
  }

  /** The ID of the channel. */
  get channelId(): string {
    return this.raw.channel_id;
  }

  /** The text. */
  get content(): string {
    return this.raw.content;
  }

  /** All text in the message: the content, the embeds and the texts of a layout. */
  get text(): string {
    const embeds = this.embeds.flatMap(({ title, description, fields = [], footer }) => [
      title,
      description,
      ...fields.flatMap(({ name, value }) => [name, value]),
      footer?.text,
    ]);
    const layout = [...partsOf(this.raw.components)].filter(({ type }) => type === 10).map(({ content }) => content as string);
    return [this.content, ...embeds, ...layout].filter(Boolean).join("\n");
  }

  /** The embeds, which are boxes with a title, fields and pictures. */
  get embeds(): RawMessage["embeds"] {
    return this.raw.embeds;
  }

  /** The buttons, and the actions in overflow menus. */
  get buttons(): TestButton[] {
    return [...partsOf(this.raw.components)]
      .filter(({ type }) => type === 2 || type === 26)
      .map((part) => part as unknown as RawButton | RawMenuItem)
      .map(({ custom_id: id, label, url, disabled = false }) => ({ id, label, url, disabled }));
  }

  /** The select menus. */
  get menus(): TestMenu[] {
    return selectsOf(this.raw).map(({ custom_id: id, placeholder, options = [], disabled = false }) => ({
      id,
      placeholder,
      options: options.map(({ value }) => value),
      disabled,
    }));
  }

  /** The files that were sent with it. */
  get files(): readonly SentFile[] {
    return this.#stored.files;
  }

  /** Whether only the person who used the command sees it. */
  get ephemeral(): boolean {
    return ((this.raw.flags ?? 0) & 64) !== 0;
  }

  /** Whether the bot deleted it. */
  get deleted(): boolean {
    return this.#stored.deleted;
  }
}

export function selectsOf(raw: RawMessage): RawSelect[] {
  return [...partsOf(raw.components)].filter(({ type = 0 }) => type === 3 || (type >= 5 && type <= 8)) as unknown as RawSelect[];
}

/** What someone sees after a command, click or form. Shows how it looks now, also after later clicks. */
export class TestReply {
  readonly #stored: StoredReply;

  /** @internal */
  constructor(stored: StoredReply) {
    this.#stored = stored;
  }

  /** The reply, or the message with the button if the bot changed that. Undefined if there is none, or it was deleted. */
  get message(): TestMessage | undefined {
    const { message, thinking } = this.#stored;
    return message && !thinking && !message.deleted ? new TestMessage(message) : undefined;
  }

  /** Empty if there is no reply. */
  get content(): string {
    return this.message?.content ?? "";
  }

  /** All text in the reply, including embeds and layouts. */
  get text(): string {
    return this.message?.text ?? "";
  }

  /** The embeds, which are boxes with a title, fields and pictures. */
  get embeds(): RawMessage["embeds"] {
    return this.message?.embeds ?? [];
  }

  /** The buttons, and the actions in overflow menus. */
  get buttons(): TestButton[] {
    return this.message?.buttons ?? [];
  }

  /** The select menus. */
  get menus(): TestMenu[] {
    return this.message?.menus ?? [];
  }

  /** The files that were sent with it. */
  get files(): readonly SentFile[] {
    return this.message?.files ?? [];
  }

  /** Whether only this person sees it. */
  get ephemeral(): boolean {
    return this.message?.ephemeral ?? false;
  }

  /** Whether the person still sees "thinking…", because the bot used `defer()` and nothing after it. */
  get thinking(): boolean {
    return this.#stored.thinking;
  }

  /** The form that opened. */
  get form(): TestForm | undefined {
    return this.#stored.form;
  }

  /** The ID of the Activity that opened, as for `client.fetchActivity()`. */
  get activityId(): string | undefined {
    return this.#stored.activityId;
  }

  /** The messages sent with `followUp()`. */
  get followUps(): TestMessage[] {
    return this.#stored.followUps.map((message) => new TestMessage(message));
  }
}
