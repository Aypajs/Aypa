import type { RawPartialMember, RawUser } from "./user.js";

export interface RawPermissionOverwrite {
  id: string;
  /** 0 for a role, 1 for a member. */
  type: number;
  allow: string;
  deny: string;
}

export interface RawThreadMetadata {
  archived: boolean;
  auto_archive_duration: number;
  archive_timestamp: string;
  locked: boolean;
  invitable?: boolean;
  create_timestamp?: string | null;
}

export interface RawThreadMember {
  id?: string;
  user_id?: string;
  join_timestamp: string;
  flags: number;
  member?: RawPartialMember;
}

export interface RawForumTag {
  id: string;
  name: string;
  moderated: boolean;
  emoji_id: string | null;
  emoji_name: string | null;
}

/** Any channel or thread. Which fields are present depends on `type`. */
export interface RawChannel {
  id: string;
  /** 0 text, 1 DM, 2 voice, 4 category, 5 announcement, 10-12 threads, 13 stage, 15 forum, 16 media. */
  type: number;
  guild_id?: string;
  name?: string | null;
  topic?: string | null;
  position?: number;
  parent_id?: string | null;
  nsfw?: boolean;
  permission_overwrites?: RawPermissionOverwrite[];
  last_message_id?: string | null;
  last_pin_timestamp?: string | null;
  /** Slow mode, in seconds. */
  rate_limit_per_user?: number;
  flags?: number;
  // Voice and stage channels
  bitrate?: number;
  user_limit?: number;
  rtc_region?: string | null;
  video_quality_mode?: number;
  // Direct messages
  recipients?: RawUser[];
  // Threads
  owner_id?: string;
  thread_metadata?: RawThreadMetadata;
  member?: RawThreadMember;
  message_count?: number;
  member_count?: number;
  total_message_sent?: number;
  applied_tags?: string[];
  // Forums
  available_tags?: RawForumTag[];
  default_auto_archive_duration?: number;
  default_thread_rate_limit_per_user?: number;
  default_reaction_emoji?: { emoji_id: string | null; emoji_name: string | null } | null;
  default_sort_order?: number | null;
  default_forum_layout?: number;
  default_tag_setting?: "match_all" | "match_some" | null;
}
