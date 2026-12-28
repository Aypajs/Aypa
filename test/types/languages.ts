// Has to compile. The lines after "@ts-expect-error" have to fail.
import { Client, languages, type LanguageTexts, type Translated } from "../../dist/index.js";

const english = {
  hello: "Hello, {name}!",
  bye: "Bye",
  tickets: { one: "{count} ticket for {name}", other: "{count} tickets for {name}" },
} as const satisfies LanguageTexts;
const german: Translated<typeof english> = { hello: "Hallo, {name}!", "aypa.yes": "Ja" };
// @ts-expect-error The main language does not have this.
const wrong: Translated<typeof english> = { helo: "Hallo" };

const texts = languages("en-US", { "en-US": english, de: german });
new Client("", { intents: [], texts });
const a: string = texts("de", "hello", { name: "Anna" });
texts(null, "bye");
texts({ locale: "de" }, "tickets", { count: 2, name: "Anna" });
// @ts-expect-error A value is missing.
texts("de", "hello");
// @ts-expect-error A typing mistake.
texts("de", "helo");
// @ts-expect-error The number is missing.
texts("de", "tickets", { name: "Anna" });
texts.all("bye").de;

// Written in place.
const inline = languages("de", { de: { a: "{x}" }, fr: { a: "{x} !" } });
inline("fr", "a", { x: 1 });
// @ts-expect-error A value is missing.
inline("fr", "a");

// From a file that only has "string", such as JSON.
const json: { hi: string; many: { one: string; other: string } } = { hi: "{x}", many: { one: "a", other: "b" } };
const loose = languages("en-US", { "en-US": json });
loose("fr", "hi", { x: 1 });
loose("fr", "many", { count: 1 });
export { a, wrong };
