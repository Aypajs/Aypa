// Runs a bot from create-aypa on the imitation Discord: node test/bots/basic.mjs <folder> <file>
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { fake, until } from "../fake.js";
const [folder, file] = process.argv.slice(2);
let saved = [];
const s = await fake((q, send) =>
  q.url === "/applications/@me"
    ? send(200, { id: "77" })
    : q.url.includes("/commands")
      ? send(
          200,
          q.method === "PUT" ? (saved = JSON.parse(q.body).map((c, i) => ({ id: String(i + 1), ...c }))) : saved,
        )
      : send(204),
);
const hook = `data:text/javascript,const f=fetch;globalThis.fetch=(u,o)=>f(String(u).replace("https://discord.com/api/v10",${JSON.stringify(s.base)}),o)`;
const start = () => {
  const p = spawn(process.execPath, ["--import", hook, file], {
    cwd: folder,
    env: { ...process.env, BOT_TOKEN: "test" },
  });
  p.text = "";
  for (const o of [p.stdout, p.stderr])
    o.on("data", (d) => {
      p.text += d;
    });
  return p;
};
const online = (p) =>
  until(() => p.text.includes("is online") || p.exitCode !== null).then(() => assert.match(p.text, /is online/));
let p = start();
await online(p);
await until(() => saved.length);
await new Promise((r) => setTimeout(r, 200));
const U = { id: "5", username: "u", discriminator: "0" };
let n = 2;
const send = async (type, data) => {
  const k = s.requests.length;
  s.conns
    .at(-1)
    .send(
      0,
      {
        id: String(900 + n),
        application_id: "77",
        type,
        token: "t",
        channel: { id: "8" },
        user: U,
        locale: "en-US",
        data,
        ...(type === 3 && {
          message: { id: "1", channel_id: "8", author: U, embeds: [], attachments: [], content: "" },
        }),
      },
      n++,
      "INTERACTION_CREATE",
    );
  await until(() => s.requests.length > k);
  return JSON.parse(s.requests.at(-1).body).data;
};
assert.equal((await send(2, { id: "1", type: 1, name: "ping" })).content, "Pong!");
const roll = await send(2, { id: "2", type: 1, name: "roll", options: [{ name: "sides", type: 4, value: 20 }] });
assert.match(roll.content, /^You rolled \d+$/);
assert.equal(roll.components[0].components[0].custom_id, "roll:20");
assert.match((await send(3, { custom_id: "roll:20", component_type: 2 })).content, /^You rolled \d+$/);
p.kill();
const puts = () => s.requests.filter((r) => r.method === "PUT").length;
assert.equal(puts(), 1);
p = start();
await online(p);
assert.equal(puts(), 1, "second start sends nothing");
p.kill();
s.close();
console.log("ok", file);
