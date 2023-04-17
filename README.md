<div align="center">

<!-- # Aypa -->
<br />
<p>
<a herf="https://www.npmjs.com/package/aypa"><img src="docs/logo.svg" width="546" alt="Aypa" /> </a>
<p>
<br />

<p>
<a href="https://discord.gg/"><img src="https://img.shields.io/discord/947181191289786399?color=5865F2&logo=discord&logoColor=white" alt="Discord Server"> </a>
<a href="https://www.npmjs.com/package/aypa"><img src="https://img.shields.io/npm/dt/aypa" alt="npm downloads"> </a>
<a href="https://github.com/Aypajs/Aypa/releases"><img src="https://img.shields.io/npm/v/aypa" alt="npm version"> </a>
</p>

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
