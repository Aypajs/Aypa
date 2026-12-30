import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { Client } from "../dist/index.js";
import { fake } from "./fake.js";

/** A server that does what `answer` says, and a bot that asks it. */
async function start(t, answer, rest = {}) {
  const requests = [];
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    requests.push({ url: request.url, method: request.method, headers: request.headers, body: Buffer.concat(chunks).toString() });
    answer(request, response, requests.length);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => (server.closeAllConnections(), server.close()));
  const baseURL = `http://127.0.0.1:${server.address().port}`;
  return { requests, baseURL, rest: new Client("t", { intents: [], rest: { baseURL, retries: 0, ...rest } }).rest };
}

test("answers can be compressed, empty, or in another language", async (t) => {
  const data = { text: "ä€😀".repeat(5000) };
  const { requests, rest } = await start(t, (request, response) => {
    if (request.url === "/gzip") response.writeHead(200, { "content-encoding": "gzip" }).end(gzipSync(JSON.stringify(data)));
    else if (request.url === "/plain") response.end(JSON.stringify(data));
    else response.writeHead(204, { "content-encoding": "gzip" }).end();
  });
  assert.deepEqual(await rest.get("/gzip"), data);
  assert.deepEqual(await rest.get("/plain"), data);
  assert.equal(await rest.get("/nothing"), undefined);
  assert.equal(requests[0].headers["accept-encoding"], "gzip");
});

test("the length of what is sent is right, for every method", async (t) => {
  const { requests, rest } = await start(t, (_, response) => response.writeHead(204).end());
  await rest.post("/a", { body: { text: "ä😀" } });
  await rest.delete("/b", { body: { text: "ä" } });
  await rest.put("/c");
  await rest.post("/d");
  await rest.delete("/e");
  assert.deepEqual(requests.map(({ body }) => body), ['{"text":"ä😀"}', '{"text":"ä"}', "", "", ""]);
  assert.deepEqual(requests.map(({ headers }) => headers["content-length"]), ["17", "13", "0", "0", undefined]);
  assert.ok(requests.every(({ headers }) => !headers["transfer-encoding"]));
});

test("a request that takes too long fails, also in the middle of the answer", async (t) => {
  const { rest } = await start(
    t,
    (request, response) => {
      if (request.url === "/half") response.write('{"a":');
    },
    { timeout: 200 },
  );
  await assert.rejects(rest.get("/never"), (error) => /No answer within 200 ms/.test(`${error.message} ${error.cause?.message}`));
  await assert.rejects(rest.get("/half"), (error) => /No answer within 200 ms/.test(`${error.message} ${error.cause?.message}`));
});

test("an answer that breaks off is an error, and not half an answer", async (t) => {
  const { rest } = await start(t, (_, response) => {
    response.writeHead(200, { "content-length": "100" });
    response.write("{}");
    setTimeout(() => response.destroy(), 20);
  });
  await assert.rejects(rest.get("/x"));
});

test("follows a redirect", async (t) => {
  const { rest } = await start(t, (request, response) => {
    if (request.url === "/old") response.writeHead(302, { location: "/new" }).end();
    else response.end('{"ok":true}');
  });
  assert.deepEqual(await rest.get("/old"), { ok: true });
});

test("only uses fetch() for files, and if the bot has its own", async (t) => {
  const { baseURL, requests, rest } = await start(t, (_, response) => response.end("{}"));
  await rest.get("/x");
  await rest.post("/x", { body: {}, files: [{ name: "a.txt", data: "a" }] });
  // Only fetch() says who it is by itself.
  assert.deepEqual(requests.map(({ headers }) => headers["sec-fetch-mode"]), [undefined, "cors"]);

  const { fetch } = globalThis;
  t.after(() => (globalThis.fetch = fetch));
  const seen = [];
  globalThis.fetch = async (url) => (seen.push(url), new Response('{"own":true}'));
  assert.deepEqual(await rest.get("/y"), { own: true });
  assert.deepEqual(seen, [`${baseURL}/y`]);
  // This is how many bots go through a proxy.
  const undiciFetch = async () => new Response('{"proxy":true}');
  globalThis.fetch = (url, init) => undiciFetch(url, { ...init, dispatcher: "proxy" });
  assert.deepEqual(await rest.get("/z"), { proxy: true });
  assert.equal(requests.length, 2);
});

test("files by their path, with a description", async (t) => {
  const folder = mkdtempSync(path.join(os.tmpdir(), "aypa-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = path.join(folder, "cat.png");
  writeFileSync(file, "a picture");
  let tries = 0;
  const server = await fake((_, send) => (tries++ ? send(200, { id: "5", channel_id: "1", attachments: [] }) : send(429, { retry_after: 0.01, global: false, message: "" })), {});
  t.after(() => server.close());
  const client = new Client("t", { intents: [], rest: { baseURL: server.base, retries: 1 } });

  await client.sendMessage("1", { files: [{ path: file, description: "A cat", spoiler: true }, { path: file, name: "dog.png" }] });
  // The second try has the file as well.
  assert.equal(server.requests.length, 2);
  for (const { body } of server.requests) {
    assert.match(body, /filename="cat\.png"[\s\S]*a picture[\s\S]*filename="dog\.png"[\s\S]*a picture/);
    const { attachments } = JSON.parse(/\{.*\}/.exec(body)[0]);
    assert.deepEqual(attachments, [{ id: 0, filename: "cat.png", description: "A cat", is_spoiler: true }, { id: 1, filename: "dog.png" }]);
  }

  const missing = path.join(folder, "none.png");
  await assert.rejects(client.sendMessage("1", { files: [{ path: missing }] }), (error) => error.name === "AypaError" && error.message.includes(missing));
  assert.equal(server.requests.length, 2);
});
