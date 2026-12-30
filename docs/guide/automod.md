# AutoMod

With AutoMod, Discord checks messages before anyone sees them. The rules keep working while your bot
is offline. The bot needs the `ManageGuild` permission.

## Making a rule

```ts
const guild = client.guilds.get("SERVER_ID")!;

await guild.createAutoModRule({
  name: "No invites",
  trigger: "keywords",
  keywords: ["*discord.gg/*"],
  block: "Please do not post invites.",
  alertChannelId: "MOD_CHANNEL_ID",
  timeoutMinutes: 10,
  exemptRoleIds: ["MOD_ROLE_ID"],
});
```

| `trigger` | Looks for | Settings |
| --- | --- | --- |
| `"keywords"` | Words in messages | `keywords`, `patterns`, `allow` |
| `"presets"` | Words from Discord's own lists | `presets`: `"profanity"`, `"sexual"`, `"slurs"`, and `allow` |
| `"mentions"` | Messages with many mentions | `mentionLimit`, `raidProtection` |
| `"spam"` | Messages that look like spam | |
| `"profile"` | Words in member profiles | `keywords`, `patterns`, `allow` |

Put `*` at the start or end of a keyword to find it inside longer words too. `patterns` are regular
expressions in Rust's format.

| Action | Effect |
| --- | --- |
| `block` | Stops the message. On by default. Use a text to tell the author why, or `false` to let it through. |
| `alertChannelId` | Posts what was found in a channel |
| `timeoutMinutes` | Times the author out. For `"keywords"` and `"mentions"`. The bot also needs `ModerateMembers`. |

For `"profile"`, `block` stops the member from talking until they change their profile, and it cannot
have a text.

Discord ignores members who can manage the server, so test your rules with another account.

## Changing rules

```ts
const guild = client.guilds.get("SERVER_ID")!;

for (const rule of await guild.fetchAutoModRules()) {
  if (rule.name === "No invites") await rule.edit({ timeoutMinutes: null });
  if (rule.name === "Old rule") await rule.delete();
}
```

`guild.fetchAutoModRule(id)` gets a single one.

`edit()` changes only what you pass. Lists such as `keywords` are replaced, and `null` turns
`alertChannelId` or `timeoutMinutes` off. The trigger of a rule cannot be changed.

## When a rule does something

```ts
client.on("autoModAction", (action) => {
  if (action.type === "block") {
    console.log(`Blocked ${action.userId} for "${action.keyword}": ${action.content}`);
  }
});
```

This needs the `autoModerationExecution` intent. `content` is empty without the `messageContent`
intent.

`autoModRuleCreate`, `autoModRuleUpdate` and `autoModRuleDelete` tell you when the rules themselves
change. They need the `autoModerationConfiguration` intent.

The `autoModAction` event comes once for each thing the rule does, so a rule that blocks and alerts sends two. Check
`action.type`, which is `"block"`, `"alert"`, `"timeout"` or `"blockMember"`, to count each message
once.
