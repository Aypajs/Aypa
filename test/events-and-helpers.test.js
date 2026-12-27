// Events and helpers that came with version 1.1.
import test from "node:test";
import assert from "node:assert/strict";
import { AutoModRule, Client, imageURL, time, User } from "../dist/index.js";
import { fake, until } from "./fake.js";

const G = "900";

test("events arrive with easy names", async (t) => {
  const server = await fake();
  const client = new Client("t", { intents: ["guildIntegrations"], rest: { baseURL: server.base } });
  t.after(() => (client.close(), server.close()));
  await client.connect();
  const got = [];
  const cases = [
    ["AUTO_MODERATION_RULE_CREATE", { id: "1", name: "Rule", guild_id: G }, "autoModRuleCreate"],
    ["AUTO_MODERATION_RULE_UPDATE", { id: "1", name: "Rule", guild_id: G }, "autoModRuleUpdate"],
    ["AUTO_MODERATION_RULE_DELETE", { id: "1", name: "Rule", guild_id: G }, "autoModRuleDelete"],
    [
      "THREAD_MEMBERS_UPDATE",
      { id: "7", guild_id: G, member_count: 3, added_members: [{ user_id: "5" }] },
      "threadMembersUpdate",
      { threadId: "7", guildId: G, memberCount: 3, addedIds: ["5"], removedIds: [] },
    ],
    [
      "GUILD_SCHEDULED_EVENT_USER_ADD",
      { guild_scheduled_event_id: "3", user_id: "5", guild_id: G },
      "scheduledEventUserAdd",
      { eventId: "3", userId: "5", guildId: G },
    ],
    [
      "GUILD_SCHEDULED_EVENT_USER_REMOVE",
      { guild_scheduled_event_id: "3", user_id: "5", guild_id: G },
      "scheduledEventUserRemove",
      { eventId: "3", userId: "5", guildId: G },
    ],
    [
      "VOICE_CHANNEL_EFFECT_SEND",
      { channel_id: "8", guild_id: G, user_id: "5", emoji: { id: null, name: "👍" } },
      "voiceEffect",
      { userId: "5", channelId: "8", guildId: G, emoji: "👍", soundId: null },
    ],
    [
      "VOICE_CHANNEL_EFFECT_SEND",
      { channel_id: "8", guild_id: G, user_id: "5", emoji: null, sound_id: 1 },
      "voiceEffect",
      { userId: "5", channelId: "8", guildId: G, emoji: null, soundId: "1" },
    ],
    [
      "VOICE_CHANNEL_START_TIME_UPDATE",
      { id: "8", guild_id: G, voice_start_time: 60 },
      "voiceStartUpdate",
      { channelId: "8", guildId: G, startedAt: new Date(60_000) },
    ],
    [
      "VOICE_CHANNEL_START_TIME_UPDATE",
      { id: "8", guild_id: G, voice_start_time: null },
      "voiceStartUpdate",
      { channelId: "8", guildId: G, startedAt: null },
    ],
    [
      "INTEGRATION_DELETE",
      { id: "4", guild_id: G, application_id: "77" },
      "integrationDelete",
      { id: "4", guildId: G, applicationId: "77" },
    ],
    ["WEBHOOKS_UPDATE", { guild_id: G, channel_id: "8" }, "webhooksUpdate", { guildId: G, channelId: "8" }],
    [
      "APPLICATION_COMMAND_PERMISSIONS_UPDATE",
      { id: "77", application_id: "77", guild_id: G, permissions: [{ id: "5", type: 2, permission: false }] },
      "commandPermissionsUpdate",
      { guildId: G, commandId: null, permissions: [{ id: "5", type: "user", allowed: false }] },
    ],
  ];
  for (const name of new Set(cases.map(([, , name]) => name))) client.on(name, (data) => got.push([name, data]));
  cases.forEach(([name, data], i) => server.conns[0].send(0, data, i + 2, name));
  await until(() => got.length === cases.length);
  cases.forEach(([, , name, expected], i) => {
    assert.equal(got[i][0], name);
    if (expected) assert.deepEqual(got[i][1], expected);
    else assert.ok(got[i][1] instanceof AutoModRule);
  });

  const integration = {
    id: "4",
    name: "Bot",
    type: "discord",
    enabled: true,
    account: { id: "1", name: "Bot" },
    application: { id: "77" },
    guild_id: G,
  };
  server.conns[0].send(0, integration, 30, "INTEGRATION_CREATE");
  const { raw, ...rest } = await client.waitFor("integrationCreate");
  assert.deepEqual(rest, { id: "4", guildId: G, name: "Bot", type: "discord", enabled: true, applicationId: "77" });
});

test("the bot's own changes, and a connection that is back", async (t) => {
  const server = await fake();
  const client = new Client("t", { intents: ["guilds"], rest: { baseURL: server.base } });
  t.after(() => (client.close(), server.close()));
  await client.connect();
  const name = client.user.username;
  server.conns[0].send(0, { id: client.user.id, username: "New", discriminator: "0" }, 2, "USER_UPDATE");
  const [now, old] = await new Promise((resolve) => client.once("botUpdate", (...args) => resolve(args)));
  assert.deepEqual([old.username, now.username, client.user.username], [name, "New", "New"]);
  const back = client.waitFor("resume", { seconds: 10 });
  server.conns[0].send(7, null);
  assert.deepEqual(await back, { shard: 0 });
});

test("waiting for an event tells which intent is missing", async () => {
  const client = new Client("t", { intents: ["guilds"] });
  await assert.rejects(client.waitFor("presenceUpdate"), /guildPresences intent/);
  await assert.rejects(client.waitFor("webhooksUpdate"), /guildWebhooks intent/);
});

test("time()", () => {
  const date = new Date("2021-04-20T16:20:30.900Z");
  assert.equal(time(date), "<t:1618935630:f>");
  assert.equal(time(date.getTime(), "relative"), "<t:1618935630:R>");
  assert.throws(() => time(new Date("no")), /valid date/);
  assert.throws(() => time(date, "R"), /Unknown time style/);
});

test("imageURL()", () => {
  const cdn = "https://cdn.discordapp.com";
  assert.equal(imageURL(`${cdn}/avatars/1/abc.png`, { size: 512 }), `${cdn}/avatars/1/abc.png?size=512`);
  assert.equal(
    imageURL(`${cdn}/avatars/1/a_b.gif`, { size: 64, format: "webp" }),
    `${cdn}/avatars/1/a_b.webp?animated=true&size=64`,
  );
  assert.equal(imageURL(`${cdn}/avatars/1/a_b.gif`, { format: "png" }), `${cdn}/avatars/1/a_b.png`);
  assert.equal(imageURL(`${cdn}/embed/avatars/1.png`, { format: "webp" }), `${cdn}/embed/avatars/1.png`);
  assert.equal(imageURL(null, { size: 512 }), null);
  assert.throws(() => imageURL(`${cdn}/a.png`, { size: 500 }), /one of 16, 32/);
  assert.equal(new User({ id: "1", username: "a", banner: "a_x" }).bannerURL, `${cdn}/banners/1/a_x.gif`);
  assert.equal(new User({ id: "1", username: "a" }).bannerURL, null);
});

test("followers, voice regions, widget and preview", async (t) => {
  const answers = {
    "POST /channels/8/followers": { channel_id: "8", webhook_id: "44" },
    "GET /voice/regions": [{ id: "us-east", name: "US East", optimal: true, deprecated: false, custom: false }],
    "GET /guilds/900/regions": [],
    "GET /guilds/900/preview": {
      id: G,
      name: "Home",
      description: null,
      icon: "a_i",
      approximate_member_count: 9,
      approximate_presence_count: 4,
    },
    "GET /guilds/900/widget": { enabled: false, channel_id: null },
    "PATCH /guilds/900/widget": { enabled: true, channel_id: "8" },
    "GET /guilds/900/widget.json": {
      id: G,
      name: "Home",
      instant_invite: null,
      presence_count: 1,
      channels: [{ id: "9", name: "Voice", position: 0 }],
      members: [{ id: "0", username: "ann", avatar_url: "https://x", status: "idle" }],
    },
    "GET /channels/8": { id: "8", type: 5, guild_id: G, rtc_region: "us-east" },
    "PATCH /channels/8": { id: "8", type: 2, guild_id: G },
    "GET /guilds/900?with_counts=true": { id: G, name: "Home", roles: [], emojis: [] },
  };
  const server = await fake((request, send) => send(200, answers[`${request.method} ${request.url}`]));
  t.after(() => server.close());
  const client = new Client("t", { intents: 0, rest: { baseURL: server.base } });
  const last = () => server.requests.at(-1);

  const channel = await client.fetchChannel("8");
  assert.equal(channel.voiceRegion, "us-east");
  assert.equal(await channel.addFollower("70", "news"), "44");
  assert.deepEqual(JSON.parse(last().body), { webhook_channel_id: "70" });
  assert.equal(last().headers["x-audit-log-reason"], "news");
  await channel.edit({ voiceRegion: null });
  assert.deepEqual(JSON.parse(last().body), { rtc_region: null });

  assert.deepEqual(await client.fetchVoiceRegions(), [
    { id: "us-east", name: "US East", optimal: true, deprecated: false },
  ]);
  const { raw, ...preview } = await client.fetchGuildPreview(G);
  assert.deepEqual(preview, {
    id: G,
    name: "Home",
    description: null,
    iconURL: `https://cdn.discordapp.com/icons/${G}/a_i.gif`,
    memberCount: 9,
    onlineCount: 4,
  });
  assert.deepEqual(await client.fetchWidget(G), {
    guildId: G,
    name: "Home",
    inviteURL: null,
    onlineCount: 1,
    members: [{ name: "ann", avatarURL: "https://x", status: "idle" }],
    channels: [{ id: "9", name: "Voice" }],
  });

  const guild = await client.fetchGuild(G);
  assert.deepEqual(await guild.fetchVoiceRegions(), []);
  assert.deepEqual(await guild.fetchWidgetSettings(), { enabled: false, channelId: null });
  assert.deepEqual(await guild.editWidget({ enabled: true, channelId: "8" }), { enabled: true, channelId: "8" });
  assert.deepEqual(JSON.parse(last().body), { enabled: true, channel_id: "8" });
});
