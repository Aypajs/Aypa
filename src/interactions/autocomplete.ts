import type { Translations } from "../commands/registry.js";
import type { RawAutocompleteInteraction } from "../types/index.js";
import { BaseInteraction } from "./base.js";
import { commandPath } from "./command.js";

/** A value to choose from, with a different name to show if you want one. */
export type Choice<T> = T | { name: string; value: T; nameTranslations?: Translations };

/** Someone is typing in an option that has autocomplete. */
export class AutocompleteInteraction extends BaseInteraction<RawAutocompleteInteraction> {
  /** The command that is being typed. */
  get commandName(): string {
    return commandPath(this.raw.data).name;
  }

  /** The option being typed in, and its text so far. */
  get focused(): { name: string; value: string } {
    const option = commandPath(this.raw.data).options.find((o) => o.focused);
    return { name: option?.name ?? "", value: String(option?.value ?? "") };
  }

  /** Shows suggestions. Discord displays at most 25, so any more are left out. */
  async suggest(choices: readonly Choice<string | number>[]): Promise<void> {
    await this.respond(8, { choices: choices.slice(0, 25).map(choiceBody) });
  }
}

/** @internal */
export function choiceBody(choice: Choice<string | number>): {
  name: string;
  name_localizations?: Translations;
  value: string | number;
} {
  if (typeof choice !== "object") return { name: String(choice), value: choice };
  return { name: choice.name, name_localizations: choice.nameTranslations, value: choice.value };
}
