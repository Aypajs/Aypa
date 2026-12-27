import test from "node:test";
import assert from "node:assert/strict";
import * as A from "../dist/index.js";
import { fake, until } from "./fake.js";
const { Client, button } = A;
const G = "900",
  ANN = "1",
  JOE = "2",
  CH = "8";
const run = (name, answer, fn) =>
  test(name, { timeout: 12000 }, async () => {
    const s = await fake(
      async (q, send) => {
        if (q.url === "/applications/@me") return send(200, { id: "77" });
        const a = await answer(q);
        if (a?.status) return send(a.status, a.body);
        a === undefined ? send(204) : send(200, a);
      },
      {
        guilds: [G],
        onIdentify: (c) => {
          s.ready(c);
          c.send(
            0,
            {
              id: G,
              name: "Home",
              owner_id: ANN,
              features: [],
              emojis: [],
              stickers: [],
              roles: [],
              member_count: 1,
              members: [],
              presences: [],
              voice_states: [],
              stage_instances: [],
              guild_scheduled_events: [],
              channels: [{ id: CH, type: 0, name: "t" }],
              threads: [],
            },
            2,
            "GUILD_CREATE",
          );
        },
      },
    );
    const c = new Client("tok", { intents: ["guilds"], rest: { baseURL: s.base, retries: 0 } });
    try {
      await c.connect();
      let n = 3;
      await fn({
        c,
        s,
        g: c.guilds.get(G),
        ch: c.channels.get(CH),
        last: () => s.requests.at(-1),
        push: (t, d) => s.conns.at(-1).send(0, d, n++, t),
      });
    } finally {
      c.close();
      s.close();
    }
  });
const msg = (id) => ({
  id,
  channel_id: CH,
  content: "hi",
  author: { id: JOE, username: "j" },
  embeds: [],
  attachments: [],
});
let tries = 0;
run(
  "search",
  (q) =>
    q.url.includes("content=never")
      ? { status: 202, body: { message: "Index", code: 110000, retry_after: 0.01 } }
      : tries++
        ? { total_results: 9, messages: [[msg("5")], [msg("6")]] }
        : { status: 202, body: { code: 110000, retry_after: 0.05 } },
  async ({ g, last }) => {
    const r = await g.searchMessages({
      content: "a b&c",
      channelIds: ["1", "2"],
      authorTypes: ["-bot"],
      has: ["link", "-image"],
      pinned: false,
      before: "7",
      sort: "oldest",
      limit: 5,
      offset: 10,
      linkHosts: ["x.com"],
      fileExtensions: ["pdf"],
      authorIds: [],
      mentionIds: ["3"],
      mentionedRoleIds: ["4"],
      nsfw: true,
      after: "1",
    });
    assert.equal(r.total, 9);
    assert.deepEqual(
      r.messages.map((m) => m.id),
      ["5", "6"],
    );
    assert.equal(typeof r.messages[0].reply, "function");
    const u = new URL("http://x" + last().url),
      p = u.searchParams;
    assert.equal(u.pathname, `/guilds/${G}/messages/search`);
    assert.deepEqual(
      [
        p.get("content"),
        p.getAll("channel_id"),
        p.getAll("author_type"),
        p.getAll("has"),
        p.get("pinned"),
        p.get("max_id"),
        p.get("min_id"),
        p.get("sort_by"),
        p.get("sort_order"),
        p.get("limit"),
        p.get("offset"),
        p.has("author_id"),
        p.get("link_hostname"),
        p.get("attachment_extension"),
        p.get("mentions"),
        p.get("mentions_role_id"),
        p.get("include_nsfw"),
      ],
      [
        "a b&c",
        ["1", "2"],
        ["-bot"],
        ["link", "-image"],
        "false",
        "7",
        "1",
        "timestamp",
        "asc",
        "5",
        "10",
        false,
        "x.com",
        "pdf",
        "3",
        "4",
        "true",
      ],
    );
    await assert.rejects(g.searchMessages({ content: "never" }), /still preparing/);
  },
);
run(
  "permissions",
  () => ({ permissions: "2251799813685248" }),
  async ({ g, ch, last }) => {
    for (const [f, url] of [
      [() => g.fetchMemberPermissions(JOE), `/guilds/${G}/permissions/member/2`],
      [() => g.fetchRolePermissions("5"), `/guilds/${G}/permissions/role/5`],
      [() => ch.fetchMemberPermissions(JOE), "/channels/8/permissions/member/2"],
      [() => ch.fetchRolePermissions("5", { implicit: false }), "/channels/8/permissions/role/5?implicit=false"],
    ]) {
      assert.equal(await f(), 2251799813685248n);
      assert.equal(last().url, url);
    }
  },
);
const tpl = {
  code: "abc",
  name: "N",
  description: "",
  usage_count: 3,
  creator_id: ANN,
  creator: { id: ANN, username: "a" },
  created_at: "2020-04-02T21:10:38+00:00",
  updated_at: "2020-05-01T17:57:38+00:00",
  source_guild_id: G,
  serialized_source_guild: {},
  is_dirty: true,
};
run(
  "templates",
  (q) => (q.method === "GET" && q.url.endsWith("/templates") ? [tpl] : q.method === "DELETE" ? undefined : tpl),
  async ({ c, g, last }) => {
    const [t] = await g.fetchTemplates();
    assert.deepEqual(
      [
        t.url,
        t.name,
        t.description,
        t.uses,
        t.guildId,
        t.creator.id,
        t.outdated,
        t.createdAt.getUTCFullYear(),
        t.syncedAt.getUTCMonth(),
      ],
      ["https://discord.new/abc", "N", null, 3, G, ANN, true, 2020, 4],
    );
    await g.createTemplate({ name: "A" });
    assert.deepEqual([last().method, last().body], ["POST", '{"name":"A"}']);
    await t.sync();
    assert.deepEqual([last().method, last().url], ["PUT", `/guilds/${G}/templates/abc`]);
    await t.edit({ description: null });
    assert.equal(last().body, '{"description":null}');
    await t.delete();
    assert.equal(last().method, "DELETE");
    for (const x of ["abc", "https://discord.new/abc", " https://discord.com/template/abc"]) {
      await c.fetchTemplate(x);
      assert.equal(last().url, "/guilds/templates/abc");
    }
  },
);
const sku = (id, type, flags) => ({ id, type, flags, application_id: "77", name: "P", slug: "p" }),
  ent = (o = {}) => ({ id: "e1", sku_id: "s1", application_id: "77", user_id: JOE, type: 8, deleted: false, ...o }),
  sub = {
    id: "1278078770116427839",
    user_id: JOE,
    sku_ids: ["s1"],
    entitlement_ids: [],
    renewal_sku_ids: null,
    current_period_start: "2024-08-27T19:48:44Z",
    current_period_end: "2024-09-27T19:48:44Z",
    status: 2,
    canceled_at: null,
  };
run(
  "shop",
  (q) =>
    q.url.endsWith("/skus")
      ? [sku("s0", 6, 128), sku("s1", 5, 132), sku("s2", 3, 0), sku("s3", 5, 256)]
      : q.url.includes("subscriptions")
        ? [sub]
        : q.url.includes("consume") || q.method === "DELETE"
          ? undefined
          : q.method === "POST"
            ? ent()
            : [ent(), ent({ guild_id: G, user_id: undefined })],
  async ({ c, last, push, s }) => {
    const ps = await c.fetchProducts();
    assert.deepEqual(
      ps.map((p) => [p.id, p.type, p.available, p.subscriber]),
      [
        ["s1", "subscription", true, "guild"],
        ["s2", "consumable", false, null],
        ["s3", "subscription", false, "user"],
      ],
    );
    assert.equal(ps[0].url, "https://discord.com/application-directory/77/store/s1");
    const es = await c.fetchPurchases({ userId: JOE, productIds: ["s1", "s2"] });
    assert.equal(last().url, "/applications/77/entitlements?user_id=2&sku_ids=s1%2Cs2&exclude_ended=true");
    assert.deepEqual(
      [es[0].active, es[0].userId, es[1].guildId, es[1].userId, es[0].endsAt],
      [true, JOE, G, null, null],
    );
    await es[0].consume();
    assert.equal(last().url, "/applications/77/entitlements/e1/consume");
    await es[0].delete();
    assert.equal(last().method, "DELETE");
    await c.createTestPurchase({ productId: "s1", guildId: G });
    assert.deepEqual(JSON.parse(last().body), { sku_id: "s1", owner_id: G, owner_type: 1 });
    await c.createTestPurchase({ productId: "s1", userId: JOE });
    assert.equal(JSON.parse(last().body).owner_type, 2);
    await assert.rejects(c.createTestPurchase({ productId: "s1" }), /either/);
    const [x] = await c.fetchSubscriptions("s1", JOE);
    assert.equal(last().url, "/skus/s1/subscriptions?user_id=2");
    assert.deepEqual(
      [x.status, x.userId, x.productIds, x.canceledAt, x.periodEnd.getUTCMonth(), x.createdAt.getUTCFullYear()],
      ["ending", JOE, ["s1"], null, 8, 2024],
    );
    const P = (o) => new A.Purchase(c, ent(o)).active,
      past = new Date(Date.now() - 1e4).toISOString(),
      soon = new Date(Date.now() + 1e4).toISOString();
    assert.deepEqual(
      [
        P({ ends_at: past }),
        P({ ends_at: soon }),
        P({ starts_at: soon }),
        P({ consumed: true }),
        P({ deleted: true }),
        P({ starts_at: past }),
      ],
      [false, true, false, false, false, true],
    );
    const log = [];
    for (const e of [
      "purchaseCreate",
      "purchaseUpdate",
      "purchaseDelete",
      "subscriptionCreate",
      "subscriptionUpdate",
      "subscriptionDelete",
    ])
      c.on(e, (p) => log.push(e + p.id));
    for (const t of ["CREATE", "UPDATE", "DELETE"]) {
      push("ENTITLEMENT_" + t, ent());
      push("SUBSCRIPTION_" + t, sub);
    }
    await until(() => log.length === 6);
    assert.equal(log[0], "purchaseCreatee1");
    assert.deepEqual(JSON.parse(JSON.stringify(button({ productId: "s1" }))), { type: 2, style: 6, sku_id: "s1" });
    assert.throws(() => button({ productId: "s1", id: "x" }), /productId/);
    assert.throws(() => button({}), /either/);
    c.command({
      name: "p",
      description: "p",
      run: (i) => i.reply([i.hasProduct("s1"), i.hasProduct("s2"), i.purchases.length].join()),
    });
    push("INTERACTION_CREATE", {
      id: "9",
      application_id: "77",
      type: 2,
      token: "t",
      channel: { id: "8" },
      user: { id: JOE, username: "j" },
      locale: "en-US",
      app_permissions: "0",
      entitlements: [ent(), ent({ sku_id: "s2", ends_at: past })],
      data: { id: "1", type: 1, name: "p" },
    });
    await until(() => s.requests.at(-1).url.includes("callback"));
    assert.equal(JSON.parse(last().body).data.content, "true,false,2");
  },
);
let saved = [];
run(
  "linked roles",
  (q) => {
    if (q.url.endsWith("/metadata")) {
      if (q.method === "PUT") saved = JSON.parse(q.body);
      return saved.map((f) => ({ name_localizations: null, ...f }));
    }
    return {};
  },
  async ({ c, s, last }) => {
    const f = [
      { key: "level", type: "numberAtLeast", name: "Level", description: "L", nameTranslations: { de: "Stufe" } },
      { key: "since", type: "daysAgoAtLeast", name: "Since", description: "S" },
      { key: "vip", type: "isTrue", name: "V", description: "V" },
    ];
    await c.setLinkedRoleFields(f);
    assert.deepEqual(
      saved.map((x) => x.type),
      [2, 5, 7],
    );
    assert.deepEqual(await c.fetchLinkedRoleFields(), f);
    await c.setLinkedRole("user-token", {
      platformName: "Game",
      username: "J",
      values: { level: 5, since: new Date(0), vip: true },
    });
    assert.equal(last().url, "/users/@me/applications/77/role-connection");
    assert.equal(last().headers.authorization, "Bearer user-token");
    assert.deepEqual(JSON.parse(last().body), {
      platform_name: "Game",
      platform_username: "J",
      metadata: { level: "5", since: "1970-01-01T00:00:00.000Z", vip: "1" },
    });
    assert.equal(s.requests.at(-2).headers.authorization, "Bot tok");
  },
);
