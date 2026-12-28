// Commands that people type as normal messages, and how commands went.
import test from "node:test";
import assert from "node:assert/strict";
import { testBot } from "../dist/testing/index.js";
import { AypaError, button, Client, languages, row, TypedInteraction } from "../dist/index.js";

const all = ["guilds", "guildMembers", "guildMessages", "directMessages", "messageContent"];
const start = async (t, commands, { intents = all, options, ...more } = {}) => {
  const client = new Client(undefined, { intents, prefix: "!", ...more });
  for (const command of [commands].flat()) client.command({ description: "d", typed: true, ...command });
  const bot = await testBot(client, options);
  t.after(() => bot.close());
  /** Types something and returns the answers. */
  const say = async (text, actor) => {
    const before = bot.messages.length;
    await bot.message(text, actor);
    return bot.messages.slice(before).map(({ content }) => content);
  };
  return { bot, client, say };
};
const roll = {
  name: "roll",
  options: { sides: { type: "integer", description: "How many sides", min: 2, max: 100, required: true } },
  run: (interaction, { sides }) => interaction.reply(`Up to ${sides}`),
};

test("a typed command answers the message, with the prefix or a mention", async (t) => {
  const { bot, client, say } = await start(t, roll);
  assert.deepEqual(await say("!roll 6"), ["Up to 6"]);
  assert.deepEqual(await say("!  ROLL   6  "), ["Up to 6"]);
  assert.deepEqual(await say(`<@${client.user.id}> roll 6`), ["Up to 6"]);
  assert.deepEqual(await say(`<@!${client.user.id}>roll 6`), ["Up to 6"]);
  assert.deepEqual(await say("!roll 6", { direct: true }), ["Up to 6"]);
  const [request] = bot.requestsTo("POST", "/channels/*/messages");
  assert.ok(request.body.message_reference.message_id);
  assert.equal(request.body.message_reference.fail_if_not_exists, false);
  for (const text of ["roll 6", "!rolls 6", "?roll 6", "! ", "!", "<@123> roll 6", "hi !roll 6"]) assert.deepEqual(await say(text), [], text);
  // Slash commands still work, and Discord gets no difference.
  assert.equal((await bot.command("roll", { options: { sides: 3 } })).content, "Up to 3");
  assert.equal("typed" in client.commandBodies()[0], false);
  assert.equal(client.commands[0].typed, true);
});

test("commands only answer messages if they are told to, and never other bots", async (t) => {
  const { bot, say } = await start(t, { ...roll, typed: false });
  assert.deepEqual(await say("!roll 6"), []);
  const other = await start(t, roll);
  assert.deepEqual(await other.say("!roll 6", { by: other.bot.addMember({ name: "robot", bot: true }) }), []);
  const raw = { ...(await other.bot.message("hello")).raw, content: "!roll 6" };
  await other.bot.event("MESSAGE_CREATE", { ...raw, webhook_id: "1" });
  await other.bot.event("MESSAGE_CREATE", { ...raw, type: 7 });
  assert.equal(other.bot.messages.length, 0);
  assert.equal(bot.messages.length, 0);
});

test("mistakes show how to use the command", async (t) => {
  const { client, say } = await start(t, roll);
  const [missing] = await say("!roll");
  assert.match(missing, /\*\*sides\*\*: How many sides\nUse it like this: `!roll <sides: 2-100>`/);
  for (const text of ["six", "1", "101", "6.5", "Infinity", "0x10", "1e1"]) assert.match((await say(`!roll ${text}`))[0], /sides/, text);
  assert.equal((await say("!roll 6 7"))[0], "Use it like this: `!roll <sides: 2-100>`");
  assert.match((await say(`<@${client.user.id}> roll`))[0], /`@test-bot roll </);
});

test("subcommands, quotes, choices and the rest of the text", async (t) => {
  let seen;
  const run = (interaction, options) => {
    seen = [interaction.commandName, options];
  };
  const { bot, say } = await start(t, [
    { name: "tag", run, typed: false, type: "message" },
    {
      name: "tag add",
      run,
      options: {
        // Comes last, as on Discord.
        loud: { type: "boolean", description: "d" },
        name: { type: "string", description: "d", required: true, maxLength: 10 },
        color: { type: "string", description: "d", required: true, choices: ["red", { name: "Light blue", value: "blue" }] },
        text: { type: "string", description: "d", required: true },
      },
    },
    { name: "tag remove all", run },
    { name: "echo", run, options: { text: { type: "string", description: "d", required: true } } },
    { name: "set", run, options: { on: { type: "boolean", description: "d", required: true }, size: { type: "number", description: "d" } } },
  ]);
  await say('!tag add "my tag" "light blue" "some words" yes');
  assert.deepEqual(seen, ["tag add", { name: "my tag", color: "blue", text: "some words", loud: true }]);
  await say("!tag  remove\nall");
  assert.deepEqual(seen, ["tag remove all", {}]);
  await say("!echo  two  spaces\nand \"quotes\" stay ");
  assert.equal(seen[1].text, 'two  spaces\nand "quotes" stay');
  await say('!echo "only these"');
  assert.equal(seen[1].text, "only these");
  await say("!set off -1,5");
  assert.deepEqual(seen[1], { on: false, size: -1.5 });
  assert.match((await say("!tag add x green y"))[0], /<color: red\|Light blue> <text> \[loud\]/);
  assert.match((await say("!tag add muchtoolong red y"))[0], /\*\*name\*\*/);
  assert.deepEqual(await say("!tag"), []);
  assert.equal(bot.messages.length, 2);
});

test("people, roles, channels and files", async (t) => {
  let seen;
  const { bot, say } = await start(t, {
    name: "give",
    options: {
      who: { type: "member", description: "d", required: true },
      role: { type: "role", description: "d", required: true },
      where: { type: "channel", description: "d", channelTypes: ["text"] },
      file: { type: "attachment", description: "d", fileTypes: ["image"] },
    },
    run: (interaction, options) => void (seen = [interaction, options]),
  });
  const anna = bot.addMember({ name: "anna", permissions: ["BanMembers"], id: "123456789012345678" });
  const role = bot.addRole({ name: "helper", id: "223456789012345678" });
  await say(`!give <@${anna.id}> <@&${role.id}> <#${bot.channel.id}>`, { files: [{ name: "a.png", data: "x" }] });
  const [interaction, options] = seen;
  assert.equal(options.who.displayName, "anna");
  assert.ok(options.who.can("BanMembers"));
  assert.equal(options.role.name, "helper");
  assert.equal(options.where.id, bot.channel.id);
  assert.equal(options.file.filename, "a.png");
  assert.ok(interaction instanceof TypedInteraction);
  assert.equal(interaction.message.content.startsWith("!give"), true);
  assert.equal(interaction.member.id, bot.tester.id);
  assert.equal(interaction.guildId, bot.guildId);

  await say(`!give ${anna.id} ${role.id}`);
  assert.equal(seen[1].who.id, anna.id);
  assert.match((await say(`!give nobody ${role.id}`))[0], /\*\*who\*\*/);
  assert.match((await say(`!give 999999999999999999 ${role.id}`))[0], /\*\*who\*\*/);
  assert.match((await say(`!give ${anna.id} ${anna.id}`))[0], /\*\*role\*\*/);
  const voice = bot.addChannel({ type: "voice" });
  assert.match((await say(`!give ${anna.id} ${role.id} ${voice.id}`))[0], /\*\*where\*\*/);
  assert.match((await say(`!give ${anna.id} ${role.id}`, { files: [{ name: "a.txt", data: "x" }] }))[0], /\*\*file\*\*/);
  // Someone who left is a user without a profile, as for slash commands.
  await bot.leave(anna);
  await say(`!give ${anna.id} ${role.id}`);
  assert.equal(seen[1].who, undefined);
});

test("nobody finds channels that they cannot see", async (t) => {
  const { bot, client, say } = await start(t, { name: "show", options: { where: { type: "channel", description: "d", required: true } }, run: (i, { where }) => i.reply(where.name) });
  const secret = bot.addChannel({ name: "secret" });
  secret.raw.permission_overwrites = [{ id: bot.guildId, type: 0, allow: "0", deny: "1024" }];
  assert.equal(client.channels.get(secret.id), secret);
  assert.match((await say(`!show <#${secret.id}>`))[0], /\*\*where\*\*/);
  assert.deepEqual(await say(`!show <#${secret.id}>`, { by: bot.owner }), ["secret"]);
  const thread = await bot.channel.createThread({ name: "private", private: true });
  assert.match((await say(`!show <#${thread.id}>`))[0], /\*\*where\*\*/);
});

test("Aypa checks what Discord checks for slash commands", async (t) => {
  const run = (interaction) => interaction.reply("ok");
  const { bot, say } = await start(t, [
    { name: "ban", run, defaultMemberPermissions: ["BanMembers", "KickMembers"] },
    { name: "admin", run, defaultMemberPermissions: [] },
    { name: "server", run, guildOnly: true },
    { name: "adult", run, nsfw: true },
    { name: "owner", run, ownerOnly: true },
    { name: "check", run, checks: [() => "Not today"] },
    { name: "wait", run, cooldown: 60 },
  ]);
  assert.match((await say("!ban"))[0], /You need more permissions.*Kick Members, Ban Members/);
  assert.match((await say("!ban", { by: bot.addMember({ permissions: ["BanMembers"] }) }))[0], /: Kick Members\./);
  assert.deepEqual(await say("!ban", { by: bot.addMember({ permissions: ["BanMembers", "KickMembers"] }) }), ["ok"]);
  assert.match((await say("!admin", { by: bot.addMember({ permissions: ["BanMembers"] }) }))[0], /Administrator/);
  assert.deepEqual(await say("!admin", { by: bot.owner }), ["ok"]);
  assert.deepEqual(await say("!server"), ["ok"]);
  assert.match((await say("!server", { direct: true }))[0], /only works in servers/);
  assert.match((await say("!adult"))[0], /age-restricted/);
  assert.match((await say("!adult", { direct: true }))[0], /age-restricted/);
  const adult = bot.addChannel({ nsfw: true });
  assert.deepEqual(await say("!adult", { channel: adult }), ["ok"]);
  const thread = await adult.createThread({ name: "t" });
  assert.deepEqual(await say("!adult", { channel: thread }), ["ok"]);
  assert.match((await say("!owner"))[0], /Only the owner/);
  assert.deepEqual(await say("!owner", { by: bot.owner }), ["ok"]);
  assert.deepEqual(await say("!check"), ["Not today"]);
  assert.deepEqual(await say("!wait"), ["ok"]);
  assert.match((await say("!wait"))[0], /again <t:/);
  // Both ways count for the same cooldown.
  assert.match((await bot.command("wait")).content, /again <t:/);
});

test("a command does not run if Aypa cannot find out who may use it", async (t) => {
  let ran = false;
  const { bot, client } = await start(t, { name: "ban", defaultMemberPermissions: ["BanMembers"], run: () => void (ran = true) });
  const { raw } = await bot.message("hello");
  client.cache.removeGuild(bot.guildId);
  await assert.rejects(bot.event("MESSAGE_CREATE", { ...raw, content: "!ban" }), /is not cached/);
  assert.equal(ran, false);
});

test("the permissions of the bot", async (t) => {
  const { bot, client, say } = await start(t, { name: "clean", botPermissions: ["ManageMessages"], run: (interaction) => interaction.reply("ok") });
  assert.deepEqual(await say("!clean"), ["ok"]);
  const role = client.guilds.get(bot.guildId).roles.get(bot.member(client.user.id).roleIds[0]);
  role.raw.permissions = "0";
  assert.match((await say("!clean"))[0], /I need more permissions.*Manage Messages/);
});

test("answers: later, changed, more, deleted, with buttons and pages", async (t) => {
  let step;
  const { bot, say } = await start(t, { name: "x", run: (interaction) => step(interaction) });
  step = async (interaction) => {
    await interaction.defer();
    await assert.rejects(interaction.waitForClick(), /no reply to click on/);
    assert.equal((await interaction.editReply("one")).content, "one");
    await interaction.editReply("two");
    await interaction.followUp("three");
  };
  assert.deepEqual(await say("!x"), ["two", "three"]);
  assert.equal(bot.requestsTo("POST", "/channels/*/typing").length, 1);
  assert.equal(bot.requestsTo("POST", "/interactions/*").length, 0);

  step = async (interaction) => {
    await interaction.reply("gone");
    await interaction.deleteReply();
  };
  assert.deepEqual(await say("!x"), []);

  step = async (interaction) => {
    const sure = await interaction.confirm("Sure?");
    await interaction.editReply(sure ? "done" : "no");
  };
  await bot.message("!x");
  await assert.doesNotReject(bot.click("Yes", { by: bot.tester }));
  assert.equal(bot.messages.at(-1).content, "done");

  step = (interaction) => interaction.pages(["a", "b"], { seconds: 0.2 });
  await bot.message("!x");
  await bot.click("Next", { by: bot.tester });
  assert.equal(bot.messages.at(-1).content, "b");

  step = async (interaction) => {
    await interaction.reply({ content: "go", components: [row(button({ id: "go", label: "Go" }))] });
    const click = await interaction.waitForClick();
    await click.reply({ content: "private", ephemeral: true });
  };
  await bot.message("!x");
  assert.equal((await bot.click("Go", { by: bot.tester })).content, "private");
});

test("nothing private is ever shown to everyone", async (t) => {
  let step;
  const { bot } = await start(t, { name: "x", run: (interaction) => step(interaction) });
  const steps = [
    (i) => i.reply({ content: "secret", ephemeral: true }),
    (i) => i.reply({ content: "secret", flags: 64 }),
    (i) => i.defer({ ephemeral: true }),
    (i) => i.pages(["secret", "2"], { ephemeral: true }),
    (i) => i.confirm({ content: "secret", ephemeral: true }),
    (i) => i.reply("hi").then(() => i.followUp({ content: "secret", ephemeral: true })),
  ];
  for (step of steps) await assert.rejects(bot.message("!x"), /cannot be `ephemeral`/);
  step = (i) => i.showForm({ id: "f", title: "t", fields: { a: { label: "a" } } });
  await assert.rejects(bot.message("!x"), /cannot open a form/);
  step = (i) => void i.hasProduct("1");
  await assert.rejects(bot.message("!x"), /has bought/);
  assert.ok(bot.messages.every(({ content }) => !content.includes("secret")));
  assert.ok(bot.messages.some(({ content }) => content === "Something went wrong. Please try again later."));
});

test("the language is that of the server", async (t) => {
  const texts = languages("en-US", {
    "en-US": { hi: "Hi" },
    de: { hi: "Hallo", "aypa.usage": "So geht es: {usage}", "aypa.option": "{option} fehlt: {description}" },
  });
  const { bot, client, say } = await start(
    t,
    { name: "tag add", nameTranslations: { de: "etikett neu" }, options: { size: { type: "integer", description: "Size", descriptionTranslations: { de: "Größe" }, nameTranslations: { de: "größe" }, required: true } }, run: (i) => i.reply(texts(i, "hi")) },
    { texts },
  );
  assert.deepEqual(await say("!tag add 1"), ["Hi"]);
  await client.guilds.get(bot.guildId).edit({ locale: "de" });
  assert.deepEqual(await say("!etikett neu 1"), ["Hallo"]);
  assert.deepEqual(await say("!tag add"), ["**größe** fehlt: Größe\nSo geht es: `!etikett neu <größe>`"]);
});

test("the prefix can depend on the message, and mistakes in the settings are found at the start", async (t) => {
  const { say } = await start(t, roll, { prefix: async (message) => (message.guildId ? "?" : null) });
  assert.deepEqual(await say("?roll 6"), ["Up to 6"]);
  assert.deepEqual(await say("?roll 6", { direct: true }), []);
  const fails = (options, message) => assert.rejects(start(t, roll, options), message);
  await fails({ intents: ["guilds", "guildMessages"] }, /"messageContent" intent/);
  await fails({ intents: ["guildMessages", "messageContent"] }, /"guilds" intent/);
  await fails({ intents: ["guilds"] }, /"guildMessages" or/);
  await fails({ cache: false }, /the cache/);
  assert.throws(() => new Client("x", { intents: [], prefix: "" }), AypaError);
  const mentions = await start(t, roll, { intents: ["guilds", "guildMessages"], prefix: undefined });
  assert.deepEqual(await mentions.say(`<@${mentions.client.user.id}> roll 6`), ["Up to 6"]);
});

test("commandRun tells how each command went", async (t) => {
  const runs = [];
  const commands = [
    { name: "good", run: (i) => i.reply("ok") },
    { name: "wait", run: (i) => i.reply("ok"), cooldown: 9 },
    { name: "quiet", run() {} },
    { name: "bad", run() { throw new Error("oops"); } },
    { name: "asks", run: async (i) => void (await i.confirm("Sure?")) },
  ];
  const { bot, client } = await start(t, commands);
  client.on("commandRun", (run) => runs.push(run));
  await bot.command("good");
  await bot.message("!good");
  await bot.command("wait");
  await bot.command("wait");
  await bot.command("quiet");
  await assert.rejects(bot.command("bad"), /oops/);
  assert.deepEqual(runs.map(({ name, typed, result }) => [name, typed, result]), [
    ["good", false, "done"], ["good", true, "done"], ["wait", false, "done"], ["wait", false, "refused"], ["quiet", false, "done"], ["bad", false, "failed"],
  ]);
  assert.equal(runs[5].error.message, "oops");
  assert.equal(runs[0].error, undefined);
  assert.equal(runs[4].answeredAfter, null);
  assert.ok(runs[0].answeredAfter >= 0 && runs[0].duration >= runs[0].answeredAfter);
  assert.equal(runs[0].interaction.user.id, bot.tester.id);
  await bot.command("asks");
  assert.equal(runs.length, 6);
  await bot.click("Yes");
  assert.equal(runs.length, 7);
});
