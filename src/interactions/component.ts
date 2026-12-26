import { modalBody, type ModalOptions } from "../components/modal.js";
import { Message } from "../structures/message.js";
import type { RawComponentInteraction } from "../types/index.js";
import { type EditOptions, filesOf, ReplyableInteraction } from "./base.js";

/** Someone pressed a button or used a select menu. */
export class ComponentInteraction extends ReplyableInteraction<RawComponentInteraction> {
  get customId(): string {
    return this.raw.data.custom_id;
  }

  /** What was picked in a select menu: the option values, or IDs for user, role and channel menus. */
  get values(): string[] {
    return this.raw.data.values ?? [];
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
