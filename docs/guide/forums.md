# Threads and forums

A thread is a small channel inside another one. In a forum, every post is a thread.

## Starting threads

```ts
await message.startThread({ name: "Discussion" });

const channel = client.channels.get("CHANNEL_ID")!;
await channel.createThread({ name: "Staff only", private: true });

const forum = client.channels.get("FORUM_ID")!;
await forum.createThread({ name: "A question", message: "How do I start?" });
```

You get a `Channel`, so `send()`, `edit()` and `delete()` work as in any other channel.

## Forum tags

```ts
const forum = client.channels.get("FORUM_ID")!;

await forum.edit({
  availableTags: [
    ...forum.availableTags,
    { name: "Solved", emoji: "✅" },
    { name: "Official", moderated: true },
  ],
});
```

::: warning This replaces the whole list
Include `...forum.availableTags` as above, or the existing tags are removed, also from posts.
:::

Only people who can manage threads can use a `moderated` tag. A forum has up to 20 tags.

Posts use the IDs of tags, up to 5:

```ts
client.command({
  name: "solved",
  description: "Mark this post as solved",
  guildOnly: true,
  async run(interaction) {
    const post = interaction.channel;
    const forum = client.channels.get(post?.parentId ?? "");
    const solved = forum?.availableTags.find((tag) => tag.name === "Solved");
    if (!post || !solved) {
      return interaction.reply({ content: "Use this in a forum post.", ephemeral: true });
    }

    await interaction.reply("Glad it works!");
    await post.edit({ tagIds: [...new Set([...post.tagIds, solved.id])] });
  },
});
```

`post.edit({ pinned: true })` keeps a post at the top of its forum. Each forum has one such post.

## Closing and finding threads

```ts
const thread = client.channels.get("THREAD_ID")!;
await thread.edit({ archived: true, locked: true });
```

An archived thread opens again when someone writes in it. If it is also `locked`, only moderators can
open it.

Active threads are in `guild.channels`, together with the other channels. Archived ones are not
remembered, so ask for them:

```ts
const forum = client.channels.get("FORUM_ID")!;

const old = await forum.fetchArchivedThreads({ limit: 50 });
const older = await forum.fetchArchivedThreads({ before: old.at(-1)?.archivedAt ?? undefined });
console.log(older.map((thread) => thread.name));
```

Use `private: true` for private threads. If your bot runs without the
[cache](./servers#what-aypa-remembers), `guild.fetchActiveThreads()` lists the active ones.

## Members of a thread

```ts
const thread = client.channels.get("THREAD_ID")!;

await thread.addThreadMember("USER_ID");
await thread.removeThreadMember("USER_ID");

for (const member of await thread.fetchThreadMembers()) console.log(member.displayName);
```

`fetchThreadMembers()` needs the `guildMembers` intent. `joinThread()` and `leaveThread()` are for the
bot itself.

## Events

```ts
client.on("threadCreate", async (thread) => {
  if (thread.parentId === "FORUM_ID") await thread.send("Thanks for your post!");
});

client.on("threadUpdate", (thread, old) => {
  if (thread.archived && !old?.archived) console.log(`${thread.name} was closed`);
});

client.on("threadDelete", ({ id, thread }) => console.log(`${thread?.name ?? id} was deleted`));
```

These need the `guilds` intent. `old` and the deleted `thread` are `undefined` if the thread was not
remembered, such as an archived one.
