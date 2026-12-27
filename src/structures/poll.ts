import { emojiBody, emojiName } from "../components/emoji.js";
import type { RawPoll, RawPollBody } from "../types/index.js";

export interface PollOptions {
  /** Up to 300 characters. */
  question: string;
  /** Up to 10 answers of up to 55 characters. */
  answers: readonly (string | { text: string; emoji?: string })[];
  /** How long people can vote, up to 768, which is 32 days. Default: 24. */
  hours?: number;
  /** Let people pick more than one answer. Default: false. */
  multiple?: boolean;
}

/** An answer in a poll, and its votes. */
export interface PollAnswer {
  /** What `fetchVoters()` and the poll events use. */
  id: number;
  /** What the answer says. */
  text: string;
  /** The same format `react()` takes. Null if the answer has none. */
  emoji: string | null;
  /** Null if Discord left the results out. Fetch the message to get them. */
  votes: number | null;
}

/** A poll in a message. */
export interface Poll {
  /** What is asked. */
  question: string;
  /** What people can vote for. */
  answers: PollAnswer[];
  /** Whether people can pick more than one answer. */
  multiple: boolean;
  /** Null if the poll never ends. */
  endsAt: Date | null;
  /** Whether the votes are counted and final. */
  ended: boolean;
}

export function pollBody({ question, answers, hours, multiple }: PollOptions): RawPollBody {
  return {
    question: { text: question },
    answers: answers.map((answer) => {
      const { text, emoji } = typeof answer === "string" ? { text: answer } : answer;
      const { id, name } = emojiBody(emoji) ?? {};
      // Discord wants only one of the two.
      return { poll_media: { text, emoji: id ? { id } : name ? { name } : undefined } };
    }),
    duration: hours,
    allow_multiselect: multiple,
  };
}

export function readPoll(raw: RawPoll): Poll {
  const { results } = raw;
  return {
    question: raw.question.text ?? "",
    answers: raw.answers.map(({ answer_id: id, poll_media: { text = "", emoji } }) => ({
      id,
      text,
      emoji: emoji ? emojiName(emoji) : null,
      // Answers without votes are not in the list.
      votes: results ? (results.answer_counts.find((count) => count.id === id)?.count ?? 0) : null,
    })),
    multiple: raw.allow_multiselect,
    endsAt: raw.expiry ? new Date(raw.expiry) : null,
    ended: results?.is_finalized ?? false,
  };
}
