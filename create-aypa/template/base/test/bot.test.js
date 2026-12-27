import assert from "node:assert/strict";
import { after, test } from "node:test";
// Has to come before your own files. The tests need no token and send nothing to Discord.
import { testBot } from "aypa/testing";
import client from "../src/client/client.js";

await client.load(new URL("../src/commands", import.meta.url), new URL("../src/events", import.meta.url));
const bot = await testBot(client);
after(() => bot.close());

test("/ping answers", async () => {
  const reply = await bot.command("ping");
  assert.equal(reply.content, "Pong!");
});

test("/roll stays within the dice, also when rolling again", async () => {
  const reply = await bot.command("roll", { options: { sides: 2 } });
  assert.match(reply.content, /^You rolled [12]$/);

  const again = await bot.click("Roll again");
  assert.match(again.content, /^You rolled [12]$/);
});
