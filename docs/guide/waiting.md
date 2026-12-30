# Waiting for answers

Ask something, wait, and carry on in the same function:

```ts
client.command({
  name: "ban",
  description: "Ban someone",
  guildOnly: true,
  defaultMemberPermissions: ["BanMembers"],
  options: {
    member: { type: "member", description: "Who", required: true },
  },
  async run(interaction, { member }) {
    if (!member || !interaction.member?.outranks(member)) {
      return interaction.reply({ content: "You can't ban them.", ephemeral: true });
    }

    if (await interaction.confirm(`Ban ${member.displayName}?`, { danger: true })) {
      await member.ban({ reason: `By ${interaction.user.tag}` });
      await interaction.editReply("Banned.");
    } else {
      await interaction.editReply("Cancelled.");
    }
  },
});
```

::: warning Waiting ends when the bot restarts
For buttons that should keep working for days, such as "Open a ticket", use
[`client.component()`](./components#handling-presses).
:::

## Yes or no

`interaction.confirm()` shows a question with two buttons, as in the example above. You get `true` for
"Yes", and `false` for "No" or if nobody answers in time. The buttons are gone by then, and the question
stays until you change it with `editReply()`.

| Option | Meaning |
| --- | --- |
| `seconds` | How long to wait. Default: 60. |
| `labels` | Your own texts, such as `{ yes: "Delete", no: "Keep" }` |
| `danger` | Makes the "Yes" button red |
| `anyone` | Lets everyone answer, not only the person who used the command |
| `denied` | What other people see when they press a button |

The question can also be a whole [message](./messages), with `embeds` or `ephemeral: true`.

## Several pages

```ts
client.command({
  name: "help",
  description: "Read the help pages",
  run: (interaction) => interaction.pages(["First page", "Second page", "Third page"]),
});
```

Aypa adds the buttons and shows which page you are on. Each page is a text or a message, for example
with `embeds` or its own `components`. For [layouts](./layouts), use them on every page.

The buttons go away 120 seconds after the last click. Change that with `seconds`. `labels`
(`{ back, next }`), `anyone`, `denied` and `ephemeral` work too. `pages()` resolves when the buttons are
gone, so do not wait for it if you have something else to do.

## Clicks

For anything else, add your own buttons and wait for a click:

```ts
import { button, row } from "aypa";

client.command({
  name: "side",
  description: "Pick a side",
  async run(interaction) {
    await interaction.reply({
      content: "Heads or tails?",
      components: [row(button({ id: "heads", label: "Heads" }), button({ id: "tails", label: "Tails" }))],
    });

    const click = await interaction.waitForClick({ seconds: 30 });
    if (click) await click.update({ content: `You picked ${click.customId}.`, components: [] });
    else await interaction.editReply({ content: "No answer.", components: [] });
  },
});
```

If nobody answers in time, you get `undefined` instead of an error. The default is 60 seconds, and
`seconds` changes it.

`interaction.waitForClick()` waits for a button or menu on the reply. Only the person who used the
command can answer. Set `anyone: true` to accept everyone.

`message.waitForClick()` does the same for any message, and accepts everyone unless you set `userId`.

Answer the click you get, for example with `update()`, or Discord shows the user an error. A click
that you waited for does not go to your `client.component()` handlers. Other clicks still do.

### Many clicks

`collectClicks()` runs a function for every click, also if several people click at the same time:

```ts
import { button, row } from "aypa";

client.command({
  name: "join",
  description: "Who wants to play?",
  async run(interaction) {
    const components = [row(button({ id: "join", label: "Join" }), button({ id: "start", label: "Start" }))];
    await interaction.reply({ content: "Who wants to play?", components });

    const players = new Set<string>();
    await interaction.collectClicks(
      async (click, stop) => {
        if (click.customId === "start") {
          await click.deferUpdate();
          return stop();
        }
        players.add(click.user.id);
        await click.reply({ content: "You are in!", ephemeral: true });
      },
      { anyone: true, seconds: 120 },
    );
    await interaction.editReply({ content: `${players.size} people play.`, components: [] });
  },
});
```

It ends after `seconds`, 60 by default, or when you call `stop()`. With `idle: 20`, it also ends once nobody clicked for 20 seconds.
Then you get a list of all clicks. Without `anyone`, only the person
who used the command counts. `message.collectClicks()` does the same for any message, and accepts everyone unless you set `userId`.

If your function fails, the person gets a short reply and the error goes to [`error`](./errors), as with other buttons. The
collecting goes on.

An interaction can be edited for 15 minutes. After that, `editReply()` fails.

## Messages

```ts
client.command({
  name: "quiz",
  description: "Answer a question",
  async run(interaction) {
    await interaction.reply("What is the capital of France?");
    const answer = await interaction.channel?.waitForMessage({
      seconds: 20,
      filter: (message) => message.content.toLowerCase() === "paris",
    });
    await interaction.followUp(answer ? `${answer.author} got it!` : "Time is up. It was Paris.");
  },
});
```

`filter` decides what counts, and everything else is ignored. Set `userId` to listen to one person.
Messages from bots never count.

This needs the `guildMessages` intent, and `messageContent` to read what people write. The channel
has to be [remembered](./servers#what-aypa-remembers), which is not the case in direct messages.

### Many messages

`collectMessages()` runs a function for every message:

```ts
client.command({
  name: "story",
  description: "Write a story together",
  async run(interaction) {
    await interaction.reply('Add a sentence each. Write "The end" to stop.');
    const messages = await interaction.channel?.collectMessages(
      (message, stop) => {
        if (message.content === "The end") stop();
      },
      { seconds: 600, idle: 60 },
    );
    await interaction.followUp(`Your story has ${messages?.length ?? 0} sentences.`);
  },
});
```

This story ends after 10 minutes, after a minute in which nobody wrote, or with `stop()`. `userId` and `filter` work as above.

## Reactions

```ts
const message = await client.sendMessage("CHANNEL_ID", "Ready?");
await message.react("👍");

const reaction = await message.waitForReaction({ emoji: "👍", seconds: 120 });
if (reaction) await message.reply(`<@${reaction.userId}> is ready!`);
```

Leave out `emoji` to accept all of them, and set `userId` to wait for one person. Reactions from bots never count. This needs the
`guildMessageReactions` intent, or `directMessageReactions` in direct messages.

`collectReactions()` runs a function for every reaction, and ends like `collectMessages()`:

```ts
const message = await client.sendMessage("CHANNEL_ID", "Who comes to the party? 🎉");

const reactions = await message.collectReactions((reaction) => console.log(reaction.userId), { emoji: "🎉", seconds: 300 });
console.log(`${reactions.length} people`);
```

## Forms

`interaction.askForm()` opens a form and waits for it. See [forms](./forms#asking-and-carrying-on).

## Any event

```ts
const message = await client.sendMessage("CHANNEL_ID", "React to join!");

const reaction = await client.waitFor("reactionAdd", {
  seconds: 120,
  filter: (reaction) => reaction.messageId === message.id && reaction.emoji === "👍",
});
```

This works with every [event](./events) except `ready` and `error`. You get what a listener receives
as its first argument. If the bot does not have the intent for a message, member, ban or reaction
event, `waitFor()` throws an error that names it.

## When the bot closes

`client.close()` ends everything that is still waiting with `undefined`.
