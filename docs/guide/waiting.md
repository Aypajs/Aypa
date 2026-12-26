# Waiting for answers

Ask something, wait, and carry on in the same function:

```ts
import { button, row } from "aypa";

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

    await interaction.reply({
      content: `Ban ${member.displayName}?`,
      components: [
        row(
          button({ id: "yes", label: "Ban", style: "danger" }),
          button({ id: "no", label: "Cancel" }),
        ),
      ],
    });

    const click = await interaction.waitForClick({ seconds: 30 });
    if (!click) {
      await interaction.editReply({ content: "No answer.", components: [] });
    } else if (click.customId === "no") {
      await click.update({ content: "Cancelled.", components: [] });
    } else {
      await member.ban({ reason: `By ${interaction.user.tag}` });
      await click.update({ content: "Banned.", components: [] });
    }
  },
});
```

If nobody answers in time, you get `undefined` instead of an error. The default is 60 seconds, and
`seconds` changes it.

::: warning Waiting ends when the bot restarts
For buttons that should keep working for days, such as "Open a ticket", use
[`client.component()`](./components#handling-presses).
:::

## Clicks

`interaction.waitForClick()` waits for a button or menu on the reply. Only the person who used the
command can answer. Set `anyone: true` to accept everyone.

`message.waitForClick()` does the same for any message, and accepts everyone unless you set `userId`.

Answer the click you get, for example with `update()`, or Discord shows the user an error. A click
that you waited for does not go to your `client.component()` handlers. Other clicks still do.

### Several pages

```ts
const pages = ["First page", "Second page", "Third page"];

client.command({
  name: "help",
  description: "Read the help pages",
  async run(interaction) {
    let page = 0;
    const view = () => ({
      content: pages[page],
      components: [
        row(
          button({ id: "back", label: "Back", disabled: page === 0 }),
          button({ id: "next", label: "Next", disabled: page === pages.length - 1 }),
        ),
      ],
    });

    await interaction.reply(view());
    let click;
    while ((click = await interaction.waitForClick())) {
      page += click.customId === "next" ? 1 : -1;
      await click.update(view());
    }
    await interaction.editReply({ components: [] });
  },
});
```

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
