import type { RawUser } from "./user.js";

export interface RawSku {
  id: string;
  /** 2 durable, 3 consumable, 5 subscription, 6 subscription group. */
  type: number;
  application_id: string;
  name: string;
  slug: string;
  /** Bitfield: 1 << 2 available, 1 << 7 for servers, 1 << 8 for users. */
  flags: number;
}

export interface RawEntitlement {
  id: string;
  sku_id: string;
  application_id: string;
  user_id?: string;
  guild_id?: string;
  type: number;
  deleted: boolean;
  /** Missing for test entitlements. */
  starts_at?: string | null;
  ends_at?: string | null;
  consumed?: boolean;
}

export interface RawSubscription {
  id: string;
  user_id: string;
  sku_ids: string[];
  entitlement_ids: string[];
  renewal_sku_ids: string[] | null;
  current_period_start: string;
  current_period_end: string;
  /** 0 active, 1 inactive, 2 ending. */
  status: number;
  canceled_at: string | null;
}

export interface RawGuildTemplate {
  code: string;
  name: string;
  description: string | null;
  usage_count: number;
  creator_id: string;
  creator: RawUser | null;
  created_at: string;
  updated_at: string;
  source_guild_id: string;
  serialized_source_guild: Record<string, unknown>;
  is_dirty: boolean | null;
}
