# Moving from Eris

Both libraries use the same bot, token and Discord API, so you can move one feature at a time. This page compares Aypa with
Eris 0.18.

## The main differences

- **Commands handle themselves.** Eris gives you `interactionCreate` and you find the right command. In Aypa, a command has a
  `run` function, and so do buttons and forms.
- **Events have names for what happens.** `guildMemberAdd` is `memberAdd`, and events that have more to say give you one object.
- **`Id` instead of `ID`.** `message.channelID` is `message.channelId`.
- **`fetch…` asks Discord.** What starts with `getREST` or `get` in Eris starts with `fetch` in Aypa. Everything else, such as
  `client.guilds.get(id)`, answers from memory right away, as in Eris.
- **Members and messages are not kept in memory** unless you [turn that on](./remembering). Eris keeps both.

## A bot

```js [Eris]
// Eris
const client = new Eris.Client(`Bot ${process.env.BOT_TOKEN}`, { intents: ["guilds", "guildMessages", "messageContent"] });

client.on("ready", () => console.log("Online"));
client.on("messageCreate", (message) => {
  if (message.content === "!ping") client.createMessage(message.channel.id, "Pong!");
});
client.connect();
```

```ts
// Aypa. The token has no "Bot " in front of it.
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds", "guildMessages", "messageContent"] });

client.on("messageCreate", async (message) => {
  if (message.content === "!ping") await message.reply("Pong!");
});

await client.connect();
console.log("Online");
```

Always add `client.on("error", console.error)`, as in Eris. Errors in your commands arrive there too.

## A slash command

```js [Eris]
// Eris
client.on("ready", () => {
  client.bulkEditCommands([
    { name: "greet", description: "Say hello", type: 1, options: [{ name: "user", description: "Who", type: 6, required: true }] },
  ]);
});
client.on("interactionCreate", (interaction) => {
  if (interaction instanceof Eris.CommandInteraction && interaction.data.name === "greet") {
    const id = interaction.data.options.find((option) => option.name === "user").value;
    interaction.createMessage({ content: `Hello <@${id}>!`, flags: 64 });
  }
});
```

```ts
// Aypa
client.command({
  name: "greet",
  description: "Say hello",
  options: { user: { type: "user", description: "Who", required: true } },
  run: (interaction, { user }) => interaction.reply({ content: `Hello ${user}!`, ephemeral: true }),
});

await client.connect();
await client.syncCommands();
```

`syncCommands()` only sends commands that changed. For commands of one server, give it the ID.

## What is it called now?

### Start

| Eris | Aypa |
| --- | --- |
| `new Eris.Client("Bot TOKEN", …)` | `new Client("TOKEN", …)` |
| `client.on("ready", …)` | The code after `await client.connect()` |
| `client.editStatus("online", { name, type })` | [`client.setStatus()`](./status) |
| `client.disconnect()` | `client.close()` |
| `maxShards: "auto"` | [Automatic](./sharding), and `startProcesses()` for several processes |
| `messageLimit: 100` | `cache: { messages: 100 }` |
| `disableEvents` | Leave out the [intent](./events) |
| `guild.shard.sendWS(op, data)` | [`guild.shard.send({ op, d })`](./sharding#sending-something-over-a-connection) |
| `rawWS` event | `raw` event |

### Commands and clicks

| Eris | Aypa |
| --- | --- |
| `aliases` of a command | [`aliases`](./typed-commands#other-names) |
| `new Eris.CommandClient()` and `registerCommand()` | [`typed: true`](./typed-commands) and `prefix`. The same command also works as a slash command |
| `client.createCommand()`, `client.bulkEditCommands()` | `client.command({ … })` and `client.syncCommands()` |
| `interaction.createMessage()` | `interaction.reply()` |
| `flags: 64` | `ephemeral: true` |
| `interaction.defer()` | `interaction.defer()` |
| `interaction.editOriginalMessage()` | `interaction.editReply()` |
| `interaction.createFollowup()` | `interaction.followUp()` |
| `interaction.data.custom_id` in `interactionCreate` | [`client.component("id", …)`](./components) |
| `interaction.editParent()` | `interaction.update()` |
| `interaction.deferUpdate()` | `interaction.deferUpdate()` |
| `interaction.createModal()` | [`interaction.showForm()`, or `askForm()`](./forms) |

### Messages

| Eris | Aypa |
| --- | --- |
| `client.createMessage(id, …)` | `client.sendMessage(id, …)` |
| `message.channel.createMessage()` | `message.channel?.send()` |
| The second value, `{ file, name }` | `files: [{ name, data }]`, or [`{ path }`](./messages#sending) |
| `message.cleanContent` | `message.cleanText` |
| `messageReference: { messageID }` | `message.reply()`, or `replyTo` |
| `message.jumpLink` | `message.url` |
| `message.referencedMessage` | `message.repliedTo` |
| `message.addReaction("👍")` | `message.react("👍")` |
| `client.getMessage(channelID, id)` | `client.fetchMessage(channelId, id)` |
| `client.getDMChannel()` and `createMessage()` | `client.sendDirectMessage(userId, …)` |
| `channel.purge({ limit })` | [`channel.purge({ limit })`](./messages#cleaning-up). `limit` counts what is deleted |
| `message.mentions`, `message.roleMentions` | `message.mentions.users`, `message.mentions.roleIds` |

### Servers

| Eris | Aypa |
| --- | --- |
| `client.getRESTGuildMember(guildID, id)` | `guild.fetchMember(id)` |
| `guild.fetchMembers()` | `guild.loadMembers()` |
| `member.kick(reason)` | `member.kick(reason)` |
| `guild.banMember(id, { reason })` | `guild.ban(id, { reason })` |
| `member.addRole(id)` | `member.addRole(id)` |
| `member.permissions.has("banMembers")` | `member.can("BanMembers")` |
| `channel.editPermission(id, allow, deny, type)` | [`channel.setPermissions(id, { allow, deny })`](./servers#permissions-in-a-channel) |
| `guild.editMember(id, { … })` | `member.edit({ … })` |
| `member.premiumSince` | `member.boostingSince` |
| `guild.getBan(id)` | `guild.fetchBan(id)` |
| `channel.permissionsOf(member).has("sendMessages")` | `member.can("SendMessages", channel)` |
| `client.joinVoiceChannel(id)` and `connection.play()` | [`aypa/voice`](./audio), with `player.play()` |

## Events

| Eris | Aypa |
| --- | --- |
| `guildCreate`, `guildDelete` | `guildAdd`, `guildRemove` |
| `guildUnavailable`, `guildAvailable` | `guildUnavailable`, `guildAvailable` |
| `guildMemberAdd (guild, member)` | `memberAdd (member)`, with `member.guildId` |
| `guildMemberRemove (guild, member)` | `memberRemove ({ guildId, user, member })` |
| `messageReactionAdd (message, emoji, reactor)` | `reactionAdd ({ emoji, messageId, channelId, userId, member })` |
| `messageDelete (message)` | `messageDelete ({ id, channelId, message })` |
| `voiceChannelJoin`, `voiceChannelLeave`, `voiceChannelSwitch` | `voiceChange ({ before, after })` |
| `guildRoleCreate`, `guildBanAdd` | `roleCreate`, `banAdd` |

See [all events](./events). For the old text of messages, let Aypa [remember them](./remembering#deleted-and-edited-messages).

## What you get on top

[Layouts](./layouts), [pages and confirmations](./extras), [waiting for a click or answer](./waiting),
[saving](./saving), [tasks](./tasks), [several languages](./languages), and [tests without Discord](./testing).

## What Eris does better

Requests take less of your computer's time in Eris, because it uses an older and simpler part of Node.js. With the real Discord, the way
there takes much longer than that. The [benchmark](./benchmark) has the numbers.
