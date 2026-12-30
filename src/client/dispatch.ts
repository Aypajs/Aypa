import type { Cache, Emission } from "../cache.js";
import type { Client } from "../client.js";
import { emojiName } from "../components/emoji.js";
import type { MemberRequests } from "../gateway/members.js";
import type { Shard } from "../gateway/shards.js";
import { AuditLogEntry } from "../structures/audit-log.js";
import { AutoModRule, readAutoModAction } from "../structures/auto-mod.js";
import { Channel } from "../structures/channel.js";
import { Emoji } from "../structures/emoji.js";
import { readCommandPermissions, readIntegration } from "../structures/integration.js";
import { Invite } from "../structures/invite.js";
import { Member } from "../structures/member.js";
import { Message } from "../structures/message.js";
import { ScheduledEvent } from "../structures/scheduled-event.js";
import { Purchase, Subscription } from "../structures/shop.js";
import { Sound } from "../structures/sound.js";
import { Stage } from "../structures/stage.js";
import { Sticker } from "../structures/sticker.js";
import { User } from "../structures/user.js";
import type { GatewayPacket } from "../types/index.js";
import type { Emit } from "./events.js";
import type { Handlers } from "./handlers.js";
import type { Startup } from "./startup.js";

/** Stands for the channel when Discord only says that the bot joined one. */
export const ANY_CHANNEL = "*";

export interface DispatchContext {
  client: Client;
  cache: Cache;
  startup: Startup;
  handlers: Handlers;
  members: MemberRequests;
  emit: Emit;
  /** Runs the command in a message, if there is one. */
  typed(message: Message): void;
  getUser(): User | undefined;
  setUser(user: User): void;
}

/** Brings the client's own state up to date, and returns what to do once "raw" has been emitted. */
export function applyPacket(packet: GatewayPacket, shard: Shard, context: DispatchContext): Emission | undefined {
  const { client, cache, startup, handlers, emit } = context;
  switch (packet.t) {
    case "READY": {
      context.setUser(new User(packet.d.user));
      const ids = new Set(packet.d.guilds.map(({ id }) => id));
      const isGone = startup.login(ids, shard);
      for (const id of cache.guilds.keys()) if (isGone(id)) cache.removeGuild(id);
      return () => startup.load(ids);
    }
    case "RESUMED":
      return () => emit("resume", { shard: shard.id });
    case "USER_UPDATE": {
      const old = context.getUser();
      const user = new User(packet.d);
      context.setUser(user);
      return () => emit("botUpdate", user, old);
    }

    case "GUILD_CREATE": {
      if (packet.d.unavailable) {
        startup.goDown(packet.d.id);
        return () => startup.arrived(packet.d.id);
      }
      const guild = cache.addGuild(packet.d);
      // Discord also sends this for every server at the start, and after an outage.
      const added = startup.add(guild.id);
      const back = startup.comeBack(guild.id);
      return () => {
        if (added) emit("guildAdd", guild);
        else if (back) emit("guildAvailable", guild);
        startup.arrived(guild.id);
      };
    }
    case "GUILD_UPDATE": {
      const old = cache.guilds.get(packet.d.id);
      const guild = cache.updateGuild(packet.d);
      return () => emit("guildUpdate", guild, old);
    }
    case "GUILD_DELETE": {
      const { id, unavailable } = packet.d;
      // An outage: the bot is still in the server.
      if (unavailable) {
        const news = startup.goDown(id);
        return () => {
          if (news) emit("guildUnavailable", { id, guild: cache.guilds.get(id) });
          startup.arrived(id);
        };
      }
      startup.remove(id);
      const guild = cache.removeGuild(id);
      return () => {
        emit("guildRemove", { id, guild });
        startup.arrived(id);
      };
    }

    case "GUILD_MEMBER_ADD": {
      const { guild_id: guildId, ...raw } = packet.d;
      cache.countMembers(guildId, 1);
      return cache.memberAdded(guildId, raw, (member) => emit("memberAdd", member));
    }
    case "GUILD_MEMBER_UPDATE": {
      const { guild_id: guildId, ...raw } = packet.d;
      return cache.memberChanged(guildId, raw, (member, old) => emit("memberUpdate", member, old));
    }
    case "GUILD_MEMBER_REMOVE": {
      const { guild_id: guildId, user } = packet.d;
      cache.countMembers(guildId, -1);
      return cache.memberRemoved(guildId, user.id, (member) => emit("memberRemove", { guildId, user: new User(user), member }));
    }
    case "GUILD_MEMBERS_CHUNK": {
      const { guild_id: guildId, members: raw, presences = [] } = packet.d;
      const members = raw.map((member) => cache.loadMember(guildId, member));
      for (const presence of presences) cache.setPresence(guildId, presence);
      return () => context.members.receive(packet.d, members);
    }
    case "RATE_LIMITED":
      return () => context.members.rateLimited(packet.d);
    case "PRESENCE_UPDATE": {
      const { guild_id: guildId, ...raw } = packet.d;
      const { presence, old } = cache.setPresence(guildId, raw);
      return () => emit("presenceUpdate", presence, old);
    }
    case "GUILD_BAN_ADD":
    case "GUILD_BAN_REMOVE": {
      const { guild_id: guildId, user } = packet.d;
      const event = packet.t === "GUILD_BAN_ADD" ? "banAdd" : "banRemove";
      return () => emit(event, { guildId, user: new User(user) });
    }

    case "CHANNEL_CREATE": {
      const channel = cache.setChannel(packet.d);
      return () => emit("channelCreate", channel);
    }
    case "CHANNEL_UPDATE": {
      const old = cache.channels.get(packet.d.id);
      const channel = cache.setChannel(packet.d);
      return () => emit("channelUpdate", channel, old);
    }
    case "CHANNEL_DELETE":
      cache.removeChannel(packet.d.id, packet.d.guild_id);
      return () => emit("channelDelete", new Channel(client, packet.d));
    case "THREAD_CREATE":
    case "THREAD_UPDATE": {
      const old = cache.channels.get(packet.d.id);
      if (packet.d.thread_metadata?.archived) cache.removeChannel(packet.d.id, packet.d.guild_id);
      else cache.setChannel(packet.d);
      const thread = cache.channels.get(packet.d.id) ?? new Channel(client, packet.d);
      if (packet.t === "THREAD_UPDATE") return () => emit("threadUpdate", thread, old);
      // Discord also sends this when the bot is added to a thread that already exists.
      return packet.d.newly_created ? () => emit("threadCreate", thread) : undefined;
    }
    case "THREAD_DELETE": {
      const { id, guild_id: guildId, parent_id: parentId } = packet.d;
      const thread = cache.channels.get(id);
      cache.removeChannel(id, guildId);
      return () => emit("threadDelete", { id, guildId, parentId, thread });
    }
    case "THREAD_MEMBERS_UPDATE": {
      const { id: threadId, guild_id: guildId, member_count: memberCount, added_members: added = [], removed_member_ids: removedIds = [] } = packet.d;
      const addedIds = added.flatMap(({ user_id: id }) => id ?? []);
      return () => emit("threadMembersUpdate", { threadId, guildId, memberCount, addedIds, removedIds });
    }
    case "THREAD_LIST_SYNC":
      cache.syncThreads(packet.d.guild_id, packet.d.channel_ids, packet.d.threads);
      return undefined;

    case "GUILD_ROLE_CREATE": {
      const role = cache.setRole(packet.d.guild_id, packet.d.role);
      return () => emit("roleCreate", role);
    }
    case "GUILD_ROLE_UPDATE": {
      const { guild_id: guildId, role: raw } = packet.d;
      const old = cache.guilds.get(guildId)?.roles.get(raw.id);
      const role = cache.setRole(guildId, raw);
      return () => emit("roleUpdate", role, old);
    }
    case "GUILD_ROLE_DELETE": {
      const { guild_id: guildId, role_id: id } = packet.d;
      const role = cache.removeRole(guildId, id);
      return () => emit("roleDelete", { id, guildId, role });
    }

    case "MESSAGE_CREATE": {
      const { member, author, guild_id: guildId } = packet.d;
      if (member) cache.meetMember(guildId, { ...member, user: author });
      const message = new Message(client, packet.d);
      cache.addMessage(message);
      return () => {
        emit("messageCreate", message);
        context.typed(message);
      };
    }
    case "MESSAGE_UPDATE": {
      const message = new Message(client, packet.d);
      return cache.messageChanged(message, (old) => emit("messageUpdate", message, old));
    }
    case "MESSAGE_DELETE":
    case "MESSAGE_DELETE_BULK": {
      const { channel_id: channelId, guild_id: guildId = null } = packet.d;
      const ids = "ids" in packet.d ? packet.d.ids : [packet.d.id];
      return cache.messagesRemoved(channelId, ids, (id, message) => emit("messageDelete", { id, channelId, guildId, message }));
    }
    case "MESSAGE_REACTION_ADD":
    case "MESSAGE_REACTION_REMOVE": {
      const { user_id: userId, channel_id: channelId, message_id: messageId, guild_id: guildId = null, emoji, burst = false } = packet.d;
      const reaction = { userId, channelId, messageId, guildId, emoji: emojiName(emoji), isSuper: burst };
      if (packet.t === "MESSAGE_REACTION_REMOVE") return () => emit("reactionRemove", reaction);
      if (packet.d.member) cache.meetMember(packet.d.guild_id, packet.d.member);
      const member = packet.d.member && guildId ? new Member(client, guildId, packet.d.member) : null;
      return () => emit("reactionAdd", { ...reaction, member });
    }
    case "MESSAGE_REACTION_REMOVE_ALL":
    case "MESSAGE_REACTION_REMOVE_EMOJI": {
      const { channel_id: channelId, message_id: messageId, guild_id: guildId = null } = packet.d;
      const emoji = "emoji" in packet.d ? emojiName(packet.d.emoji) : null;
      return () => emit("reactionsClear", { channelId, messageId, guildId, emoji });
    }
    case "TYPING_START": {
      const { user_id: userId, channel_id: channelId, guild_id: guildId = null, member: raw } = packet.d;
      const member = raw && guildId ? new Member(client, guildId, raw) : null;
      return () => emit("typingStart", { userId, channelId, guildId, member });
    }
    case "CHANNEL_PINS_UPDATE": {
      const { channel_id: channelId, guild_id: guildId = null, last_pin_timestamp: last } = packet.d;
      return () => emit("pinsUpdate", { channelId, guildId, lastPinnedAt: last ? new Date(last) : null });
    }

    case "MESSAGE_POLL_VOTE_ADD":
    case "MESSAGE_POLL_VOTE_REMOVE": {
      const { user_id: userId, channel_id: channelId, message_id: messageId, guild_id: guildId = null, answer_id: answerId } = packet.d;
      const event = packet.t === "MESSAGE_POLL_VOTE_ADD" ? "pollVoteAdd" : "pollVoteRemove";
      return () => emit(event, { userId, channelId, messageId, guildId, answerId });
    }

    case "VOICE_STATE_UPDATE": {
      const { guild_id: guildId, user_id: userId, member: raw } = packet.d;
      if (!guildId) return undefined;
      const states = cache.setVoiceState(guildId, packet.d);
      if (raw && states.after) cache.meetMember(guildId, raw);
      const member = raw ? new Member(client, guildId, raw) : null;
      return () => {
        if (client.isMe(userId) && states.after) client.waiters.offer(`voice:${guildId}`, states.after.channelId);
        emit("voiceChange", { guildId, userId, member, ...states });
      };
    }
    case "VOICE_SERVER_UPDATE":
      // Unlike voice states, this comes without an intent.
      return () => client.waiters.offer(`voice:${packet.d.guild_id}`, ANY_CHANNEL);
    case "CHANNEL_INFO": {
      const info = packet.d.channels.map(({ id, status, voice_start_time: start }) => [id, { status: status || null, startedAt: start ? new Date(start * 1000) : null }] as const);
      return () => client.waiters.offer(`voiceInfo:${packet.d.guild_id}`, new Map(info));
    }
    case "VOICE_CHANNEL_STATUS_UPDATE": {
      const { id: channelId, guild_id: guildId, status } = packet.d;
      return () => emit("voiceStatusUpdate", { channelId, guildId, status: status || null });
    }
    case "VOICE_CHANNEL_START_TIME_UPDATE": {
      const { id: channelId, guild_id: guildId, voice_start_time: start } = packet.d;
      return () => emit("voiceStartUpdate", { channelId, guildId, startedAt: start ? new Date(start * 1000) : null });
    }
    case "VOICE_CHANNEL_EFFECT_SEND": {
      const { user_id: userId, channel_id: channelId, guild_id: guildId, emoji, sound_id: sound } = packet.d;
      const effect = { userId, channelId, guildId, emoji: emoji ? emojiName(emoji) : null, soundId: sound === undefined ? null : String(sound) };
      return () => emit("voiceEffect", effect);
    }
    case "STAGE_INSTANCE_CREATE":
      return () => emit("stageStart", new Stage(client, packet.d));
    case "STAGE_INSTANCE_UPDATE":
      return () => emit("stageUpdate", new Stage(client, packet.d));
    case "STAGE_INSTANCE_DELETE":
      return () => emit("stageEnd", new Stage(client, packet.d));
    case "ENTITLEMENT_CREATE":
      return () => emit("purchaseCreate", new Purchase(client, packet.d));
    case "ENTITLEMENT_UPDATE":
      return () => emit("purchaseUpdate", new Purchase(client, packet.d));
    case "ENTITLEMENT_DELETE":
      return () => emit("purchaseDelete", new Purchase(client, packet.d));
    case "SUBSCRIPTION_CREATE":
      return () => emit("subscriptionCreate", new Subscription(packet.d));
    case "SUBSCRIPTION_UPDATE":
      return () => emit("subscriptionUpdate", new Subscription(packet.d));
    case "SUBSCRIPTION_DELETE":
      return () => emit("subscriptionDelete", new Subscription(packet.d));
    case "INVITE_CREATE":
      return () => emit("inviteCreate", new Invite(client, packet.d));
    case "INVITE_DELETE": {
      const { code, channel_id: channelId, guild_id: guildId = null } = packet.d;
      return () => emit("inviteDelete", { code, channelId, guildId });
    }
    case "GUILD_EMOJIS_UPDATE": {
      const { guild_id: guildId } = packet.d;
      const emojis = packet.d.emojis.map((raw) => new Emoji(client, guildId, raw));
      const old = cache.setEmojis(guildId, packet.d.emojis);
      return () => emit("emojisUpdate", { guildId, emojis, old });
    }
    case "GUILD_STICKERS_UPDATE": {
      const { guild_id: guildId } = packet.d;
      const stickers = packet.d.stickers.map((raw) => new Sticker(client, guildId, raw));
      const old = cache.setStickers(guildId, packet.d.stickers);
      return () => emit("stickersUpdate", { guildId, stickers, old });
    }
    case "GUILD_SOUNDBOARD_SOUND_CREATE":
      return () => emit("soundCreate", new Sound(client, packet.d));
    case "GUILD_SOUNDBOARD_SOUND_UPDATE":
      return () => emit("soundUpdate", new Sound(client, packet.d));
    case "GUILD_SOUNDBOARD_SOUNDS_UPDATE": {
      const { guild_id, soundboard_sounds: sounds } = packet.d;
      return () => {
        for (const raw of sounds) emit("soundUpdate", new Sound(client, { ...raw, guild_id }));
      };
    }
    case "GUILD_SOUNDBOARD_SOUND_DELETE": {
      const { sound_id: id, guild_id: guildId } = packet.d;
      return () => emit("soundDelete", { id, guildId });
    }
    case "GUILD_SCHEDULED_EVENT_CREATE":
      return () => emit("scheduledEventCreate", new ScheduledEvent(client, packet.d));
    case "GUILD_SCHEDULED_EVENT_UPDATE":
      return () => emit("scheduledEventUpdate", new ScheduledEvent(client, packet.d));
    case "GUILD_SCHEDULED_EVENT_DELETE":
      return () => emit("scheduledEventDelete", new ScheduledEvent(client, packet.d));
    case "GUILD_SCHEDULED_EVENT_USER_ADD":
    case "GUILD_SCHEDULED_EVENT_USER_REMOVE": {
      const { guild_scheduled_event_id: eventId, user_id: userId, guild_id: guildId } = packet.d;
      const event = packet.t === "GUILD_SCHEDULED_EVENT_USER_ADD" ? "scheduledEventUserAdd" : "scheduledEventUserRemove";
      return () => emit(event, { eventId, userId, guildId });
    }
    case "INTEGRATION_CREATE":
      return () => emit("integrationCreate", readIntegration(packet.d));
    case "INTEGRATION_UPDATE":
      return () => emit("integrationUpdate", readIntegration(packet.d));
    case "INTEGRATION_DELETE": {
      const { id, guild_id: guildId, application_id: applicationId = null } = packet.d;
      return () => emit("integrationDelete", { id, guildId, applicationId });
    }
    case "WEBHOOKS_UPDATE": {
      const { guild_id: guildId, channel_id: channelId } = packet.d;
      return () => emit("webhooksUpdate", { guildId, channelId });
    }
    case "APPLICATION_COMMAND_PERMISSIONS_UPDATE":
      return () => emit("commandPermissionsUpdate", readCommandPermissions(packet.d));
    case "GUILD_AUDIT_LOG_ENTRY_CREATE": {
      const { guild_id: guildId, ...raw } = packet.d;
      return () => emit("auditLogEntry", new AuditLogEntry(guildId, raw));
    }
    case "AUTO_MODERATION_RULE_CREATE":
      return () => emit("autoModRuleCreate", new AutoModRule(client, packet.d));
    case "AUTO_MODERATION_RULE_UPDATE":
      return () => emit("autoModRuleUpdate", new AutoModRule(client, packet.d));
    case "AUTO_MODERATION_RULE_DELETE":
      return () => emit("autoModRuleDelete", new AutoModRule(client, packet.d));
    case "AUTO_MODERATION_ACTION_EXECUTION":
      return () => emit("autoModAction", readAutoModAction(packet.d));

    case "INTERACTION_CREATE":
      return () => void handlers.handle(packet.d);
    default:
      return undefined;
  }
}
