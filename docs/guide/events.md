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
| `messageUpdate` | `Message` | A message was edited |
| `messageDelete` | `{ id, channelId, guildId }` | A message was deleted, once per message for bulk deletes |
| `interactionCreate` | `Interaction` | A command, button, menu or form was used, before its handler |
| `disconnect` | `{ code, reason, reconnecting, shard }` | The connection was lost |
| `error` | `Error` | The connection failed for good, or one of your handlers threw |
| `raw` | Discord's packet | Any gateway event, exactly as Discord sent it |

### Servers and members

| Event | You receive | When | Extra intent |
| --- | --- | --- | --- |
| `guildAdd` | `Guild` | The bot was added to a server | |
| `guildUpdate` | `Guild`, old `Guild` | A server's settings changed | |
| `guildRemove` | `{ id, guild }` | The bot was removed from a server | |
| `channelCreate`, `channelDelete` | `Channel` | A channel was created or deleted | |
| `channelUpdate` | `Channel`, old `Channel` | A channel was changed | |
| `threadCreate` | `Channel` | A [thread](./forums) or forum post was started | |
| `threadUpdate` | `Channel`, old `Channel` | A thread was changed, archived or opened again | |
| `threadDelete` | `{ id, guildId, parentId, thread }` | A thread was deleted | |
| `roleCreate` | `Role` | A role was created | |
| `roleUpdate` | `Role`, old `Role` | A role was changed | |
| `roleDelete` | `{ id, guildId, role }` | A role was deleted | |
| `memberAdd` | `Member` | Someone joined | `guildMembers` |
| `memberUpdate` | `Member` | Someone's nickname, roles or timeout changed | `guildMembers` |
| `memberRemove` | `{ guildId, user }` | Someone left or was removed | `guildMembers` |
| `banAdd`, `banRemove` | `{ guildId, user }` | Someone was banned or unbanned | `guildModeration` |
| `reactionAdd` | `{ userId, channelId, messageId, guildId, emoji, member }` | Someone reacted | `guildMessageReactions` |
| `reactionRemove` | The same, without `member` | A reaction was removed | `guildMessageReactions` |
| `reactionsClear` | `{ channelId, messageId, guildId, emoji }` | All reactions were removed, or all with one `emoji` | `guildMessageReactions` |
| `typingStart` | `{ userId, channelId, guildId, member }` | Someone started typing | `guildMessageTyping` |
| `pinsUpdate` | `{ channelId, guildId, lastPinnedAt }` | A message was pinned or unpinned | |
| `voiceChange` | `{ guildId, userId, member, before, after }` | Someone [joined, left or moved](./voice#joining-and-leaving) in voice channels | `guildVoiceStates` |
| `voiceStatusUpdate` | `{ channelId, guildId, status }` | The [status](./voice#channel-status) of a voice channel changed | |
| `stageStart`, `stageUpdate`, `stageEnd` | `Stage` | A [stage](./voice#stages) went live, changed or ended | |
| `pollVoteAdd`, `pollVoteRemove` | `{ userId, channelId, messageId, guildId, answerId }` | Someone voted in a [poll](./polls), or took it back | `guildMessagePolls` |
| `inviteCreate` | `Invite` | An [invite](./server-tools#invites) was made | `guildInvites` |
| `inviteDelete` | `{ code, channelId, guildId }` | An invite was deleted | `guildInvites` |
| `emojisUpdate` | `{ guildId, emojis, old }` | The server's emojis changed | `guildExpressions` |
| `stickersUpdate` | `{ guildId, stickers, old }` | The server's [stickers](./expressions) changed | `guildExpressions` |
| `soundCreate`, `soundUpdate` | `Sound` | A [sound](./expressions#soundboard) was added or changed | `guildExpressions` |
| `soundDelete` | `{ id, guildId }` | A sound was deleted | `guildExpressions` |
| `scheduledEventCreate`, `scheduledEventUpdate`, `scheduledEventDelete` | `ScheduledEvent` | A [scheduled event](./server-tools#scheduled-events) was created, changed or deleted | `guildScheduledEvents` |
| `auditLogEntry` | `AuditLogEntry` | Something was added to the [audit log](./server-tools#audit-log) | `guildModeration` |
| `purchaseCreate`, `purchaseUpdate`, `purchaseDelete` | `Purchase` | Someone [bought something](./shop), or it changed or ended | |
| `subscriptionCreate`, `subscriptionUpdate`, `subscriptionDelete` | `Subscription` | A [subscription](./shop#events) started, or it changed or ended | |
| `autoModAction` | `{ type, trigger, ruleId, userId, content, … }` | An [AutoMod](./automod) rule did something | `autoModerationExecution` |

All of these need the `guilds` intent as well. The old version is `undefined` if it was not
[remembered](./servers#what-aypa-remembers).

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
  if (packet.t === "PRESENCE_UPDATE") {
    console.log(`${packet.d.user.id} is ${packet.d.status}`);
  }
});
```
