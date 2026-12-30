/**
 * The tools for testing a bot.
 *
 * @module aypa/testing
 */
import type { Client } from "../client.js";
import { AypaError } from "../errors.js";
import { testMode } from "../test-mode.js";
import { TestBot, type TestBotOptions } from "./bot.js";
import { ownerOfWebhook } from "./discord.js";

export type {
  Actor,
  TestBot,
  TestBotOptions,
  TestChannelOptions,
  TestClickOptions,
  TestCommandOptions,
  TestFieldValue,
  TestFile,
  TestMemberOptions,
  TestOptionValue,
  TestRefusal,
  TestRoleOptions,
} from "./bot.js";
export type { TestAnswer, TestRequest } from "./discord.js";
export type { SentFile, TestButton, TestForm, TestMenu, TestMessage, TestReply } from "./messages.js";

testMode.ownerOfWebhook = ownerOfWebhook;

const bots = new WeakMap<Client, TestBot>();

testMode.simulate = (client, access) => {
  const bot = new TestBot(client, access);
  bots.set(client, bot);
  return bot;
};

/**
 * Starts a bot in an imitation of Discord, for tests. It needs no token and sends nothing over the
 * internet. Import "aypa/testing" before the file with your client.
 */
export async function testBot(client: Client, options: TestBotOptions = {}): Promise<TestBot> {
  const bot = bots.get(client);
  if (!bot) throw new AypaError('This client was made before "aypa/testing" was imported. Put that import above the one of your bot');
  await bot.start(options);
  return bot;
}
