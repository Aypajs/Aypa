---
layout: page
sidebar: false
title: Discord bots in TypeScript
---

<div class="home">
<div class="intro">
<div>
<img class="logo" src="./logo.svg" alt="Aypa" width="1325" height="484">
<h1>Build Discord bots that are fast, light and typed.</h1>
<p class="lead">A Discord library for Node.js that takes care of rate limits, reconnects and sessions, with no third-party code at runtime.</p>
<div class="actions">
<a class="primary" href="/Aypa/guide/getting-started">Build your first bot</a>
<a href="https://github.com/Aypajs/Aypa">View on GitHub</a>
</div>
</div>
<div class="sample">

```ts
import { Client } from "aypa";

const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds"],
});

client.command({
  name: "roll",
  description: "Roll a dice",
  options: {
    sides: {
      type: "integer",
      description: "How many sides",
      required: true,
    },
  },
  async run(interaction, { sides }) {
    const n = 1 + Math.floor(Math.random() * sides);
    await interaction.reply(`You rolled ${n}`);
  },
});

await client.connect();
await client.syncCommands();
```

</div>
</div>
<dl>
<div><dt>Options with the right types</dt><dd>Describe a command once and your handler receives typed values. A required integer is a number, and choices become a union.</dd></div>
<div><dt>Stays connected</dt><dd>After a network drop, Aypa reconnects by itself and asks Discord for the events you missed.</dd></div>
<div><dt>Rate limits handled</dt><dd>Requests wait their turn for each Discord limit, and run in parallel whenever Discord allows it.</dd></div>
<div><dt>No dead ends</dt><dd>Call any Discord endpoint and read any raw event, even where Aypa has no helper yet.</dd></div>
</dl>
</div>
