# Reference

Your editor shows a description for everything below as you type.

## Client

`new Client(token, options)`

| Option | Meaning |
| --- | --- |
| `intents` | Which events to receive. Required. |
| `allowedMentions` | Default mention rules for every message |
| `rest` | `baseURL`, `timeout` (15 s), `retries` (3) and `maxWait` (60 s), in milliseconds |

| Member | Purpose |
| --- | --- |
| `connect()` | Connects, and resolves when the bot is ready |
| `close()` | Disconnects |
| `user` | The bot's own user, once connected |
| `command(command)` | Registers a [command](./guide/commands) |
| `component(id, handler)` | Handles [buttons and menus](./guide/components) |
| `modal(id, handler)` | Handles [forms](./guide/forms) |
| `syncCommands({ guildId })` | Publishes the registered commands |
| `sendMessage(channelId, message)` | Sends a [message](./guide/messages) |
| `editMessage(channelId, messageId, message)` | Edits one of the bot's messages |
| `deleteMessage(channelId, messageId, reason)` | Deletes a message |
| `addReaction(channelId, messageId, emoji)` | Adds a reaction |
| `rest` | Calls [any endpoint](./guide/rest) |

## Message

`id`, `channelId`, `guildId`, `content`, `author`, `embeds`, `attachments`, `createdAt`, `editedAt`,
`raw`, `reply()`, `edit()`, `delete()`, `react()`

## User

`id`, `username`, `displayName`, `tag`, `bot`, `avatarURL`, `raw`. Put a user in a string to mention
them.

## Interactions

All have `id`, `user`, `member`, `guildId`, `channelId`, `locale`, `responded` and `raw`.

| Class | Adds |
| --- | --- |
| `CommandInteraction` | `commandName`, `options`, `target`, `showModal()` |
| `ComponentInteraction` | `customId`, `values`, `message`, `update()`, `deferUpdate()`, `showModal()` |
| `ModalInteraction` | `customId`, `fields` |
| `AutocompleteInteraction` | `commandName`, `focused`, `suggest()` |

The first three also have `reply()`, `defer()`, `editReply()`, `followUp()` and `deleteReply()`.

## Builders

| Function | Creates |
| --- | --- |
| `row(...components)` | A line of up to five buttons, or one menu |
| `button(options)` | A button |
| `select(options)` | A select menu |

## Raw types

Every `raw` property and the `raw` event are typed. You can import the types too:

```ts
import type { RawEmbed } from "aypa";

const embed: RawEmbed = { title: "Report", color: 0x439cfb };
```

They are named after what they describe: `RawUser`, `RawMember`, `RawRole`, `RawGuild`, `RawChannel`,
`RawMessage`, `RawInteraction` and so on. They cover the fields bots commonly need, so Discord may
send more than is listed. Less common events, such as `AUTO_MODERATION_RULE_CREATE`, are typed as
plain objects.
