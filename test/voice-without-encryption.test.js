import test from "node:test";
import assert from "node:assert/strict";
import module from "node:module";
import { fake } from "./fake.js";
// Only newer versions of Node.js can hide a package.
module.registerHooks?.({
  resolve: (spec, ctx, next) => {
    if (spec === "@snazzah/davey")
      throw Object.assign(new Error("Cannot find package"), { code: "ERR_MODULE_NOT_FOUND" });
    return next(spec, ctx);
  },
});
test("a missing encryption package leaves nothing behind", { skip: !module.registerHooks }, async () => {
  const { Client } = await import("../dist/index.js");
  const { voice } = await import("../dist/voice/index.js");
  const G = "900";
  const s = await fake((q, send) => send(204), {
    guilds: [G],
    onIdentify: (c) => {
      s.ready(c);
      c.send(
        0,
        {
          id: G,
          name: "H",
          owner_id: "1",
          roles: [],
          emojis: [],
          stickers: [],
          features: [],
          channels: [{ id: "9", type: 2, name: "v" }],
          threads: [],
          members: [],
          voice_states: [],
          member_count: 1,
        },
        2,
        "GUILD_CREATE",
      );
    },
  });
  const c = new Client("t", { intents: ["guilds", "guildVoiceStates"], rest: { baseURL: s.base } });
  c.on("error", assert.fail);
  const audio = c.use(voice());
  try {
    await c.connect();
    for (let i = 0; i < 2; i++) {
      await assert.rejects(audio.join(c.channels.get("9")), /yarn add @snazzah\/davey/);
      assert.equal(audio.get(G), undefined);
      assert.equal(audio.players.size, 0);
    }
    assert.ok(!s.conns[0].got.some((p) => p.op === 4));
  } finally {
    c.close();
    s.close();
  }
});
