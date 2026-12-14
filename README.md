<div align="center">

# VersaT-Bot

**Your server, in a Telegram chat.**<br>
Move files between Telegram, Google Drive, rclone remotes and direct links, and run server tools from any device.

[![Node.js](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![mtcute](https://img.shields.io/badge/MTProto-mtcute-26A5E4?logo=telegram&logoColor=white)](https://mtcute.dev)
[![Uploads up to 2 GB](https://img.shields.io/badge/uploads-up%20to%202%20GB-blueviolet)](#-features)
[![Tests: node:test](https://img.shields.io/badge/tests-node%3Atest-success)](#-development)
[![Dependencies: 3](https://img.shields.io/badge/dependencies-3-informational)](package.json)

[Features](#-features) •
[Quick start](#-quick-start) •
[Commands](#-commands) •
[Configuration](#%EF%B8%8F-configuration) •
[Security](#-security) •
[Deploy](#-deploy)

<br>

<img src="docs/images/transfer.png" alt="Downloading a file with /dl and uploading it back to Telegram with /up" width="560">

</div>

---

## ✨ Features

- **Big files**: uses MTProto via [mtcute](https://mtcute.dev) instead of the Bot API, so uploads go up to Telegram's 2 GB limit, not 50 MB. Anything larger is split into RAR volumes automatically.
- **One command for any link**: `/dl` handles direct HTTP links, Google Drive files and folders, index links and Telegram media, and picks the right downloader for each.
- **Download and upload in one step**: `/up <link>` fetches the file to the server and sends it straight back to the chat.
- **Whole folders, kept tidy**: `/up` uploads a folder as a threaded reply chain (folder header, then subfolders, then files), so the structure survives in the chat.
- **Live progress**: transfer progress with percentage, speed and ETA, throttled to stay within Telegram's flood limits.
- **Server tools on hand**: run programs, check internet speed and system stats, and browse the server's folders from your phone.
- **Runs anywhere**: Linux, macOS and Windows, on a VPS, in a container or on a PaaS. `npm run setup` fetches rclone and speedtest for your platform.

## 🚀 Quick start

> **Requires** Node.js 22+, a Telegram API ID and hash from [my.telegram.org](https://my.telegram.org), and a bot token from [@BotFather](https://t.me/BotFather).

```bash
git clone https://github.com/indrish08/VersaT-Bot-JS.git && cd VersaT-Bot-JS
npm install
cp .env.example .env     # fill in API_ID, API_HASH, BOT_TOKEN, ALLOWED_IDS
npm run setup            # downloads rclone + speedtest into ./bin if they aren't installed
npm start
```

Send `/start` to your bot. If it doesn't answer, check that your user ID is in `ALLOWED_IDS`; ignored senders are logged in the console.

## 💬 Commands

| Command | Aliases | What it does |
|---|---|---|
| `/download <link>` | `/dl` | Download a direct link, Google Drive link or index link. Reply to a media message to download it instead. |
| `/upload <path or link>` | `/up` | Upload a file or folder. Links are downloaded first. |
| `/rclone <path or link>` | `/rc` | Copy an rclone path (or an alchemist index link) to the bot's rclone remote. |
| `/tg <t.me link>` | | Download the media in a Telegram message link (public or `t.me/c/…`). |
| `/forward <links>` | `/f` | Forward linked messages, one link per line, to `FORWARD_TARGET`. |
| `/speedtest` | `/st` | Run Ookla's speedtest and reply with the result card. |
| `/systeminfo` | `/sys` | Disk, CPU, RAM, swap, network and uptime. |
| `/ls [path]` | | List a directory, folders first, with file sizes. |
| `/exec <program> [args]` | `/e` | Run a program on the server (no shell) and reply with its output. |
| `/ping` | `/p` | Check the bot's response time. |
| `/start`, `/help` | | Check the bot is alive and list commands. |

`/tg` and `/forward` also work as a reply: send the bare command in reply to a message that contains the links.

<div align="center">
<img src="docs/images/systeminfo.png" alt="/systeminfo reply showing disk, CPU, RAM, network and uptime" width="380">
</div>

## ⚙️ Configuration

All settings are environment variables, read from `.env`. Variables already set in the real environment take precedence, so on PaaS hosts you can use config vars instead of a file. Everything is validated at startup, and all problems are reported at once.

<details open>
<summary><b>Required</b></summary>

| Variable | Description |
|---|---|
| `API_ID`, `API_HASH` | Telegram app credentials from [my.telegram.org](https://my.telegram.org) |
| `BOT_TOKEN` | Bot token from [@BotFather](https://t.me/BotFather) |
| `ALLOWED_IDS` | Comma-separated user or chat IDs that may use the bot. Empty means nobody. |

</details>

<details>
<summary><b>Optional</b></summary>

| Variable | Default | Description |
|---|---|---|
| `NOTIFY_IDS` | | Chats that get a "Bot Started!" message on boot |
| `SPLIT_SIZE` | `2097152000` | Files larger than this (in bytes) are split into RAR volumes |
| `DOWNLOAD_DIR` | `downloads` | Where downloads are saved |
| `SESSION_PATH` | `data/versat-bot.session` | mtcute session storage |
| `FORWARD_TARGET` | `tg_premium_today` | Destination chat for `/forward` |
| `RCLONE_REMOTE` | `bot` | rclone remote used by `/rclone` and index links |
| `GDRIVE_REMOTE` | | rclone Google Drive remote, needed only for Drive **folder** links |
| `RCLONE_CONFIG_URL` | | If set, `npm run setup` downloads this `rclone.conf` |
| `RCLONE_PATH`, `RAR_PATH`, `SPEEDTEST_PATH` | | Explicit binary paths. Default: `./bin`, then `PATH`. |

</details>

> [!TIP]
> Single Google Drive files need no setup at all; they're fetched from Drive's public download endpoint. `rar` is only needed if you upload files bigger than `SPLIT_SIZE`.

## 🔐 Security

VersaT-Bot can run programs on your server, so nobody can use it until you allow them. Only the users and chats in `ALLOWED_IDS` are answered; messages from anyone else are ignored and logged.

`/exec` runs programs directly with an argument list, never through a shell, so pipes, `&&` and `$(…)` are passed as plain text and can't chain commands.

> [!WARNING]
> Allowing a **group** chat ID gives **every member** of that group full access, including `/exec` and `/ls`. Prefer listing individual user IDs, and only allow groups whose members you fully trust.

## ☁️ Deploy

**Any machine (VPS, home server, container)**: use the [Quick start](#-quick-start). Keep it running with your process manager of choice, e.g. `pm2 start npm --name versat -- start` or a systemd unit.

**PaaS (Heroku, Railway, Render…)**: set the variables from `.env.example` as config vars. The included `Procfile` runs a worker process with `npm run setup && npm start`.

[![Deploy to Heroku](https://www.herokucdn.com/deploy/button.svg)](https://heroku.com/deploy?template=https://github.com/indrish08/VersaT-Bot-JS)

**Google Colab**: run the bot from a notebook with no server of your own.

[![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/indrish08/VersaT-Bot-JS/blob/main/colab.ipynb)

1. Click the badge to open [`colab.ipynb`](colab.ipynb).
2. In Colab's 🔑 **Secrets** panel (left sidebar), add `API_ID`, `API_HASH`, `BOT_TOKEN` and `ALLOWED_IDS`, and switch on **Notebook access** for each one. You can also add `NOTIFY_IDS`, `RCLONE_CONFIG_URL`, `GDRIVE_REMOTE`, `RCLONE_REMOTE`, `SPLIT_SIZE` or `FORWARD_TARGET` if you need them.
3. Run **Setup**. It installs Node.js 22 and `rar`, clones the repo, copies the secrets into environment variables, and runs `npm ci` and `npm run setup`.
4. Run **Start bot**. The bot stays up while that cell is running.

> [!NOTE]
> Your credentials stay in Colab Secrets, not in the notebook, so you can share the notebook safely. Colab runtimes are temporary: they disconnect when idle or after a few hours, and `/content` is wiped. To bring the bot back, run both cells again. The bot logs in again with `BOT_TOKEN`, so nothing needs to persist. Use the `RCLONE_CONFIG_URL` secret to load your rclone config on each run.

## 🧩 How it works

```text
src/
├── index.js          # client + dispatcher, command table, access control
├── config.js         # env loading and validation
├── commands/         # /start, /help, /ls, /exec, /speedtest, /systeminfo, /forward, /ping
├── transfer/
│   ├── telegram.js   # download routing, uploads, RAR splitting, folder threading
│   ├── direct.js     # plain http(s) downloads
│   ├── gdrive.js     # Google Drive files (public endpoint) and folders (rclone)
│   └── rclone.js     # index links → rclone paths, rclone copy
└── lib/              # run (no-shell spawn), progress, formatting, links, sysinfo
```

Updates are handled concurrently, so a long transfer never blocks other commands. Every handler is wrapped so errors are replied to the chat instead of crashing the bot.

## 🛠 Development

```bash
npm test                                              # full suite (node:test, no network)
node --test test/links.test.js                        # one file
node --test --test-name-pattern="parseTmeLink" test/  # one test by name
```

## 🗺 Roadmap

- [x] Transfer progress with speed and ETA
- [ ] Restart command
- [ ] Task queue with cancellation for running transfers

## 🤝 Contributing

Issues and pull requests are welcome. Please run `npm test` before opening a PR, and add a regression test for bug fixes.

## 🙏 Acknowledgements

- [mtcute](https://mtcute.dev): the MTProto client that makes 2 GB transfers possible
- [rclone](https://rclone.org): cloud storage plumbing
- [Ookla Speedtest CLI](https://www.speedtest.net/apps/cli)

<div align="center">
<sub>If VersaT-Bot saves you time, consider giving it a ⭐</sub>
</div>
