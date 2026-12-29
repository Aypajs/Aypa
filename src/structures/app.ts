import type { RawApp, RawRunningActivity } from "../types/index.js";
import { imageData } from "./image.js";
import { type PermissionInput, resolvePermissions } from "./permissions.js";

const CDN = "https://cdn.discordapp.com";
const ON_SERVERS = "0";
const FOR_PEOPLE = "1";
const EVENTS_OFF = 1;
const EVENTS_ON = 2;

/** What the bot gets when someone adds it. */
export interface InstallSettings {
  /** Default: `["bot", "applications.commands"]` for servers, and `["applications.commands"]` for people. */
  scopes?: readonly ("bot" | "applications.commands")[];
  /** What the bot may do in the server. Default: nothing special. */
  permissions?: PermissionInput;
}

/** Your app on Discord, which the bot belongs to. */
export interface App {
  /** The ID of the app. */
  id: string;
  /** The name of the app. */
  name: string;
  /** The text in its profile. */
  description: string;
  /** The icon of the app. */
  iconURL: string | null;
  /** The picture on invites to its Activity. */
  coverURL: string | null;
  /** Up to 5 words about it, for the App Directory. */
  tags: string[];
  /** Whether everyone can add it, and not only you. */
  public: boolean;
  /** About how many servers have it. */
  guildCount: number;
  /** About how many people have added it to their account. */
  userCount: number;
  /** Your own address behind the "Add App" button. */
  installURL: string | null;
  /** What it gets in servers. Null if it cannot be added to servers. */
  serverInstall: Required<InstallSettings> | null;
  /** What it gets for people. Null if people cannot add it to their account. */
  userInstall: Required<InstallSettings> | null;
  /** The address of its terms of service. */
  termsURL: string | null;
  /** The address of its privacy policy. */
  privacyURL: string | null;
  /** Where Discord sends commands and clicks, for bots in web mode. */
  interactionsURL: string | null;
  /** Where Discord sends app events, such as when someone adds the app. */
  eventsURL: string | null;
  /** The app events that Discord sends there. Empty if they are turned off. */
  eventTypes: string[];
  /** The data exactly as Discord sent it. */
  raw: RawApp;
}

/** An Activity that is running in a channel. */
export interface RunningActivity {
  /** The ID of this one, and not of the app. */
  id: string;
  /** The ID of the channel. */
  channelId: string;
  /** Null outside servers. */
  guildId: string | null;
  /** Who is in it now. */
  userIds: string[];
}

export function readActivity({ instance_id: id, location, users }: RawRunningActivity): RunningActivity {
  return { id, channelId: location.channel_id, guildId: location.guild_id ?? null, userIds: users };
}

export interface EditAppOptions {
  /** The text in its profile, up to 400 characters. */
  description?: string;
  /** A PNG, JPEG, GIF or WebP image. Null removes it. */
  icon?: Uint8Array | null;
  /** The picture on invites to its Activity. Null removes it. */
  cover?: Uint8Array | null;
  /** Up to 5 words about it, with up to 20 characters each. */
  tags?: readonly string[];
  /** Your own address behind the "Add App" button. Null for Discord's. */
  installURL?: string | null;
  /** Who can add the app, and what it gets. Replaces the settings for both, so name everyone who can: `{ server: {}, user: {} }`. */
  installs?: { server?: InstallSettings; user?: InstallSettings };
  /** Where Discord sends commands and clicks. Your bot has to run there already. Null turns it off. */
  interactionsURL?: string | null;
  /** Where Discord sends app events. Your bot has to run there already. Null turns them off. */
  eventsURL?: string | null;
  /** Which app events to send, such as `"APPLICATION_AUTHORIZED"`. */
  eventTypes?: readonly string[];
}

export interface InviteLinkOptions {
  /** What the bot asks for. Default: what your commands name in `botPermissions`. */
  permissions?: PermissionInput;
  /** The server to pick from the start. */
  guildId?: string;
}

/** A link for adding a bot with its commands to a server. */
export function inviteLink(appId: string, permissions: PermissionInput, guildId?: string): string {
  const query = new URLSearchParams({ client_id: appId, scope: "bot applications.commands", permissions: String(resolvePermissions(permissions)) });
  if (guildId) query.set("guild_id", guildId);
  return `https://discord.com/oauth2/authorize?${query}`;
}

function readInstall(config: NonNullable<RawApp["integration_types_config"]>[string] | undefined): Required<InstallSettings> | null {
  if (!config) return null;
  const { scopes = [], permissions = "0" } = config.oauth2_install_params ?? {};
  return { scopes: scopes as Required<InstallSettings>["scopes"], permissions: BigInt(permissions) };
}

export function readApp(raw: RawApp): App {
  const { id, icon, cover_image: cover } = raw;
  return {
    id,
    name: raw.name,
    description: raw.description,
    iconURL: icon ? `${CDN}/app-icons/${id}/${icon}.png` : null,
    coverURL: cover ? `${CDN}/app-icons/${id}/${cover}.png` : null,
    tags: raw.tags ?? [],
    public: raw.bot_public ?? false,
    guildCount: raw.approximate_guild_count ?? 0,
    userCount: raw.approximate_user_install_count ?? 0,
    installURL: raw.custom_install_url ?? null,
    serverInstall: readInstall(raw.integration_types_config?.[ON_SERVERS]),
    userInstall: readInstall(raw.integration_types_config?.[FOR_PEOPLE]),
    termsURL: raw.terms_of_service_url ?? null,
    privacyURL: raw.privacy_policy_url ?? null,
    interactionsURL: raw.interactions_endpoint_url ?? null,
    eventsURL: raw.event_webhooks_url ?? null,
    eventTypes: raw.event_webhooks_status === EVENTS_ON ? (raw.event_webhooks_types ?? []) : [],
    raw,
  };
}

function installBody({ scopes, permissions = 0n }: InstallSettings, defaults: readonly string[]): object {
  // Discord takes a number here. All its permissions together still fit into one.
  return { oauth2_install_params: { scopes: scopes ?? defaults, permissions: Number(resolvePermissions(permissions)) } };
}

export function appBody({ installs, eventsURL, ...options }: EditAppOptions): object {
  return {
    description: options.description,
    icon: options.icon && imageData(options.icon),
    cover_image: options.cover && imageData(options.cover),
    tags: options.tags,
    custom_install_url: options.installURL,
    integration_types_config: installs && {
      [ON_SERVERS]: installs.server && installBody(installs.server, ["bot", "applications.commands"]),
      [FOR_PEOPLE]: installs.user && installBody(installs.user, ["applications.commands"]),
    },
    interactions_endpoint_url: options.interactionsURL,
    event_webhooks_url: eventsURL,
    event_webhooks_status: eventsURL === undefined ? undefined : eventsURL === null ? EVENTS_OFF : EVENTS_ON,
    event_webhooks_types: options.eventTypes,
  };
}
