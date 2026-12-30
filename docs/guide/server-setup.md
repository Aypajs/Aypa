# Server setup

Change a server's settings, greet new members, and give your bot its own look. The bot needs the
`ManageGuild` permission.

## Settings

```ts
import { readFile } from "node:fs/promises";

const guild = client.guilds.get("SERVER_ID")!;

await guild.edit({
  name: "Chess club",
  icon: await readFile("icon.png"),
  verificationLevel: "medium",
  notifications: "mentions",
  reason: "New look",
});
```

| Option | Meaning |
| --- | --- |
| `name`, `description` | `description` is for Community servers |
| `icon`, `banner`, `inviteBackground` | Images. `null` removes them. The last two need enough boosts. |
| `verificationLevel` | What people need before they can write: `"none"`, `"low"`, `"medium"`, `"high"` or `"highest"` |
| `mediaFilter` | Whose images Discord scans: `"off"`, `"membersWithoutRoles"` or `"everyone"` |
| `notifications` | What members are notified about by default: `"all"` or `"mentions"` |
| `systemChannelId` | Where Discord posts who joined |
| `systemMessages` | Which messages it posts there by itself, such as `{ boosts: false, tips: false }`. Also `joins`, `waveButtons`, `subscriptions` and `subscriptionButtons`. What you leave out stays as it is |
| `afkChannelId`, `afkMinutes` | Where people go who are away in a voice channel, and after how long: 1, 5, 15, 30 or 60 |
| `rulesChannelId`, `updatesChannelId`, `alertsChannelId`, `locale` | Community servers only |
| `boostBar` | Shows everyone how many boosts are missing for the next level |
| `community` | Turns Community on or off |

`guild` has all of them too, to read them: `guild.notifications` or `guild.systemMessages.boosts`. `guild.moderatorsNeed2FA` can only be
changed by the owner, in Discord.

### Community

Discord needs a channel for the rules and one for its news to moderators:

```ts
const guild = client.guilds.get("SERVER_ID")!;

await guild.edit({
  community: true,
  rulesChannelId: "RULES_CHANNEL_ID",
  updatesChannelId: "TEAM_CHANNEL_ID",
  verificationLevel: "low",
  mediaFilter: "everyone",
});
```

The bot needs the `Administrator` permission for this. If something is missing, the [`DiscordAPIError`](./errors) says what.

## Welcome screen

Community servers can show new members up to five channels to start with:

```ts
const guild = client.guilds.get("SERVER_ID")!;

await guild.editWelcomeScreen({
  enabled: true,
  description: "We play chess every Friday",
  channels: [
    { id: "RULES_CHANNEL_ID", description: "Read the rules", emoji: "📜" },
    { id: "CHAT_CHANNEL_ID", description: "Say hello", emoji: "👋" },
  ],
});

const screen = await guild.fetchWelcomeScreen();
console.log(screen.channels.length);
```

`channels` replaces the whole list. Include the ones you want to keep.

## Questions for new members

Discord calls this onboarding. People pick answers, and get the matching roles and channels. It needs a
Community server, and the `ManageRoles` permission too:

```ts
const guild = client.guilds.get("SERVER_ID")!;
const { questions } = await guild.fetchOnboarding();

await guild.editOnboarding({
  questions: [
    ...questions,
    {
      title: "How well do you play?",
      required: true,
      answers: [
        { title: "Beginner", emoji: "🌱", roleIds: ["BEGINNER_ROLE_ID"] },
        { title: "Advanced", emoji: "🏆", roleIds: ["ADVANCED_ROLE_ID"], channelIds: ["CHANNEL_ID"] },
      ],
    },
  ],
});
```

`questions` replaces the whole list, so include the existing ones as above.

| Setting of a question | Meaning |
| --- | --- |
| `multiple` | People can pick more than one answer |
| `required` | People have to answer before they can go on |
| `dropdown` | Shows a list to open instead of buttons |
| `onJoin` | `false` only shows it under **Channels & Roles**, not while joining |

To turn it on, set `enabled: true`. Discord then wants at least 7 `defaultChannelIds`, which are the
channels that everyone sees, and everyone has to be able to write in 5 of them.

## Templates

A template is a copy of a server's channels, roles and settings. Everyone with the link can make a new server from it:

```ts
const guild = client.guilds.get("SERVER_ID")!;

const template = await guild.createTemplate({ name: "Chess club", description: "Channels for a small club" });
console.log(template.url);
```

A server has one template. Find it again with `guild.fetchTemplates()`, and look up others with `client.fetchTemplate(link)`. When the
server has changed, `template.outdated` is `true`, and `template.sync()` updates it. This needs the `ManageGuild` permission.

## Your bot's name and picture

```ts
import { readFile } from "node:fs/promises";

// Everywhere
await client.editProfile({ avatar: await readFile("bot.png"), bio: "I run the chess club" });

// In one server
const guild = client.guilds.get("SERVER_ID")!;
await guild.editBotProfile({ nickname: "Chess bot", banner: await readFile("banner.png") });
```

`client.editProfile()` also takes `username` and `banner`, and `guild.editBotProfile()` takes `avatar`
and `bio`. Discord only allows a few changes per hour, so do not do this on every start.

## Who can add your bot

```ts
const app = await client.fetchApp();
console.log(`${app.name} is in about ${app.guildCount} servers and has ${app.userCount} people`);

await client.editApp({
  description: "Runs the chess club",
  tags: ["chess", "games"],
  installs: { server: { permissions: ["SendMessages", "ManageRoles"] }, user: {} },
});
```

These are the settings from the [developer portal](https://discord.com/developers/applications). `installs` says who can add
the bot and what it gets then: `server` is for servers, and `user` for people who add it to their account. It replaces both, so leave
one out to turn it off.

### A link to add it

```ts
client.command({
  name: "invite",
  description: "Add this bot to your own server",
  run: async (interaction) => interaction.reply({ content: await client.fetchInviteLink(), ephemeral: true }),
});
```

The link asks for the permissions that your commands name in [`botPermissions`](./command-rules). If the bot needs more, name all of them:
`client.fetchInviteLink({ permissions: ["SendMessages", "ManageRoles"] })`.

### Other settings

`editApp()` also takes the `icon`, the address behind the "Add App" button as `installURL`, and the addresses for
[bots on a website](./web).
