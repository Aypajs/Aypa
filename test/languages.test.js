// languages(), and Aypa's own texts in other languages.
import test from "node:test";
import assert from "node:assert/strict";
import { Client, languages } from "../dist/index.js";
import { testBot } from "../dist/testing/index.js";

const english = { hello: "Hello, {name}!", only: "Only here", tickets: { one: "{count} ticket", other: "{count} tickets" } };

test("the language of an interaction, with fallbacks", () => {
  const texts = languages("en-US", {
    "en-US": english,
    de: { hello: "Hallo, {name}!", tickets: { one: "{count} Ticket", other: "{count} Tickets" } },
    ru: { tickets: { one: "{count} тикет", few: "{count} тикета", other: "{count} тикетов" } },
    "es-ES": { hello: "¡Hola, {name}!" },
  });
  assert.equal(texts({ locale: "de" }, "hello", { name: "Anna" }), "Hallo, Anna!");
  assert.equal(texts("es-419", "hello", { name: "A" }), "¡Hola, A!");
  for (const other of ["en-GB", "ja", "de", null, undefined]) assert.equal(texts(other, "only"), "Only here");
  assert.deepEqual([1, 2, 5].map((count) => texts("ru", "tickets", { count })), ["1 тикет", "2 тикета", "5 тикетов"]);
  assert.deepEqual([0, 1].map((count) => texts("en-US", "tickets", { count })), ["0 tickets", "1 ticket"]);
  assert.deepEqual(texts.all("hello", { name: "B" }), { de: "Hallo, B!", "es-ES": "¡Hola, B!" });
  assert.deepEqual([texts.main, texts.locales], ["en-US", ["en-US", "de", "ru", "es-ES"]]);
  // Values are used as they are, also if they look like something else.
  assert.equal(texts("de", "hello", { name: "{count} $& $1" }), "Hallo, {count} $& $1!");
});

test("mistakes in languages", () => {
  const make = (de, main = english) => () => languages("en-US", { "en-US": main, de });
  assert.throws(() => languages("de", { "en-US": english }), /no texts for the main language "de"/);
  assert.throws(() => languages("en-US", { "en-US": english, en: {} }), /Discord has no language "en"/);
  assert.throws(make({ helo: "x" }), /"helo" is in "de", but not in the main language/);
  assert.throws(make({ hello: "Hallo, {nmae}!" }), /has \{nmae\}, but the text in the main language does not/);
  assert.throws(make({ hello: { one: "x", other: "y" } }), /depends on "count"/);
  assert.throws(make({ tickets: { one: "x" } }), /have a text as "other"/);
  assert.throws(make({ hello: 5 }), /has to be a text/);
  assert.throws(make({}, { ...english, "aypa.x": "x" }), /Aypa has no text "aypa.x"/);
  assert.throws(make({ "aypa.cooldown": "{seconds}" }), /has \{seconds\}/);
  const texts = make({})();
  assert.throws(() => texts("de", "hello"), /needs a value for \{name\}/);
  assert.throws(() => texts("de", "hello", { name: undefined }), /needs a value for \{name\}/);
  assert.throws(() => texts("de", "tickets"), /needs a number as "count"/);
  assert.throws(() => texts("de", "toString"), /There is no text "toString"/);
  assert.throws(() => texts.all("nothing"), /There is no text "nothing"/);
});

test("Aypa's own texts", async (t) => {
  const texts = languages("en-US", {
    "en-US": { "aypa.next": "More" },
    de: {
      "aypa.denied": "Nein.", "aypa.cooldown": "Warte bis {time}.", "aypa.failed": "Kaputt.", "aypa.permissions": "Mir fehlt: {permissions}",
      "aypa.yes": "Ja", "aypa.no": "Nein", "aypa.back": "Zurück", "aypa.notForYou": "Nicht für dich.", "aypa.ownerOnly": "Nur für den Besitzer.",
    },
  });
  const client = new Client(undefined, { intents: ["guilds"], texts });
  client.on("error", () => {});
  client.command({ name: "no", description: "d", checks: [() => false], run() {} });
  client.command({ name: "slow", description: "d", cooldown: 60, run: (i) => i.reply("ok") });
  client.command({ name: "bad", description: "d", run() { throw new Error("x"); } });
  client.command({ name: "owner", description: "d", ownerOnly: true, run() {} });
  client.command({ name: "sure", description: "d", run: (i) => i.confirm("Sure?") });
  client.command({ name: "pages", description: "d", run: (i) => i.pages(["1", "2"]) });
  const bot = await testBot(client);
  t.after(() => bot.close());
  const say = async (name, locale) => (await bot.command(name, { locale })).content;
  assert.equal(await say("no", "de"), "Nein.");
  assert.equal(await say("no", "fr"), "You cannot use this command.");
  await say("slow", "de");
  assert.match(await say("slow", "de"), /^Warte bis <t:\d+:R>\.$/);
  assert.match(await say("slow", "fr"), /^You can use this again <t:\d+:R>\.$/);
  // The test gets the error, and the person the text.
  await assert.rejects(bot.command("bad", { locale: "de" }), /^Error: x$/);
  assert.equal(bot.messages.at(-1)?.content, "Kaputt.");
  assert.equal(await say("owner", "de"), "Nur für den Besitzer.");
  const labels = async (name, locale) => (await bot.command(name, { locale })).buttons.map(({ label }) => label);
  assert.deepEqual(await labels("sure", "de"), ["Ja", "Nein"]);
  assert.deepEqual(await labels("sure", "fr"), ["Yes", "No"]);
  assert.deepEqual(await labels("pages", "de"), ["Zurück", "1 / 2", "More"]);
  assert.equal(client.guilds.get(bot.guildId).locale, "en-US");
});
