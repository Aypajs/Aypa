import { formBody, type FormFields, type FormOptions } from "../components/form.js";
import type { RawComponentInteraction, RawCommandInteraction } from "../types/index.js";
import { ReplyableInteraction } from "./base.js";
import type { FormInteraction, SubmittedForm } from "./form.js";

/** Forms take longer to answer than a click. */
const FORM_SECONDS = 600;

export interface AskOptions<F extends FormFields> extends Omit<FormOptions<F>, "id"> {
  /** How long to wait for an answer. Default: 600, which is 10 minutes. */
  seconds?: number;
}

/** An interaction that can open a form. */
export abstract class AskableInteraction<
  Raw extends RawCommandInteraction | RawComponentInteraction = RawCommandInteraction | RawComponentInteraction,
> extends ReplyableInteraction<Raw> {
  #form: FormInteraction | undefined;

  /**
   * Opens the Activity of your app, a game or website inside Discord. This has to be the first response.
   * Turn on Activities for the app in the Discord developer portal first.
   */
  async launchActivity(): Promise<void> {
    await this.respond(12);
  }

  /** Opens a form. This has to be the first response. Handle the result with `client.form()`. */
  async showForm(form: FormOptions): Promise<void> {
    await this.respond(9, formBody(form));
  }

  /**
   * Opens a form and waits for the answers. This has to be the first response. Resolves with undefined
   * if the user does not submit it in time. Discord does not tell bots when someone closes a form.
   */
  async askForm<const F extends FormFields>({ seconds = FORM_SECONDS, ...form }: AskOptions<F>): Promise<SubmittedForm<F> | undefined> {
    // An interaction can only open one form, so its ID makes this unique.
    const id = `aypa:form:${this.id}`;
    await this.showForm({ ...form, id });
    const submitted = await this.context.client.waiters.wait<[FormInteraction]>(`form:${id}`, { seconds });
    this.#form = submitted as FormInteraction | undefined;
    return submitted as SubmittedForm<F> | undefined;
  }

  /** After someone sent a form, they wait for an answer to that. @internal */
  override get unanswered(): ReplyableInteraction {
    return this.#form ?? this;
  }
}
