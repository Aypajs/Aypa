import type { Client } from "../client.js";
import type { RawMember, RawVoiceState } from "../types/index.js";
import type { Channel } from "./channel.js";
import type { Guild } from "./guild.js";
import type { Member } from "./member.js";

/** Someone joined, left or changed something in a voice channel. */
export interface VoiceChange {
  /** The ID of the server. */
  guildId: string;
  /** The ID of the user. */
  userId: string;
  /** Null if Discord left it out. */
  member: Member | null;
  /** Null if they were not in a voice channel. Undefined if that is unknown, because the server is not cached. */
  before: VoiceState | null | undefined;
  /** Null if they left. */
  after: VoiceState | null;
}

/** A user in a voice channel. */
export class VoiceState {
  readonly #client: Client;

  constructor(
    client: Client,
    /** The ID of the server. */
    readonly guildId: string,
    /** The data Discord sent, without the member. */
    readonly raw: Omit<RawVoiceState, "member">,
  ) {
    this.#client = client;
  }

  /** The ID of the user. */
  get userId(): string {
    return this.raw.user_id;
  }

  /** The voice channel they are in. */
  get channelId(): string {
    return this.raw.channel_id!;
  }

  /** The voice channel, if it is cached. */
  get channel(): Channel | null {
    return this.#client.channels.get(this.channelId) ?? null;
  }

  /** The server, if it is cached. */
  get guild(): Guild | null {
    return this.#client.guilds.get(this.guildId) ?? null;
  }

  /** Muted by a moderator. */
  get muted(): boolean {
    return this.raw.mute;
  }

  /** Deafened by a moderator. */
  get deafened(): boolean {
    return this.raw.deaf;
  }

  /** Turned off their own microphone. */
  get selfMuted(): boolean {
    return this.raw.self_mute;
  }

  /** Turned off their own sound. */
  get selfDeafened(): boolean {
    return this.raw.self_deaf;
  }

  /** Sharing their screen. */
  get streaming(): boolean {
    return this.raw.self_stream ?? false;
  }

  /** Whether the camera is on. */
  get camera(): boolean {
    return this.raw.self_video;
  }

  /** Stage channels only: whether they are in the audience, and nobody can hear them. */
  get inAudience(): boolean {
    return this.raw.suppress;
  }

  /** Stage channels only: when they asked to speak. Null if they did not. */
  get askedToSpeakAt(): Date | null {
    return this.raw.request_to_speak_timestamp ? new Date(this.raw.request_to_speak_timestamp) : null;
  }

  /**
   * Stage channels only: brings them on stage, or back to the audience. People have to accept before
   * they can speak, but bots do not. Needs the `MuteMembers` permission.
   */
  async setSpeaker(speaker: boolean): Promise<void> {
    const user = this.#client.isMe(this.userId) ? "@me" : this.userId;
    await this.#client.rest.patch(`/guilds/${this.guildId}/voice-states/${user}`, {
      body: { channel_id: this.channelId, suppress: !speaker },
    });
  }

  /** Moves them to another voice channel. Needs the `MoveMembers` permission. */
  moveTo(channelId: string, reason?: string): Promise<void> {
    return this.#edit({ channel_id: channelId }, reason);
  }

  /** Needs the `MoveMembers` permission. */
  disconnect(reason?: string): Promise<void> {
    return this.#edit({ channel_id: null }, reason);
  }

  /** Mutes or unmutes them for everyone. Needs the `MuteMembers` permission. */
  setMuted(muted: boolean, reason?: string): Promise<void> {
    return this.#edit({ mute: muted }, reason);
  }

  /** Stops them from hearing others, or undoes that. Needs the `DeafenMembers` permission. */
  setDeafened(deafened: boolean, reason?: string): Promise<void> {
    return this.#edit({ deaf: deafened }, reason);
  }

  /** Mentions the user when put in a message. */
  toString(): string {
    return `<@${this.userId}>`;
  }

  async #edit(body: object, reason?: string): Promise<void> {
    await this.#client.rest.patch<RawMember>(`/guilds/${this.guildId}/members/${this.userId}`, { body, reason });
  }
}
