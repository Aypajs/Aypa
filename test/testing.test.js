// "aypa/testing", which lets people test their bots without Discord.
import test from "node:test";
import assert from "node:assert/strict";
import { testBot } from "../dist/testing/index.js";
import { AypaError, button, Client, container, overflow, row, select, text, UserError, Webhook, DiscordAPIError } from "../dist/index.js";

const all = ["guilds", "guildMembers", "guildMessages", "directMessages", "messageContent"];
const start = async (t, setup, { intents = all, options, client: more } = {}) => {
  const client = new Client(undefined, { intents, ...more });
  setup?.(client);
  const bot = await testBot(client, options);
  t.after(() => bot.close());
  return bot;
};
const ping = (run, extra) => (client) => client.command({ name: "ping", description: "d", run, ...extra });

test("closed threads are forgotten, as in a real bot", async (t) => {
  const bot = await start(t);
  const thread = await bot.channel.createThread({ name: "t" });
  assert.ok(bot.client.channels.has(thread.id));
  await thread.edit({ archived: true, locked: true });
  assert.equal(bot.client.channels.has(thread.id), false);
  const fetched = await bot.client.fetchChannel(thread.id);
  assert.deepEqual([fetched.archived, fetched.locked], [true, true]);
  await fetched.edit({ archived: false, locked: false });
  assert.equal(bot.client.channels.get(thread.id).archived, false);
});

test("a command, its options and who uses it", async (t) => {
  const seen = [];
  const bot = await start(t, (client) => {
    client.command({
      name: "tag add",
      description: "d",
      options: {
        name: { type: "string", description: "d", required: true, maxLength: 5 },
        size: { type: "integer", description: "d", min: 1, max: 3, choices: [1, 2] },
        member: { type: "member", description: "d" },
        user: { type: "user", description: "d" },
        role: { type: "role", description: "d" },
        channel: { type: "channel", description: "d" },
        any: { type: "mentionable", description: "d" },
        file: { type: "attachment", description: "d" },
      },
      async run(interaction, options) {
        seen.push([interaction, options]);
        await interaction.reply({ content: `Hi ${interaction.member?.displayName ?? interaction.user.tag}`, ephemeral: true });
      },
    });
  });
  const anna = bot.addMember({ name: "anna", nickname: "Anna", permissions: ["BanMembers"] });
  const role = bot.addRole({ name: "Helpers", id: "123456789012345678" });
  const channel = bot.addChannel({ name: "voice", type: "voice" });
  const file = { name: "a.txt", data: "hello" };
  const reply = await bot.command("tag add", { by: anna, channel, options: { name: "x", size: 2, member: bot.tester, user: anna, role, channel, any: role, file } });
  assert.equal(reply.content, "Hi Anna");
  assert.equal(reply.ephemeral, true);
  const [interaction, options] = seen[0];
  assert.equal(options.member.can("BanMembers"), false);
  assert.equal(interaction.member.can("BanMembers"), true);
  assert.equal(interaction.member.outranks(bot.tester), true);
  assert.equal(options.user.username, "anna");
  assert.equal(options.role.name, "Helpers");
  assert.equal(options.any.name, "Helpers");
  assert.equal(options.channel.name, "voice");
  assert.equal(interaction.channelId, channel.id);
  assert.equal(await (await fetch(options.file.url)).text(), "hello");

  assert.equal((await bot.command("tag add", { direct: true, options: { name: "x" } })).content, "Hi tester");
  assert.equal(seen[1][0].guildId, null);

  const fails = (options, message) => assert.rejects(bot.command("tag add", { options }), message);
  await fails({}, /needs the option "name"/);
  await fails({ name: "x", other: 1 }, /no option "other"/);
  await fails({ name: "xxxxxx" }, /0 to 5 characters/);
  await fails({ name: 1 }, /has to be a string/);
  await fails({ name: "x", size: 1.5 }, /whole number/);
  await fails({ name: "x", size: 9 }, /from 1 to 3/);
  await fails({ name: "x", size: 3 }, /one of 1, 2/);
  await fails({ name: "x", member: role }, /a member/);
  await fails({ name: "x", file: anna }, /a file/);
  await assert.rejects(bot.command("tag"), /no command "tag"\. It has tag add/);
  assert.equal(seen.length, 2);
});

test("what Discord would not let someone do", async (t) => {
  const bot = await start(t, (client) => {
    client.command({ name: "ban", description: "d", defaultMemberPermissions: ["BanMembers"], guildOnly: true, run: (i) => i.reply("ok") });
    client.command({ name: "clean", description: "d", botPermissions: ["ManageMessages"], run: (i) => i.reply("ok") });
  }, { options: { botPermissions: ["SendMessages"] } });
  await assert.rejects(bot.command("ban"), /does not show "ban" to tester.*BanMembers/);
  await assert.rejects(bot.command("ban", { direct: true, by: bot.owner }), /only works in servers/);
  assert.equal((await bot.command("ban", { by: bot.owner })).content, "ok");
  assert.match((await bot.command("clean")).content, /Manage Messages/);
});

test("commands for users and messages, and autocomplete", async (t) => {
  const bot = await start(t, (client) => {
    client.command({ type: "user", name: "Info", run: (i, user) => i.reply(user.username) });
    client.command({ type: "message", name: "Quote", run: (i, message) => i.reply(message.content) });
    client.command({
      name: "find",
      description: "d",
      options: { word: { type: "string", description: "d", autocomplete: (value) => [`${value}1`, `${value}2`] } },
      run() {},
    });
  });
  assert.equal((await bot.command("Info", { target: bot.owner })).content, "owner");
  assert.equal((await bot.command("Quote", { target: await bot.message("wise") })).content, "wise");
  assert.deepEqual((await bot.autocomplete("find", "word", "a")).map(({ value }) => value), ["a1", "a2"]);
  await assert.rejects(bot.autocomplete("find", "nope", "a"), /no option "nope"/);
});

test("clicks, menus and forms", async (t) => {
  const bot = await start(t, (client) => {
    ping((i) =>
      i.reply({
        components: [
          row(button({ id: "like:1", label: "Like" }), button({ id: "off", label: "Off", disabled: true }), button({ url: "https://a.b", label: "Site" })),
          row(select({ id: "size", placeholder: "Size?", options: ["s", "m"], max: 2 })),
          row(select({ id: "who", type: "user" })),
        ],
      }),
    )(client);
    client.component("like:*", (i, rest) => i.update({ content: `liked ${rest} by ${i.user.username}`, components: [] }));
    client.component("size", (i) => i.reply(i.values.join()));
    client.component("who", async (i) => {
      const form = await i.askForm({
        title: "Why?",
        fields: { why: { label: "Why", maxLength: 9 }, sure: { type: "checkbox", label: "Sure" }, n: { type: "radio", label: "n", options: ["1", "2"], required: false }, f: { type: "file", label: "f" } },
      });
      await form.reply(`${i.values.length} ${form.fields.why} ${form.checked.sure} ${form.fields.n} ${form.files.f[0].filename}`);
    });
  });
  const reply = await bot.command("ping");
  assert.deepEqual(reply.menus[0], { id: "size", placeholder: "Size?", options: ["s", "m"], disabled: false });
  assert.equal((await bot.select("Size?", ["s", "m"])).content, "s,m");
  await assert.rejects(bot.select("size", "x", { on: reply }), /no option "x"\. It has s, m/);
  await assert.rejects(bot.select("size", ["s", "m", "s"]), /1 to 2 choices, got 3/);
  await assert.rejects(bot.click("off"), /disabled/);
  await assert.rejects(bot.click("Site"), /opens https:\/\/a\.b/);
  await assert.rejects(bot.click("nope"), /no button "nope"\. The buttons are Like, Off, Site/);

  const opened = await bot.select("who", bot.owner);
  assert.equal(opened.form.title, "Why?");
  assert.equal(opened.form.fields.why.label, "Why");
  await assert.rejects(bot.submit(opened, { f: [{ name: "a", data: "" }] }), /"why" is required/);
  await assert.rejects(bot.submit(opened, { why: "0123456789", f: [{ name: "a", data: "" }] }), /0 to 9 characters/);
  await assert.rejects(bot.submit(opened, { other: "" }), /no field "other"/);
  const sent = await bot.submit(opened, { why: "yes", sure: true, f: [{ name: "a.png", data: "x" }] });
  assert.equal(sent.content, "1 yes true undefined a.png");

  await bot.click("Like", { by: bot.owner });
  assert.equal(reply.content, "liked 1 by owner");
  assert.equal(reply.buttons.length, 0);
});

test("errors after a form answer the form", async (t) => {
  const bot = await start(t, (client) => {
    client.command({
      name: "ask",
      description: "d",
      async run(i) {
        const form = await i.askForm({ title: "t", fields: { how: { label: "How" } } });
        if (form.fields.how === "answered") await form.reply("Thanks");
        if (form.fields.how !== "broken") throw new UserError("No.");
        throw new Error("broken");
      },
    });
  });
  const ask = async (how) => bot.submit(await bot.command("ask"), { how });
  assert.equal((await ask("x")).content, "No.");
  assert.deepEqual((await ask("answered")).followUps.map(({ content }) => content), ["No."]);
  await assert.rejects(ask("broken"), /broken/);
  assert.match(JSON.stringify(bot.requests.at(-1).body), /Something went wrong/);
});

test("questions and pages, and people who do not answer", async (t) => {
  const bot = await start(t, (client) => {
    client.command({
      name: "delete",
      description: "d",
      async run(i) {
        const yes = await i.confirm("Sure?", { seconds: 30 });
        await i.followUp(yes ? "Deleted" : "Kept");
      },
    });
    client.command({ name: "list", description: "d", run: (i) => i.pages(["one", "two", "three"]) });
  });
  const question = await bot.command("delete");
  assert.equal(question.content, "Sure?");
  await bot.click("Yes", { by: bot.owner });
  assert.equal(bot.messages.at(-1).content, "These buttons are not for you.");
  await bot.click("Yes");
  assert.deepEqual([question.buttons.length, question.followUps.map(({ content }) => content)], [0, ["Deleted"]]);

  const list = await bot.command("list");
  await bot.click("Next");
  await bot.click("Next");
  assert.equal(list.content, "three");
  await assert.rejects(bot.click("Next"), /disabled/);
});

test("nobody answers in time", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const bot = await start(t, (client) => {
    client.command({
      name: "delete",
      description: "d",
      run: async (i) => i.followUp((await i.confirm("Sure?", { seconds: 30 })) ? "Deleted" : "Kept"),
    });
  });
  const late = await bot.command("delete");
  t.mock.timers.tick(31_000);
  await bot.settle();
  assert.equal(late.followUps[0].content, "Kept");
});

test("events, and what the bot does then", async (t) => {
  const bot = await start(t, (client) => {
    client.on("memberAdd", (member) => client.sendMessage(member.guild.systemChannelId, `Welcome ${member}!`));
    client.on("memberRemove", ({ user }) => client.sendDirectMessage(user.id, "Bye"));
    client.on("messageCreate", async (message) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (message.content === "!role") await message.member.addRole([...message.guild.roles.values()].find(({ name }) => name === "Fan").id);
      if (message.content === "!del") await message.delete();
      if (message.content === "!kick") await message.member.kick("bye");
      if (message.content === "!all") await message.reply(String((await message.guild.loadMembers()).length));
    });
  });
  const anna = await bot.join({ name: "anna" });
  assert.equal(bot.messages.at(-1).content, `Welcome <@${anna.id}>!`);
  assert.equal(bot.messages.at(-1).channelId, bot.channel.id);
  const fan = bot.addRole({ name: "Fan" });
  await bot.message("!role", { by: anna });
  assert.deepEqual(bot.member(anna.id).roleIds, [fan.id]);
  await bot.message("!all");
  assert.equal(bot.messages.at(-1).content, "4");
  const gone = await bot.message("!del");
  assert.equal(bot.requestsTo("DELETE", "/channels/*/messages/*")[0].path, `/channels/${bot.channel.id}/messages/${gone.id}`);
  await bot.message("!kick", { by: anna });
  assert.equal(bot.hasMember(anna.id), false);
  assert.equal(bot.requestsTo("DELETE", "/guilds/*/members/*")[0].reason, "bye");
  await assert.rejects(bot.message("hi", { by: anna }), /anna is not in the server/);
  const ben = await bot.join({ name: "ben" });
  await bot.leave(ben);
  assert.equal(bot.messages.at(-1).content, "Bye");
  bot.clear();
  assert.deepEqual([bot.messages.length, bot.requests.length], [0, 0]);
});

test("waiting for the next message, and deleting a reply", async (t) => {
  const bot = await start(t, (client) => {
    client.on("messageCreate", async (message) => {
      if (message.content !== "name?") return;
      const next = await client.waitFor("messageCreate");
      await message.reply(`Hi ${next.content}`);
    });
    ping(async (i) => {
      await i.reply("a");
      await i.deleteReply();
    })(client);
  });
  await bot.message("name?");
  assert.equal(bot.messages.length, 0);
  await bot.message("anna");
  assert.equal(bot.messages[0].content, "Hi anna");
  assert.equal((await bot.command("ping")).message, undefined);
});

test("several people at the same time", async (t) => {
  let delay = 0;
  const bot = await start(t, ping(async (i) => {
    await new Promise((resolve) => setTimeout(resolve, (delay += 20)));
    await i.reply(i.user.username);
  }));
  const replies = await Promise.all([bot.command("ping"), bot.command("ping", { by: bot.owner })]);
  assert.deepEqual(replies.map(({ content }) => content), ["tester", "owner"]);
});

test("events that a bot would not get", async (t) => {
  const seen = [];
  const bot = await start(t, (client) => client.on("messageCreate", ({ content }) => seen.push(content)), { intents: ["guilds", "guildMessages"] });
  await bot.message("secret");
  await bot.message(`<@${bot.client.user.id}> hi`);
  assert.deepEqual(seen, ["", `<@${bot.client.user.id}> hi`]);
  await assert.rejects(bot.message("hi", { direct: true }), /directMessages intent/);
  await assert.rejects(bot.join(), /guildMembers intent/);
});

test("errors reach the test, and messages for people do not", async (t) => {
  const bot = await start(t, (client) => {
    client.command({ name: "bug", description: "d", run() { throw new Error("boom"); } });
    client.command({ name: "no", description: "d", cooldown: 9, run() { throw new UserError("Not today"); } });
    client.command({ name: "long", description: "d", run: (i) => i.reply("x".repeat(2001)) });
    client.command({ name: "empty", description: "d", run: (i) => i.reply(" ") });
    client.command({ name: "invites", description: "d", async run(i) { await i.reply(String((await i.guild.fetchIntegrations()).length)); } });
    client.command({ name: "quiet", description: "d", run: (i) => i.guild.fetchIntegrations().catch(() => {}) });
    client.command({ name: "send", description: "d", run: (i) => i.client.sendMessage("123456789012345678", "hi") });
    client.command({ name: "slow", description: "d", run: () => new Promise((resolve) => setTimeout(resolve, 400)) });
    client.command({ name: "think", description: "d", run: (i) => i.defer() });
    client.on("messageCreate", async () => { throw new Error("listener"); });
  }, { options: { timeout: 0.2 } });
  await assert.rejects(bot.command("bug"), /boom/);
  assert.match(bot.messages.at(-1).content, /Something went wrong/);
  assert.equal((await bot.command("no")).content, "Not today");
  assert.match((await bot.command("no")).content, /You can use this again/);
  await assert.rejects(bot.command("long"), (e) => e instanceof DiscordAPIError && e.code === 50035);
  await assert.rejects(bot.command("empty"), /empty message/);
  await assert.rejects(bot.command("invites"), /bot\.answer\("GET", "\/guilds\/\d+\/integrations"/);
  await assert.rejects(bot.command("quiet"), /no answer for GET/);
  bot.answer("GET", "/guilds/*/integrations", [{ id: "1", name: "a", type: "twitch", account: {} }, { id: "2", name: "b", type: "twitch", account: {} }]);
  assert.equal((await bot.command("invites")).content, "2");
  bot.refuse("GET", "/guilds/*/integrations");
  await assert.rejects(bot.command("invites"), (e) => e.code === 50013 && e.status === 403 && e.route === "/guilds/:id/integrations");
  await assert.rejects(bot.command("send"), /Unknown Channel/);
  bot.addChannel({ id: "123456789012345678" });
  await bot.command("send");
  assert.equal(bot.messages.at(-1).content, "hi");
  await assert.rejects(bot.message("hi"), /listener/);
  const thinking = await bot.command("think");
  assert.deepEqual([thinking.thinking, thinking.message], [true, undefined]);
  await assert.rejects(bot.command("slow"), /"slow" is not done after 0\.2 seconds/);
});

test("layouts, files and edits", async (t) => {
  const bot = await start(t, ping(async (i) => {
    await i.defer();
    await i.editReply({ layout: [container([text("# Title"), row(overflow({ id: "x", label: "More" }))])] });
    const message = await i.client.sendMessage(i.channelId, { content: "a", embeds: [{ title: "E" }], files: [{ name: "f", data: "1" }] });
    await message.edit({ content: "b" });
    await message.pin();
    await message.react("👍");
  }));
  const reply = await bot.command("ping");
  assert.equal(reply.text, "# Title");
  assert.deepEqual(reply.buttons.map(({ id }) => id), ["x"]);
  const [, message] = bot.messages;
  assert.equal(message.text, "b\nE");
  assert.equal(message.files[0].name, "f");
  assert.equal(message.raw.pinned, true);
});

test("a bot that connects by itself, and one in web mode", async (t) => {
  let ready = 0;
  const client = new Client(undefined, { intents: ["guilds"] });
  client.on("ready", () => ready++);
  ping((i) => i.reply(i.guild.name))(client);
  await client.connect();
  assert.equal(await client.syncCommands(), true);
  assert.equal(await client.syncCommands(), false);
  assert.equal(await client.clearCommands(), true);
  assert.equal(await client.clearCommands(), false);
  await assert.rejects(client.mentionCommand("ping"), /no slash command/);
  assert.equal(await client.syncCommands(), true);
  assert.match(await client.mentionCommand("ping"), /^<\/ping:\d+>$/);
  const bot = await testBot(client);
  t.after(() => bot.close());
  assert.equal(ready, 1);
  assert.equal((await bot.command("ping")).content, "Test server");
  assert.equal(await client.isOwner(bot.owner.id), true);
  await assert.rejects(client.connect(), /already connected/);

  const web = new Client(undefined, { publicKey: "ab".repeat(32) });
  ping((i) => i.reply("web"))(web);
  await web.listen(1);
  const other = await testBot(web);
  t.after(() => other.close());
  assert.equal((await other.command("ping")).content, "web");
});

test("nothing leaves the computer", async () => {
  const hook = new Webhook("https://discord.com/api/webhooks/123456789012345678/abc");
  await assert.rejects(hook.send("hi"), (e) => e instanceof AypaError && /was not sent, because this is a test/.test(e.message));
});

test("a bot that asks its processes and shows its latency works in tests", async () => {
  const client = new Client(undefined, { intents: ["guilds"] });
  client.processes.answer("servers", () => client.guilds.size);
  await testBot(client);
  assert.deepEqual(await client.processes.ask("servers"), [1]);
  assert.equal(client.latency, 0);
  assert.deepEqual(client.connections, [{ id: 0, state: "ready", latency: 0, guildCount: 1 }]);
});
