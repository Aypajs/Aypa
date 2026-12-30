import test from "node:test";
import assert from "node:assert/strict";
import { button, Client, row } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

const start = async (t, intents = ["guilds", "guildMessages", "messageContent", "guildMessageReactions"]) => {
  const client = new Client("t", { intents });
  const bot = await testBot(client);
  t.after(() => bot.close());
  return { client, bot, channel: client.channels.get(bot.channel.id) };
};

test("collects messages until stop() is called", async (t) => {
  const { bot, channel } = await start(t);
  const anna = bot.addMember({ name: "anna" });
  const other = bot.addChannel({ name: "other" });
  const seen = [];
  const all = channel.collectMessages((message, stop) => {
    seen.push(message.content);
    if (message.content === "stop") stop();
  }, { userId: anna.id });
  await bot.message("one", { by: anna });
  await bot.message("not me", { by: bot.tester });
  await bot.message("elsewhere", { by: anna, channel: other });
  await bot.message("stop", { by: anna });
  await bot.message("late", { by: anna });
  assert.deepEqual((await all).map(({ content }) => content), ["one", "stop"]);
  assert.deepEqual(seen, ["one", "stop"]);
});

test("collects reactions, and ends when nobody reacts any more", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { bot, channel } = await start(t);
  const message = await channel.send("vote");
  let done;
  const all = message.collectReactions(() => {}, { emoji: "👍", idle: 10 }).then((list) => (done = list));
  const rest = async (seconds) => (t.mock.timers.tick(seconds * 1000), await bot.settle());
  await rest(9);
  await bot.react(message, "👍");
  await rest(9);
  assert.equal(done, undefined);
  await bot.react(message, "👎");
  await rest(1);
  assert.deepEqual((await all).map(({ emoji }) => emoji), ["👍"]);
});

test("ends after its time, and says what is wrong", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { bot, client, channel } = await start(t, ["guilds", "guildMessages"]);
  const all = channel.collectMessages(() => {}, { seconds: 5, idle: 20 });
  t.mock.timers.tick(5000);
  await bot.settle();
  assert.deepEqual(await all, []);
  await assert.rejects(channel.collectMessages(() => {}, { idle: 0 }), /"idle" has to be above 0/);
  const message = await channel.send("x");
  await assert.rejects(message.collectReactions(() => {}), /guildMessageReactions/);
  // Closing the bot ends it too.
  const open = channel.collectMessages(() => {});
  await client.close();
  assert.deepEqual(await open, []);
});

test("an error in the function reaches the bot, and collecting goes on", async (t) => {
  const { bot, channel } = await start(t);
  const all = channel.collectMessages((message, stop) => {
    if (message.content === "bad") throw new Error("boom");
    stop();
  });
  await assert.rejects(bot.message("bad"), /boom/);
  await bot.message("good");
  assert.equal((await all).length, 2);
});

test("clicks have idle as well", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { bot, channel } = await start(t);
  const message = await channel.send({ content: "x", components: [row(button({ id: "a", label: "A" }))] });
  let done = false;
  const all = message.collectClicks((click) => click.deferUpdate(), { idle: 3 }).finally(() => (done = true));
  const rest = async (ms) => (t.mock.timers.tick(ms), await bot.settle());
  await rest(2000);
  await bot.click("A");
  await rest(2000);
  assert.equal(done, false);
  await rest(1000);
  assert.deepEqual((await all).map(({ customId }) => customId), ["a"]);
});

test("collecting again from inside the function starts with the next message", async (t) => {
  const { bot, channel } = await start(t);
  const rounds = [];
  const round = () => {
    // Without this, a mistake would go on forever.
    if (rounds.length === 5) return;
    const seen = [];
    rounds.push(seen);
    void channel.collectMessages((message, stop) => {
      seen.push(message.content);
      stop();
      round();
    });
  };
  round();
  await bot.message("one");
  await bot.message("two");
  assert.deepEqual(rounds, [["one"], ["two"], []]);
});
