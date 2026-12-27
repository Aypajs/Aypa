import { emojiBody, emojiName } from "../components/emoji.js";
import type { RawOnboarding, RawWelcomeScreen } from "../types/index.js";
import { newSnowflake } from "./snowflake.js";

/** A channel on the welcome screen. */
export interface WelcomeChannel {
  /** The ID of the channel. */
  id: string;
  /** Up to 50 characters. */
  description: string;
  /** A unicode emoji ("👍") or a custom one ("name:id"). */
  emoji?: string | null;
}

/** What new members of a Community server see first. */
export interface WelcomeScreen {
  /** The description of the welcome screen. */
  description: string | null;
  /** Up to 5 channels. */
  channels: WelcomeChannel[];
}

export interface EditWelcomeScreenOptions {
  /** Whether it is turned on. */
  enabled?: boolean;
  /** Up to 140 characters. */
  description?: string | null;
  /** Up to 5 channels. Replaces all existing ones. */
  channels?: readonly WelcomeChannel[];
  /** Shown in the server's audit log. */
  reason?: string;
}

/** An answer that new members can pick. */
export interface OnboardingAnswer {
  /** Set for answers that already exist. */
  id?: string;
  /** The title of the answer. */
  title: string;
  /** The description of the answer. */
  description?: string | null;
  /** A unicode emoji ("👍") or a custom one ("name:id", or "a:name:id" if it is animated). */
  emoji?: string | null;
  /** The roles people get when they pick this. */
  roleIds?: readonly string[];
  /** The channels people see when they pick this. */
  channelIds?: readonly string[];
}

/** A question for new members. */
export interface OnboardingQuestion {
  /** Set for questions that already exist. */
  id?: string;
  /** The title of the question. */
  title: string;
  /** What they can pick. */
  answers: readonly OnboardingAnswer[];
  /** Let people pick more than one answer. Default: false. */
  multiple?: boolean;
  /** People have to answer before they can go on. Default: false. */
  required?: boolean;
  /** Show the answers as a list to open instead of buttons. Default: false. */
  dropdown?: boolean;
  /** Ask while people join. Otherwise it is only under "Channels & Roles". Default: true. */
  onJoin?: boolean;
}

/** The questions a Community server asks new members. */
export interface Onboarding {
  /** Whether it is turned on. */
  enabled: boolean;
  /** The channels everyone sees. */
  defaultChannelIds: string[];
  /** What new members are asked. */
  questions: OnboardingQuestion[];
}

export interface EditOnboardingOptions {
  /** Discord needs at least 7 default channels for this, and everyone has to be able to write in 5 of them. */
  enabled?: boolean;
  /** Replaces all existing ones. */
  defaultChannelIds?: readonly string[];
  /** Replaces all existing questions, so include those that you want to keep. */
  questions?: readonly OnboardingQuestion[];
  /** Also count channels from answers as default channels. Default: false. */
  countAnswers?: boolean;
  /** Shown in the server's audit log. */
  reason?: string;
}

export function readWelcomeScreen({ description, welcome_channels }: RawWelcomeScreen): WelcomeScreen {
  return {
    description,
    channels: welcome_channels.map(({ channel_id, description, emoji_id, emoji_name }) => ({
      id: channel_id,
      description,
      emoji: readEmoji({ id: emoji_id, name: emoji_name }),
    })),
  };
}

export function welcomeScreenBody({ enabled, description, channels }: EditWelcomeScreenOptions): object {
  return {
    enabled,
    description,
    welcome_channels: channels?.map(({ id, description, emoji }) => {
      const { id: emoji_id = null, name: emoji_name = null } = emojiBody(emoji ?? undefined) ?? {};
      return { channel_id: id, description, emoji_id, emoji_name };
    }),
  };
}

export function readOnboarding({ enabled, default_channel_ids, prompts }: RawOnboarding): Onboarding {
  return {
    enabled,
    defaultChannelIds: default_channel_ids,
    questions: prompts.map((prompt) => ({
      id: prompt.id,
      title: prompt.title,
      multiple: !prompt.single_select,
      required: prompt.required,
      dropdown: prompt.type === 1,
      onJoin: prompt.in_onboarding,
      answers: prompt.options.map(({ id, title, description, emoji, role_ids, channel_ids }) => ({
        id,
        title,
        description,
        emoji: emoji ? readEmoji(emoji) : null,
        roleIds: role_ids,
        channelIds: channel_ids,
      })),
    })),
  };
}

export function onboardingBody({ enabled, defaultChannelIds, questions, countAnswers }: EditOnboardingOptions): object {
  return {
    enabled,
    default_channel_ids: defaultChannelIds,
    mode: countAnswers === undefined ? undefined : Number(countAnswers),
    prompts: questions?.map((question, i) => ({
      // Discord wants an ID for new questions too, and then picks its own.
      id: question.id ?? newSnowflake(i),
      title: question.title,
      type: question.dropdown ? 1 : 0,
      single_select: !question.multiple,
      required: question.required ?? false,
      in_onboarding: question.onJoin ?? true,
      options: question.answers.map(({ id, title, description, emoji, roleIds = [], channelIds = [] }) => {
        const own = emojiBody(emoji ?? undefined);
        return {
          id,
          title,
          description,
          emoji_id: own?.id,
          emoji_name: own?.name,
          emoji_animated: own?.animated,
          role_ids: roleIds,
          channel_ids: channelIds,
        };
      }),
    })),
  };
}

/** Discord sends an emoji without a name and ID when there is none. */
function readEmoji(emoji: { id?: string | null; name?: string | null; animated?: boolean }): string | null {
  if (!emoji.id && !emoji.name) return null;
  return `${emoji.id && emoji.animated ? "a:" : ""}${emojiName(emoji)}`;
}
