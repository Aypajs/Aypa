# Message layouts

A layout replaces the content and embeds of a message with parts you arrange yourself: text, images,
boxes and buttons, in any order.

```ts
import { button, container, row, section, separator, text, thumbnail } from "aypa";

await client.sendMessage("CHANNEL_ID", {
  layout: [
    container({ color: 0x439cfb }, [
      text("# Weekly report"),
      section("**120** new members", thumbnail("https://example.com/chart.png")),
      separator(),
      text("Thanks for being here!"),
      row(button({ id: "report:details", label: "Details" })),
    ]),
  ],
});
```

It works everywhere you can send a message: channels, replies to commands, [webhooks](./webhooks) and
edits. [Buttons and menus](./components) and [waiting for clicks](./waiting) work as usual.

## Parts

| Part | Shows |
| --- | --- |
| `text(content)` | Text with markdown, including headings |
| `section(texts, accessory)` | One to three texts, with a button, `thumbnail()` or [list of actions](./components#lists-of-actions) on the right |
| `gallery(...images)` | One to ten images or videos |
| `separator({ line, spacing })` | Space with a line. `line: false` hides the line, and `spacing` is `"small"` or `"large"`. |
| `file(name)` | An uploaded file |
| `row(...)` | [Buttons or a menu](./components) |
| `collapsible({ label, description, expanded, parts })` | Parts that people can fold in and out. Closed unless `expanded` is `true`. |
| `container({ color, spoiler }, parts)` | A box around other parts, but not around another box. The settings are optional. |

`thumbnail()` and the images of a `gallery()` can have a `description` for screen readers and a
`spoiler`:

```ts
import { gallery } from "aypa";

gallery("https://example.com/one.png", {
  image: "https://example.com/two.png",
  description: "The new logo on a dark background",
  spoiler: true,
});
```

A `thumbnail()` also has a `size`: `"small"`, `"medium"` or `"large"`. With `fixed: true`, it keeps
that size on small screens.

## Collapsible sections

```ts
import { collapsible, text } from "aypa";

await client.sendMessage("CHANNEL_ID", {
  layout: [
    text("# Rules"),
    collapsible({
      label: "Be kind",
      description: "The most important one",
      parts: [text("Treat others the way you want to be treated.")],
    }),
  ],
});
```

## Uploaded files

Add the file to `files` as usual, then use its name in the layout:

```ts
import { readFile } from "node:fs/promises";
import { file, gallery, text } from "aypa";

await client.sendMessage("CHANNEL_ID", {
  files: [
    { name: "chart.png", data: await readFile("chart.png") },
    { name: "report.pdf", data: await readFile("report.pdf") },
  ],
  layout: [text("Here is the report"), gallery("chart.png"), file("report.pdf")],
});
```

Discord does not show files that the layout leaves out.

## Good to know

- A message has either a layout, or `content`, `embeds` and `components`. Aypa throws an error if you
  mix them.
- You can turn a normal message into a layout by editing it, but not back. Keep using `layout` when
  you edit it again.
- Mentions in `text()` follow the same [rules](./messages) as in normal messages.
