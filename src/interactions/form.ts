import { modalBody, type ModalFields, type ModalOptions } from "../components/modal.js";
import type { RawComponentInteraction, RawCommandInteraction } from "../types/index.js";
import { ReplyableInteraction } from "./base.js";
import type { ModalInteraction, SubmittedForm } from "./modal.js";

/** Forms take longer to answer than a click. */
const FORM_SECONDS = 600;

export interface AskOptions<F extends ModalFields> extends Omit<ModalOptions<F>, "id"> {
  /** How long to wait for an answer. Default: 600, which is 10 minutes. */
  seconds?: number;
}

/** An interaction that can open a form. */
export abstract class FormInteraction<
  Raw extends RawCommandInteraction | RawComponentInteraction = RawCommandInteraction | RawComponentInteraction,
> extends ReplyableInteraction<Raw> {
  /** Opens a form. This has to be the first response. Handle the result with `client.modal()`. */
  async showModal(modal: ModalOptions): Promise<void> {
    await this.respond(9, modalBody(modal));
  }

  /**
   * Opens a form and waits for the answers. This has to be the first response. Resolves with undefined
   * if the user does not submit it in time. Discord does not tell bots when someone closes a form.
   */
  async askForm<const F extends ModalFields>({ seconds = FORM_SECONDS, ...form }: AskOptions<F>): Promise<SubmittedForm<F> | undefined> {
    // An interaction can only open one form, so its ID makes this unique.
    const id = `aypa:form:${this.id}`;
    await this.showModal({ ...form, id });
    const submitted = await this.context.client.waiters.wait<[ModalInteraction]>(`form:${id}`, { seconds });
    return submitted as SubmittedForm<F> | undefined;
  }
}
