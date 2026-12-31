import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { test } from "node:test";
import * as aypa from "../dist/index.js";
import * as testing from "../dist/testing/index.js";
import * as voice from "../dist/voice/index.js";

test("the packed classes and functions keep their names", () => {
  const all = Object.entries({ ...aypa, ...testing, ...voice }).filter(([, value]) => typeof value === "function");
  assert.ok(all.length > 50);
  for (const [name, value] of all) assert.equal(value.name, name);
});

test("the package has few files to open", () => {
  const files = readdirSync("dist", { recursive: true }).filter((name) => name.endsWith(".js"));
  assert.ok(files.length < 40, `${files.length} files`);
});
