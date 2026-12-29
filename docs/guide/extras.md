# Ready-made extras

Extras are commands and events that many bots have. You get them as files in your bot, so you can change everything about
them. This needs a bot that was made with [`create-aypa`](./getting-started):

```sh
yarn aypa add extra
```

or name them: `yarn aypa add extra roles logs`. Aypa never replaces your own files. At the end, it shows what is left to do,
such as an intent to turn on.

| Extra | What it adds |
| --- | --- |
| `moderation` | `/ban`, `/kick`, `/timeout` and `/clear` |
| `welcome` | Greets new members |
| `music` | `/play` and more, for audio files in [voice channels](./audio) |
| `tickets` | [Private threads](#tickets) between members and your team |
| `reminders` | `/remind` and `/reminders` |
| `levels` | Points for writing messages, with `/rank` and `/leaderboard` |
| `roles` | Members [pick their own roles](#roles) |
| `giveaways` | People join with a button, and the [winners](#giveaways) are drawn on time |
| `logs` | Writes what [happens in the server](#logs) to a channel |

`reminders`, `levels`, `roles`, `giveaways` and `logs` [save](./saving) things in the `data` folder, which needs Node.js 22.13
or newer.

## Roles

`/roles` puts a message in the channel, where members pick their roles. It asks you for the text and up to 25 roles, and has two
styles:

- **`buttons`**: a button for each role. Press it to get the role, and again to lose it.
- **`menu`**: one button that opens a menu only for you, with the roles you have already picked.

Only people with the `ManageRoles` permission see the command, and nobody can offer roles that are as high as their own. The bot's
own role has to be above the roles that it gives. Move it in the server settings under **Roles**.

## Giveaways

| Command | What it does |
| --- | --- |
| `/giveaway start` | Starts one in this channel, for some minutes, hours or days |
| `/giveaway end` | Draws the winners now |
| `/giveaway redraw` | Draws one more winner, for example if someone does not answer |

People join with the button and leave with it too. If the bot is off when the time comes, it draws the winners right after
it starts. Giveaways are forgotten 30 days after they end.

## Logs

`/logs` chooses the channel. Leave the channel out to turn the logs off. The bot then writes there when

- a message is deleted or edited, with what it said before,
- someone joins, leaves, is banned, or their ban is lifted.

::: warning Who can read them
The logs show deleted messages from every channel that the bot can see, also private ones. Choose a channel that only your team
can read.
:::

The bot remembers the last 100 messages of each channel, and only those that were sent while it ran. Change the number at `cache` in
`src/client`. For older messages, the log says that the text is not known. Messages of bots are left out.

This needs the **Server Members Intent** and the **Message Content Intent** in the
[developer portal](https://discord.com/developers/applications).

## Tickets

`/tickets` puts a button in the channel. It opens a private thread between the member and your team. If you choose a `log`
channel, the bot writes there who opens and closes tickets. Without one, nothing is saved. The button remembers your choice: to change it,
delete the message and use `/tickets` again.

When a ticket is closed, the log also gets a **copy of it as a text file**, with every message. Turn on the **Message Content
Intent** in the [developer portal](https://discord.com/developers/applications) for that, or Discord hides from the bot what members
wrote. The bot needs to be allowed to attach files in the log channel. Links to pictures in the copy stop working after a while.
