# Events and intents

```ts
client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  if (message.content === "!ping") await message.reply("Pong!");
});
```

| Event | You receive | When |
| --- | --- | --- |
| `ready` | | The bot is online and its servers are loaded, or it has started a new session |
| `messageCreate` | `Message` | A message was sent |
| `messageUpdate` | `Message`, old `Message` | A message was edited |
| `messageDelete` | `{ id, channelId, guildId, message }` | A message was deleted, once per message for bulk deletes |
| `interactionCreate` | `Interaction` | A command, button, menu or form was used, before its handler |
| `disconnect` | `{ code, reason, reconnecting, shard }` | The connection was lost |
| `resume` | `{ shard }` | The connection is back, and nothing was missed |
| `botUpdate` | `User`, old `User` | The bot's own name or pictures changed |
| `error` | `Error` | The connection failed for good, or one of your handlers threw |
| `raw` | Discord's packet | Any gateway event, exactly as Discord sent it |

### Servers and members

| Event | You receive | When | Extra intent |
| --- | --- | --- | --- |
| `guildAdd` | `Guild` | The bot was added to a server | |
| `guildUpdate` | `Guild`, old `Guild` | A server's settings changed | |
| `guildRemove` | `{ id, guild }` | The bot was removed from a server | |
| `guildUnavailable` | `{ id, guild }` | Discord has a problem with a server, so nothing works there for a while. The bot is still in it | |
| `guildAvailable` | `Guild` | That problem is over | |
| `channelCreate`, `channelDelete` | `Channel` | A channel was created or deleted | |
| `channelUpdate` | `Channel`, old `Channel` | A channel was changed | |
| `threadCreate` | `Channel` | A [thread](./forums) or forum post was started | |
| `threadUpdate` | `Channel`, old `Channel` | A thread was changed, archived or opened again | |
| `threadMembersUpdate` | `{ threadId, guildId, memberCount, addedIds, removedIds }` | People joined or left a thread. Only your bot itself without `guildMembers` | |
| `threadDelete` | `{ id, guildId, parentId, thread }` | A thread was deleted | |
| `roleCreate` | `Role` | A role was created | |
| `roleUpdate` | `Role`, old `Role` | A role was changed | |
| `roleDelete` | `{ id, guildId, role }` | A role was deleted | |
| `memberAdd` | `Member` | Someone joined | `guildMembers` |
| `memberUpdate` | `Member`, old `Member` | Someone's nickname, roles or timeout changed | `guildMembers` |
| `memberRemove` | `{ guildId, user, member }` | Someone left or was removed | `guildMembers` |
| `banAdd`, `banRemove` | `{ guildId, user }` | Someone was banned or unbanned | `guildModeration` |
| `reactionAdd` | `{ userId, channelId, messageId, guildId, emoji, isSuper, member }` | Someone reacted | `guildMessageReactions` |
| `reactionRemove` | The same, without `member` | A reaction was removed | `guildMessageReactions` |
| `reactionsClear` | `{ channelId, messageId, guildId, emoji }` | All reactions were removed, or all with one `emoji` | `guildMessageReactions` |
| `presenceUpdate` | `Presence`, old `Presence` | Someone [came online, went offline or started something](./remembering#who-is-online) | `guildPresences` |
| `typingStart` | `{ userId, channelId, guildId, member }` | Someone started typing | `guildMessageTyping` |
| `pinsUpdate` | `{ channelId, guildId, lastPinnedAt }` | A message was pinned or unpinned | |
| `voiceChange` | `{ guildId, userId, member, before, after }` | Someone [joined, left or moved](./voice#joining-and-leaving) in voice channels | `guildVoiceStates` |
| `voiceStatusUpdate` | `{ channelId, guildId, status }` | The [status](./voice#channel-status) of a voice channel changed | |
| `voiceEffect` | `{ userId, channelId, guildId, emoji, soundId }` | Someone sent an emoji or sound into your bot's voice channel | `guildVoiceStates` |
| `voiceStartUpdate` | `{ channelId, guildId, startedAt }` | The first person joined a voice channel, or the last one left | |
| `stageStart`, `stageUpdate`, `stageEnd` | `Stage` | A [stage](./voice#stages) went live, changed or ended | |
| `pollVoteAdd`, `pollVoteRemove` | `{ userId, channelId, messageId, guildId, answerId }` | Someone voted in a [poll](./polls), or took it back | `guildMessagePolls` |
| `inviteCreate` | `Invite` | An [invite](./server-tools#invites) was made | `guildInvites` |
| `inviteDelete` | `{ code, channelId, guildId }` | An invite was deleted | `guildInvites` |
| `emojisUpdate` | `{ guildId, emojis, old }` | The server's emojis changed | `guildExpressions` |
| `stickersUpdate` | `{ guildId, stickers, old }` | The server's [stickers](./expressions) changed | `guildExpressions` |
| `soundCreate`, `soundUpdate` | `Sound` | A [sound](./expressions#soundboard) was added or changed | `guildExpressions` |
| `soundDelete` | `{ id, guildId }` | A sound was deleted | `guildExpressions` |
| `scheduledEventCreate`, `scheduledEventUpdate`, `scheduledEventDelete` | `ScheduledEvent` | A [scheduled event](./server-tools#scheduled-events) was created, changed or deleted | `guildScheduledEvents` |
| `scheduledEventUserAdd`, `scheduledEventUserRemove` | `{ eventId, userId, guildId }` | Someone is interested in a scheduled event, or not anymore | `guildScheduledEvents` |
| `auditLogEntry` | `AuditLogEntry` | Something was added to the [audit log](./server-tools#audit-log) | `guildModeration` |
| `commandRun` | `{ name, result, duration, … }` | A command is done, for [statistics](./statistics) | |
| `appAdd` | `{ user, guild, scopes }` | Someone added the app. Only [over the web](./web#events-about-your-app) | |
| `appRemove` | `User` | Someone took back all rights of the app. Only over the web | |
| `purchaseCreate`, `purchaseUpdate`, `purchaseDelete` | `Purchase` | Someone [bought something](./shop), or it changed or ended | |
| `subscriptionCreate`, `subscriptionUpdate`, `subscriptionDelete` | `Subscription` | A [subscription](./shop#events) started, or it changed or ended | |
| `autoModAction` | `{ type, trigger, ruleId, userId, content, … }` | An [AutoMod](./automod) rule did something | `autoModerationExecution` |
| `autoModRuleCreate`, `autoModRuleUpdate`, `autoModRuleDelete` | `AutoModRule` | An AutoMod rule was made, changed or deleted | `autoModerationConfiguration` |
| `webhooksUpdate` | `{ guildId, channelId }` | A [webhook](./webhooks) of a channel was made, changed or deleted | `guildWebhooks` |
| `integrationCreate`, `integrationUpdate` | `{ id, guildId, name, type, enabled, applicationId }` | A bot or service such as Twitch was added or changed | `guildIntegrations` |
| `integrationDelete` | `{ id, guildId, applicationId }` | It was removed | `guildIntegrations` |
| `commandPermissionsUpdate` | `{ guildId, commandId, permissions }` | Admins changed who can use your commands | |

All of these need the `guilds` intent as well. The old version is `undefined` if it was not
[remembered](./remembering).

::: warning Always listen to `error`
As with any Node.js event emitter, an `error` event without a listener stops the process.
:::

## Intents

Intents tell Discord which events to send. Message events need `guildMessages`, and slash commands
need none.

```ts
const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildMessages", "messageContent"],
});
```

`messageContent`, `guildMembers` and `guildPresences` are privileged. Turn them on for your bot in
the [developer portal](https://discord.com/developers/applications) first, or `connect()` fails and
tells you which one is missing.

## Events without a helper

`raw` gives you everything Discord sends:

```ts
client.on("raw", (packet) => {
  if (packet.t === "THREAD_MEMBER_UPDATE") {
    console.log(`The bot joined the thread ${packet.d.id}`);
  }
});
```
