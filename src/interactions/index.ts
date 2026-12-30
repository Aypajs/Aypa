import type { AutocompleteInteraction } from "./autocomplete.js";
import type { CommandInteraction } from "./command.js";
import type { ComponentInteraction } from "./component.js";
import type { FormInteraction } from "./form.js";

/** Every kind of interaction. Tell them apart with `instanceof`. */
export type Interaction = CommandInteraction | ComponentInteraction | FormInteraction | AutocompleteInteraction;

export { AutocompleteInteraction, type Choice } from "./autocomplete.js";
export type { ClickCollectOptions, ClickOptions, EditOptions, ReplyOptions } from "./base.js";
export { CommandInteraction, type OptionValue } from "./command.js";
export { TypedInteraction } from "./typed.js";
export { ComponentInteraction } from "./component.js";
export type { AskOptions } from "./askable.js";
export type { ConfirmOptions, PagesOptions } from "./prompts.js";
export { FormInteraction, type SubmittedForm } from "./form.js";
