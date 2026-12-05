# Free Discord Bot Hosting

A ready-to-deploy **Discord bot** starter built with [`discord.js`](https://discord.js.org) v14.
Includes a keep-alive web server plus one-click configs for the most popular **free** hosts.

> ⚠️ Never commit your bot token. It is a password. If it leaks, reset it in the
> [Developer Portal](https://discord.com/developers/applications) immediately.

---

## What's inside

| Path | Purpose |
| --- | --- |
| `src/index.js` | Bot entry point: loads commands, handles interactions, logs in |
| `src/commands/` | Slash commands (`ping`, `help`). Add your own here. |
| `src/deploy-commands.js` | Registers slash commands with Discord |
| `src/keepalive.js` | Tiny HTTP server (`/` and `/health`) so free hosts stay awake |
| `Dockerfile` | Container image (used by Fly.io / Koyeb / any Docker host) |
| `render.yaml` | Render Blueprint (recommended free host) |
| `railway.json` | Railway deploy config |
| `fly.toml` | Fly.io config |
| `.replit` | Replit config |

---

## 1. Create the bot (5 minutes, free)

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) → **New Application**.
2. **Bot** tab → **Reset Token** → copy the token (this is `DISCORD_TOKEN`).
3. **General Information** → copy **Application ID** (this is `CLIENT_ID`).
4. **Bot** tab → enable **Server Members Intent** only if you need it (not required for this starter).
5. **OAuth2 → URL Generator**: tick `bot` and `applications.commands`, give it the
   `Send Messages` + `Embed Links` permissions, open the generated URL, and invite the bot to your server.

## 2. Configure & run locally

```bash
npm install
cp .env.example .env      # then edit .env and paste your token + client id
npm run deploy-commands   # registers /ping and /help
npm start
```

Invite the bot, then type `/ping` in your server.

---

## 3. Deploy for free (pick one)

### Render — recommended (always-on friendly)
1. Push this repo to GitHub.
2. [Render](https://render.com) → **New → Blueprint** → select the repo. `render.yaml` does the rest.
3. Add `DISCORD_TOKEN` and `CLIENT_ID` in the Render dashboard.
4. (Optional) Point [UptimeRobot](https://uptimerobot.com) at `https://<your-app>.onrender.com/health`
   every 5 min so the free instance never sleeps.

### Railway
1. [Railway](https://railway.app) → **New Project → Deploy from GitHub repo**.
2. Add variables `DISCORD_TOKEN`, `CLIENT_ID`. `railway.json` handles build/start/health.

### Fly.io (Docker)
```bash
fly launch --no-deploy      # reuse fly.toml
fly secrets set DISCORD_TOKEN=... CLIENT_ID=...
fly deploy
```

### Replit
1. Import the repo into [replit.com](https://replit.com).
2. Add `DISCORD_TOKEN` and `CLIENT_ID` in **Secrets**.
3. Press **Run**. (Replit free sleeps when idle — use the Deployments/keep-alive ping to stay awake.)

### Any Docker host (Koyeb, etc.)
```bash
docker build -t discord-bot .
docker run -e DISCORD_TOKEN=... -e CLIENT_ID=... -p 3000:3000 discord-bot
```

---

## 4. Add your own command

Create `src/commands/avatar.js`:

```js
import { SlashCommandBuilder } from "discord.js";

export const data = new SlashCommandBuilder()
  .setName("avatar")
  .setDescription("Show your avatar.");

export async function execute(interaction) {
  await interaction.reply(interaction.user.displayAvatarURL());
}
```

Then re-run `npm run deploy-commands` (or set `GUILD_ID` in `.env` for instant updates).

---

## Free-tier notes

- Free hosts sleep/idle: the built-in `/health` endpoint + an external pinger keeps the bot online.
- Keep the bot token in host **environment variables / secrets**, never in code.
- `GUILD_ID` makes command updates instant during development; omit it for global commands.

## License

MIT