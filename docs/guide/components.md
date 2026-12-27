# Buttons and menus

## Buttons

```ts
import { button, row } from "aypa";

await client.sendMessage("CHANNEL_ID", {
  content: "Do you like pizza?",
  components: [
    row(
      button({ id: "pizza:yes", label: "Yes", style: "success" }),
      button({ id: "pizza:no", label: "No", style: "danger" }),
      button({ url: "https://example.com/pizza", label: "Learn more" }),
    ),
  ],
});
```

A row holds up to five buttons. Styles are `primary`, `secondary`, `success` and `danger`.

## Handling presses

```ts
client.component("pizza:*", async (interaction, answer) => {
  await interaction.update({
    content: `You said ${answer}`,
    components: [],
  });
});
```

Handlers are matched by ID, so buttons on old messages keep working after a restart. An ID that ends
with `*` matches everything that starts with it, and passes the rest to your handler. An exact ID
always wins over a `*`.

| Method | Effect |
| --- | --- |
| `update()` | Edits the message the button is on |
| `deferUpdate()` | Shows nothing, and lets you `editReply()` later |
| `reply()` | Sends a new message |
| `showModal()` | Opens a [form](./forms) |

To ask something and carry on in the same function, [wait for the click](./waiting) instead.

::: warning Do not trust IDs with sensitive data
Check that the user is allowed to do what the button does, for example by comparing
`interaction.user.id`. Everyone who can see a message can press its buttons.
:::

## Select menus

```ts
import { row, select } from "aypa";

const menu = select({
  id: "toppings",
  placeholder: "Pick your toppings",
  options: [
    "Cheese",
    "Mushrooms",
    { label: "Hot peppers", value: "peppers", emoji: "🌶️" },
  ],
  max: 3,
});

await client.sendMessage("CHANNEL_ID", {
  content: "Toppings?",
  components: [row(menu)],
});

client.component("toppings", (interaction) =>
  interaction.reply(`You picked ${interaction.values.join(", ")}`),
);
```

To let people pick from the server instead, leave out `options` and set `type` to `"user"`, `"role"`,
`"mentionable"` or `"channel"`. `values` then holds IDs.

## Lists of actions

`overflow()` is a small button that opens a list of up to 8 actions. It only works in a message with a
[layout](./layouts).

```ts
import { overflow, section } from "aypa";

await client.sendMessage("CHANNEL_ID", {
  layout: [
    section(
      "**Ticket 42**: I cannot log in",
      overflow(
        { id: "ticket:claim:42", label: "Claim", emoji: "✋" },
        { url: "https://example.com/tickets/42", label: "Open in browser" },
        { label: "Careful", items: [{ id: "ticket:delete:42", label: "Delete", style: "danger" }] },
      ),
    ),
  ],
});

client.component("ticket:claim:*", (interaction, ticket) =>
  interaction.reply(`${interaction.user} claimed ticket ${ticket}`),
);
```

Every action has its own ID, and is handled like a button. Use `{ label, items }` to put actions in a
group.
