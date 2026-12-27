# Plugins

A plugin adds features to a client. Use one with `client.use()`, which returns what the plugin offers:

```ts
import { Client } from "aypa";
import { voice } from "aypa/voice";

const client = new Client(process.env.BOT_TOKEN, { intents: ["guilds", "guildVoiceStates"] });
const audio = client.use(voice());
```

[`voice()`](./audio) comes with Aypa. Others can be packages from npm, or your own.

## Write your own

A plugin is an object with a `name` and a `setup` function. This one counts how often each command is used:

```ts
import type { Plugin } from "aypa";

export function commandStats(): Plugin<Map<string, number>> {
  return {
    name: "command-stats",
    setup(client) {
      const uses = new Map<string, number>();
      client.on("interactionCreate", (interaction) => {
        if (!("commandName" in interaction) || !("reply" in interaction)) return;
        uses.set(interaction.commandName, (uses.get(interaction.commandName) ?? 0) + 1);
      });
      return uses;
    },
  };
}
```

```ts
const stats = client.use(commandStats());
console.log(stats.get("ping"));
```

`setup()` runs right away, before the bot connects. It can do everything your own code can: register commands, listen to events,
and call `client.rest`.

| Part | Purpose |
| --- | --- |
| `name` | Each plugin can only be used once per client. Use the name of your package. |
| `setup(client)` | Runs once. What it returns is what `client.use()` returns. |
| `close()` | Optional. Runs on `client.close()`, to stop timers and connections. |

## Good to know

- **Intents:** check them in `setup()`, so that people see at once what is missing:
  `if (!client.hasIntent("guildMessages")) throw new Error("This plugin needs the guildMessages intent")`.
- **Options:** make your plugin a function that takes them, even if there are none yet. You can then add some later.
- **Raw events:** `client.on("raw", …)` has every packet from Discord, also those that Aypa has no event for.
- **On npm:** put `aypa` under `peerDependencies` with `"^1.0.0"`, so that the bot and the plugin share one copy. A
  name that starts with `aypa-plugin-` makes it easy to find.
