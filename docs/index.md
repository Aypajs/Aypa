---
layout: page
sidebar: false
title: Discord bots in TypeScript
---

<script setup>
import { ref } from "vue";

const demos = ["Command", "Question", "Layout"];
const shown = ref("Command");
const rolled = ref(14);
const answer = ref();
const copied = ref(false);

const roll = () => (rolled.value = 1 + Math.floor(Math.random() * 20));
async function copy() {
  await navigator.clipboard.writeText("yarn create aypa");
  copied.value = true;
  setTimeout(() => (copied.value = false), 1500);
}
</script>

<div class="home">
<header class="hero">
<h1>Build Discord bots that are fast, light and typed.</h1>
<p class="lead">A Discord library for Node.js that takes care of rate limits, reconnects and sessions, with no third-party code at runtime.</p>
<div class="actions">
<a class="primary" href="/Aypa/guide/getting-started">Build your first bot</a>
<button class="install" type="button" @click="copy"><code>yarn create aypa</code><span aria-live="polite">{{ copied ? "Copied" : "Copy" }}</span></button>
</div>
</header>

<section class="showcase" aria-label="Examples">
<div class="tabs">
<button v-for="name in demos" :key="name" type="button" :aria-pressed="shown === name" @click="shown = name">{{ name }}</button>
</div>

<div class="demo" v-show="shown === 'Command'">
<div class="code">

```ts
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
    // sides is a number, without a check or a cast.
    const n = 1 + Math.floor(Math.random() * sides);
    await interaction.reply(`You rolled ${n}`);
  },
});
```

</div>
<div class="chat">
<p class="used"><b>Mia</b> used <span>/roll</span></p>
<div class="message">
<img src="/mark.svg" alt="" width="40" height="40">
<div>
<p class="author">Your bot <span>APP</span></p>
<p aria-live="polite">You rolled {{ rolled }}</p>
</div>
</div>
<button class="input" type="button" @click="roll"><span>/roll <i>sides</i> 20</span><b>Send</b></button>
</div>
</div>

<div class="demo" v-show="shown === 'Question'">
<div class="code">

```ts
client.command({
  name: "reset",
  description: "Reset your score",
  async run(interaction) {
    // Waits for the click, then carries on right here.
    const sure = await interaction.confirm("Are you sure?", {
      danger: true,
    });
    await interaction.editReply(sure ? "Done." : "Nothing changed.");
  },
});
```

</div>
<div class="chat">
<p class="used"><b>Mia</b> used <span>/reset</span></p>
<div class="message">
<img src="/mark.svg" alt="" width="40" height="40">
<div>
<p class="author">Your bot <span>APP</span></p>
<p aria-live="polite">{{ answer ?? "Are you sure?" }}</p>
<p class="buttons" v-if="!answer">
<button class="danger" type="button" @click="answer = 'Done.'">Yes</button>
<button type="button" @click="answer = 'Nothing changed.'">No</button>
</p>
</div>
</div>
<button class="input" type="button" @click="answer = undefined"><span>/reset</span><b>Send</b></button>
</div>
</div>

<div class="demo" v-show="shown === 'Layout'">
<div class="code">

```ts
import { container, section, separator, text, thumbnail } from "aypa";

await client.sendMessage("CHANNEL_ID", {
  layout: [
    container({ color: 0x439cfb }, [
      text("# Weekly report"),
      separator(),
      section(
        "**120** new members\n**3,400** messages",
        thumbnail("https://example.com/icon.png"),
      ),
    ]),
  ],
});
```

</div>
<div class="chat">
<div class="message">
<img src="/mark.svg" alt="" width="40" height="40">
<div>
<p class="author">Your bot <span>APP</span></p>
<div class="container">
<p class="big">Weekly report</p>
<hr>
<div class="split"><p><b>120</b> new members<br><b>3,400</b> messages</p><img src="/mark.svg" alt="" width="56" height="56"></div>
</div>
</div>
</div>
</div>
</div>
</section>

<section class="starter">
<div>
<h2>Start with a whole bot, not an empty file</h2>
<p><code>yarn create aypa</code> makes a bot with folders for commands and events, in JavaScript or TypeScript. Pick the extras you want. They are normal files, so you can change everything.</p>
<ul class="extras">
<li>Moderation</li><li>Welcome messages</li><li>Music</li><li>Tickets</li><li>Reminders</li><li>Levels</li><li>Roles to pick</li><li>Giveaways</li><li>Logs</li>
</ul>
<a class="more" href="/Aypa/guide/extras">See the extras</a>
</div>
<pre class="files" aria-label="The files of a new bot">my-bot
├─ src
│  ├─ bot.js
│  ├─ client/client.js
│  ├─ commands
│  │  ├─ general/PingCommand.js
│  │  ├─ roles/RolesCommand.js
│  │  └─ tickets/TicketsCommand.js
│  ├─ events/ReadyEvent.js
│  └─ utils/tickets.js
├─ test/bot.test.js
└─ .env</pre>
</section>

<section class="features">
<h2>Made for the whole life of a bot</h2>
<div class="cards">
<a class="wide" href="/Aypa/guide/common-mistakes">
<h3>Find out why it does not work</h3>
<p><code>yarn aypa doctor</code> checks the token, intents, permissions and commands, and says how to fix each problem.</p>
<pre><i class="ok">✔</i> The token belongs to Your bot
<i class="ok">✔</i> The intents are right
<i class="bad">!</i> Discord does not know these commands: roles
  <span>→ Start the bot</span></pre>
</a>
<a class="wide" href="/Aypa/guide/testing">
<h3>Test it without Discord</h3>
<p>Run commands, press buttons and fill in forms in an imitation of Discord. It needs no token.</p>
<pre>const reply = await bot.command("ping");
assert.equal(reply.content, "Pong!");
<span></span>
<i class="ok">✔</i> /ping answers</pre>
</a>
<a href="/Aypa/guide/reloading"><h3>Change it while it runs</h3><p><code>yarn dev</code> swaps the files that you change, without a restart.</p></a>
<a href="/Aypa/guide/saving"><h3>Save data and plan tasks</h3><p>Keep settings and points in a file, and do things every day at nine.</p></a>
<a href="/Aypa/guide/audio"><h3>Play audio</h3><p>Files, links and radio streams, with a queue, pause and volume.</p></a>
<a href="/Aypa/guide/sharding"><h3>Grow without a rewrite</h3><p>Aypa opens more connections when Discord wants it, and one file starts several processes.</p></a>
<a href="/Aypa/guide/web"><h3>Run it on the web</h3><p>Let Discord call your address instead of keeping a connection open.</p></a>
<a href="/Aypa/guide/rest"><h3>Reach all of Discord</h3><p>Call any endpoint and read any raw event, even without a helper.</p></a>
</div>
</section>

<section class="close">
<h2>Your first bot takes a few minutes.</h2>
<div class="actions">
<a class="primary" href="/Aypa/guide/getting-started">Build your first bot</a>
<a href="/Aypa/guide/from-discord-js">Moving from Discord.js</a>
</div>
</section>
</div>
