import { AypaError } from "../errors.js";
import type { FileUpload } from "../rest/rest.js";
import { filesOf, Message } from "../structures/message.js";
import type { Purchase } from "../structures/shop.js";
import type { RawCommandInteraction, RawMessage, RawMessageBody } from "../types/index.js";
import type { ClickOptions, EditOptions, InteractionContext, ReplyOptions } from "./base.js";
import { CommandInteraction } from "./command.js";
import type { ComponentInteraction } from "./component.js";

const EPHEMERAL = 1 << 6;
const MESSAGE = 4;
const DEFER = 5;
const FORM = 9;
const ACTIVITY = 12;

/**
 * Someone typed a command as a normal message. Works like any other command, but there are no answers that
 * only one person can see, and no forms.
 */
export class TypedInteraction extends CommandInteraction {
  readonly #message: Message;

  /** @internal */
  constructor(context: InteractionContext, raw: RawCommandInteraction, message: Message) {
    super(context, raw);
    this.#message = message;
  }

  /** The message with the command. */
  override get message(): Message {
    return this.#message;
  }

  /** Discord only tells this for slash commands. */
  override get purchases(): Purchase[] {
    throw new AypaError("Discord does not say what someone has bought when they type a command. Use client.fetchPurchases(), or turn off `typed` for this command");
  }

  /** @internal */
  protected override async deliver(type: number, data?: RawMessageBody, files?: readonly FileUpload[]): Promise<string | undefined> {
    if (type === FORM) throw new AypaError("Discord cannot open a form after a typed command. Send a button that opens it, or turn off `typed` for this command");
    if (type === ACTIVITY) throw new AypaError("Discord cannot start an Activity after a typed command. Turn off `typed` for this command");
    refusePrivate(data?.flags);
    if (type === DEFER) await this.client.rest.post(`${this.#channel}/typing`);
    if (type !== MESSAGE) return undefined;
    const reference = { message_id: this.message.id, fail_if_not_exists: false };
    return (await this.#send({ ...data, message_reference: reference }, files)).id;
  }

  /** Changes the reply, or sends it after `defer()`. */
  override async editReply(message: string | EditOptions): Promise<Message> {
    this.requireResponse();
    const files = filesOf(message);
    const raw = this.replyId
      ? await this.client.rest.patch<RawMessage>(this.#reply, { body: this.body(message, true), files })
      : await this.#send({ ...this.body(message), message_reference: { message_id: this.message.id, fail_if_not_exists: false } }, files);
    this.replyId = raw.id;
    return this.wrap(raw);
  }

  override async waitForClick(options?: ClickOptions): Promise<ComponentInteraction | undefined> {
    if (this.responded && !this.replyId) throw new AypaError("There is no reply to click on yet. Use editReply() first");
    return super.waitForClick(options);
  }

  /** Deletes the reply. */
  override async deleteReply(): Promise<void> {
    this.requireResponse();
    if (!this.replyId) return;
    await this.client.rest.delete(this.#reply);
  }

  /** Sends another message after the first reply. */
  override async followUp(message: string | ReplyOptions): Promise<Message> {
    this.requireResponse();
    const body = this.body(message);
    refusePrivate(body.flags);
    return this.wrap(await this.#send(body, filesOf(message)));
  }

  /** Everyone sees these, because there is no other way to tell someone what went wrong. @internal */
  override async notify(message: string | ReplyOptions): Promise<void> {
    const { ephemeral: _, ...options }: ReplyOptions = typeof message === "string" ? { content: message } : message;
    if (!this.responded) await this.reply(options);
    else if (this.isWaiting) await this.editReply(options);
    else await this.followUp(options);
  }

  get #channel(): string {
    return `/channels/${this.message.channelId}`;
  }

  get #reply(): string {
    return `${this.#channel}/messages/${this.replyId}`;
  }

  #send(body: RawMessageBody, files: readonly FileUpload[] | undefined): Promise<RawMessage> {
    return this.client.rest.post<RawMessage>(`${this.#channel}/messages`, { body, files });
  }
}

/** Showing something private to everyone would be worse than an error. */
function refusePrivate(flags = 0): void {
  if (!(flags & EPHEMERAL)) return;
  throw new AypaError("Everyone sees the answer to a typed command, so it cannot be `ephemeral`. Check `interaction.message` before, or turn off `typed` for this command");
}
