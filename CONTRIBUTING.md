# Contributing to Aypa

Thank you for helping. You can report a bug, suggest an idea, improve a guide or change the code.

- **Bugs and ideas:** open an [issue](https://github.com/Aypajs/Aypa/issues/new/choose).
- **Security problems:** do not open an issue. See [SECURITY.md](SECURITY.md).
- **Guides:** each page of the [documentation](https://aypajs.github.io/Aypa/) has a link to edit it.
- **Larger changes:** open an issue first, so that nobody works for nothing.

## Set up the project

You need [Node.js](https://nodejs.org) 22.18 or newer and [Yarn](https://classic.yarnpkg.com) 1. The tests for audio also need
[FFmpeg](https://ffmpeg.org/download.html).

```sh
git clone https://github.com/Aypajs/Aypa.git
cd Aypa
yarn install
yarn test
```

| Command | What it does |
| --- | --- |
| `yarn build` | Builds the package into `dist`, with the code of all files in a few large ones, because they load faster |
| `yarn test` | Runs all tests. They use an imitation of Discord, so they need no token |
| `yarn test:types` | Checks the types, and every example in the documentation |
| `yarn test:bots` | Tries the example bots and the bots from `create-aypa` |
| `yarn bench` | Measures speed and memory. Compare the numbers before and after a change |

For the documentation, build the package first, then:

```sh
cd docs
yarn install
yarn dev
```

## Where things are

| Folder | What is in it |
| --- | --- |
| `src` | The package. `client.ts` ties everything together |
| `src/gateway`, `src/rest` | The connection to Discord, and requests to its API |
| `src/interactions`, `src/components`, `src/commands` | Commands, buttons, menus and forms |
| `src/structures` | Servers, channels, members, messages and so on |
| `src/types` | Data as Discord sends it |
| `src/voice`, `src/processes`, `src/testing` | The parts `aypa/voice`, `aypa/processes` and `aypa/testing` |
| `create-aypa` | The starter for new bots |
| `test` | The tests |
| `bench` | The measurements |
| `docs` | The documentation. The reference is made from the comments in `src` |

## What a change needs

- **A test** that fails without the change.
- **A description** (`/** … */`) for everything public. The checks fail if one is missing.
- **A place in the guides**, if people should know about it.
- **No new packages** that bots would have to install, unless we agreed on it in an issue.
- **Nothing that breaks bots.** Within 1.x, names stay and keep doing the same. See
  [Versions](https://aypajs.github.io/Aypa/guide/versions).

Use plain names and short comments that say why, not what. Write commit messages such as `fix: keep the order of messages` or
`feat: add soundboard sounds`.
