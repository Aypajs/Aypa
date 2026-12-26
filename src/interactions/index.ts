import type { AutocompleteInteraction } from "./autocomplete.js";
import type { CommandInteraction } from "./command.js";
import type { ComponentInteraction } from "./component.js";
import type { ModalInteraction } from "./modal.js";

/** Every kind of interaction. Tell them apart with `instanceof`. */
export type Interaction = CommandInteraction | ComponentInteraction | ModalInteraction | AutocompleteInteraction;

export { AutocompleteInteraction, type Choice } from "./autocomplete.js";
export type { EditOptions, ReplyOptions } from "./base.js";
export { CommandInteraction, type OptionValue } from "./command.js";
export { ComponentInteraction } from "./component.js";
export { ModalInteraction } from "./modal.js";
