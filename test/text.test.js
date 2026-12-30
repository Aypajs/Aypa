import test from "node:test";
import assert from "node:assert/strict";
import { bold, Client, code, codeBlock, escapeText, italic, link, quote, spoiler, strikethrough, underline } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

test("formats text", () => {
  assert.equal([bold("a"), italic("a"), underline("a"), strikethrough("a"), spoiler("a")].join(" "), "**a** _a_ __a__ ~~a~~ ||a||");
  assert.equal(quote("a\nb"), "> a\n> b");
  assert.equal(code("a"), "`a`");
  assert.equal(codeBlock("a", "js"), "```js\na\n```");
  assert.equal(link("a", "https://a.b/c_(d) e"), "[a](https://a.b/c_%28d%29%20e)");
  // Nothing inside can end the code.
  assert.ok(!code("a``b").slice(2, -2).includes("``"));
  assert.ok(!codeBlock("a```b").slice(3, -3).includes("```"));
});

test("makes the text of people safe", () => {
  assert.equal(escapeText("**a** _b_ ~~c~~ `d` ||e||"), "\\*\\*a\\*\\* \\_b\\_ \\~\\~c\\~\\~ \\`d\\` \\|\\|e\\|\\|");
  assert.equal(escapeText("# a\n- b\n  + c\n1. d\n> e\n-# f"), "\\# a\n\\- b\n  \\+ c\n1\\. d\n\\> e\n\\-# f");
  assert.equal(escapeText("a - b + c # d 1.5 #general"), "a - b + c # d 1.5 #general");
  assert.equal(escapeText("[x](https://a.b/c_d_e)"), "\\[x\\](https://a.b/c_d_e)");
  assert.equal(escapeText("<@123> \\*"), "\\<@123\\> \\\\\\*");
});

test("a message as people see it, and whose command it answers", async (t) => {
  const client = new Client("t", { intents: ["guilds", "guildMessages", "messageContent"] });
  client.command({ name: "hi", description: "d", run: (i) => i.reply("hi") });
  const bot = await testBot(client);
  t.after(() => bot.close());
  await bot.command("hi", { by: bot.owner });
  const answer = await client.fetchMessage(bot.channel.id, bot.messages[0].id);
  assert.equal(answer.usedBy.id, bot.owner.id);
  const role = bot.addRole({ name: "Helper" });
  const seen = client.waitFor("messageCreate");
  bot.event("MESSAGE_CREATE", {
    id: "77", channel_id: bot.channel.id, guild_id: bot.guildId, timestamp: new Date().toISOString(), author: { id: "5", username: "x" },
    content: `<@5> <@!6> <@7> <@&${role.id}> <@&1> <#${bot.channel.id}> <#1> <:cat:12> <a:dog:13> </tag add:14> <t:1> a`,
    mentions: [{ id: "5", username: "anna", global_name: "Anna" }, { id: "6", username: "ben", global_name: "Ben", member: { nick: "Benny" } }],
  });
  const [message] = [await seen].flat();
  assert.equal(message.cleanText, `@Anna @Benny <@7> @Helper <@&1> #${bot.channel.name} <#1> :cat: :dog: /tag add <t:1> a`);
  assert.equal(message.usedBy, null);
});
