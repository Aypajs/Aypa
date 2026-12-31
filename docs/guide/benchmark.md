# Benchmark

How Aypa compares with other packages for Discord bots. The same small bot runs with each of them, on the same computer, one after
another. The numbers are from GitHub's computers on 31 December 2026, with Node.js 24.24.

## In short

- **Memory:** by default, Aypa needs the least, because it only keeps [members and messages](./remembering) if you ask for them. If it
  keeps the same as the others, it needs as much as Eris and Seyfert, and about half as much as Discord.js.
- **Loading:** Aypa loads the fastest, in about half the time of Eris and less than a tenth of Discord.js.
- **Start:** Aypa is ready first. If it saves everything in a file, it needs longer than Eris and Seyfert, and on Linux the longest of all.
- **Messages:** Aypa and Eris need about the same processor time, and less than the others. If Aypa saves everything in a file, it needs the most of all.
- **Requests:** Aypa and Eris are about equally fast, and faster than the others. The difference is less than half a millisecond, and a
  request to the real Discord takes far longer than that.

In the tables, ✅ marks the best number of a column where Aypa has it, also together with another package. Lower is better everywhere.

## Linux

| | Loading (ms) | Start (ms) | Memory (MB) | CPU per message (ms) | One request (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Aypa** | ✅ 15 | ✅ 148 | ✅ 16 | ✅ 0.013 | 0.32 |
| **Aypa**, with members and messages | ✅ 15 | 165 | 51 | 0.021 | ✅ 0.30 |
| **Aypa**, [with a file](./remembering#after-a-restart) | ✅ 15 | 380 | 21 | 0.056 | 0.31 |
| Discord.js | 171 | 306 | 96 | 0.025 | 0.41 |
| Discord.js, without members and messages | 172 | 300 | 31 | 0.017 | 0.41 |
| Eris | 29 | 207 | 50 | 0.015 | 0.32 |
| Oceanic.js | 77 | 304 | 81 | 0.020 | 0.58 |
| Seyfert | 74 | 206 | 51 | 0.038 | 0.57 |

## Windows

| | Loading (ms) | Start (ms) | Memory (MB) | CPU per message (ms) | One request (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Aypa** | ✅ 16 | ✅ 104 | ✅ 16 | ✅ 0.011 | 0.37 |
| **Aypa**, with members and messages | ✅ 16 | 121 | 51 | 0.015 | 0.35 |
| **Aypa**, [with a file](./remembering#after-a-restart) | ✅ 16 | 201 | 21 | 0.062 | 0.35 |
| Discord.js | 228 | 230 | 96 | 0.027 | 0.49 |
| Discord.js, without members and messages | 226 | 221 | 31 | 0.014 | 0.49 |
| Eris | 38 | 170 | 50 | 0.014 | 0.34 |
| Oceanic.js | 101 | 220 | 81 | 0.019 | 0.71 |
| Seyfert | 90 | 156 | 51 | 0.030 | 0.68 |

GitHub gives each job another computer, so compare the packages within one table, and not the two tables.

## Size

| | Version | Packages | Installed (MB) |
| --- | --- | ---: | ---: |
| **Aypa** | 1.10.0 | 1 | ✅ 0.9 |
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
