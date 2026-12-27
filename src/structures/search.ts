import type { RawMessage } from "../types/index.js";

type Author = "user" | "bot" | "webhook";
type Content = "image" | "sound" | "video" | "file" | "sticker" | "embed" | "link" | "poll" | "snapshot";

export interface SearchMessagesOptions {
  /** Words that the message contains. */
  content?: string;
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
  /** Only messages that are pinned, or only those that are not. */
  pinned?: boolean;
  /** Websites that it links to: `["github.com"]`. */
  linkHosts?: readonly string[];
  /** Endings of its files: `["pdf"]`. */
  fileExtensions?: readonly string[];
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

/** What Discord sends instead of messages while it still prepares the search. */
export interface RawSearchResult {
  total_results?: number;
  messages?: RawMessage[][];
  retry_after?: number;
}

export function searchQuery(options: SearchMessagesOptions) {
  const { sort = "newest" } = options;
  return {
    content: options.content,
    channel_id: options.channelIds,
    author_id: options.authorIds,
    author_type: options.authorTypes,
    has: options.has,
    mentions: options.mentionIds,
    mentions_role_id: options.mentionedRoleIds,
    pinned: options.pinned,
    link_hostname: options.linkHosts,
    attachment_extension: options.fileExtensions,
    include_nsfw: options.nsfw,
    max_id: options.before,
    min_id: options.after,
    sort_by: sort === "relevance" ? "relevance" : "timestamp",
    sort_order: sort === "oldest" ? "asc" : "desc",
    limit: options.limit,
    offset: options.offset,
  };
}
