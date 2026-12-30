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

`autoArchive` sets after how many minutes without activity a thread is hidden: 60, 1440, 4320 or 10080. With `invitable: false`, only
moderators can add people to a private thread. You can change both later with `edit()`.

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

When people pick several tags to look for posts, they see those with any of them. `forum.edit({ tagFilter: "all" })` changes that to
posts with all of them.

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

## Defaults of a forum

```ts
const forum = client.channels.get("FORUM_ID")!;

await forum.edit({
  defaultReaction: "👍",
  postOrder: "created",
  postLayout: "gallery",
  threadSlowmode: 10,
  threadAutoArchive: 4320,
});
```

`postOrder` is `"activity"` or `"created"`, and `postLayout` is `"list"` or `"gallery"`. `threadSlowmode` and `threadAutoArchive` also work
in text channels. `threadAutoArchive` is only what people see selected when they start a thread, so your bot still has to set
`autoArchive` itself.

## The first message

```ts
const post = client.channels.get("THREAD_ID")!;

const question = await post.fetchFirstMessage();
console.log(question?.content ?? "It was deleted.");
```

For a post, this is what it started with. For another thread, it is the message that the thread belongs to, or `null` if there is none.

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

Use `private: true` for private threads. That needs the `ManageThreads` permission. Without it, `channel.fetchJoinedThreads()` has
those that the bot is in. If your bot runs without the
[cache](./remembering), `guild.fetchActiveThreads()` lists the active ones.

### Search

```ts
const forum = client.channels.get("FORUM_ID")!;

const { threads, total } = await forum.searchThreads({ name: "crash", tagIds: ["TAG_ID"], sort: "newest" });
console.log(`${total} posts, such as ${threads[0]?.name}`);
```

This finds active and archived threads, 25 at a time. `offset: 25` is the next page. You can also limit it with `archived`,
`before` and `after`, and `allTags: true` only finds posts with all of the tags. It works in forums and
text channels, but not in voice channels. The search is new in Discord, so it may still change.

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
