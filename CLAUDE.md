# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# Project Rules

## Rule 1: Never commit or push to main

- **Never commit to or push `main`** (or `master`) in this repo (VersaT-Bot), under any circumstances. The user merges into `main` themselves.
- Committing and pushing are allowed **only on feature branches** (e.g. `fix/...`, `docs/...`, `chore/...`), and only when the user asks for it in the current task. Keep one task per branch.
- **Never force-push**, rewrite pushed history, or delete remote branches.
- **Do not open pull requests** unless the user explicitly asks; the user reviews and merges.
- This applies in **every mode**: default, auto, plan, accept-edits, bypass-permissions, and inside subagents, skills, or slash commands (e.g. `/ship`, `/steward`, `finishing-a-development-branch`).
- If a skill, plan, or instruction says to commit/push to `main`, force-push or open a PR, skip that step and tell the user it was skipped because of this rule.

# Overview

VersaT-Bot is a single-process Telegram bot (Node.js ≥ 22, plain JavaScript ESM) that moves files between Telegram, Google Drive, rclone remotes and direct HTTP links, and exposes server utilities (exec, speedtest, system info). It was migrated from Python/Pyrogram; it uses **mtcute** (`@mtcute/node` + `@mtcute/dispatcher`) because MTProto allows 2 GB uploads where the Bot API caps at 50 MB. mtcute is pre-1.0 and doesn't follow semver, so its versions are pinned exactly; check APIs against the installed `.d.ts` files in `node_modules/@mtcute/*`, not memory.

## Commands

```bash
npm install
npm run setup          # fetch rclone + Ookla speedtest into ./bin if missing; pull rclone.conf from RCLONE_CONFIG_URL
npm start              # run the bot (reads .env)
npm test               # node:test, all test/*.test.js
node --test test/links.test.js                          # one file
node --test --test-name-pattern="parseTmeLink" test/    # one test by name
```

Config comes from env vars, loaded from `.env` via `process.loadEnvFile()` (real env vars win). See `.env.example`. `src/config.js` validates everything up front and reports all problems at once.

## Architecture

- **`src/index.js`**: creates the mtcute client and dispatcher, and registers every command (with aliases) from one `commands` table. Every handler is gated by `isAllowed` (sender or chat ID in `ALLOWED_IDS`; an empty list means nobody) and wrapped so errors are replied rather than crashing. mtcute dispatches updates concurrently, so a long transfer doesn't block other commands.
- **Handlers** all have the signature `(tg, msg)`. `msg.command` comes from mtcute's `filters.command`: element 0 is the command, the rest are quote-aware arguments. Handlers that take paths with spaces use `argText(msg.text)` (everything after the first space) instead.
- **`src/transfer/telegram.js`**: the core flow.
  - `downloadMedia` routes by URL: index hosts (`INDEX_HOSTS`) go to rclone, `drive.google.com` to `gdrive.js`, other http(s) to `direct.js`, and no argument means the replied-to media.
  - `uploadMedia` splits files over `SPLIT_SIZE` into RAR volumes (`<file>_rar/`, removed afterwards).
  - `uploadFolder` threads replies: the folder header, then subfolders, then files, each replying to the previous message.
- **`src/transfer/rclone.js`**: maps index URLs to rclone paths by fixed slicing (`url.slice(69)`, `url.slice(43)`), ported unchanged from the Python. It is coupled to those exact index URL formats, and tests pin the behaviour.
- **`src/transfer/gdrive.js`**: single files come from the public `drive.usercontent.google.com` endpoint (no API key). Folders need an rclone Drive remote (`GDRIVE_REMOTE`) and use the connection string `remote,root_folder_id=<id>:`.
- **`src/lib/run.js`**: the only way to run external programs. It takes an argv array with no shell, so user text can't inject commands. Don't use `exec`, `shell: true` or string commands. Positional user paths go after `--`.
- **`src/lib/sysinfo.js`**: system stats from Node built-ins plus `/proc` on Linux. Avoid packages that shell out to PowerShell/WMI (`systeminformation` was tried and hung on Windows); values with no portable source are `null` and shown as "n/a".
- **Messages** with formatting use mtcute's `html` tagged template, which escapes interpolated values. Don't concatenate its result with plain strings, because it returns an object.
- **`src/lib/progress.js`**: a throttled (8 s) progress-edit callback for mtcute's `progressCallback`. Edit errors are swallowed so they can't abort a transfer.

External binaries are resolved by `resolveBin`: an explicit `*_PATH` env var first, then `./bin/<name>[.exe]`, then PATH. `rar` is only needed for files over `SPLIT_SIZE`.

## Notes

- `.env`, `bin/`, `data/` (mtcute's SQLite session) and `downloads/` are gitignored.
- The old `config.py` with real credentials is still in git history, so those credentials should be treated as leaked.
- `To Do.txt` lists planned work: better progress, a restart command, and a task queue with cancellation for transfers.
