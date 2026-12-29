# Benchmark

How Aypa compares with other packages for Discord bots. The same small bot runs with each of them, on the same computer, one after
another. The numbers are from GitHub's computers on 29 December 2026, with Node.js 24.24.

## In short

- **Memory:** by default, Aypa needs the least, because it only keeps [members and messages](./remembering) if you ask for them. If it
  keeps the same as the others, it needs as much as Eris and Seyfert, and about half as much as Discord.js.
- **Start:** Aypa is ready first, but with a file it is slower than Eris and Seyfert. Loading the package takes about as long as with Eris, and much less than with the others.
- **Messages:** without members and messages, Aypa needs the least processor time. If it keeps them, it needs about as
  much as Eris. If it also saves them in a file, it needs the most of all.
- **Requests:** Eris is the fastest here, and Discord.js is also faster than Aypa. The difference is less than half a millisecond, and a
  request to the real Discord takes far longer than that.

In the tables, ✅ marks the best number of a column where Aypa has it. Lower is better everywhere.

## Linux

| | Loading (ms) | Start (ms) | Memory (MB) | CPU per message (ms) | One request (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Aypa** | 37 | ✅ 154 | ✅ 16 | ✅ 0.013 | 0.54 |
| **Aypa**, with members and messages | 36 | 168 | 51 | 0.018 | 0.52 |
| **Aypa**, [with a file](./remembering#after-a-restart) | 39 | 353 | 21 | 0.055 | 0.51 |
| Discord.js | 173 | 314 | 96 | 0.026 | 0.40 |
| Discord.js, without members and messages | 178 | 311 | 31 | 0.017 | 0.41 |
| Eris | 30 | 213 | 50 | 0.015 | 0.33 |
| Oceanic.js | 79 | 308 | 81 | 0.022 | 0.60 |
| Seyfert | 75 | 222 | 51 | 0.040 | 0.61 |

## Windows

| | Loading (ms) | Start (ms) | Memory (MB) | CPU per message (ms) | One request (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Aypa** | 46 | ✅ 119 | ✅ 16 | ✅ 0.012 | 0.53 |
| **Aypa**, with members and messages | 46 | 131 | 52 | 0.015 | 0.53 |
| **Aypa**, [with a file](./remembering#after-a-restart) | 46 | 235 | 21 | 0.075 | 0.52 |
| Discord.js | 260 | 267 | 96 | 0.027 | 0.41 |
| Discord.js, without members and messages | 258 | 258 | 31 | 0.019 | 0.41 |
| Eris | 43 | 200 | 50 | 0.018 | 0.29 |
| Oceanic.js | 106 | 252 | 81 | 0.023 | 0.58 |
| Seyfert | 105 | 170 | 51 | 0.031 | 0.57 |

GitHub gives each job another computer, so compare the packages within one table, and not the two tables.

## Size

| | Version | Packages | Installed (MB) |
| --- | --- | ---: | ---: |
| **Aypa** | 1.8.0 | 1 | ✅ 1.1 |
| Discord.js | 14.29.0 | 25 | 18.6 |
| Eris | 0.18.0 | 2 | 1.2 |
| Oceanic.js | 1.16.0 | 3 | 3.4 |
| Seyfert | 6.2.1 | 1 | 2.7 |

This counts the package and everything it always needs.

## What is measured

An imitation of Discord on the same computer has 400 servers, each with 30 channels, 20 roles, 30 emojis, 5 threads and 30 members. It then
sends 20,000 messages. Each number is the middle one of 5 rounds, and each round starts every bot in a new process.

- **Loading:** until the package can be used.
- **Start:** until the bot knows all servers.
- **Memory:** what the package and the bot need after the messages.
- **CPU per message:** the processor time to receive a message and read its text and author.
- **One request:** how long it takes to send a message. The imitation answers right away.

Each package has its default settings, apart from the lines that say something else. Your bot does more than this one, and
its own code usually takes the most time. So choose a package because you like to work with it.

## The version of Node.js matters

One version of Node.js was much slower than the others on our Windows computer. This is how long one request took:

| Node.js | Aypa | Discord.js | Eris |
| --- | ---: | ---: | ---: |
| 22.12.0 | 3 ms | 3 ms | 1.7 ms |
| 22.23.2 | 15 ms | 15 ms | 1.5 ms |
| 24.24.0 | 2 ms | 2 ms | 1.4 ms |

Oceanic.js and Seyfert were as slow with 22.23.2. If your bot is slow to answer, try another version of [Node.js](https://nodejs.org) first.

## Repeat it

```sh
git clone https://github.com/Aypajs/Aypa.git
cd Aypa
yarn install
yarn --cwd bench/compare install
yarn bench:compare
```

This takes about ten minutes. All code is in
[`bench/compare`](https://github.com/Aypajs/Aypa/tree/main/bench/compare). If a package is not used in the best way there, please
[tell us](https://github.com/Aypajs/Aypa/issues).
