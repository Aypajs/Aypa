import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { constants, createDeflate } from "node:zlib";
import { Client } from "../dist/index.js";
import { fake, until } from "./fake.js";
import { internal } from "./internal.js";

const { Inflater } = await internal("gateway/inflater");

/** Compresses packets like Discord does: as one stream, with every packet flushed. */
async function compress(packets) {
  const stream = createDeflate();
  const messages = [];
  let chunks = [];
  stream.on("data", (chunk) => chunks.push(chunk));
  for (const packet of packets) {
    stream.write(packet);
    await new Promise((resolve) => stream.flush(constants.Z_SYNC_FLUSH, resolve));
    messages.push(Buffer.concat(chunks));
    chunks = [];
  }
  return messages;
}
const buffer = (data) => new Uint8Array(data).buffer;

test("every packet comes out whole and in order", async () => {
  const packets = Array.from({ length: 500 }, (_, i) => `${i} ${"żółć 👋 ".repeat(i % 7)}`);
  packets.splice(100, 0, Array.from({ length: 60_000 }, () => `${Math.random()}é`).join());
  packets.splice(200, 0, "👋".repeat(3_000_000));
  const got = [];
  const inflater = new Inflater((text) => got.push(text), assert.fail);
  for (const message of await compress(packets)) {
    // A packet may also come in several messages.
    if (got.length % 2 || message.length > 1000) {
      inflater.write(buffer(message.subarray(0, 5)));
      inflater.write(buffer(message.subarray(5)));
    } else inflater.write(buffer(message));
  }
  await until(() => got.length === packets.length);
  assert.ok(got.every((text, i) => text === packets[i]));
  inflater.close();
});

test("a bot works the same with compression, also after it lost the connection", { timeout: 40_000 }, async (t) => {
  const server = await fake(undefined, { guilds: [] });
  const client = new Client("tok", { intents: ["guildMessages"], compress: true, rest: { baseURL: server.base } });
  t.after(() => (client.close(), server.close()));
  await client.connect();
  assert.match(server.conns[0].url, /compress=zlib-stream/);
  await until(() => client.latency !== undefined);

  const send = (connection, id) =>
    server.conns[connection].send(0, { id, channel_id: "2", content: `👋 ${id}`, author: { id: "3", username: "u" }, embeds: [], attachments: [] }, Number(id), "MESSAGE_CREATE");
  send(0, "7");
  assert.equal((await client.waitFor("messageCreate")).content, "👋 7");
  const lost = once(client, "disconnect");
  server.conns[0].ws.terminate();
  await lost;
  await until(() => client.connections[0].state === "ready");
  assert.deepEqual(server.conns[1].got[0].d.seq, 7);
  send(1, "8");
  assert.equal((await client.waitFor("messageCreate")).content, "👋 8");

  // Data that makes no sense.
  const broken = once(client, "disconnect");
  server.conns[1].ws.send(Buffer.from("not compressed at all"));
  assert.match((await broken)[0].reason, /could not be unpacked/);
  await until(() => client.connections[0].state === "ready");
  assert.equal(server.conns.length, 3);
});

test("without the option, nothing is compressed", async (t) => {
  const server = await fake();
  const client = new Client("tok", { intents: [], rest: { baseURL: server.base } });
  t.after(() => (client.close(), server.close()));
  assert.equal(client.latency, undefined);
  assert.deepEqual(client.connections, []);
  await client.connect();
  assert.doesNotMatch(server.conns[0].url, /compress/);
  await until(() => client.latency !== undefined);
  client.close();
  assert.equal(client.latency, undefined);
});
