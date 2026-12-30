# Moving from Discord.js

Both libraries use the same bot, token and Discord API, so you can move one feature at a time. What
changes is how you write it. This page compares Aypa with Discord.js 14.

## The main differences

- **Commands handle themselves.** There is no `interactionCreate` listener that finds the right command.
  You register a command with its `run` function, and buttons and forms with theirs.
- **Plain objects instead of builders.** Your editor suggests the options as you type.
- **Names instead of numbers.** `"guilds"` instead of `GatewayIntentBits.Guilds`, and `"text"` instead of
  `ChannelType.GuildText`.
- **Methods where you need them.** `guild.fetchMember(id)` instead of `guild.members.fetch(id)`.
- **IDs in options.** Where an option takes a channel or role, its name ends with `Id` or `Ids`.

## A command

This is everything a command needs, including the button it sends:

```ts
import { button, Client, row } from "aypa";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds"] });
client.on("error", console.error);

client.command({
  name: "greet",
  description: "Say hello to someone",
  options: {
    user: { type: "user", description: "Who", required: true },
  },
  async run(interaction, { user }) {
    await interaction.reply({
      content: `Hello ${user}!`,
      components: [row(button({ id: "greet:back", label: "Say hello back" }))],
    });
  },
});

client.component("greet:back", (interaction) => interaction.reply(`${interaction.user} says hello too!`));

await client.connect();
await client.syncCommands();
```

A separate script that deploys your commands is not needed. `syncCommands()` compares them with
Discord's and only sends changes.

## What is it called now?

### Start

| Discord.js | Aypa |
| --- | --- |
| `client.login(token)` | `new Client(token, …)`, then `await client.connect()` |
| `client.once("clientReady", …)` | The code after `await client.connect()` |
| `REST` and `Routes.applicationCommands()` | `client.syncCommands()` |
| `client.application.commands.set([])` | `client.clearCommands()` |
| `ShardingManager` | [Built in](./sharding), and `startProcesses()` for several processes |
| `guild.shard.send(payload)` | [The same](./sharding#sending-something-over-a-connection) |
| `shard.broadcastEval()` | [`client.processes.ask()`](./sharding#asking-the-other-processes) |
| `client.ws.ping` | `client.latency` |
| `client.user.setPresence()` | `client.setStatus()` |
| `client.destroy()` | `client.close()` |

### Interactions

| Discord.js | Aypa |
| --- | --- |
| `new SlashCommandBuilder()` | `client.command({ … })` |
| `interaction.options.getString("text")` | The second value of `run`: `run(interaction, { text })` |
| `.setDefaultMemberPermissions()` | `defaultMemberPermissions: ["KickMembers"]` |
| `flags: MessageFlags.Ephemeral` | `ephemeral: true` |
| `interaction.deferReply()` | `interaction.defer()` |
| `ActionRowBuilder`, `ButtonBuilder` | [`row()`, `button()`](./components) |
| `StringSelectMenuBuilder` | [`select()`](./components) |
| `ModalBuilder`, `showModal()` | [`showForm()`, or `askForm()`](./forms) to wait for the answers |
| `message.awaitMessageComponent()` | [`waitForClick()`](./waiting) |
| `message.createMessageComponentCollector()` | [`collectClicks()`](./waiting#many-clicks), or [`client.component()`](./components), also for messages from before a restart |
| `interaction.isChatInputCommand()` and others | Not needed. Every command, button and form has its own function |
| Commands in `messageCreate` | [`typed: true`](./typed-commands) |

### Messages

| Discord.js | Aypa |
| --- | --- |
| `new EmbedBuilder()` | A plain object in `embeds`, with [Discord's field names](https://docs.discord.com/developers/resources/message#embed-object) |
| `new AttachmentBuilder()` | [`files: [{ path }]`](./messages#sending), or `{ name, data }` |
| `bold()`, `codeBlock()`, `hyperlink()`, `escapeMarkdown()` | [`bold()`, `codeBlock()`, `link()`, `escapeText()`](./messages#bold-text-code-and-links) |
| `message.cleanContent` | `message.cleanText` |
| `message.interactionMetadata.user` | `message.usedBy` |
| `channel.createMessageCollector()` | [`channel.collectMessages()`](./waiting#many-messages) |
| `message.createReactionCollector()` | [`message.collectReactions()`](./waiting#reactions) |
| `ContainerBuilder` and other layout builders | [`container()`, `text()`, …](./layouts) |
| `channel.messages.fetch(id)` | `channel.fetchMessage(id)` |
| `channel.bulkDelete(messages)` | `channel.deleteMessages(ids)` |
| `message.fetchReference()` | `message.repliedTo` |
| `message.awaitReactions()` | [`message.waitForReaction()`](./waiting#reactions) |
| `message.reactions.cache` | `message.reactions` |
| `message.mentions.users.first()` | `message.mentions.users[0]` |
| `channel.awaitMessages()` | `channel.waitForMessage()` |
| `flags: MessageFlags.SuppressNotifications` | `silent: true` |
| `flags: MessageFlags.SuppressEmbeds` | `hidePreviews: true` |
| `flags: MessageFlags.IsVoiceMessage` with a length and a picture | [`voice: { data }`](./messages#voice-messages) |

### Servers

| Discord.js | Aypa |
| --- | --- |
| `client.guilds.cache.get(id)` | `client.guilds.get(id)` |
| `guild.members.fetch(id)` | `guild.fetchMember(id)` |
| `guild.bans.create(id)` | `guild.ban(id)` |
| `guild.channels.create({ … })` | `guild.createChannel({ … })` |
| `member.roles.add(id)` | `member.addRole(id)` |
| `member.permissions.has(…)` | `member.can("KickMembers")` |
| `member.permissionsIn(channel).has(…)` | `member.can("SendMessages", channel)` |
| `channel.setRateLimitPerUser(10)` | `channel.edit({ slowmode: 10 })` |
| `channel.permissionOverwrites.edit(id, { SendMessages: false })` | [`channel.setPermissions(id, { deny: ["SendMessages"] })`](./servers#permissions-in-a-channel) |
| `channel.permissionOverwrites.delete(id)` | `channel.clearPermissions(id)` |
| `guild.members.me` | `guild.me` |
| `guild.bans.fetch(id)` | `guild.fetchBan(id)` |
| `client.generateInvite()` | [`client.fetchInviteLink()`](./server-setup#a-link-to-add-it) |
| `guild.requestChannelInfo()` | [`guild.fetchVoiceInfo()`](./voice#channel-status) |
| `channel.lockPermissions()` | `channel.syncPermissions()` |
| `channel.clone()` | [`channel.clone()`](./servers#copies-of-a-channel) |
| `guild.setSystemChannelFlags()` | `guild.edit({ systemMessages: { boosts: false } })` |
| `user.flags` | `user.badges` |
| `thread.fetchStarterMessage()` | [`thread.fetchFirstMessage()`](./forums#the-first-message) |
| `member.roles.highest` | `member.roles[0]` |
| `guild.premiumTier` | `guild.boostLevel` |
| `member.premiumSince` | `member.boostingSince` |
| `client.fetchWebhook(id)` | `client.fetchWebhook(id)` |
| `channel.permissionOverwrites.set()` | `channel.edit({ permissionOverwrites })` |
| `guild.scheduledEvents.create()` | [`guild.createScheduledEvent()`](./server-tools#scheduled-events) |
| `client.application.edit()` | [`client.editApp()`](./server-setup#who-can-add-your-bot) |

### Around the bot

| Discord.js | Aypa |
| --- | --- |
| `makeCache` and sweepers | [`cache`](./remembering), also with a file or Redis |
| `@discordjs/voice` and an Opus package | [`aypa/voice`](./audio) |
| A package for scheduled jobs | [`client.task()`](./tasks) |
| A database for settings and points | [`aypa/storage`](./saving) |
| Your own imitation of Discord in tests | [`aypa/testing`](./testing) |

## Events

Events that Discord calls "guild member" are called "member" here, so `guildMemberAdd` becomes
`memberAdd`. See [all events](./events). Deleted and edited messages arrive without the old text,
unless you let Aypa [remember messages](./remembering#deleted-and-edited-messages).

## Good to know

- **Members and messages are not kept in memory**, unless you [turn that on](./remembering). Fetch them when you
  need them.
- **`@everyone` is not pinged** unless you [allow it](./messages).
- **Listen to `error`.** Errors in your command and button handlers arrive there too, and the person gets
  a short private reply. See [errors](./errors).
- **Embeds use Discord's own names,** such as `icon_url` instead of `iconURL`.

## What Aypa does not do

Aypa does not send or watch video in voice channels, and has no login for websites. You can still [call any endpoint](./rest) and read
every event with `raw`.
