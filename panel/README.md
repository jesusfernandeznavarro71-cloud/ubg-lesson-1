# Bot Hosting Panel

A lightweight, **self-hosted** Pterodactyl-style panel for running and managing
bot processes (Discord bots, Node/Python apps, anything with a start command).

No external database, no native modules — just Node.js + Express. Data lives in a
JSON file and each bot runs in its own working directory.

> ⚠️ **Security:** this panel runs arbitrary user-supplied commands on the host.
> Only expose it to people you trust, and run it behind a firewall/VPN or an
> authenticating reverse proxy. It is a single-host process manager, not a
> containerized multi-tenant PaaS.

---

## Features

- 🔐 Multi-user auth (register/login) with scrypt-hashed passwords + sessions
- 📦 Create bots from a **Git repo URL** (auto-cloned) or an empty dir
- ▶️ Start / Stop / Restart, with **auto-restart on crash**
- 📜 Live logs streamed over **Server-Sent Events** (last 500 lines buffered)
- 🗂️ Per-user isolation — users only see and control their own bots
- 🧩 Pure JavaScript, single `npm install`, no build step

## Quick start

```bash
cd panel
npm install
cp .env.example .env      # set SESSION_SECRET to a long random string
npm start                 # http://localhost:4000
```

Open the URL, **Register** an account, then **+ New bot**:

| Field | Example |
| --- | --- |
| Name | `my-discord-bot` |
| Git repo URL | `https://github.com/you/bot.git` (optional) |
| Start command | `npm install && npm start` |
| Env vars (JSON) | `{"DISCORD_TOKEN":"..."}` |
| Auto-restart | ✅ |

Hit **Start**, then **Logs** to watch it boot.

## How it works

```
panel/
├─ server.js              # Express app + REST API + static UI
├─ lib/
│  ├─ store.js            # JSON persistence (users, bots)
│  ├─ auth.js             # scrypt hashing, session middleware
│  └─ process-manager.js  # spawn/kill, log ring buffer, SSE fan-out
└─ public/                # single-page UI (index.html, app.js, style.css)
```

- Bots run via `child_process.spawn(startCommand, { shell: true, detached: true })`
  in `data/bots/<botId>/`. `detached` lets the panel kill the whole process group.
- Logs are parsed line-by-line into a 500-entry ring buffer and pushed to all
  connected SSE clients.
- Sessions are stored in memory (fine for a single instance). Use a persistent
  session store and a real DB if you scale out.

## API

| Method | Path | Description |
| --- | --- | --- |
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Log in |
| POST | `/api/auth/logout` | Log out |
| GET | `/api/auth/me` | Current user |
| GET | `/api/bots` | List your bots (+ runtime status) |
| POST | `/api/bots` | Create a bot |
| GET/PATCH/DELETE | `/api/bots/:id` | Read / update / delete |
| POST | `/api/bots/:id/start` | Start |
| POST | `/api/bots/:id/stop` | Stop |
| POST | `/api/bots/:id/restart` | Restart |
| GET | `/api/bots/:id/logs` | Buffered logs |
| GET | `/api/bots/:id/logs/stream` | Live logs (SSE) |

## Production notes

- Set a strong `SESSION_SECRET`.
- Put it behind HTTPS (nginx/Caddy) and restrict access.
- To keep bots alive across panel restarts, add a supervisor (systemd/pm2) and
  re-hydrate runtimes on boot (not implemented in this MVP).
- For real isolation, run each bot in a container instead of a bare process.

## License

MIT