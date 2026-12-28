import type { Client } from "../client.js";
import { NEEDED_INTENTS } from "../client/events.js";
import { type RawCommand, sameCommands } from "../commands/compare.js";
import { permissionNames } from "../commands/registry.js";
import { DiscordAPIError, toError } from "../errors.js";
import type { GatewayInfo } from "../gateway/logins.js";
import type { IntentName } from "../gateway/intents.js";
import { permissionBit, type PermissionName, Permissions, resolvePermissions } from "../structures/permissions.js";

/** One thing that was checked. */
export interface Finding {
  /** "note" is for what may be fine. */
  state: "good" | "bad" | "note";
  text: string;
  /** What to do about it. */
  fix?: string;
}

interface App {
  id: string;
  name: string;
  flags?: number;
  interactions_endpoint_url?: string | null;
}

interface PartialGuild {
  id: string;
  name: string;
  permissions: string;
}

const PORTAL = "https://discord.com/developers/applications";
/** Discord has two flags for each, for small and for large bots. */
const SWITCHES: { [K in IntentName]?: { flags: number; title: string } } = {
  guildPresences: { flags: 3 << 12, title: "Presence Intent" },
  guildMembers: { flags: 3 << 14, title: "Server Members Intent" },
  messageContent: { flags: 3 << 18, title: "Message Content Intent" },
};
/** Bots in many servers would take long. */
const SERVERS = 10;
const LOW_LOGINS = 20;

/** Looks for what often goes wrong. Only reads from Discord. */
export async function examine(client: Client, way: "connect" | "listen"): Promise<Finding[]> {
  let app: App;
  try {
    app = await client.rest.get<App>("/applications/@me");
  } catch (error) {
    if (error instanceof DiscordAPIError && error.status === 401) {
      return [{ state: "bad", text: "Discord does not accept the bot token", fix: `Press "Reset Token" on the Bot page of ${PORTAL}, and put the new one in the .env file` }];
    }
    return [{ state: "bad", text: `Discord cannot be reached: ${reason(error)}`, fix: "Check your internet connection, and https://discordstatus.com" }];
  }
  const found = await Promise.all([checkWay(app, way), checkIntents(client, app, way), checkLogins(client, way), checkServers(client, app)]);
  return [{ state: "good", text: `The token belongs to ${app.name}` }, ...found.flat()];
}

function checkWay({ interactions_endpoint_url: url }: App, way: "connect" | "listen"): Finding[] {
  const page = `the General Information page of ${PORTAL}`;
  if (way === "connect" && url) {
    return [{ state: "bad", text: `Discord sends commands and clicks to ${url}, so this bot does not get them`, fix: `Remove the "Interactions Endpoint URL" on ${page}` }];
  }
  if (way === "listen" && !url) {
    return [{ state: "bad", text: "Discord does not know the web address of the bot", fix: `Set it as "Interactions Endpoint URL" on ${page}, while the bot runs` }];
  }
  return [];
}

function checkIntents(client: Client, { flags = 0 }: App, way: "connect" | "listen"): Finding[] {
  if (way === "listen") return [];
  const findings: Finding[] = [];
  const isOff = (name: IntentName) => client.hasIntent(name) && (flags & SWITCHES[name]!.flags) === 0;
  for (const name of (Object.keys(SWITCHES) as IntentName[]).filter(isOff)) {
    const { title } = SWITCHES[name]!;
    findings.push({ state: "bad", text: `The bot asks for the "${name}" intent, which is turned off`, fix: `Turn on the ${title} on the Bot page of ${PORTAL}` });
  }
  for (const event of client.eventNames() as (keyof typeof NEEDED_INTENTS)[]) {
    const needed = NEEDED_INTENTS[event];
    if (!needed || needed.some((name) => client.hasIntent(name))) continue;
    findings.push({ state: "bad", text: `The bot listens to "${event}", which Discord does not send to it`, fix: `Add "${needed.join('" or "')}" to the intents of the client` });
  }
  return findings.length ? findings : [{ state: "good", text: "The intents are right" }];
}

async function checkLogins(client: Client, way: "connect" | "listen"): Promise<Finding[]> {
  if (way === "listen") return [];
  const { session_start_limit: limit } = await client.rest.get<GatewayInfo>("/gateway/bot");
  if (limit.remaining > LOW_LOGINS) return [];
  const hours = Math.ceil(limit.reset_after / 3_600_000);
  const text = `The bot can only connect ${limit.remaining} more times in the next ${hours} hours`;
  return [{ state: limit.remaining ? "note" : "bad", text, fix: "It started very often today. Find out why it restarts, and wait before you go on" }];
}

async function checkServers(client: Client, app: App): Promise<Finding[]> {
  const guilds = await client.rest.get<PartialGuild[]>("/users/@me/guilds");
  const needed = client.neededPermissions();
  const invite = `https://discord.com/oauth2/authorize?client_id=${app.id}&scope=bot+applications.commands&permissions=${resolvePermissions(needed)}`;
  const commands = await checkCommands(client, app, guilds);
  if (!guilds.length) return [{ state: "note", text: "The bot is in no server", fix: `Invite it: ${invite}` }, ...commands];
  const findings = guilds.flatMap(({ name, permissions }): Finding[] => {
    const missing = missingPermissions(needed, BigInt(permissions));
    return missing.length ? [{ state: "bad", text: `In "${name}", the bot may not: ${permissionNames(missing)}`, fix: `Change its role there, or invite it again: ${invite}` }] : [];
  });
  if (!findings.length) findings.push({ state: "good", text: `The bot is in ${guilds.length === 1 ? `"${guilds[0]!.name}"` : `${guilds.length} servers`}, with the permissions that its commands need` });
  return [...findings.slice(0, SERVERS), ...commands];
}

function missingPermissions(needed: readonly PermissionName[], allowed: bigint): PermissionName[] {
  return allowed & Permissions.Administrator ? [] : needed.filter((name) => !(allowed & permissionBit(name)));
}

async function checkCommands(client: Client, app: App, guilds: PartialGuild[]): Promise<Finding[]> {
  const ours = client.commandBodies();
  if (!ours.length) return [{ state: "note", text: "The bot has no commands" }];
  const fetch = (place = "") => client.rest.get<RawCommand[]>(`/applications/${app.id}${place}/commands`, { query: { with_localizations: true } });
  // Discord makes the last type itself, for Activities.
  const everywhere = (await fetch()).filter(({ type }) => type !== 4);
  const inGuilds = await Promise.all(
    guilds.slice(0, SERVERS).map(async ({ id, name }) => {
      // The bot may not have access to the commands of a server.
      const commands = await fetch(`/guilds/${id}`).catch(() => []);
      return { name, commands: commands.map(({ contexts: _, integration_types: __, ...command }) => command as RawCommand) };
    }),
  );
  const isEverywhere = sameCommands(ours, everywhere);
  const findings: Finding[] = [];
  const names = new Set(everywhere.map(({ name }) => name));
  const twice = inGuilds.find(({ commands }) => commands.some(({ name }) => names.has(name)));
  if (twice) {
    findings.push({ state: "note", text: `In "${twice.name}", commands show up twice`, fix: "They are there once for all servers and once for this one: https://aypajs.github.io/Aypa/guide/common-mistakes#twice" });
  }
  const guild = isEverywhere ? undefined : inGuilds.find(({ commands }) => sameCommands(client.commandBodies(false), commands));
  if (isEverywhere || guild) return [{ state: "good", text: `The commands on Discord are up to date${guild ? ` in "${guild.name}"` : ""}` }, ...findings];
  const known = new Set([...everywhere, ...inGuilds.flatMap(({ commands }) => commands)].map(({ name }) => name));
  const missing = ours.filter(({ name }) => !known.has(name)).map(({ name }) => name);
  const text = missing.length ? `Discord does not know these commands: ${missing.join(", ")}` : "The commands on Discord are older than those of the bot";
  return [{ state: "note", text, fix: "Start the bot. If this stays, call client.syncCommands() after client.connect()" }, ...findings];
}

/** What kept the bot from connecting. */
export function explain(thrown: unknown): Finding {
  const error = toError(thrown);
  if (error.message.startsWith("A bot token is required")) {
    return { state: "bad", text: "The bot has no token", fix: `Copy it from the Bot page of ${PORTAL} to the .env file: BOT_TOKEN=…` };
  }
  // The first line of the stack that is a file of the bot.
  const place = /^ +at .*?((?:file:|[A-Z]:|\/)(?!.*node_modules)[^()]*:\d+:\d+)\)?$/m.exec(error.stack ?? "")?.[1];
  return { state: "bad", text: `The bot has an error before it connects: ${error.message}`, ...(place && { fix: `Look at ${place}` }) };
}

function reason(error: unknown): string {
  const { message, cause } = toError(error);
  return cause instanceof Error && cause.message ? cause.message : message;
}
