# VersaT-Bot
"VersaT-Bot" is a versatile and multi-functional Telegram bot designed to simplify various tasks and enhance your Telegram experience. Whether you need file transfers between Google Drive and Telegram, quick access to essential commands, or the ability to execute shell commands on the server.

Built with Node.js and [mtcute](https://mtcute.dev) (MTProto), so uploads and downloads go up to Telegram's 2 GB limit.

## Run it anywhere

Requirements: **Node.js 22+**. Optional: **RAR** (only for splitting files bigger than `SPLIT_SIZE`).

```bash
npm install
cp .env.example .env     # fill in API_ID, API_HASH, BOT_TOKEN, ALLOWED_IDS, OWNER_IDS
npm run setup            # downloads rclone + speedtest into ./bin if they aren't installed
npm start
```

Works the same on Linux, macOS and Windows, on a VPS, in a container or on a PaaS. On hosts with config vars (Heroku, Railway, etc.) set the variables from `.env.example` instead of shipping a `.env`, and run `npm run setup && npm start`.

Only Telegram users or chats listed in `ALLOWED_IDS` can use the bot. `/exec` and `/ls` are owner-only: the sender's own user ID must also be in `OWNER_IDS` (comma-separated user IDs). Allowing a group in `ALLOWED_IDS` lets its members use the other commands, but not these two.

## Commands

| Command | Description |
|---|---|
| `/start` | Check bot alive status |
| `/help` | List commands |
| `/ls [path]` | List a directory (owner-only) |
| `/download`, `/dl <link>` | Download a direct link, Google Drive link or index link; reply to a media message to download it |
| `/upload`, `/up <path or link>` | Upload a file or folder (links are downloaded first) |
| `/rclone`, `/rc <path or link>` | Copy an rclone path or index link to the bot remote |
| `/tg <t.me link>` | Download media from a Telegram message link |
| `/forward`, `/f` | Forward linked messages (one per line) |
| `/exec`, `/e <program> [args]` | Run a program on the server (no shell, owner-only) |
| `/speedtest`, `/st` | Internet speed test |
| `/systeminfo`, `/sys` | System information |
| `/ping` | Check ping |

### Deploy to Heroku

[![Deploy](https://www.herokucdn.com/deploy/button.svg)](https://heroku.com/deploy)
