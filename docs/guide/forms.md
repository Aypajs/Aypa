# Forms

A form, which Discord calls a modal, opens in response to a command or a button.

```ts
client.command({
  name: "feedback",
  description: "Tell us what you think",
  async run(interaction) {
    await interaction.showModal({
      id: "feedback",
      title: "Your feedback",
      fields: {
        subject: { label: "Subject", maxLength: 80 },
        details: { label: "Details", style: "paragraph", required: false },
      },
    });
  },
});

client.modal("feedback", async (interaction) => {
  const { subject, details } = interaction.fields;
  await interaction.reply({
    content: `Thanks for writing about ${subject}!`,
    ephemeral: true,
  });
});
```

A form has one to five fields. They are required unless you set `required: false`.

`showModal()` has to be the first answer, so it does not work after `defer()`. IDs support `*`, just
like [buttons](./components#handling-presses).

## Asking and carrying on

`askForm()` opens a form and waits for the answers, so you do not need a separate handler or an ID:

```ts
client.command({
  name: "rename",
  description: "Change your nickname",
  guildOnly: true,
  async run(interaction) {
    const form = await interaction.askForm({
      title: "Your new nickname",
      fields: { name: { label: "Nickname", maxLength: 32 } },
    });
    if (!form) return;

    await interaction.member?.setNickname(form.fields.name);
    await form.reply({ content: "Done!", ephemeral: true });
  },
});
```

Reply to the returned form, not to the original interaction. You get `undefined` if it is not
submitted within 10 minutes, or the time you set with `seconds`. Discord does not tell bots when
someone closes a form.

A form opened this way stops working when the bot restarts. The rest of
[waiting for answers](./waiting) works the same way.

## Menus and files

```ts
client.command({
  name: "report",
  description: "Report a problem",
  async run(interaction) {
    const form = await interaction.askForm({
      title: "Report a problem",
      fields: {
        details: { label: "What happened?", style: "paragraph" },
        kind: {
          type: "select",
          label: "What kind of problem?",
          options: ["Spam", "Bug", "Something else"],
        },
        people: { type: "user", label: "Who was involved?", max: 5, required: false },
        proof: { type: "file", label: "Screenshots", max: 3, required: false },
      },
    });
    if (!form) return;

    const [kind] = form.values.kind;
    const links = form.files.proof.map((file) => file.url);
    await form.reply({
      content: `${kind}: ${form.fields.details}\n${links.join("\n")}`,
      ephemeral: true,
    });
  },
});
```

| `type` | The user | You read |
| --- | --- | --- |
| `"text"`, the default | Types an answer | `fields`, a string |
| `"select"` | Picks from your `options` | `values`, a list of option values |
| `"radio"` | Picks one of your `options`, which are all visible | `fields`, the option's value |
| `"checkboxes"` | Ticks any of your `options` | `values`, a list of option values |
| `"checkbox"` | Ticks a single box | `checked`, `true` or `false` |
| `"color"` | Picks a color | `colors`, a number you can use in embeds |
| `"user"`, `"role"`, `"mentionable"`, `"channel"` | Picks from the server | `values`, a list of IDs |
| `"file"` | Uploads files | `files`, a list with a `filename`, `size` and `url` |

These work in `showModal()` too, where the answers are on the interaction your handler gets.

```ts
client.command({
  name: "profile",
  description: "Set up your profile",
  async run(interaction) {
    const form = await interaction.askForm({
      title: "Your profile",
      fields: {
        size: { type: "radio", label: "Shirt size", options: ["S", "M", "L"] },
        games: { type: "checkboxes", label: "Games", options: ["Chess", "Go"], required: false },
        color: { type: "color", label: "Favorite color", value: 0x439cfb },
        news: { type: "checkbox", label: "Send me news", checked: true },
        photo: { type: "file", label: "Photo", fileTypes: ["image"], required: false },
      },
    });
    if (!form) return;

    const { size } = form.fields;
    const news = form.checked.news ? "with" : "without";
    await form.reply({
      embeds: [{ description: `Size ${size}, ${news} news`, color: form.colors.color }],
    });
  },
});
```

`fileTypes` limits what people can upload: `"image"`, `"video"`, `"audio"`, or extensions such as
`".pdf"`.

::: warning Check uploaded files
A file can be something else than its name says, so check it before you use it. The links stop working
after a while, so download the files you want to keep.
:::

## Field settings

| Setting | Meaning |
| --- | --- |
| `label` | The question, up to 45 characters |
| `description` | Extra help below the label |
| `required` | Default `true` |
| `placeholder` | Hint shown while the field is empty. Not for files. |
| `style` | Text only. `"short"` for one line, `"paragraph"` for a large box. |
| `value` | Text and `"color"` only. What is already filled in. |
| `checked` | `"checkbox"` only. Whether it is already ticked. It cannot be `required`. |
| `minLength`, `maxLength` | Text only. Limits on the length. |
| `options` | `"select"`, `"radio"` and `"checkboxes"` only. The choices, as in [select menus](./components#select-menus). |
| `fileTypes` | Files only. The types people can upload. |
| `min`, `max` | Menus, `"checkboxes"` and files. How many can be picked or uploaded. |
