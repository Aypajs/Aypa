<div align="center">

<!-- # Aypa -->

![Aypa](https://media.discordapp.net/attachments/715511027688538152/1097382907141705789/Frame_3.png?width=1319&height=562)
<br />

[![Discord](https://img.shields.io/discord/947181191289786399?color=5865F2&logo=discord&logoColor=white)](https://discord.gg/)
[![npm](https://img.shields.io/npm/dt/aypa)](https://www.npmjs.com/package/aypa)
[![npm](https://img.shields.io/npm/v/aypa)](https://github.com/Aypajs/Aypa/releases)

<p> Aypa is a powerful Node.js module easy to use, feature-rich and async-ready that allows you to easily interact with the Discord API.</p>

</div>
<!-- # About -->

# Installation

**You will need NodeJS 10.4+.**

```sh
yarn add aypa
npm install aypa
```

# Example usage

```js
const { Client } = require("aypa");

const client = new Client("BOT-TOKEN", {
  intents: ["guildMessages"],
});

client.on("ready", () => {
  console.log(`${client.user.tag} Login Successful!`);
});

client.connect();
```

# Useful Links

- [Website](https://github.com/Aypajs/Aypa)
- [Repository](https://github.com/Aypajs/Aypa)
- [Npm](https://www.npmjs.com/package/aypa)
- [Discord](https://discord.gg/)
- [Changelog](https://github.com/Aypajs/Aypa/releases)

<!-- # Contributing -->

# License

Refer to the [LICENSE](LICENSE) file.
