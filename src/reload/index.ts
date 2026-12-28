/**
 * Makes `client.reload()` work. Start the bot with it: `node --import aypa/reload src/bot.js`. While you
 * work on the bot, `aypa dev` does that for you.
 *
 * @module aypa/reload
 */
import module from "node:module";
import { reloadFiles } from "../commands/loader.js";
import { toError } from "../errors.js";
import { type Envelope, open } from "../processes/messages.js";
import { DEV, type FromBot, type ToBot } from "./messages.js";
import { reloading } from "./state.js";
import { Tracker } from "./tracker.js";

if (typeof module.registerHooks !== "function") {
  reloading.problem = `Reloading needs Node.js 22.15 or newer, and this is ${process.version}`;
} else if (!reloading.tracker) {
  const tracker = (reloading.tracker = new Tracker());
  module.registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      return { ...result, url: tracker.resolve(result.url, context.parentURL, result.format) };
    },
  });
}

if (process.env[DEV] && process.send) {
  // Programs that the bot starts are not a part of it.
  delete process.env[DEV];
  process.on("message", (message) => {
    const received = open<ToBot>(message);
    if (received?.type === "changed") void answer(received.files);
    else if (received?.type === "stop") stop();
  });
  // The bot decides when it ends, not this listener.
  process.channel?.unref();
  process.once("disconnect", stop);
}

async function answer(files: string[]): Promise<void> {
  const send = (answer: FromBot) => process.send?.({ aypa: answer } satisfies Envelope<FromBot>);
  try {
    if (reloading.onlyRestarts) send({ type: "reloaded", files: [], restart: files.filter((file) => !file.endsWith(".json")) });
    else {
      const { files, restart, syncError } = await reloadFiles();
      send({ type: "reloaded", files, restart, syncError: syncError?.message });
    }
  } catch (error) {
    send({ type: "notReloaded", message: toError(error).message });
  }
}

/** Lets the bot clean up, because Windows has no signal for that. */
function stop(): void {
  const signal = (["SIGTERM", "SIGINT"] as const).find((name) => process.listenerCount(name) > 0);
  if (signal) process.emit(signal, signal);
  else process.exit();
}
