# Servers, channels and roles

With the `guilds` intent, the client knows every server the bot is in, along with its channels and
roles. They are ready as soon as `connect()` has finished:

```ts
for (const guild of client.guilds.values()) {
  console.log(`${guild.name} has ${guild.channels.size} channels`);
}

const channel = client.channels.get("CHANNEL_ID");
await channel?.send("Hello!");
```

Messages and interactions lead to them too:

```ts
client.on("messageCreate", (message) => {
  console.log(message.guild?.name, message.channel?.name);
});
```

Both are `null` in direct messages.

## Channels

```ts
const guild = client.guilds.get("SERVER_ID")!;

const channel = await guild.createChannel({ name: "support", topic: "Ask here" });
await channel.edit({ slowmode: 10, reason: "Too busy" });
await channel.delete();
```

`type` can be `"text"` (the default), `"voice"`, `"category"`, `"announcement"`, `"stage"`, `"forum"` or
`"media"`. `channel.type` uses the same names, and has `"dm"`, `"publicThread"` and a few more.

Voice channels have a `bitrate` in kbit/s and a `videoQuality`: `channel.edit({ bitrate: 96, videoQuality: "720p" })`. Forums have
[more settings](./forums#defaults-of-a-forum). In a [Community](./server-setup#community) server,
`channel.edit({ type: "announcement" })` turns a text channel into an announcement channel.
`channel.url` is a link to the channel, and `category.children` has the channels in a category.

To post what is published in an announcement channel in another channel too, also in another server, let
that channel follow it. The bot needs the `ManageWebhooks` permission there:

```ts
const news = client.channels.get("CHANNEL_ID")!;
await news.addFollower("OTHER_CHANNEL_ID");
```

To make a channel private, hide it from everyone and show it to the people you choose. The server's
own ID stands for everyone:

```ts
client.command({
  name: "ticket",
  description: "Open a private channel",
  guildOnly: true,
  async run(interaction) {
    const { guild, user } = interaction;
    if (!guild) return;
    const channel = await guild.createChannel({
      name: `ticket-${user.username}`,
      permissionOverwrites: [
        { id: guild.id, type: "role", deny: ["ViewChannel"] },
        { id: user.id, type: "member", allow: ["ViewChannel"] },
        { id: client.user.id, type: "member", allow: ["ViewChannel"] },
      ],
    });
    await interaction.reply({ content: `Opened ${channel}`, ephemeral: true });
  },
});
```

### Permissions in a channel

`setPermissions()` changes what a role or a member may do in one channel. Only what you name changes, so nobody else loses anything.
This closes a channel for everyone but the team, and opens it again:

```ts
const guild = client.guilds.get("SERVER_ID")!;
const channel = guild.channels.get("CHANNEL_ID")!;

// The server's own ID stands for @everyone.
await channel.setPermissions(guild.id, { deny: ["SendMessages"], reason: "Too many messages" });
await channel.setPermissions("TEAM_ROLE_ID", { allow: ["SendMessages"] });

await channel.setPermissions(guild.id, { reset: ["SendMessages"] });
```

`allow` and `deny` count more than the permissions of someone's roles, and `reset` lets the roles decide again. `clearPermissions()` removes
everything that is set for a role or member. The bot needs the `ManageRoles` permission, and can only give and take what it has itself.

`channel.permissionOverwrites` has the current settings. To use them for another channel too:

```ts
const from = client.channels.get("CHANNEL_ID")!;
const to = client.channels.get("OTHER_CHANNEL_ID")!;

await to.edit({ permissionOverwrites: from.permissionOverwrites });
```

`channel.syncPermissions()` gives a channel the same permissions as its category.

### Copies of a channel

```ts
const channel = client.channels.get("CHANNEL_ID")!;

const copy = await channel.clone({ name: "support-2" });
```

The copy has the same settings and permissions, but no messages. What you name is different in the copy. The bot can only copy
permissions that it has itself.

### Order of channels

```ts
const channel = client.channels.get("CHANNEL_ID")!;

await channel.moveAbove("OTHER_CHANNEL_ID");
await channel.moveBelow("OTHER_CHANNEL_ID");
```

The channel also moves into the other one's category. Discord always shows text channels above voice
channels, so you can only move a channel next to one of the same kind.

### Channels the bot cannot see

Discord keeps the details of channels your bot has no access to for itself. They are still in
`channels`, but their name is `___hidden___` and their settings are placeholders. Only `id`, `type`,
`position` and `parentId` are real. Use `hidden` to leave them out:

```ts
const guild = client.guilds.get("SERVER_ID")!;

const visible = [...guild.channels.values()].filter((channel) => !channel.hidden);
```

`guild.fetchChannels()` doesn't return them at all. Once your bot gets access, Discord sends the real
details and `channelUpdate` is emitted.

## Threads

Threads are channels too. See [threads and forums](./forums).

## Roles

```ts
const guild = client.guilds.get("SERVER_ID")!;

const role = await guild.createRole({
  name: "Helper",
  color: 0x439cfb,
  permissions: ["ManageMessages", "ModerateMembers"],
});
await role.edit({ hoist: true });
await role.delete();
```

### Colors and icons

Servers with enough boosts can give roles two colors, Discord's holographic style, or an icon:

```ts
import { readFile } from "node:fs/promises";

const role = client.guilds.get("SERVER_ID")!.roles.get("ROLE_ID")!;

await role.edit({ color: [0x439cfb, 0xff5c8a], icon: "👑" });
await role.edit({ color: "holographic", icon: await readFile("crown.png") });
```

The icon is an emoji, or an image of up to 256 KB. `icon: null` removes it.

### Order

```ts
const role = client.guilds.get("SERVER_ID")!.roles.get("ROLE_ID")!;

await role.moveAbove("OTHER_ROLE_ID");
await role.moveBelow("OTHER_ROLE_ID");
```

The bot can only move roles that are below its own highest role.

### How many members have a role

```ts
const guild = client.guilds.get("SERVER_ID")!;

const counts = await guild.fetchRoleMemberCounts();
console.log(counts.get("ROLE_ID"));
```

If your bot [remembers members](./remembering#members), `role.members` has them.

`guild.fetchRole("ROLE_ID")` asks Discord for a single role. `fetchEmoji()`, `fetchSticker()` and `fetchScheduledEvent()` do the same for
those.

Some roles are not made by people: `role.botId` is the bot that a role belongs to, and `role.isBoosterRole` finds the one for boosters.

To give a role to someone, see [Members and moderation](./moderation#roles).

## Boosts and features

```ts
const guild = client.guilds.get("SERVER_ID")!;

console.log(`Level ${guild.boostLevel} with ${guild.boostCount} boosts`);
if (guild.community) console.log("This is a Community server");
```

`guild.features` has everything that Discord turned on for the server. To change settings, see [Server setup](./server-setup).

## What Aypa remembers

Servers, channels, active threads, roles and [who is in a voice channel](./voice) are kept in memory and
updated as they change. Members, messages and who is online are not, unless you
[turn them on](./remembering). Without that, fetch them when you need them:

```ts
const guild = client.guilds.get("SERVER_ID")!;
const member = await guild.fetchMember("USER_ID");
```

## Previews and widgets

```ts
const preview = await client.fetchGuildPreview("SERVER_ID");
console.log(`${preview.name}: ${preview.onlineCount} of ${preview.memberCount} are online`);

const guild = client.guilds.get("SERVER_ID")!;
await guild.editWidget({ enabled: true, channelId: "CHANNEL_ID" });
const widget = await client.fetchWidget(guild.id);
console.log(widget.inviteURL, widget.members.map((member) => member.name));
```

A preview works for your bot's own servers, and for all in Discord's server discovery. The widget is the
box about a server that websites can show. Changing it needs the `ManageGuild` permission.
