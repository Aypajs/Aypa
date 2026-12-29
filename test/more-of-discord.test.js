import test, { after } from "node:test";
import assert from "node:assert/strict";
import { testBot } from "../dist/testing/index.js";
import { Client, text, User, Webhook } from "../dist/index.js";

const client = new Client(undefined, { intents: ["guilds", "guildMessages"] });
client.command({ name: "say", description: "Says something", run: (i) => i.reply(answer) });
const bot = await testBot(client);
after(() => bot.close());
let answer;
const body = () => bot.requests.at(-1).body;

/** The smallest Ogg file with a header and a last page, which says where the audio ends. */
function opusFile(seconds, skipped = 312) {
  const page = (position, content) => {
    const head = Buffer.alloc(28);
    head.write("OggS");
    head.writeBigUInt64LE(BigInt(position), 6);
    head[26] = 1;
    head[27] = content.length;
    return Buffer.concat([head, content]);
  };
  const head = Buffer.alloc(19);
  head.write("OpusHead");
  head[8] = 1;
  head[9] = 1;
  head.writeUInt16LE(skipped, 10);
  return Buffer.concat([page(0, head), page(seconds * 48_000 + skipped, Buffer.from([0xf8, 0xff, 0xfe]))]);
}

test("silent messages and hidden previews", async () => {
  await bot.channel.send({ content: "a", silent: true, hidePreviews: true, flags: 1 << 20 });
  assert.equal(body().flags, 4096 | 4 | (1 << 20));
  const sent = await bot.channel.send({ layout: [text("a")], silent: true });
  assert.equal(body().flags, 32768 | 4096);
  await bot.channel.send("a");
  assert.ok(!("flags" in body()));

  await sent.edit({ layout: [text("b")], silent: true });
  assert.equal(body().flags, 32768, "an edit is never silent");
  const plain = await bot.channel.send("https://discord.com");
  await plain.edit("b");
  assert.ok(!("flags" in body()), "an edit leaves the previews alone");
  await plain.edit({ hidePreviews: false });
  assert.equal(body().flags, 0);
  await plain.edit({ hidePreviews: true });
  assert.equal(body().flags, 4);

  answer = { content: "a", silent: true, ephemeral: true };
  assert.equal((await bot.command("say")).message.raw.flags, 4096 | 64);
});

test("voice messages", async () => {
  await bot.channel.send({ voice: { data: opusFile(2.5) }, replyTo: undefined });
  assert.equal(body().flags, 8192);
  assert.deepEqual(body().attachments, [{ id: 0, filename: "voice-message.ogg", duration_secs: 2.5, waveform: "TQ==" }]);
  const [file] = bot.messages.at(-1).files;
  assert.deepEqual([file.name, file.data.type], ["voice-message.ogg", "audio/ogg"]);

  answer = { voice: { data: Buffer.from("ID3 something"), seconds: 1, loudness: [0, 1] }, ephemeral: true };
  const reply = await bot.command("say");
  assert.equal(reply.message.raw.flags, 8192 | 64);
  assert.equal(reply.files[0].data.type, "audio/mpeg");

  const voice = { data: opusFile(1) };
  const wrong = [
    [{ voice, content: "a" }, /anything else/],
    [{ voice, files: [{ name: "a", data: "a" }] }, /anything else/],
    [{ voice: { data: Buffer.from("ID3") } }, /how long/],
    [{ voice: { data: Buffer.from("text") } }, /OGG or MP3/],
    [{ voice: { ...voice, loudness: [2] } }, /from 0 to 1/],
  ];
  for (const [message, error] of wrong) await assert.rejects(async () => bot.channel.send(message), error);
  const sent = await bot.channel.send("a");
  await assert.rejects(async () => sent.edit({ voice }), /Send a new one/);
  await assert.rejects(new Webhook("https://discord.com/api/webhooks/1/a").send({ voice }), /Webhooks cannot/);
  await assert.rejects(bot.channel.createThread({ name: "a", message: { voice } }), /forum post/);
});

test("themes", async () => {
  const sent = await bot.channel.send({ theme: { colors: [0x5865f2, 0xff], angle: 90, mode: "midnight" } });
  assert.deepEqual(body().shared_client_theme, { colors: ["5865f2", "0000ff"], gradient_angle: 90, base_mix: 50, base_theme: 4 });
  assert.deepEqual(sent.theme, { colors: [0x5865f2, 0xff], angle: 90, strength: 50, mode: "midnight" });
  assert.equal((await bot.channel.send("a")).theme, null);
  await sent.reply({ theme: { colors: [1] } });
  assert.equal(body().message_reference.message_id, sent.id);

  const theme = { colors: [1] };
  await assert.rejects(async () => sent.edit({ theme }), /new message to a channel/);
  await assert.rejects(async () => bot.channel.send({ theme, layout: [text("a")] }), /layout/);
  await assert.rejects(async () => bot.channel.send({ theme: { colors: [] } }), /1 to 5/);
  await assert.rejects(async () => bot.channel.send({ theme: { ...theme, mode: "blue" } }), /Unknown theme mode/);
});

test("server tags", () => {
  const user = (primary_guild) => new User({ id: "1", username: "a", discriminator: "0", global_name: null, avatar: null, primary_guild }).serverTag;
  assert.deepEqual(user({ identity_guild_id: "5", identity_enabled: true, tag: "AYPA", badge: "abc" }), {
    text: "AYPA",
    guildId: "5",
    badgeURL: "https://cdn.discordapp.com/guild-tag-badges/5/abc.png",
  });
  for (const none of [undefined, null, { identity_guild_id: "5", identity_enabled: false, tag: "A", badge: null }]) assert.equal(user(none), null);
});

test("invites that open something", async () => {
  bot.answer("POST", "/channels/*/invites", ({ body: b }) => ({
    code: "abc",
    target_type: b.target_type,
    ...(b.target_application_id && { target_application: { id: b.target_application_id, name: "Game" } }),
    ...(b.target_user_id && { target_user: bot.tester.user.raw }),
  }));
  const activity = await bot.channel.createInvite({ activityId: "77" });
  assert.deepEqual([body().target_type, activity.activityId, activity.streamer], [2, "77", null]);
  const stream = await bot.channel.createInvite({ streamerId: bot.tester.id });
  assert.deepEqual([body().target_type, stream.activityId, stream.streamer.id], [1, null, bot.tester.id]);
  await bot.channel.createInvite();
  assert.ok(!("target_type" in body()));
  await assert.rejects(bot.channel.createInvite({ activityId: "1", streamerId: "2" }), /not both/);
});

test("search filters and forum tags", async () => {
  bot.answer("GET", "/guilds/*/messages/search", { messages: [], total_results: 0 });
  await client.guilds.get(bot.guildId).searchMessages({ content: "a b", wordDistance: 0, replyToUserIds: ["1"], replyToMessageIds: ["2"], fileNames: ["a.pdf"], embedTypes: ["gif"], embedSites: ["YouTube"] });
  const { query } = bot.requests.at(-1);
  const sent = Object.fromEntries(["slop", "replied_to_user_id", "replied_to_message_id", "attachment_filename", "embed_type", "embed_provider"].map((name) => [name, query[name]]));
  assert.deepEqual(sent, { slop: 0, replied_to_user_id: ["1"], replied_to_message_id: ["2"], attachment_filename: ["a.pdf"], embed_type: ["gif"], embed_provider: ["YouTube"] });

  const forum = await client.guilds.get(bot.guildId).createChannel({ name: "help", type: "forum", tagFilter: "all" });
  assert.deepEqual([body().default_tag_setting, forum.tagFilter], ["match_all", "all"]);
  assert.equal(bot.channel.tagFilter, null);
});

test("the app and its settings", async () => {
  const raw = {
    id: "77",
    name: "Aypa",
    icon: "abc",
    description: "A bot",
    bot_public: true,
    approximate_guild_count: 12,
    approximate_user_install_count: 3,
    integration_types_config: { 0: { oauth2_install_params: { scopes: ["bot"], permissions: "2048" } }, 1: {} },
    event_webhooks_status: 2,
    event_webhooks_types: ["APPLICATION_AUTHORIZED"],
  };
  bot.answer("GET", "/applications/@me", raw);
  bot.answer("PATCH", "/applications/@me", raw);
  const app = await client.fetchApp();
  assert.deepEqual([app.guildCount, app.userCount, app.public, app.iconURL, app.coverURL], [12, 3, true, "https://cdn.discordapp.com/app-icons/77/abc.png", null]);
  assert.deepEqual([app.serverInstall, app.userInstall, app.eventTypes], [{ scopes: ["bot"], permissions: 2048n }, { scopes: [], permissions: 0n }, ["APPLICATION_AUTHORIZED"]]);

  await client.editApp({ description: "New", installs: { server: { permissions: ["SendMessages", "BypassSlowmode"] } } });
  assert.deepEqual(body(), {
    description: "New",
    integration_types_config: { 0: { oauth2_install_params: { scopes: ["bot", "applications.commands"], permissions: 2 ** 11 + 2 ** 52 } } },
  });
  await client.editApp({ eventsURL: null, icon: null });
  assert.deepEqual(body(), { icon: null, event_webhooks_url: null, event_webhooks_status: 1 });
});
