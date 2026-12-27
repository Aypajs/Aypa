// Type checks only; never run.
import {
  Client,
  row,
  button,
  select,
  type RawAttachment,
  type ComponentInteraction,
  type Message,
  type User,
  type Choice,
} from "../../dist/index.js";
type Eq<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const is = <T extends true>() => {};
const client = new Client("x", { intents: [] });
client.command({
  name: "roll",
  description: "d",
  options: {
    sides: { type: "integer", description: "d", required: true },
    color: { type: "string", description: "d", choices: ["red", { name: "Blue", value: "blue" }] },
    who: { type: "user", description: "d" },
    city: {
      type: "string",
      description: "d",
      required: true,
      autocomplete: (text, i) => {
        is<Eq<typeof text, string>>();
        i.focused;
        return [text];
      },
    },
  },
  async run(interaction, { sides, color, who, city }) {
    is<Eq<typeof sides, number>>();
    is<Eq<typeof color, "red" | "blue" | undefined>>();
    is<Eq<typeof who, User | undefined>>();
    is<Eq<typeof city, string>>();
    await interaction.reply({
      content: "x",
      ephemeral: true,
      components: [row(button({ id: "a", label: "A" })), row(select({ id: "s", options: ["1"] }))],
    });
  },
});
client.command({
  name: "plain",
  description: "d",
  run(i, o) {
    i.commandName;
    is<Eq<keyof typeof o, never>>();
  },
});
client.command({ type: "user", name: "Info", run: (i, user) => i.reply(user.tag) });
client.command({ type: "message", name: "Report", run: (i, m) => i.reply(m.content) });
client.component("a:*", (i, rest) => i.update(rest + i.message.id)).form("m", (i) => i.reply(i.fields.x ?? ""));
// @ts-expect-error unknown option type
client.command({ name: "x", description: "d", options: { a: { type: "nope", description: "" } }, run() {} });
// @ts-expect-error editing cannot make a message ephemeral
client.component("b", (i) => i.editReply({ content: "", ephemeral: true }));
// @ts-expect-error description is required
client.command({ name: "x", run() {} });
export type _ = Choice<string>;
import type { Member, Role, Channel, Guild } from "../../dist/index.js";
import { Permissions } from "../../dist/index.js";
client.command({
  name: "timeout",
  description: "d",
  guildOnly: true,
  defaultMemberPermissions: Permissions.ModerateMembers | Permissions.KickMembers,
  options: {
    member: { type: "member", description: "d", required: true },
    role: { type: "role", description: "d", required: true },
    channel: { type: "channel", description: "d" },
  },
  async run(interaction, { member, role, channel }) {
    is<Eq<typeof member, Member | undefined>>();
    is<Eq<typeof role, Role>>();
    is<Eq<typeof channel, Channel | undefined>>();
    is<Eq<typeof interaction.guild, Guild | null>>();
    is<Eq<typeof interaction.member, Member | null>>();
    if (!member) return interaction.reply("x");
    await member.timeout({ minutes: 10 });
  },
});
client.command({ name: "p", description: "d", defaultMemberPermissions: ["BanMembers"], run() {} });
client.on("channelUpdate", (channel, old) => {
  is<Eq<typeof old, Channel | undefined>>();
  channel.name;
});
client.on("reactionAdd", (r) => {
  r.member?.addRole("1");
});
// @ts-expect-error unknown permission
client.on("memberAdd", (m) => m.can("Fly"));
// @ts-expect-error read-only
client.guilds.delete("1");
// @ts-expect-error internal
client.allowedMentions;
client.setStatus({ type: "watching", text: "x" });
client.command({
  name: "conv",
  description: "d",
  async run(i) {
    const click = await i.waitForClick({ seconds: 1, filter: (c) => c.customId === "a" });
    is<Eq<typeof click, ComponentInteraction | undefined>>();
    const m = await i.channel?.waitForMessage({ userId: i.user.id });
    is<Eq<typeof m, Message | undefined>>();
    const r = await client.waitFor("reactionAdd", { filter: (x) => x.emoji === "a" });
    r?.member;
    const old = await client.waitFor("roleUpdate", { filter: (now, before) => now.name !== before?.name });
    is<Eq<typeof old, Role | undefined>>();
    const form = await i.askForm({
      title: "t",
      fields: {
        why: { label: "w" },
        size: { type: "select", label: "s", options: ["a"] },
        who: { type: "user", label: "w" },
        pic: { type: "file", label: "p" },
      },
    });
    if (!form) return;
    is<Eq<typeof form.fields.why, string>>();
    is<Eq<typeof form.values.size, string[]>>();
    is<Eq<typeof form.files.pic, RawAttachment[]>>();
    is<Eq<keyof typeof form.values, "size" | "who">>();
    await form.reply("x");
    // @ts-expect-error not a text field
    form.fields.size;
  },
});
client.form("m", (i) => {
  i.values.x?.[0];
  i.files.y?.[0]?.url;
});
// @ts-expect-error ready has nothing to wait for
client.waitFor("ready");
import {
  Webhook,
  WebhookMessage,
  container,
  text,
  section,
  thumbnail,
  separator,
  gallery,
  file,
} from "../../dist/index.js";
new Client("t", { intents: [], shards: 2 });
new Client("t", { intents: [], shards: { total: 4, ids: [0] } });
new Client("t", { intents: [], shards: "auto" });
client.on("disconnect", ({ shard }) => shard.toFixed());
const hook = new Webhook(process.env.X);
const hm = await hook.send({
  username: "x",
  layout: [
    container({ color: 1 }, [
      text("a"),
      section("b", thumbnail("c")),
      separator(),
      gallery("a"),
      file("b"),
      row(button({ id: "a" })),
    ]),
  ],
});
is<Eq<typeof hm, WebhookMessage>>();
await hm.edit("x");
// @ts-expect-error webhooks cannot reply
hook.send({ replyTo: "1" });
// @ts-expect-error containers cannot be nested
container([container([])]);
// @ts-expect-error internal
new Webhook({ id: "1" }, client);
import type { Emoji, Invite, VoiceState } from "../../dist/index.js";
export async function v06(guild: Guild, message: Message) {
  await guild.createScheduledEvent({ name: "a", startsAt: new Date(), channelId: "1" });
  await guild.createScheduledEvent({ name: "a", startsAt: new Date(), endsAt: new Date(), location: "x" });
  // @ts-expect-error a place needs an end
  await guild.createScheduledEvent({ name: "a", startsAt: new Date(), location: "x" });
  // @ts-expect-error it has to be somewhere
  await guild.createScheduledEvent({ name: "a", startsAt: new Date() });
  // @ts-expect-error unknown action
  await guild.fetchAuditLog({ action: "kick" });
  const p = await client.waitFor("voiceChange");
  is<Eq<NonNullable<typeof p>["after"], VoiceState | null>>();
  const i = await client.waitFor("inviteCreate");
  is<Eq<typeof i, Invite | undefined>>();
  is<Eq<typeof guild.emojis, Emoji[]>>();
  message.poll?.answers[0]?.votes?.toFixed();
}
client.command({
  name: "t",
  description: "d",
  nameTranslations: { de: "x" },
  options: {
    c: {
      type: "string",
      description: "d",
      required: true,
      choices: [{ name: "Red", value: "red", nameTranslations: { de: "Rot" } }],
    },
  },
  run(_, { c }) {
    is<Eq<typeof c, "red">>();
  },
});
// @ts-expect-error unknown language
client.command({ name: "t", description: "d", nameTranslations: { xx: "x" }, run() {} });
// @ts-expect-error interactions cannot send stickers
client.component("s", (i) => i.reply({ stickerIds: ["1"] }));
import { AppEmoji, CooldownError, UserError, collapsible, overflow } from "../../dist/index.js";
import type { AutoModRule, Channel as Ch, CommandCheck, DeletedThread, ForumTag } from "../../dist/index.js";
const isDJ: CommandCheck = (i) => i.member?.roleIds.includes("1") || "Only for DJs";
client.command({
  name: "rules",
  description: "d",
  checks: [isDJ, async () => true],
  cooldown: { seconds: 5, per: "guild" },
  options: { f: { type: "attachment", description: "d", fileTypes: ["image"], required: true } },
  async run(i, { f }) {
    is<Eq<typeof f, RawAttachment>>();
    const form = await i.askForm({
      title: "t",
      fields: {
        t: { label: "t" },
        r: { type: "radio", label: "r", options: ["a", "b"] },
        ro: { type: "radio", label: "r", options: ["a", "b"], required: false },
        cs: { type: "checkboxes", label: "c", options: ["a"] },
        c: { type: "checkbox", label: "c" },
        col: { type: "color", label: "c" },
        colo: { type: "color", label: "c", required: false },
        f: { type: "file", label: "f", fileTypes: [".pdf"] },
        s: { type: "role", label: "s" },
      },
    });
    if (!form) throw new UserError("Too late");
    is<Eq<typeof form.fields.t, string>>();
    is<Eq<typeof form.fields.r, string>>();
    is<Eq<typeof form.fields.ro, string | undefined>>();
    is<Eq<keyof typeof form.fields, "t" | "r" | "ro">>();
    is<Eq<keyof typeof form.values, "cs" | "s">>();
    is<Eq<typeof form.checked, { c: boolean }>>();
    is<Eq<typeof form.colors.col, number>>();
    is<Eq<typeof form.colors.colo, number | undefined>>();
    is<Eq<keyof typeof form.files, "f">>();
  },
});
client.form("m2", (i) => {
  is<Eq<typeof i.checked, Record<string, boolean>>>();
  i.colors.x?.toFixed();
});
client.component("q", (i) =>
  // @ts-expect-error a single checkbox cannot be required
  i.showForm({ id: "a", title: "t", fields: { a: { type: "checkbox", label: "a", required: true } } }),
);
// @ts-expect-error a check has to decide
client.command({ name: "c", description: "d", checks: [() => {}], run() {} });
new Client("t", {
  intents: [],
  errorReply: (e, i) => (e instanceof CooldownError ? null : { content: i.locale, ephemeral: true }),
});
new Client("t", {
  intents: [],
  errorReply(e) {
    console.log(e);
  },
});
export async function v07(guild: Guild, forum: Ch, message: Message) {
  await forum.send({
    layout: [
      container([collapsible({ label: "a", parts: [text("b")] })]),
      section("a", overflow({ id: "a", label: "b" })),
      row(overflow({ items: [{ url: "x", label: "y" }] }), button({ id: "a" })),
    ],
  });
  // @ts-expect-error collapsibles cannot contain each other
  collapsible({ label: "a", parts: [collapsible()] });
  is<Eq<typeof forum.availableTags, ForumTag[]>>();
  await forum.edit({ availableTags: [...forum.availableTags, { name: "x" }], tagIds: ["1"], pinned: true });
  const d = await client.waitFor("threadDelete");
  is<Eq<typeof d, DeletedThread | undefined>>();
  const u = await client.waitFor("threadUpdate");
  is<Eq<typeof u, Ch | undefined>>();
  const rule = await guild.createAutoModRule({ name: "a", trigger: "mentions", mentionLimit: 4 });
  is<Eq<typeof rule, AutoModRule>>();
  // @ts-expect-error the trigger cannot be changed
  await rule.edit({ trigger: "spam" });
  // @ts-expect-error bots' emojis have no roles
  await client.createEmoji({ name: "a", image: new Uint8Array(), roles: [] });
  const e = await client.fetchEmojis();
  is<Eq<typeof e, AppEmoji[]>>();
  const b = await guild.banMany(["1"]);
  is<Eq<typeof b, { banned: string[]; failed: string[] }>>();
  await message.publish();
}
client.command({
  name: "ft",
  // @ts-expect-error extensions start with a dot
  description: "d",
  options: { f: { type: "attachment", description: "d", fileTypes: ["pdf"] } },
  run() {},
});
import { Client as C8, type Setup, type Sound, type Stage, type MediaWarning } from "../../dist/index.js";
export const setup: Setup = (client) =>
  client.command({
    name: "a",
    description: "b",
    options: { n: { type: "integer", description: "c", required: true } },
    run: async (i, { n }) => {
      const x: number = n;
      await i.pages([String(x), { layout: [] }], { seconds: 1 });
      const ok: boolean = await i.confirm("?", { danger: true });
      return ok;
    },
  });
export async function v08(c: C8) {
  const c2 = new C8("t", { publicKey: "x" });
  const r: Response = await c2.handleRequest(new Request("http://x"), { waitUntil: (p: Promise<unknown>) => void p });
  await c.load(new URL("./x", import.meta.url));
  const s: Sound[] = await c.fetchDefaultSounds();
  const ch = await c.fetchChannel("1");
  await ch.playSound(s[0]!);
  const st: Stage = await ch.startStage({ topic: "a" });
  c.on("messageCreate", (m) => {
    const w: MediaWarning[] = m.mediaWarnings;
    return [w, r, st];
  });
  // @ts-expect-error a gradient has two colors
  await (await c.fetchGuild("1")).createRole({ name: "a", color: [1, 2, 3] });
}
import { command, event, component, form } from "../../dist/index.js";
import { voice, type Voice, type Player } from "../../dist/voice/index.js";
{
  const a: Setup = command({
    name: "ban",
    category: "m",
    description: "d",
    ownerOnly: true,
    botPermissions: ["BanMembers"],
    cooldown: { seconds: 1, uses: 3 },
    options: {
      n: { type: "integer", description: "d", required: true },
      c: { type: "string", description: "d", choices: ["a", "b"] },
    },
    async run(i, { n, c }) {
      is<Eq<typeof n, number>>();
      is<Eq<typeof c, "a" | "b" | undefined>>();
      is<Eq<typeof i.client, Client>>();
    },
  });
  const b = command({
    type: "user",
    name: "W",
    run(i, u) {
      is<Eq<typeof u, User>>();
    },
  });
  const d = command({
    name: "p",
    description: "p",
    run: (i, o) => {
      is<Eq<keyof typeof o, never>>();
    },
  });
  const e: Setup = event({
    name: "memberAdd",
    async run(c, m) {
      is<Eq<typeof c, Client>>();
      m.user.id;
    },
  });
  event({
    name: "messageCreate",
    once: true,
    run(c, m) {
      is<Eq<typeof m, Message>>();
    },
  });
  const l: Setup[] = [
    a,
    b,
    d,
    e,
    component("x", (i, r) => {
      is<Eq<typeof i, ComponentInteraction>>();
      r.length;
    }),
    form("f", (i) => {
      i.fields;
    }),
  ];
  void l;
  // @ts-expect-error unknown permission
  command({ name: "x", description: "x", botPermissions: ["Nope"], run() {} });
  // @ts-expect-error unknown event
  event({ name: "nope", run() {} });
  const au = client.use(voice());
  is<Eq<typeof au, Voice>>();
  const n = client.use({ name: "z", setup: () => 5 });
  is<Eq<typeof n, number>>();
  (p: Player) => p.on("trackStart", (t) => t.title?.length);
}

// 1.1: what is remembered, events with the old version, helpers
import { imageURL, time, type Member as M11, type Message as Msg11, type Presence } from "../../dist/index.js";
new Client("t", { intents: [], cache: { members: true, messages: 100, presences: true } });
// @ts-expect-error messages need a number
new Client("t", { intents: [], cache: { messages: true } });
client.on("memberUpdate", (now, old) => is<Eq<typeof old, M11 | undefined>>());
client.on("messageDelete", ({ message }) => is<Eq<typeof message, Msg11 | undefined>>());
client.on("presenceUpdate", (now, old) => {
  is<Eq<typeof old, Presence | undefined>>();
  if (now.status === "dnd" && now.devices.mobile) now.activities[0]?.type satisfies "playing" | string | null | undefined;
});
const fixed: string = imageURL("https://cdn.discordapp.com/a.png", { size: 512 });
const maybe: string | null = imageURL(fixed as string | null, { format: "webp" });
time(new Date(), "relative") + maybe;
// @ts-expect-error not one of Discord's sizes
imageURL(fixed, { size: 500 });

// 1.2: aypa/testing
import { testBot, type TestReply } from "../../dist/testing/index.js";
export async function tested(): Promise<void> {
  const bot = await testBot(client, { botPermissions: ["BanMembers"], timeout: 1 });
  const reply = await bot.command("ban", { by: bot.owner, options: { member: bot.tester, days: 1 } });
  is<Eq<typeof reply, TestReply>>();
  await bot.select("color", ["red", bot.addRole({ name: "x" })]);
  bot.answer("GET", "/guilds/*/invites", () => []);
  await bot.event("CHANNEL_PINS_UPDATE", { channel_id: bot.channel.id });
  // @ts-expect-error not an event of Discord
  await bot.event("NOPE", {});
}
