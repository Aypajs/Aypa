# Aypa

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
