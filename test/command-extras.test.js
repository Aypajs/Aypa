import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

const start = async (t, build, options) => {
  const client = new Client("t", { intents: ["guilds", "guildMessages", "messageContent"], prefix: "!", ...options });
  build(client);
  const bot = await testBot(client);
  t.after(() => bot.close());
  return { client, bot };
};
const say = (name, extra) => ({ name, description: "d", run: (i) => i.reply(name), ...extra });

test("checks for all commands run before a command's own", async (t) => {
  const order = [];
  const checks = [
    async (i) => (order.push("all"), i.user.username !== "banned" || (await i.reply("Not you"), false)),
    () => order.push("second") > 0,
  ];
  const { bot } = await start(t, (client) => client.command(say("ping", { typed: true, checks: [() => order.push("own") > 0] })), { checks });
  const banned = bot.addMember({ name: "banned" });
  assert.equal((await bot.command("ping")).content, "ping");
  assert.deepEqual(order.splice(0), ["all", "second", "own"]);
  assert.equal((await bot.command("ping", { by: banned })).content, "Not you");
  await bot.message("!ping");
  assert.deepEqual(order, ["all", "all", "second", "own"]);
});

test("typed commands have other names", async (t) => {
  const { bot, client } = await start(t, (c) => c.command(say("play", { typed: true, aliases: ["p", "play now"] })).command(say("pause", { typed: true })));
  for (const text of ["!p", "!play now", "!PLAY", "!P"]) {
    bot.clear();
    await bot.message(text);
    assert.equal(bot.messages.at(-1)?.content, "play", text);
  }
  assert.deepEqual(client.commands.map(({ aliases }) => aliases), [["p", "play now"], []]);
  // Discord knows nothing of them.
  assert.ok(!JSON.stringify(bot.requestsTo("PUT", "/applications/*/commands")).includes("play now"));
});

test("two commands cannot have the same name for people who type", () => {
  const client = () => new Client("t", { intents: [] }).command(say("play", { typed: true, aliases: ["p"], nameTranslations: { de: "spiele" } }));
  assert.throws(() => client().command(say("pause", { typed: true, aliases: ["p"] })), /"pause" and "play" cannot both be typed as "p"/);
  assert.throws(() => client().command(say("p", { typed: true })), /typed as "p"/);
  assert.throws(() => client().command(say("x", { typed: true, aliases: ["spiele"] })), /typed as "spiele"/);
  assert.throws(() => client().command(say("x", { aliases: ["y"] })), /needs "typed: true"/);
  assert.throws(() => client().command(say("x", { typed: true, aliases: ["Y"] })), /lowercase/);
  assert.throws(() => client().command(say("x", { typed: true, aliases: ["a b c d"] })), /one to three/);
  assert.throws(() => client().command(say("x", { typed: true, aliases: ["y", "y"] })), /twice/);
  // It is only a slash command, so nobody types it.
  client().command(say("p"));
});

test("groups of commands have a description", async (t) => {
  const { bot, client } = await start(t, (client) =>
    client
      .commandGroup({ name: "tag", description: "Saved texts", descriptionTranslations: { de: "Texte" } })
      .command(say("tag add"))
      .command(say("tag list all"))
      .commandGroup({ name: "tag list", description: "All of them" })
      .command(say("other one")),
  );
  await client.syncCommands();
  const [tag, other] = bot.requestsTo("PUT", "/applications/*/commands")[0].body;
  assert.equal(tag.description, "Saved texts");
  assert.deepEqual(tag.description_localizations, { de: "Texte" });
  assert.equal(tag.options.find(({ name }) => name === "list").description, "All of them");
  assert.equal(other.description, "/other");
});

test("a group needs commands, and a fitting text", async () => {
  const client = new Client("t", { intents: [] });
  assert.throws(() => client.commandGroup({ name: "a b c", description: "d" }), /first word/);
  assert.throws(() => client.commandGroup({ name: "a", description: "" }), /1 to 100/);
  client.commandGroup({ name: "a", description: "d" });
  assert.throws(() => client.commandGroup({ name: "a", description: "d" }), /already registered/);
  await assert.rejects(client.command(say("ab c")).syncCommands(), /no command that starts with "a "/);
});
