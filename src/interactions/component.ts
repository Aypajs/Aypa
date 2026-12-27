import { filesOf, Message } from "../structures/message.js";
import type { RawComponentInteraction } from "../types/index.js";
import type { EditOptions } from "./base.js";
import { AskableInteraction } from "./askable.js";

/** Someone pressed a button or used a select menu. */
export class ComponentInteraction extends AskableInteraction<RawComponentInteraction> {
  /** The ID that you gave it. */
  get customId(): string {
    return this.raw.data.custom_id;
  }

  /** What was picked in a select menu: the option values, or IDs for user, role and channel menus. */
  get values(): string[] {
    return this.raw.data.values ?? [];
  }

  /** After `deferUpdate()` there is no "thinking…", and `editReply()` would replace the message. @internal */
  override get isWaiting(): boolean {
    return super.isWaiting && this.replyId !== this.raw.message.id;
  }

  /** The message the component is on. */
  get message(): Message {
    return this.wrap(this.raw.message);
  }

  /** Answers by editing the message the component is on, instead of sending a new one. */
  async update(message: string | EditOptions): Promise<void> {
    await this.respond(7, this.body(message, true), filesOf(message));
    this.replyId = this.raw.message.id;
  }

  /** Acknowledges without showing anything. Change the message later with `editReply()`. */
  async deferUpdate(): Promise<void> {
    await this.respond(6, undefined, undefined, true);
    this.replyId = this.raw.message.id;
  }
}
