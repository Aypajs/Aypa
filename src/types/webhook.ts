import type { RawUser } from "./user.js";

export interface RawWebhook {
  id: string;
  /** 1 for normal webhooks, 2 for channels that follow another one, 3 for apps. */
  type: 1 | 2 | 3;
  guild_id?: string | null;
  channel_id: string | null;
  /** Who created it. */
  user?: RawUser;
  name: string | null;
  avatar: string | null;
  /** Only for webhooks the bot may post with. */
  token?: string;
  application_id: string | null;
  url?: string;
}
