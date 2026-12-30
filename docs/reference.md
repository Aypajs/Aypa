# Reference

This page is a short overview. Your editor shows a description for everything as you type, and every class, function and
option has its own page:

- [`aypa`](./api/aypa/README)
- [`aypa/voice`](./api/aypa/voice/README)
- [`aypa/processes`](./api/aypa/processes/README)
- `aypa/reload`, which has nothing to import and is for [reloading](./guide/reloading#while-the-bot-runs)
- [`aypa/storage`](./api/aypa/storage/README)
- [`aypa/testing`](./api/aypa/testing/README)

## Client

`new Client(token, options)`

| Option | Meaning |
| --- | --- |
| `intents` | Which events to receive. Required, unless there is a `publicKey`. |
| `publicKey` | For [web mode](./guide/web) |
| `allowedMentions` | Default mention rules for every message |
| `cache` | What to [remember](./guide/remembering): `true` for servers, channels and roles, `{ members, messages, presences, leaveOut }` to choose, `false` for nothing. Default: `true`. |
| `shards` | How many [connections](./guide/sharding) to use. Default: `"auto"`. |
| `compress` | Whether to receive events [compressed](./guide/sharding#less-traffic). Default: `false`. |
| `errorReply` | What people see when a [handler fails](./guide/errors#errors-in-your-handlers) |
| `texts` | The bot's [languages](./guide/languages#what-aypa-itself-says), for the texts that Aypa itself shows |
| `prefix` | What [typed commands](./guide/typed-commands) start with |
| `checks` | [Checks](./guide/command-rules#for-every-command) for every command |
| `rest` | `baseURL`, `timeout` (15 s), `retries` (3) and `maxWait` (60 s), in milliseconds |

| Member | Purpose |
| --- | --- |
| `connect()` | Connects, and resolves when the bot is ready |
| `listen(port)`, `handleRequest(request, { waitUntil })` | [Web mode](./guide/web), instead of `connect()` |
| `close()` | Disconnects, and stops the web server |
| `user` | The bot's own user, once connected |
| `latency`, `connections` | [How the connections are doing](./guide/sharding#how-the-connections-are-doing) |
| `processes` | The [processes](./guide/sharding#several-processes) of the bot: `id`, `count`, `first`, `answer()`, `ask()`, `askGuild()`, `restart()` |
| `guilds`, `channels` | The bot's [servers and channels](./guide/servers), by ID |
| `command(command)` | Registers a [command](./guide/commands) |
| `commandGroup({ name, description })` | Describes [subcommands](./guide/commands#subcommands) that start with the same word |
| `load(...folders)` | Loads [commands and events from folders](./guide/folders) |
| `reload()` | Loads [changed files](./guide/reloading) again |
| `commands` | The registered commands, with their [category](./guide/command-rules#categories) |
| `task(task)`, `tasks`, `runTask(name)` | What the bot does at [certain times](./guide/tasks) |
| `use(plugin)` | Adds a [plugin](./guide/plugins) |
| `hasIntent(name)`, `isOwner(userId)` | |
| `component(id, handler)` | Handles [buttons and menus](./guide/components) |
| `form(id, handler)` | Handles [forms](./guide/forms) |
| `setStatus({ status, type, text, url })` | Sets the [bot's status](./guide/status) |
| `waitFor(event, { seconds, filter })` | [Waits](./guide/waiting#any-event) for an event |
| `syncCommands({ guildId })` | Publishes the registered commands, if something changed |
| `clearCommands({ guildId })` | [Removes](./guide/commands#remove-your-commands) the commands from Discord |
| `fetchCommandPermissions(guildId)` | [Who may use](./guide/commands#who-can-use-a-command) the commands in a server |
| `mentionCommand(name, { guildId })` | A [clickable command](./guide/commands#mention-a-command) for messages |
| `editProfile({ username, avatar, banner, bio })` | Changes [how the bot looks](./guide/server-setup#your-bot-s-name-and-picture) |
| `sendMessage(channelId, message)` | Sends a [message](./guide/messages) |
| `editMessage(channelId, messageId, message)` | Edits one of the bot's messages |
| `deleteMessage(channelId, messageId, reason)` | Deletes a message |
| `addReaction(channelId, messageId, emoji)` | Adds a reaction |
| `fetchMessage(channelId, messageId)` | Gets one message |
| `fetchMessages(channelId, { limit, before, after, around })` | Gets up to 100 messages |
| `deleteMessages(channelId, messageIds, reason)` | Deletes many messages at once |
| `sendDirectMessage(userId, message)` | Sends a direct message |
| `fetchInvite(codeOrLink)` | Looks up an [invite](./guide/server-tools#invites) |
| `fetchTemplate(codeOrLink)` | Looks up a [template](./guide/server-setup#templates) |
| `fetchProducts()`, `fetchPurchases(options)`, `createTestPurchase(options)`, `fetchSubscriptions(productId, userId)` | What your bot [sells](./guide/shop) |
| `fetchLinkedRoleFields()`, `setLinkedRoleFields(fields)`, `setLinkedRole(accessToken, values)` | [Linked roles](./guide/linked-roles) |
| `fetchEmojis()`, `createEmoji({ name, image })` | The [bot's own emojis](./guide/server-tools#emojis-of-your-bot) |
| `fetchDefaultSounds()` | The [sounds](./guide/expressions#playing-a-sound) every server can use |
| `fetchStickerPacks()` | The [stickers](./guide/expressions#stickers-from-discord) every bot can send |
| `fetchUser(id)`, `fetchChannel(id)`, `fetchGuild(id)` | Asks Discord for a user, channel or server |
| `fetchGuildPreview(id)`, `fetchWidget(id)` | What [everyone can see](./guide/servers#previews-and-widgets) about a server |
| `fetchVoiceRegions()` | Where [voice channels](./guide/voice#region-and-effects) can run |
| `rest` | Calls [any endpoint](./guide/rest) |

## Message

`id`, `channelId`, `channel`, `guildId`, `guild`, `content`, `author`, `member`, `embeds`,
`cleanText`, `usedBy`, `attachments`, `mediaWarnings`, `poll`, `forwarded`, `createdAt`, `editedAt`, `raw`, `reply()`, `edit()`, `delete()`,
`forward()`, `react()`, `removeReaction()`, `clearReactions()`, `fetchReactions()`, `pin()`, `unpin()`, `startThread()`,
`waitForClick()`, `collectClicks()`, `waitForReaction()`, `collectReactions()`, `fetchVoters()`, `endPoll()`, `publish()`

## Guild

`id`, `name`, `description`, `locale`, `ownerId`, `iconURL`, `bannerURL`, `createdAt`, `memberCount`, `verificationLevel`,
`invitesPausedUntil`, `directMessagesPausedUntil`, `roles`, `channels`,
`members`, `presences`, `loadMembers()`, `fetchVoiceRegions()`, `fetchWidgetSettings()`, `editWidget()`,
`emojis`, `stickers`, `voiceStates`, `raw`, `edit()`, `leave()`, `fetchMember()`, `fetchMembers()`,
`searchMembers()`, `fetchVoiceState()`, `fetchChannels()`, `fetchBans()`, `ban()`, `banMany()`, `unban()`,
`createChannel()`, `createRole()`, `createEmoji()`, `fetchEmojis()`, `createSticker()`,
`fetchStickers()`, `createSound()`, `fetchSounds()`, `createScheduledEvent()`,
`fetchScheduledEvents()`, `fetchInvites()`, `fetchVanityInvite()`, `fetchIntegrations()`, `removeIntegration()`, `fetchAuditLog()`, `fetchWebhooks()`,
`createAutoModRule()`, `fetchAutoModRules()`, `fetchActiveThreads()`, `pause()`, `countInactiveMembers()`,
`removeInactiveMembers()`, `fetchRoleMemberCounts()`, `editBotProfile()`, `fetchWelcomeScreen()`,
`editWelcomeScreen()`, `fetchOnboarding()`, `editOnboarding()`, `searchMessages()`, `fetchJoinRequests()`, `fetchTemplates()`, `createTemplate()`,
`fetchMemberPermissions()`, `fetchRolePermissions()`, `fetchAutoModRule()`, `fetchSound()`,
`systemChannelId`, `systemMessages`, `rulesChannelId`, `updatesChannelId`, `alertsChannelId`, `afkChannelId`, `afkMinutes`,
`mediaFilter`, `notifications`, `boostBar`, `moderatorsNeed2FA`

## Channel

`id`, `name`, `type`, `topic`, `position`, `nsfw`, `slowmode`, `isThread`, `parentId`, `guildId`, `guild`,
`messages`, `addFollower()`, `voiceStates`, `raw`, `send()`, `fetchMessage()`, `fetchMessages()`, `fetchPins()`,
`deleteMessages()`, `createThread()`, `edit()`, `moveAbove()`, `moveBelow()`, `delete()`, `waitForMessage()`, `collectMessages()`, `createInvite()`,
`fetchInvites()`, `createWebhook()`, `fetchWebhooks()`, `sendTyping()`, `fetchMemberPermissions()`, `fetchRolePermissions()`

[Voice and stage channels](./guide/voice) add `userLimit`, `voiceRegion`, `joinVoice()`, `leaveVoice()`, `playSound()`,
`setVoiceStatus()`, `startStage()` and `fetchStage()`.

[Threads and forums](./guide/forums) add `ownerId`, `archived`, `archivedAt`, `locked`, `pinned`,
`tagIds`, `availableTags`, `fetchArchivedThreads()`, `fetchJoinedThreads()`, `fetchFirstMessage()`, `searchThreads()`, `joinThread()`, `leaveThread()`,
`addThreadMember()`, `removeThreadMember()` and `fetchThreadMembers()`.

## Member

`id`, `user`, `nickname`, `displayName`, `avatarURL`, `roleIds`, `permissions`, `joinedAt`,
`timedOutUntil`, `voice`, `presence`, `guildId`, `guild`, `raw`, `can()`, `outranks()`, `timeout()`, `removeTimeout()`,
`kick()`, `ban()`, `addRole()`, `removeRole()`, `setNickname()`, `send()`

## Presence

`userId`, `guildId`, `status`, `devices`, `activities`, `raw`

An activity has `type`, `name`, `details`, `state`, `url`, `startedAt`, `endsAt`, `largeImage`, `smallImage` and `party`.

## Helpers

| Function | Purpose |
| --- | --- |
| `time(date, style)` | Shows a [time](./guide/messages#times) in everyone's own time zone |
| `bold()`, `italic()`, `underline()`, `strikethrough()`, `spoiler()`, `quote()`, `code()`, `codeBlock()`, `link()` | Change how [text](./guide/messages#bold-text-code-and-links) looks |
| `escapeText(text)` | Makes text from people [safe](./guide/messages#bold-text-code-and-links) to show |
| `imageURL(url, { size, format })` | Changes the size or format of a [picture](./guide/messages#pictures) |

## Role

`id`, `name`, `color`, `colors`, `iconURL`, `emoji`, `position`, `permissions`, `hoist`, `mentionable`, `managed`, `guildId`, `raw`,
`edit()`, `moveAbove()`, `moveBelow()`, `delete()`

Put a member, channel or role in a string to mention it.

## VoiceState

`userId`, `channelId`, `channel`, `guildId`, `guild`, `muted`, `deafened`, `selfMuted`,
`selfDeafened`, `streaming`, `camera`, `inAudience`, `askedToSpeakAt`, `raw`, `moveTo()`,
`disconnect()`, `setMuted()`, `setDeafened()`, `setSpeaker()`

## Stage

`id`, `topic`, `channelId`, `scheduledEventId`, `guildId`, `raw`, `edit()`, `end()`

## Invite

`code`, `url`, `guildId`, `channelId`, `inviter`, `uses`, `maxUses`, `expiresAt`, `raw`, `addUsers()`,
`removeUsers()`, `delete()`

## Emoji

`id`, `name`, `animated`, `url`, `guildId`, `raw`, `edit()`, `delete()`

The bot's own emojis are an `AppEmoji`, which has no `guildId`.

## Sticker

`id`, `name`, `description`, `emoji`, `url`, `guildId`, `raw`, `edit()`, `delete()`

## Sound

`id`, `name`, `volume`, `emoji`, `url`, `guildId`, `raw`, `edit()`, `delete()`

Discord's own sounds have `null` as `guildId`, and cannot be changed.

## AutoModRule

`id`, `name`, `trigger`, `enabled`, `creatorId`, `guildId`, `raw`, `edit()`, `delete()`

## ScheduledEvent

`id`, `name`, `description`, `status`, `startsAt`, `endsAt`, `repeats`, `channelId`, `location`, `creatorId`,
`userCount`, `url`, `guildId`, `raw`, `edit()`, `start()`, `end()`, `delete()`, `fetchUsers()`, `fetchUserCount()`, `nextDates()`,
`changeDate()`, `cancelDate()`, `changedDates`

The last three have `id`, `startsAt`, `endsAt`, `canceled`, `raw` and `undo()`.

## JoinRequest

`id`, `status`, `user`, `userId`, `answers`, `createdAt`, `reviewedAt`, `rejectionReason`, `guildId`, `raw`, `approve()`, `reject()`

## AuditLogEntry

`id`, `action`, `user`, `userId`, `targetId`, `reason`, `changes`, `createdAt`, `guildId`, `raw`

## Webhook

`new Webhook(url, { allowedMentions, rest })`

`id`, `name`, `channelId`, `url`, `raw`, `send()`, `fetchMessage()`, `editMessage()`,
`deleteMessage()`, `edit()`, `delete()`

`send()` returns a `WebhookMessage` with `id`, `channelId`, `content`, `raw`, `edit()` and `delete()`.

## User

`id`, `username`, `displayName`, `tag`, `bot`, `avatarURL`, `bannerURL`, `accentColor`, `badges`, `nameplate`, `createdAt`, `raw`. Put a user in a string
to mention them.

## Template

`code`, `url`, `name`, `description`, `uses`, `guildId`, `creator`, `createdAt`, `syncedAt`, `outdated`, `raw`, `sync()`, `edit()`,
`delete()`

## Product, Purchase and Subscription

See [Selling things](./guide/shop). A `Purchase` has `consume()`, and `delete()` for test purchases.

## Voice

`voice()` from `aypa/voice` is a [plugin](./guide/audio) with `join()`, `get()` and `players`. The guide lists everything a `Player` can do.

## Testing

`testBot(client, { botPermissions, timeout })` from `aypa/testing` returns a [`TestBot`](./api/aypa/testing/interfaces/TestBot). See
[Testing](./guide/testing).

## Interactions

All have `id`, `client`, `user`, `member`, `guildId`, `guild`, `channelId`, `channel`, `locale`, `responded`, `purchases`, `hasProduct()`
and `raw`.

| Class | Adds |
| --- | --- |
| `CommandInteraction` | `commandName`, `options`, `target`, `getMember()`, `showForm()`, `askForm()` |
| `ComponentInteraction` | `customId`, `values`, `message`, `update()`, `deferUpdate()`, `showForm()`, `askForm()` |
| `FormInteraction` | `customId`, `fields`, `values`, `checked`, `colors`, `files` |
| `AutocompleteInteraction` | `commandName`, `focused`, `suggest()` |

The first three also have `reply()`, `defer()`, `editReply()`, `followUp()`, `deleteReply()`,
`waitForClick()`, `pages()` and `confirm()`.

## Files

`command()`, `event()`, `component()` and `form()` are for [commands and events in files](./guide/folders).

## Builders

| Function | Creates |
| --- | --- |
| `row(...components)` | A line of up to five buttons, or one menu |
| `button(options)` | A button |
| `select(options)` | A select menu |
| `overflow(...actions)` | A [list of actions](./guide/components#lists-of-actions) |
| `text()`, `section()`, `thumbnail()`, `gallery()`, `file()`, `separator()`, `container()`, `collapsible()` | The parts of a [layout](./guide/layouts) |

## Several processes

`startProcesses(file, { processes })` from `aypa/processes` starts a bot in [several processes](./guide/sharding#several-processes).
What it returns has `count`, `restart()`, `close()`, and the events `crash` and `error`.

## Raw types

Every `raw` property and the `raw` event are typed. You can import the types too:

```ts
import type { RawEmbed } from "aypa";

const embed: RawEmbed = { title: "Report", color: 0x439cfb };
```

They are named after what they describe: `RawUser`, `RawMember`, `RawRole`, `RawGuild`, `RawChannel`,
`RawMessage`, `RawInteraction` and so on. They cover the fields bots commonly need, so Discord may
send more than is listed. Less common events, such as `INTEGRATION_CREATE`, are typed as
plain objects.
