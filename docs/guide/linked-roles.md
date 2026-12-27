# Linked roles

A linked role is one that people get by themselves when they connect an account of yours, such as a game with level 10 or
higher. You decide what can be compared, and the admins of each server decide what it takes.

## 1. Say what can be compared

Run this once, and again when something changes:

```ts
await client.setLinkedRoleFields([
  { key: "level", type: "numberAtLeast", name: "Level", description: "Has reached this level" },
  { key: "joined", type: "daysAgoAtLeast", name: "Days with us", description: "Has had an account for this long" },
  { key: "supporter", type: "isTrue", name: "Supporter", description: "Supports the game" },
]);
```

| Type | Value | Admins choose |
| --- | --- | --- |
| `numberAtLeast`, `numberAtMost`, `numberIs`, `numberIsNot` | A number | The number |
| `daysAgoAtLeast`, `daysAgoAtMost` | A `Date` | The number of days |
| `isTrue`, `isFalse` | `true` or `false` | |

There can be up to 5 fields.

## 2. Let people log in

This part needs a website, because people have to allow it with [Discord's login](https://docs.discord.com/developers/topics/oauth2).
Ask for the `identify` and `role_connections.write` scopes, and put the address of the page into **Linked Roles Verification URL** in
the developer portal. Discord's [tutorial](https://docs.discord.com/developers/tutorials/configuring-app-metadata-for-linked-roles)
shows every step.

## 3. Send someone's values

The login gives you an access token for the person:

```ts
await client.setLinkedRole(accessToken, {
  platformName: "My Game",
  username: "PlayerOne",
  values: { level: 12, joined: new Date("2026-01-15"), supporter: true },
});
```

Send the values again when they change, and Discord updates the roles. Keep access tokens as safe as passwords.
