# Members and moderation

A `Member` is a user in a server, with their nickname, roles and permissions there.

| Where you get one | |
| --- | --- |
| `interaction.member` | Who used the command, button or form |
| A `member` command option | Who they picked |
| `message.member` | Who wrote the message |
| The `memberAdd` event | Who joined |
| `guild.fetchMember(userId)` | Anyone in the server |
| `guild.searchMembers(text)` | Members whose name starts with a text |
| `guild.loadMembers()` | [All members](#listing-members) |
| `guild.members` | The ones your bot [remembers](./remembering#members) |

`member.user` has what is the same everywhere: `user.badges` such as `"staff"` or `"earlySupporter"`, and `user.nameplate`, the background
behind the name. `user.accentColor` and `user.bannerURL` only come with `client.fetchUser(id)`.

## A moderation command

```ts
import { Permissions } from "aypa";

client.command({
  name: "timeout",
  description: "Stop someone from talking for a while",
  guildOnly: true,
  defaultMemberPermissions: Permissions.ModerateMembers,
  options: {
    member: { type: "member", description: "Who", required: true },
    minutes: { type: "integer", description: "How long", min: 1, max: 40320 },
  },
  async run(interaction, { member, minutes = 10 }) {
    if (!member) return interaction.reply("They are not in this server.");
    if (!interaction.member?.outranks(member)) {
      return interaction.reply({ content: "Your role is not above theirs.", ephemeral: true });
    }
    await member.timeout({ minutes, reason: `By ${interaction.user.tag}` });
    await interaction.reply(`${member.displayName} is timed out for ${minutes} minutes.`);
  },
});
```

`member` can be `undefined` even when the option is required, because Discord also lets people pick
someone who has left.

::: warning Check who is asking
Discord only checks that the **bot** may act on someone. Without `outranks()`, a moderator could use
your bot to act on an admin.
:::

## Actions

```ts
const guild = client.guilds.get("SERVER_ID")!;
const member = await guild.fetchMember("USER_ID");

await member.timeout({ minutes: 60, reason: "Spam" });
await member.removeTimeout();
await member.setNickname("New name");
await member.kick("Broke the rules");
await member.ban({ deleteMessageDays: 1, reason: "Spam" });

// Several changes in one request
await member.edit({ nickname: "New name", roleIds: ["ROLE_ID"], timeoutMinutes: 10 });

// By ID, also for users who are not in the server
await guild.ban("USER_ID", { reason: "Raid" });
const ban = await guild.fetchBan("USER_ID"); // null if they are not banned
if (ban) console.log(ban.reason);
await guild.unban("USER_ID");
```

The reason shows up in the server's audit log. `roleIds` in `edit()` replaces all roles they have, so use
[`addRole()`](#roles) to give only one.

### During a raid

Stop new people from joining, and members from writing to each other in private. You choose for how many
hours, up to 24:

```ts
const guild = client.guilds.get("SERVER_ID")!;

await guild.pause({ invites: 2, directMessages: 2 });

// End it early
await guild.pause({ invites: 0, directMessages: 0 });
```

This needs the `ManageGuild` permission. To see whether something is paused, get the server
from `client.guilds` again and read `invitesPausedUntil` or `directMessagesPausedUntil`.

Ban many people at once:

```ts
const guild = client.guilds.get("SERVER_ID")!;

const { banned, failed } = await guild.banMany(["USER_ID", "OTHER_ID"], { reason: "Raid" });
console.log(`Banned ${banned.length}, could not ban ${failed.length}`);
```

This needs the `BanMembers` and `ManageGuild` permissions. To stop bad messages before anyone sees
them, use [AutoMod](./automod).

### Removing inactive members

Discord calls this pruning. Always count first, because these people have to join again:

```ts
const guild = client.guilds.get("SERVER_ID")!;

const count = await guild.countInactiveMembers({ days: 30 });
if (count < 100) await guild.removeInactiveMembers({ days: 30, reason: "Not here for a month" });
```

This is about people who were not online for that many days, from 1 to 30. Members with a role stay,
unless they only have roles from `roleIds`. It needs the `KickMembers` and `ManageGuild` permissions.

If Discord refuses, you get a [`DiscordAPIError`](./errors). The bot needs the matching permission,
and its highest role has to be above the member's.

## Roles

```ts
const guild = client.guilds.get("SERVER_ID")!;
const member = await guild.fetchMember("USER_ID");

await member.addRole("ROLE_ID");
await member.removeRole("ROLE_ID");

const [highest] = member.roles;
console.log(highest?.name);
```

`member.roles` has the highest role first. `member.boostingSince` is a date if they boost the server, and `member.pending` is `true`
until they accept its rules.

## Permissions

`can()` tells you what a member may do:

```ts
client.on("messageCreate", async (message) => {
  const { member, channel } = message;
  if (member?.can("ManageMessages")) console.log("Moderator");
  if (channel && member?.can("AttachFiles", channel)) console.log("Can upload here");
});
```

Without a channel, you get the permissions in the whole server. Pass a channel to include that
channel's own settings. For `interaction.member`, Discord has already worked out the permissions in
the current channel, so you don't need to pass it.

Administrators and the owner can do everything, and someone who is timed out can only read.

Discord hides the settings of [channels your bot can't see](./servers#channels-the-bot-cannot-see), so
`can()` throws an error for them. If you ask about the bot itself, the answer is `false`.

`guild.me` is the bot itself in a server. It is always up to date and needs no intent, so you can check first whether the bot may do something:

```ts
const guild = client.guilds.get("SERVER_ID")!;
const member = await guild.fetchMember("USER_ID");

if (guild.me?.can("BanMembers") && guild.me.outranks(member)) await member.ban();
```

If you turned off the cache, let Discord work it out. The answer has one bit for each permission:

```ts
import { Permissions } from "aypa";

const channel = await client.fetchChannel("CHANNEL_ID");
const permissions = await channel.fetchMemberPermissions("USER_ID");
if (permissions & Permissions.SendMessages) console.log("Can write here");
```

Servers have `fetchMemberPermissions()` as well, and both have `fetchRolePermissions()`.

## Listing members

```ts
const guild = client.guilds.get("SERVER_ID")!;

const [anna] = await guild.searchMembers("anna", { limit: 1 });

const everyone = await guild.loadMembers();
const helpers = everyone.filter((member) => member.roleIds.includes("ROLE_ID"));

const some = await guild.loadMembers({ userIds: ["USER_ID", "OTHER_USER_ID"] });
```

`loadMembers()` gets everyone over the bot's connection, which is the fastest way. It needs the privileged
`guildMembers` intent, unless you pass `userIds`. Discord allows loading everyone once every 30 seconds
for each server, so a second call waits.

Aypa does not remember the members, so keep the result if you need it again, or
[turn that on](./remembering#members).

`guild.fetchMembers({ limit, after })` gets members in order of user ID, 1,000 unless you set a `limit`. It needs
the same intent, and asks Discord once for every 1,000. Use it if your bot does not `connect()`.

## Voice channels

`member.voice` lets you move, mute and disconnect someone. See [Voice channels](./voice).

## Requests to join

In some servers, people answer a few questions first, and the team decides who gets in:

```ts
const guild = client.guilds.get("SERVER_ID")!;

const { requests, total } = await guild.fetchJoinRequests();
console.log(`${total} people are waiting`);

for (const request of requests) {
  const answers = request.answers.map(({ question, answer }) => `${question}: ${answer}`);
  console.log(request.user?.tag, answers.join(", "));
  if (answers.length) await request.approve();
  else await request.reject("Please answer the questions.");
}
```

`status` finds others: `"waiting"` (the default), `"rejected"` or `"approved"`.

::: warning Not everywhere yet
This is new in Discord and may still change. Discord can answer that the feature is
"temporarily disabled" (40006). Then bots cannot use it in that server.
:::

## Welcoming people

Joins and leaves need the privileged `guildMembers` intent:

```ts
const client = new Client(process.env.BOT_TOKEN, {
  intents: ["guilds", "guildMembers"],
});

client.on("memberAdd", async (member) => {
  await client.sendMessage("CHANNEL_ID", `Welcome ${member}!`);
  await member.addRole("ROLE_ID");
});

client.on("memberRemove", ({ user }) => console.log(`${user.tag} left`));
```

People can show the tag of one server next to their name. `user.serverTag` has it, for example to give a role to those who show
yours:

```ts
client.on("memberUpdate", async (member) => {
  if (member.user.serverTag?.guildId === member.guildId && !member.roleIds.includes("ROLE_ID")) await member.addRole("ROLE_ID");
});
```
