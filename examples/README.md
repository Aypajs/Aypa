# Examples

Each file is a complete bot. Put the token in a file named `.env` as `BOT_TOKEN=…`, install the packages, and run one:

```sh
yarn add aypa
node --env-file=.env music.mjs
```

| File | What it shows | Also needs |
| --- | --- | --- |
| [music.mjs](music.mjs) | A music bot with a queue, buttons and volume | `yarn add @snazzah/davey`, and [FFmpeg](https://ffmpeg.org/download.html) |
| [daily.mjs](daily.mjs) | A reward once a day, saved in a database | Node.js 22.13 or newer |
| [tickets.mjs](tickets.mjs) | Support tickets with a form and private threads | |

For a project with folders for commands and events, use `yarn create aypa` instead.
