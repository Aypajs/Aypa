import test from "node:test";
import assert from "node:assert/strict";
import { inspect } from "node:util";
import {
  Client,
  Webhook,
  AypaError,
  button,
  container,
  file,
  gallery,
  row,
  section,
  separator,
  text,
  thumbnail,
} from "../dist/index.js";
import { fake, until } from "./fake.js";
const ID = "223704706495545344",
  TOKEN = "3d89bb75-SECRET_x",
  URL_ = `https://discord.com/api/webhooks/${ID}/${TOKEN}`,
  CH = "600000000000000001",
  MSG = "500000000000000009";
const U = { id: "80351110224678912", username: "u", discriminator: "0", avatar: null };
const M = { id: MSG, channel_id: CH, content: "hi", author: U, embeds: [], attachments: [] };
const raw = {
  id: ID,
  type: 1,
  name: "n",
  avatar: null,
  channel_id: CH,
  guild_id: "1",
  application_id: null,
  token: TOKEN,
  url: URL_,
};
const run = (name, fn, handler) =>
  test(name, { timeout: 20000 }, async () => {
    const s = await fake(
      handler ??
        ((q, send) =>
          q.method === "DELETE"
            ? send(204)
            : send(
                200,
                q.url.includes("/messages/") || q.url.includes("wait=true") || q.url.endsWith("/messages")
                  ? M
                  : q.url.endsWith("/webhooks") && q.method === "GET"
                    ? [raw, { ...raw, token: undefined, url: undefined }]
                    : q.url.includes("/webhooks")
                      ? raw
                      : { id: CH, type: 0, name: "c" },
              )),
    );
    const last = () => {
      const r = s.requests.at(-1);
      let body;
      try {
        body = JSON.parse(r.body);
      } catch {
        body = r.body;
      }
      return [r.method, r.url, body, r.headers];
    };
    const rest = { baseURL: s.base, retries: 0 };
    const c = new Client("tok", { intents: [], rest, allowedMentions: { users: false } });
    try {
      await fn({ s, last, rest, c });
    } finally {
      c.close();
      s.close();
    }
  });
const P = `/webhooks/${ID}/${TOKEN}`;
run("from a URL: send, edit, delete, no bot token", async ({ last, rest }) => {
  const w = new Webhook(URL_, { rest });
  let m = await w.send("hi");
  let [method, url, body, h] = last();
  assert.deepEqual([method, url], ["POST", `${P}?wait=true`]);
  assert.equal(h.authorization, undefined);
  assert.deepEqual(body.allowed_mentions.parse, ["roles", "users"]);
  m = await w.send({
    content: "x",
    username: "R",
    avatarURL: "https://a",
    threadId: "77",
    components: [row(button({ url: "https://x", label: "l" }))],
  });
  [, url, body] = last();
  assert.match(url, /wait=true&thread_id=77&with_components=true/);
  assert.equal(body.username, "R");
  assert.equal(body.avatar_url, "https://a");
  await m.edit("y");
  assert.deepEqual(last().slice(0, 2), ["PATCH", `${P}/messages/${MSG}?thread_id=77`]);
  await m.delete();
  assert.deepEqual(last().slice(0, 2), ["DELETE", `${P}/messages/${MSG}?thread_id=77`]);
  const post = await w.send({ content: "x", threadName: "T", tagIds: ["1"] });
  assert.equal(last()[2].thread_name, "T");
  await post.edit("z");
  assert.match(last()[1], new RegExp(`thread_id=${CH}`));
  assert.equal((await w.fetchMessage(MSG)).content, "hi");
  await w.send({ files: [{ name: "a.txt", data: "z" }] });
  assert.match(String(last()[2]), /a\.txt/);
  await w.edit({ name: "q", avatar: new Uint8Array([0x89, 1]) });
  assert.deepEqual(last().slice(0, 3), ["PATCH", P, { name: "q", avatar: "data:image/png;base64,iQE=" }]);
  await w.edit({ avatar: null });
  assert.equal(last()[2].avatar, null);
  await assert.rejects(w.edit({ channelId: "1" }), /cannot be moved/);
  await assert.rejects(w.edit({ avatar: new Uint8Array([1]) }), /PNG/);
  await w.delete();
  assert.deepEqual(last().slice(0, 2), ["DELETE", P]);
});
run("from a channel or server", async ({ last, c }) => {
  const ch = await c.fetchChannel(CH);
  const w = await ch.createWebhook({ name: "n", avatar: new Uint8Array([0xff, 0xd8]), reason: "why" });
  assert.deepEqual(last().slice(0, 3), [
    "POST",
    `/channels/${CH}/webhooks`,
    { name: "n", avatar: "data:image/jpeg;base64,/9g=" },
  ]);
  assert.equal(last()[3]["x-audit-log-reason"], "why");
  assert.equal(w.url, URL_);
  assert.equal(w.channelId, CH);
  await w.send("hi");
  assert.deepEqual(last()[2].allowed_mentions.parse, ["roles"], "client defaults");
  const moved = await w.edit({ channelId: "9" });
  assert.deepEqual(last().slice(0, 3), ["PATCH", `/webhooks/${ID}`, { channel_id: "9" }]);
  assert.ok(moved instanceof Webhook);
  await w.delete("bye");
  assert.equal(last()[1], `/webhooks/${ID}`);
  const [, foreign] = await ch.fetchWebhooks();
  assert.equal(foreign.url, null);
  await assert.rejects(foreign.send("x"), /another app/);
  for (const x of [w, foreign, new Webhook(URL_)])
    assert.ok(
      !inspect(x, { depth: 5, showHidden: true }).includes("SECRET") && !JSON.stringify(x).includes("SECRET"),
      "token stays out of logs",
    );
});
test("bad URLs do not show the token", () => {
  for (const u of [undefined, "", "https://discord.com/api/webhooks/1", "SECRET"])
    assert.throws(
      () => new Webhook(u),
      (e) => e instanceof AypaError && !e.message.includes("SECRET"),
    );
});
run(
  "errors do not show the token",
  async ({ rest }) => {
    await assert.rejects(new Webhook(URL_, { rest }).send("x"), (e) => !inspect(e).includes("SECRET"));
  },
  (q, send) => send(404, { message: "Unknown Webhook", code: 10015 }),
);
run("layouts", async ({ last, rest, c }) => {
  const layout = [
    container({ color: 1, spoiler: true }, [
      text("# a"),
      section(["b", "c"], thumbnail("https://x/y.png", { description: "d" })),
      section("e", button({ id: "i", label: "l" })),
      separator(),
      separator({ line: false, spacing: "large" }),
      gallery("p.png", { image: "https://x", spoiler: true }),
      file("r.txt"),
      row(button({ id: "k", label: "l" })),
    ]),
    container([text("z")]),
  ];
  await c.sendMessage(CH, { layout, flags: 4 });
  const [, , body] = last();
  assert.equal(body.flags, 4 | 32768);
  assert.ok(!("content" in body) && !("embeds" in body));
  assert.deepEqual(body.components, [
    {
      type: 17,
      accent_color: 1,
      spoiler: true,
      components: [
        { type: 10, content: "# a" },
        {
          type: 9,
          components: [
            { type: 10, content: "b" },
            { type: 10, content: "c" },
          ],
          accessory: { type: 11, media: { url: "https://x/y.png" }, description: "d" },
        },
        {
          type: 9,
          components: [{ type: 10, content: "e" }],
          accessory: { type: 2, style: 2, custom_id: "i", label: "l" },
        },
        { type: 14 },
        { type: 14, divider: false, spacing: 2 },
        { type: 12, items: [{ media: { url: "attachment://p.png" } }, { media: { url: "https://x" }, spoiler: true }] },
        { type: 13, file: { url: "attachment://r.txt" } },
        { type: 1, components: [{ type: 2, style: 2, custom_id: "k", label: "l" }] },
      ],
    },
    { type: 17, components: [{ type: 10, content: "z" }] },
  ]);
  await c.editMessage(CH, MSG, { layout });
  assert.equal(last()[2].content, null);
  assert.equal(last()[2].embeds, null);
  const m = await new Webhook(URL_, { rest }).send({ layout });
  assert.match(last()[1], /with_components=true/);
  await m.edit({ layout });
  assert.equal(last()[2].content, null);
  assert.match(last()[1], /with_components=true/);
  for (const extra of [{ content: "x" }, { embeds: [{}] }, { components: [row()] }])
    await assert.rejects(c.sendMessage(CH, { layout, ...extra }), /cannot have content/);
});
test("layout replies: ephemeral, waiting for a click, update", { timeout: 20000 }, async () => {
  const s = await fake((q, send) =>
    q.url.endsWith("with_response=true") ? send(200, { interaction: { response_message_id: MSG } }) : send(204),
  );
  const c = new Client("tok", { intents: [], rest: { baseURL: s.base, retries: 0 } });
  let got;
  const member = { user: U, roles: [], permissions: "0" },
    ix = (type, data, o) => ({
      id: "9" + type,
      application_id: "7",
      type,
      token: "t",
      guild_id: "1",
      channel: { id: CH },
      member,
      data,
      ...o,
    });
  c.command({
    name: "l",
    description: "d",
    async run(i) {
      await i.reply({ layout: [text("x"), row(button({ id: "a", label: "b" }))], ephemeral: true });
      got = await i.waitForClick();
      await got.update({ layout: [text("done")] });
    },
  });
  try {
    await c.connect();
    s.conns[0].send(0, ix(2, { id: "1", type: 1, name: "l" }), 2, "INTERACTION_CREATE");
    await until(() => s.requests.length === 2);
    assert.equal(JSON.parse(s.requests[1].body).data.flags, 32768 | 64);
    await new Promise((r) => setTimeout(r, 60));
    s.conns[0].send(0, ix(3, { custom_id: "a", component_type: 2 }, { message: M }), 3, "INTERACTION_CREATE");
    await until(() => s.requests.length === 3);
    const { data } = JSON.parse(s.requests[2].body);
    assert.equal(data.content, null);
    assert.equal(data.flags, 32768);
  } finally {
    c.close();
    s.close();
  }
});
