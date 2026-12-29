# Invites, emojis and events

Tools for running a server. The examples use a server the bot is in:

```ts
const guild = client.guilds.get("SERVER_ID")!;
console.log(guild.name);
```

## Invites

```ts
const channel = client.channels.get("CHANNEL_ID")!;

const invite = await channel.createInvite({ hours: 24, maxUses: 1, unique: true });
await client.sendDirectMessage("USER_ID", `Join us: ${invite}`);
```

`hours` can be up to 168, which is 7 days, and 0 means that the invite works forever.

```ts
const guild = client.guilds.get("SERVER_ID")!;

for (const invite of await guild.fetchInvites()) {
  console.log(invite.code, invite.inviter?.tag, invite.uses);
  if (!invite.expiresAt) await invite.delete("No permanent invites");
}
```

`client.fetchInvite("https://discord.gg/CODE")` looks up any invite. Then `invite.guildName`, `memberCount` and `onlineCount`
tell about its server. The `inviteCreate` and
`inviteDelete` events need the `guildInvites` intent and the `ManageChannels` permission.

### For certain people

```ts
const channel = client.channels.get("CHANNEL_ID")!;

const invite = await channel.createInvite({ userIds: ["USER_ID"], roleIds: ["ROLE_ID"] });
await invite.addUsers(["ANOTHER_USER_ID"]);
await invite.removeUsers(["USER_ID"]);
```

With `userIds`, only these people can use the invite. With `roleIds`, everyone who joins with it gets the
roles, which needs the `ManageRoles` permission.

### To an Activity or a stream

In a voice channel, an invite can open an [Activity](https://discord.com/developers/docs/activities/overview) or show someone's stream:

```ts
const voice = client.channels.get("VOICE_CHANNEL_ID")!;

const game = await voice.createInvite({ activityId: "ACTIVITY_APP_ID" });
const stream = await voice.createInvite({ streamerId: "USER_ID" });
```

The person has to be streaming in that channel already.

To see who is in an Activity of your own app, ask with the ID that the Activity gets from Discord:
`client.fetchActivity("INSTANCE_ID")` has the `userIds`, and is `null` once it has ended.

## Emojis

```ts
import { readFile } from "node:fs/promises";

const guild = client.guilds.get("SERVER_ID")!;

const emoji = await guild.createEmoji({ name: "party", image: await readFile("party.png") });
await client.sendMessage("CHANNEL_ID", `New emoji: ${emoji}`);

const wave = guild.emojis.find((emoji) => emoji.name === "wave");
await wave?.edit({ name: "hello" });
await wave?.delete();
```

To react with one, use `message.react(String(emoji))`.

With the `guildExpressions` intent, `guild.emojis` stays up to date and `emojisUpdate` tells you about
changes. Without it, use `guild.fetchEmojis()`.

### Emojis of your bot

A bot can have up to 2000 emojis of its own, and use them in every server:

```ts
import { readFile } from "node:fs/promises";

const coin = await client.createEmoji({ name: "coin", image: await readFile("coin.png") });
await client.sendMessage("CHANNEL_ID", `You have 5 ${coin}`);

for (const emoji of await client.fetchEmojis()) console.log(emoji.name, String(emoji));
```

They have `edit({ name })` and `delete()` too.

Servers can also have [stickers and sounds](./expressions).

## Scheduled events

These are the events people can sign up for at the top of the channel list. They are either in a
voice or stage channel, or somewhere else:

```ts
const guild = client.guilds.get("SERVER_ID")!;

await guild.createScheduledEvent({
  name: "Game night",
  startsAt: new Date("2030-05-01T19:00:00Z"),
  channelId: "VOICE_CHANNEL_ID",
});

const meetup = await guild.createScheduledEvent({
  name: "Meetup",
  description: "Bring snacks",
  startsAt: new Date("2030-06-01T12:00:00Z"),
  endsAt: new Date("2030-06-01T18:00:00Z"),
  location: "The park",
});
await client.sendMessage("CHANNEL_ID", meetup.url);
```

Events with a `location` need `endsAt`. You can also set a cover `image`.

### Events that repeat

```ts
const guild = client.guilds.get("SERVER_ID")!;

await guild.createScheduledEvent({
  name: "Quiz night",
  startsAt: new Date("2030-05-03T18:00:00Z"),
  channelId: "VOICE_CHANNEL_ID",
  repeats: "weekly",
});
```

`repeats` is `"daily"`, `"weekdays"`, `"weekends"`, `"weekly"`, `"everyTwoWeeks"`, `"monthly"` or `"yearly"`. The day comes from
`startsAt`: this one is every Friday. A monthly event keeps its day of the week, such as every first Friday. Stop it with
`event.edit({ repeats: null })`.

Discord counts the days in UTC, also for `"weekdays"` (Monday to Friday) and `"weekends"`. If an event starts late in the evening in
America, that is already the next day.

### One date of an event

```ts
const guild = client.guilds.get("SERVER_ID")!;
const events = await guild.fetchScheduledEvents();
const quiz = events.find((event) => event.name === "Quiz night")!;

const [next, second] = quiz.nextDates();
await quiz.cancelDate(next!);
const moved = await quiz.changeDate(second!, { startsAt: new Date(second!.getTime() + 3_600_000) });
```

All other dates stay as they are. `nextDates()` lists the dates of the rule, and `changedDates` those that were moved or canceled.
`moved.undo()` makes a date like the others again. This is new in Discord, so it may still change.

People can say that they are interested in one date only:

```ts
const guild = client.guilds.get("SERVER_ID")!;
const [event] = await guild.fetchScheduledEvents();
const [next] = event!.nextDates();

console.log(await event!.fetchUserCount(next), await event!.fetchUsers({ date: next }));
```

### Look at events and change them

```ts
const guild = client.guilds.get("SERVER_ID")!;

for (const event of await guild.fetchScheduledEvents()) {
  console.log(event.name, event.status, event.userCount);
}
```

`event.start()` starts an event, and `event.end()` ends it, or cancels it if it has not started. Both
return the changed event, as does `edit()`, so continue with that one:

```ts
const guild = client.guilds.get("SERVER_ID")!;

let [event] = await guild.fetchScheduledEvents();
event = await event?.start();
await event?.end();
```

There are also `delete()`, `fetchUsers()`, and `fetchUserCount()` for how many people are interested right now. `scheduledEventCreate`, `scheduledEventUpdate` and
`scheduledEventDelete` need the `guildScheduledEvents` intent.

## The server's own link

Servers with enough boosts can choose their own link. The bot needs the `ManageGuild` permission:

```ts
const link = await client.guilds.get("SERVER_ID")!.fetchVanityInvite();
if (link) console.log(`${link.url} was used ${link.uses} times`);
```

## Connected apps

See which bots and services such as Twitch are connected to a server, and remove one. The bot needs the `ManageGuild` permission:

```ts
const guild = client.guilds.get("SERVER_ID")!;

for (const app of await guild.fetchIntegrations()) console.log(app.name, app.type);
await guild.removeIntegration("INTEGRATION_ID", "Not used anymore");
```

Removing a bot also kicks it, so be careful with the ID.

## Audit log

The audit log shows who changed what. The bot needs the `ViewAuditLog` permission.

```ts
const guild = client.guilds.get("SERVER_ID")!;

const kicks = await guild.fetchAuditLog({ action: "memberKick", limit: 10 });
for (const entry of kicks) {
  console.log(`${entry.user?.tag} kicked ${entry.targetId}: ${entry.reason}`);
}
```

Your editor suggests the actions as you type, and you can also filter by `userId`. `entry.changes`
lists the settings that changed, with their `old` and `new` value.

To get entries as they happen, use the `guildModeration` intent:

```ts
client.on("auditLogEntry", (entry) => {
  if (entry.action === "channelDelete") {
    console.log(`${entry.userId} deleted channel ${entry.targetId}`);
  }
});
```
