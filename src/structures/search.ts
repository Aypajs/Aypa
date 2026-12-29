import { setTimeout } from "node:timers/promises";
import { AypaError } from "../errors.js";
import type { RawChannel, RawMessage } from "../types/index.js";

/** How often to ask again while Discord prepares a search. */
const ATTEMPTS = 5;

type Author = "user" | "bot" | "webhook";
type Content = "image" | "sound" | "video" | "file" | "sticker" | "embed" | "link" | "poll" | "snapshot";

export interface SearchMessagesOptions {
  /** Words that the message contains. */
  content?: string;
  /** How far apart the words of `content` can be, from 0 to 100. 0 finds exactly that phrase. */
  wordDistance?: number;
  /** Only messages in these channels. */
  channelIds?: readonly string[];
  /** Only messages from these people. */
  authorIds?: readonly string[];
  /** Who wrote it. Start with "-" to leave them out: `["-bot"]`. */
  authorTypes?: readonly (Author | `-${Author}`)[];
  /** What it contains. Start with "-" for messages without it. "snapshot" is a forwarded message. */
  has?: readonly (Content | `-${Content}`)[];
  /** Users who are mentioned in it. */
  mentionIds?: readonly string[];
  /** Only messages that mention one of these roles. */
  mentionedRoleIds?: readonly string[];
  /** Only replies to these people. */
  replyToUserIds?: readonly string[];
  /** Only replies to these messages. */
  replyToMessageIds?: readonly string[];
  /** Only messages that are pinned, or only those that are not. */
  pinned?: boolean;
  /** Websites that it links to: `["github.com"]`. */
  linkHosts?: readonly string[];
  /** Endings of its files: `["pdf"]`. */
  fileExtensions?: readonly string[];
  /** Names of its files: `["rules.pdf"]`. */
  fileNames?: readonly string[];
  /** Which kinds of embeds it has. */
  embedTypes?: readonly ("image" | "video" | "gif" | "sound" | "article")[];
  /** Which sites its embeds come from: `["YouTube"]`. */
  embedSites?: readonly string[];
  /** Also search in age-restricted channels. Default: false. */
  nsfw?: boolean;
  /** Only messages from before this message ID. */
  before?: string;
  /** Only messages from after this message ID. */
  after?: string;
  /** Default: "newest". */
  sort?: "newest" | "oldest" | "relevance";
  /** From 1 to 25. Default: 25. */
  limit?: number;
  /** How many results to leave out, for the next page. Up to 9975. */
  offset?: number;
}

export interface SearchThreadsOptions {
  /** Words in the name. */
  name?: string;
  /** In a forum, only posts with these tags. */
  tagIds?: readonly string[];
  /** Whether a post needs all of the tags, and not just one. Default: false. */
  allTags?: boolean;
  /** Only archived threads, or only active ones. */
  archived?: boolean;
  /** Only threads from before this thread ID. */
  before?: string;
  /** Only threads from after this thread ID. */
  after?: string;
  /** What comes first. Default: "active", which are those with the latest message. */
  sort?: "active" | "newest" | "oldest" | "relevance";
  /** From 1 to 25. Default: 25. */
  limit?: number;
  /** How many results to leave out, for the next page. Up to 9975. */
  offset?: number;
}

/** What Discord sends for a search. While it still prepares one, the results are missing. */
export interface RawSearchResult {
  total_results?: number;
  messages?: RawMessage[][];
  threads?: RawChannel[];
  retry_after?: number;
}

/** Searches, and waits while Discord prepares it. */
export async function search<K extends "messages" | "threads">(kind: K, request: () => Promise<RawSearchResult>) {
  for (let attempt = 1; ; attempt++) {
    const result = await request();
    const found = result[kind];
    if (found) return { found: found as NonNullable<RawSearchResult[K]>, total: result.total_results ?? 0 };
    if (attempt === ATTEMPTS) throw new AypaError("Discord is still preparing the search for this server. Try again in a few minutes");
    await setTimeout((result.retry_after || attempt) * 1000);
  }
}

export function searchThreadsQuery({ sort = "active", ...options }: SearchThreadsOptions) {
  return {
    name: options.name,
    tag: options.tagIds,
    tag_setting: options.tagIds && (options.allTags ? "match_all" : "match_some"),
    archived: options.archived,
    max_id: options.before,
    min_id: options.after,
    sort_by: { active: "last_message_time", newest: "creation_time", oldest: "creation_time", relevance: "relevance" }[sort],
    sort_order: sort === "oldest" ? "asc" : "desc",
    limit: options.limit,
    offset: options.offset,
  };
}

export function searchQuery(options: SearchMessagesOptions) {
  const { sort = "newest" } = options;
  return {
    content: options.content,
    slop: options.wordDistance,
    channel_id: options.channelIds,
    author_id: options.authorIds,
    author_type: options.authorTypes,
    has: options.has,
    mentions: options.mentionIds,
    mentions_role_id: options.mentionedRoleIds,
    replied_to_user_id: options.replyToUserIds,
    replied_to_message_id: options.replyToMessageIds,
    pinned: options.pinned,
    link_hostname: options.linkHosts,
    attachment_extension: options.fileExtensions,
    attachment_filename: options.fileNames,
    embed_type: options.embedTypes,
    embed_provider: options.embedSites,
    include_nsfw: options.nsfw,
    max_id: options.before,
    min_id: options.after,
    sort_by: sort === "relevance" ? "relevance" : "timestamp",
    sort_order: sort === "oldest" ? "asc" : "desc",
    limit: options.limit,
    offset: options.offset,
  };
}
