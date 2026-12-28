# Languages

Discord tells your bot which language each person uses. With `languages()`, the bot answers in it.

In a bot from `yarn create aypa`, this makes the files for you:

```sh
yarn aypa add language de
```

## Write the texts

Give `languages()` your main language and the texts of all of them. `{name}` stands for a value:

```ts
import { languages } from "aypa";

export const texts = languages("en-US", {
  "en-US": {
    hello: "Hello, {name}!",
    tickets: { one: "You have {count} ticket", other: "You have {count} tickets" },
  },
  de: {
    hello: "Hallo, {name}!",
    tickets: { one: "Du hast {count} Ticket", other: "Du hast {count} Tickets" },
  },
});
```

Then use them by name. The first argument says who the text is for:

```ts
client.command({
  name: "hello",
  description: "Say hello",
  async run(interaction) {
    await interaction.reply(texts(interaction, "hello", { name: interaction.user }));
  },
});
```

| First argument | Language |
| --- | --- |
| An interaction | The one of the person who used the command, button or form |
| A server, such as `message.guild` | The main language of the server, or `en-US` if it is not a Community server |
| `"de"` | This one |
| `null` | The main language of your bot |

Normal messages do not say which language their author uses, so use the server for them. Values are used as they are. To write a
number the way people do in their language, use `count.toLocaleString(interaction.locale)`.

If a text is missing in someone's language, they see it in a similar one, such as American instead of British English, and
otherwise in your main language.

## Numbers

If a text depends on a number, call it `count` and write one text for each form that the language has. English has `one` and
`other`. Some languages also need `zero`, `two`, `few` or `many`. `other` is always needed, and used for everything that is left:

```ts
texts("en-US", "tickets", { count: 1 }); // You have 1 ticket
texts("en-US", "tickets", { count: 5 }); // You have 5 tickets
```

## One file for each language

This is what `yarn aypa add language` makes:

```
src/
  languages/
    index.ts
    en-US.ts
    de.ts
```

In TypeScript, `as const` in the main language lets your editor know which values a text needs. `Translated` finds names in the
other languages that do not exist:

```ts
import { languages, type Translated } from "aypa";

// en-US.ts
const english = {
  hello: "Hello, {name}!",
} as const;

// de.ts
const german = {
  hello: "Hallo, {name}!",
} satisfies Translated<typeof english>;

// index.ts
const texts = languages("en-US", { "en-US": english, de: german });
```

Texts that nobody has translated yet can be left out. All other mistakes, such as a value that the main language does not have,
stop the bot at the start with an error that names the text.

## Commands

`texts.all()` gives a text in all other languages, for the [names and descriptions](./commands#translations) of commands and
options:

```ts
client.command({
  name: "hello",
  description: texts(null, "hello", { name: "you" }),
  descriptionTranslations: texts.all("hello", { name: "you" }),
  run: (interaction) => interaction.reply("👋"),
});
```

## What Aypa itself says

Aypa shows people a few texts of its own, for example during a [cooldown](./command-rules). Give the client your texts, and it
uses those that start with `aypa.`:

```ts
import { Client, languages } from "aypa";

const texts = languages("en-US", {
  "en-US": {},
  de: { "aypa.cooldown": "Das geht wieder {time}." },
});

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds"], texts });
```

You can change the English ones the same way.

| Name | English |
| --- | --- |
| `aypa.ownerOnly` | Only the owner of this bot can use this command. |
| `aypa.denied` | You cannot use this command. |
| `aypa.permissions` | I need more permissions in this channel for that: {permissions}. |
| `aypa.memberPermissions` | You need more permissions in this channel for that: {permissions}. |
| `aypa.guildOnly` | This command only works in servers. |
| `aypa.nsfw` | This command only works in age-restricted channels. |
| `aypa.option` | Something is missing or does not fit for {option}: {description} |
| `aypa.usage` | Use it like this: {usage} |
| `aypa.cooldown` | You can use this again {time}. |
| `aypa.failed` | Something went wrong. Please try again later. |
| `aypa.notForYou` | These buttons are not for you. |
| `aypa.back`, `aypa.next` | Back, Next |
| `aypa.yes`, `aypa.no` | Yes, No |

The five after `aypa.permissions` are only for [typed commands](./typed-commands).

## Test it

[Tests](./testing) can use a command in any language: `bot.command("hello", { locale: "de" })`.
