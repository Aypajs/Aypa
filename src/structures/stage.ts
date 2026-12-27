import type { Client } from "../client.js";
import type { RawStageInstance } from "../types/index.js";

export interface StageOptions {
  /** Shown below the channel's name. Up to 120 characters. */
  topic: string;
  /** Tell everyone in the server that the stage started. Needs the `MentionEveryone` permission. Default: false. */
  notify?: boolean;
  /** The scheduled event this stage belongs to. */
  scheduledEventId?: string;
  /** Shown in the server's audit log. */
  reason?: string;
}

/** A stage that is live. Discord ends it by itself when nobody speaks for some minutes. */
export class Stage {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The data exactly as Discord sent it. */
    readonly raw: RawStageInstance,
  ) {
    this.#client = client;
  }

  /** The ID of the stage. */
  get id(): string {
    return this.raw.id;
  }

  /** The ID of the server. */
  get guildId(): string {
    return this.raw.guild_id;
  }

  /** The ID of the channel. */
  get channelId(): string {
    return this.raw.channel_id;
  }

  /** The topic of the stage. */
  get topic(): string {
    return this.raw.topic;
  }

  /** The ID of the event it belongs to. Null if there is none. */
  get scheduledEventId(): string | null {
    return this.raw.guild_scheduled_event_id ?? null;
  }

  /** Changes the stage. Only what you name changes. */
  async edit({ topic, reason }: Pick<StageOptions, "topic" | "reason">): Promise<Stage> {
    const raw = await this.#client.rest.patch<RawStageInstance>(`/stage-instances/${this.channelId}`, { body: { topic }, reason });
    return new Stage(this.#client, raw);
  }

  /** Ends the stage. People stay in the channel. */
  async end(reason?: string): Promise<void> {
    await this.#client.rest.delete(`/stage-instances/${this.channelId}`, { reason });
  }
}

export function stageBody(channelId: string, { topic, notify, scheduledEventId }: StageOptions): object {
  // 2 means that only members of the server can see it.
  return { channel_id: channelId, topic, privacy_level: 2, send_start_notification: notify, guild_scheduled_event_id: scheduledEventId };
}
