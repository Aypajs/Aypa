# Versions

Aypa follows [semantic versioning](https://semver.org). From 1.0 on:

- **1.0.1** repairs something.
- **1.1.0** adds something. Your bot works as before.
- **2.0.0** may change or remove something, and comes with a guide for it.

So everything in this documentation keeps its name and does the same until 2.0. Updating within `^1.0.0` is safe.

## What can change earlier

- **Listening in voice channels.** It is [experimental](./audio#listening), because Discord does not document it.
- **Raw data.** The `raw` properties, the `raw` event and the `Raw…` types are what Discord sends, so they follow Discord.
- **What Discord removes.** If Discord turns off a feature, Aypa cannot keep it.
- **Types can become more exact**, if they were wrong before.
- **Tests can become stricter.** [`aypa/testing`](./testing) learns more of Discord's rules over time. A test can then fail because of
  something that Discord would have refused all along.
- **The words of error messages.** Check the class of an error, or the `code` of a [`DiscordAPIError`](./errors), and not its text.
- **Anything that is not in the documentation**, such as files inside the package.

If something will go away in 2.0, your editor crosses it out before that and shows what to use instead.

## Node.js

Aypa supports the Node.js versions that [get updates](https://nodejs.org/en/about/previous-releases), starting with 22.12. A
minor version can drop one that no longer does.
