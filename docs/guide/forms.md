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

## Field settings

| Setting | Meaning |
| --- | --- |
| `label` | The question, up to 45 characters |
| `description` | Extra help below the label |
| `style` | `"short"` for one line, `"paragraph"` for a large box |
| `required` | Default `true` |
| `placeholder` | Hint shown while the field is empty |
| `value` | Text that is already filled in |
| `minLength`, `maxLength` | Limits on the text |
