import { button } from "../components/button.js";
import { row } from "../components/row.js";
import { AypaError, DiscordAPIError } from "../errors.js";
import { type OwnTextName, ownText } from "../languages.js";
import type { RawActionRow } from "../types/index.js";
import type { EditOptions, ReplyableInteraction, ReplyOptions } from "./base.js";
import type { ComponentInteraction } from "./component.js";

interface PromptOptions {
  /** Let everyone use the buttons, not only the person who triggered the interaction. Default: false. */
  anyone?: boolean;
  /** What other people see when they press a button. Default: "These buttons are not for you." */
  denied?: string;
}

export interface PagesOptions extends PromptOptions {
  /** How long after the last click the buttons go away. Default: 120. */
  seconds?: number;
  /** Only show the pages to the user who triggered the interaction. */
  ephemeral?: boolean;
  /** The text on the buttons. Default: "Back" and "Next". */
  labels?: { back?: string; next?: string };
}

export interface ConfirmOptions extends PromptOptions {
  /** How long to wait for an answer. Default: 60. */
  seconds?: number;
  /** The text on the buttons. Default: "Yes" and "No". */
  labels?: { yes?: string; no?: string };
  /** Make the "Yes" button red, for things that cannot be undone. Default: false. */
  danger?: boolean;
}

const BACK = "aypa:back";
const NEXT = "aypa:next";
const YES = "aypa:yes";
const NO = "aypa:no";

export async function showPages(
  interaction: ReplyableInteraction,
  pages: readonly (string | EditOptions)[],
  { seconds = 120, ephemeral, labels, ...prompt }: PagesOptions,
): Promise<void> {
  const contents = pages.map(complete);
  const last = contents.length - 1;
  if (last < 0) throw new AypaError("There has to be at least one page");
  if (new Set(contents.map(({ layout }) => layout !== undefined)).size > 1) {
    throw new AypaError("Either all pages have a layout or none. Discord cannot turn a layout back into a normal message");
  }
  const page = (index: number) =>
    withRow(
      contents[index]!,
      row(
        button({ id: BACK, label: labels?.back ?? own(interaction, "aypa.back"), disabled: index === 0 }),
        button({ id: "aypa:page", label: `${index + 1} / ${last + 1}`, disabled: true }),
        button({ id: NEXT, label: labels?.next ?? own(interaction, "aypa.next"), disabled: index === last }),
      ),
    );
  if (!last) return start(interaction, { ...contents[0], ephemeral });

  await start(interaction, { ...page(0), ephemeral });
  const clicks = new Clicks(interaction, [BACK, NEXT], seconds, prompt);
  let index = 0;
  // Discord only allows changes for 15 minutes, but every click starts that again.
  let latest = interaction;
  try {
    let click = await clicks.next();
    while (click) {
      index = Math.min(Math.max(index + (click.customId === NEXT ? 1 : -1), 0), last);
      // Someone can press the next button before Discord has confirmed this change.
      const following = clicks.next();
      await click.update(page(index));
      latest = click;
      click = await following;
    }
  } finally {
    clicks.stop();
  }
  await tidy(latest, contents[index]!);
}

export async function confirm(
  interaction: ReplyableInteraction,
  message: string | ReplyOptions,
  { seconds = 60, labels, danger = false, ...prompt }: ConfirmOptions,
): Promise<boolean> {
  const { ephemeral, ...content } = complete(message);
  const buttons = row(
    button({ id: YES, label: labels?.yes ?? own(interaction, "aypa.yes"), style: danger ? "danger" : "success" }),
    button({ id: NO, label: labels?.no ?? own(interaction, "aypa.no") }),
  );
  await start(interaction, { ...withRow(content, buttons), ephemeral });
  const click = await new Clicks(interaction, [YES, NO], seconds, prompt).next();
  // The files are already there, and leaving them out keeps them.
  if (click) await click.update({ ...content, files: undefined });
  else await tidy(interaction, content);
  return click?.customId === YES;
}

/** The clicks on the buttons of a reply, one at a time. */
class Clicks {
  #stopped = false;

  constructor(
    readonly interaction: ReplyableInteraction,
    readonly ids: readonly string[],
    readonly seconds: number,
    readonly options: PromptOptions,
  ) {}

  /** Resolves with undefined if nobody who is allowed to presses a button in time. */
  async next(): Promise<ComponentInteraction | undefined> {
    const { anyone = false, denied } = this.options;
    const end = performance.now() + this.seconds * 1000;
    let left = this.seconds;
    do {
      const click = await this.interaction.waitForClick({
        seconds: left,
        anyone: true,
        filter: ({ customId }) => !this.#stopped && this.ids.includes(customId),
      });
      if (!click || anyone || click.user.id === this.interaction.user.id) return click;
      // Not awaited, so that no click is missed. It does not matter to anyone else if this fails.
      click.reply({ content: denied ?? own(click, "aypa.notForYou"), ephemeral: true }).catch(() => {});
      left = (end - performance.now()) / 1000;
    } while (left > 0);
    return undefined;
  }

  stop(): void {
    this.#stopped = true;
  }
}

function own(interaction: ReplyableInteraction, name: OwnTextName): string {
  return ownText(interaction.client.texts, interaction, name);
}

/** Names every part of a normal message, because Discord keeps the old value of parts that are left out. */
function complete(message: string | ReplyOptions): ReplyOptions {
  const options = typeof message === "string" ? { content: message } : message;
  return options.layout ? options : { content: "", embeds: [], components: [], files: [], ...options };
}

function withRow(message: ReplyOptions, buttons: RawActionRow): ReplyOptions {
  if (message.layout) return { ...message, layout: [...message.layout, buttons] };
  return { ...message, components: [...(message.components ?? []), buttons] };
}

async function start(interaction: ReplyableInteraction, { ephemeral, ...message }: ReplyOptions): Promise<void> {
  if (interaction.isWaiting) await interaction.editReply(message);
  else await interaction.reply({ ...message, ephemeral });
}

/** Takes the buttons away. The message may be gone by now, which is fine. */
async function tidy(interaction: ReplyableInteraction, message: ReplyOptions): Promise<void> {
  try {
    await interaction.editReply({ ...message, files: undefined });
  } catch (error) {
    if (!(error instanceof DiscordAPIError)) throw error;
  }
}
