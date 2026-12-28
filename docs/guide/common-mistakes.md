# Common mistakes

Let Aypa look for the mistake first. In the folder of your bot:

::: code-group

```sh [Yarn]
yarn aypa doctor
```

```sh [npm]
npx aypa doctor
```

:::

It checks your version of Node.js, the token, the intents, the bot's permissions in each server, and whether Discord has your newest
commands. For each problem, it says what to do:

```
✔ Node.js 24.4.0 is new enough
✔ The token belongs to My Bot
✖ The bot asks for the "messageContent" intent, which is turned off
  → Turn on the Message Content Intent on the Bot page of https://discord.com/developers/applications
✖ In "My server", the bot may not: Ban Members
  → Change its role there, or invite it again: https://discord.com/oauth2/authorize?…
✔ The commands on Discord are up to date

2 problems to fix
```

It runs your files up to `client.connect()`, but the bot does not go online, and Aypa changes nothing on Discord. If the bot does not start in
`src/bot.js` or `src/bot.ts`, name its file: `yarn aypa doctor index.js`. It ends with an error if there is a problem, so you can also use it
before you put a new version online.

Otherwise, search this page for the message you see.

## Starting the bot

### A bot token is required. Is your environment variable set? {#no-token}

`process.env.BOT_TOKEN` is empty. Node.js does not read `.env` by itself:

```sh
node --env-file=.env src/bot.js
```

Also check that the file is named `.env`, that it is in the folder where you start the bot, and that the name in it is `BOT_TOKEN`.

### Discord rejected the bot token {#bad-token}

The token is wrong or was reset. Copy a new one from the **Bot** page of the
[developer portal](https://discord.com/developers/applications). The public key and the client secret are something else.

### Privileged intents are not enabled for this bot {#privileged-intents}

Your bot asks for `guildMembers`, `guildPresences` or `messageContent`. Turn them on in the developer portal, on the
**Bot** page under **Privileged Gateway Intents**, or remove them from your code.

### Discord only sends … with the … intent {#missing-intent}

You listen for an event that would never come. Add the intent that the message names to `intents`. See
[Events and intents](./events).

## Commands

### My command does not show up {#no-command}

1. Call `await client.syncCommands()` after `connect()`.
2. Restart Discord, or press Ctrl+R. It remembers the old list.
3. Invite the bot with the `applications.commands` scope.
4. Check `defaultMemberPermissions`. People without these permissions do not see the command.

### Every command shows up twice {#twice}

You published them both everywhere and for one server. Remove those of the server:

```ts
await client.rest.put(`/applications/${client.user!.id}/guilds/SERVER_ID/commands`, { body: [] });
```

### The application did not respond {#no-response}

Discord waits 3 seconds. Say that it takes longer, and answer later:

```ts
client.command({
  name: "report",
  description: "Make a report",
  async run(interaction) {
    await interaction.defer();
    await interaction.editReply(await buildReport());
  },
});
```

If the bot has an error at the same time, see [below](#something-went-wrong).

### Unknown interaction (10062) {#unknown-interaction}

The same as above, seen from the bot: the answer came after 3 seconds. It also happens when two copies of your bot run and
the other one was faster.

### This interaction was already answered {#already-answered}

`reply()` works once. Use `followUp()` for another message and `editReply()` to change the first. After `defer()`, use
`editReply()`. See [Replying](./replying).

### Something went wrong {#something-went-wrong}

People see this when your handler has an error. The error itself goes to the `error` event, so print it:

```ts
client.on("error", console.error);
```

## Messages

### The text of messages is empty {#empty-text}

Turn on the `messageContent` intent, in your code and in the developer portal. Slash commands need no intent, so they are often
the better choice.

### Cannot send an empty message (50006) {#empty-message}

`content` is empty, and there is no embed or file. Often, a variable has no value.

### Invalid Form Body (50035) {#invalid-form-body}

Something is too long or has the wrong form, and the message names it. Common limits are 2,000 characters for a
message, 25 choices for an option and 5 buttons in a row.

### Cannot send messages to this user (50007) {#closed-messages}

The person does not accept direct messages from your bot. You cannot change that, so expect it:

```ts
import { DiscordAPIError } from "aypa";

try {
  await client.sendDirectMessage("USER_ID", "Your ticket was answered.");
} catch (error) {
  if (!(error instanceof DiscordAPIError && error.code === 50007)) throw error;
}
```

## Permissions

### Missing Permissions (50013) {#missing-permissions}

The bot lacks a permission, or its role is too low. A bot can only change members and roles **below** its own highest role, even as
an administrator. Move its role up in the server settings.

With [`botPermissions`](./command-rules), people see what is missing instead of an error.

### Missing Access (50001) {#missing-access}

The bot cannot see the channel, or is not in the server.

## Code

### A list of members is much too short {#few-members}

Discord does not send all members at the start. Use `await guild.loadMembers()`. See
[Listing members](./moderation#listing-members).

### An ID ends in different digits {#wrong-digits}

IDs are too large for numbers. Write them in quotes: `"123456789012345678"`.

### The bot stops without a reason {#stops}

An error that nobody handles ends every Node.js program. Put `await` before everything that returns a promise, and
listen for the `error` event. See [Hosting](./hosting) for how to start it again.

### Cannot use import statement outside a module {#import-statement}

Add `"type": "module"` to your `package.json`, or name the file `.mjs`.
