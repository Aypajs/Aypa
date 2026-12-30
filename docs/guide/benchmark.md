# Benchmark

How Aypa compares with other packages for Discord bots. The same small bot runs with each of them, on the same computer, one after
another. The numbers are from GitHub's computers on 29 December 2026, with Node.js 24.24.

## In short

- **Memory:** by default, Aypa needs the least, because it only keeps [members and messages](./remembering) if you ask for them. If it
  keeps the same as the others, it needs as much as Eris and Seyfert, and about half as much as Discord.js.
- **Start:** Aypa is ready first, but with a file it is slower than Eris and Seyfert. Loading the package takes a little longer than with Eris, and much less than with the others.
- **Messages:** Aypa and Eris need about the same processor time, and less than the others. If Aypa saves everything in a file, it needs the most of all.
- **Requests:** Aypa and Eris are about equally fast, and faster than the others. The difference is less than half a millisecond, and a
  request to the real Discord takes far longer than that.

In the tables, ✅ marks the best number of a column where Aypa has it, also together with another package. Lower is better everywhere.

## Linux

| | Loading (ms) | Start (ms) | Memory (MB) | CPU per message (ms) | One request (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Aypa** | 51 | ✅ 187 | ✅ 16 | ✅ 0.018 | ✅ 0.40 |
| **Aypa**, with members and messages | 51 | 212 | 51 | 0.022 | 0.41 |
| **Aypa**, [with a file](./remembering#after-a-restart) | 51 | 362 | 21 | 0.080 | 0.42 |
| Discord.js | 225 | 390 | 96 | 0.031 | 0.52 |
| Discord.js, without members and messages | 225 | 381 | 31 | 0.024 | 0.52 |
| Eris | 37 | 259 | 50 | 0.019 | 0.40 |
| Oceanic.js | 99 | 396 | 81 | 0.025 | 0.76 |
| Seyfert | 96 | 265 | 51 | 0.050 | 0.77 |

## Windows

| | Loading (ms) | Start (ms) | Memory (MB) | CPU per message (ms) | One request (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Aypa** | 62 | ✅ 137 | ✅ 16 | 0.017 | 0.41 |
| **Aypa**, with members and messages | 62 | 148 | 51 | 0.020 | 0.40 |
| **Aypa**, [with a file](./remembering#after-a-restart) | 62 | 263 | 21 | 0.071 | 0.39 |
| Discord.js | 326 | 320 | 96 | 0.030 | 0.52 |
| Discord.js, without members and messages | 331 | 306 | 31 | 0.022 | 0.52 |
| Eris | 55 | 232 | 50 | 0.016 | 0.38 |
| Oceanic.js | 137 | 304 | 81 | 0.024 | 0.72 |
| Seyfert | 135 | 191 | 51 | 0.043 | 0.75 |

GitHub gives each job another computer, so compare the packages within one table, and not the two tables.

## Size

| | Version | Packages | Installed (MB) |
| --- | --- | ---: | ---: |
| **Aypa** | 1.9.0 | 1 | ✅ 1.0 |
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

Packages that send requests with `fetch()` can be much slower with some versions of Node.js. This is how long one request took on our Windows
computer with Node.js 22.23.2:

| Aypa 1.9 | Aypa 1.8 | Discord.js | Eris |
| ---: | ---: | ---: | ---: |
| 1.7 ms | 15 ms | 15 ms | 2 ms |

Since 1.9, Aypa only uses `fetch()` to send files, and if your bot has its own settings for it, such as a proxy. If your bot is slow
to answer then, try another version of [Node.js](https://nodejs.org) first.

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
