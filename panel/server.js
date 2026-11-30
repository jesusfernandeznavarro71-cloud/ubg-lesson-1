import "dotenv/config";
import express from "express";
import session from "express-session";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { store } from "./lib/store.js";
import { hashPassword, verifyPassword, requireAuth, loadUser } from "./lib/auth.js";
import {
  startBot,
  stopBot,
  restartBot,
  getStatus,
  getLogs,
  subscribeLogs,
  dropRuntime,
} from "./lib/process-manager.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 4000;

app.use(express.json({ limit: "256kb" }));
app.use(
  session({
    name: "panel.sid",
    secret: process.env.SESSION_SECRET || "dev-insecure-secret-change-me",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      maxAge: (Number(process.env.SESSION_TTL_SECONDS) || 604800) * 1000,
    },
  })
);
app.use(loadUser);

// -------------------- Auth --------------------
app.post("/api/auth/register", async (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
    return res.status(400).json({ error: "Username must be 3-32 chars: letters, numbers, _ . -" });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters" });
  }
  if (await store.getUserByName(username)) {
    return res.status(409).json({ error: "Username already taken" });
  }
  const { salt, hash } = hashPassword(password);
  const user = { id: randomUUID(), username, salt, hash, createdAt: Date.now() };
  await store.createUser(user);
  req.session.userId = user.id;
  return res.status(201).json({ id: user.id, username: user.username });
});

app.post("/api/auth/login", async (req, res) => {
  const username = String(req.body?.username || "").trim();
  const password = String(req.body?.password || "");
  const user = await store.getUserByName(username);
  if (!user || !verifyPassword(password, user.salt, user.hash)) {
    return res.status(401).json({ error: "Invalid username or password" });
  }
  req.session.userId = user.id;
  return res.json({ id: user.id, username: user.username });
});

app.post("/api/auth/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get("/api/auth/me", (req, res) => {
  if (!req.user) return res.status(401).json({ error: "Not logged in" });
  res.json({ id: req.user.id, username: req.user.username });
});

// -------------------- Bots --------------------
app.get("/api/bots", requireAuth, async (req, res) => {
  const bots = await store.listBots(req.user.id);
  res.json(bots.map((b) => ({ ...b, runtime: getStatus(b.id) })));
});

app.post("/api/bots", requireAuth, async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const startCommand = String(req.body?.startCommand || "").trim();
  const repoUrl = String(req.body?.repoUrl || "").trim();
  const autoRestart = Boolean(req.body?.autoRestart);
  const env = req.body?.env && typeof req.body.env === "object" ? req.body.env : {};

  if (!name || name.length > 64) return res.status(400).json({ error: "Name is required (max 64 chars)" });
  if (!startCommand) return res.status(400).json({ error: "Start command is required" });
  if (repoUrl && !/^https?:\/\/|^git@/.test(repoUrl)) {
    return res.status(400).json({ error: "repoUrl must be an http(s) or git@ URL" });
  }

  const bot = {
    id: randomUUID(),
    userId: req.user.id,
    name,
    repoUrl,
    startCommand,
    env,
    autoRestart,
    createdAt: Date.now(),
  };
  await store.createBot(bot);
  res.status(201).json(bot);
});

app.get("/api/bots/:id", requireAuth, async (req, res) => {
  const bot = await store.getBot(req.params.id);
  if (!bot || bot.userId !== req.user.id) return res.status(404).json({ error: "Bot not found" });
  res.json({ ...bot, runtime: getStatus(bot.id) });
});

app.patch("/api/bots/:id", requireAuth, async (req, res) => {
  const bot = await store.getBot(req.params.id);
  if (!bot || bot.userId !== req.user.id) return res.status(404).json({ error: "Bot not found" });
  const patch = {};
  if (typeof req.body?.autoRestart === "boolean") patch.autoRestart = req.body.autoRestart;
  if (typeof req.body?.startCommand === "string" && req.body.startCommand.trim()) {
    patch.startCommand = req.body.startCommand.trim();
  }
  const updated = await store.updateBot(bot.id, patch);
  res.json(updated);
});

app.delete("/api/bots/:id", requireAuth, async (req, res) => {
  const bot = await store.getBot(req.params.id);
  if (!bot || bot.userId !== req.user.id) return res.status(404).json({ error: "Bot not found" });
  await dropRuntime(bot.id);
  await store.deleteBot(bot.id);
  res.json({ ok: true });
});

// Lifecycle
app.post("/api/bots/:id/start", requireAuth, async (req, res) => {
  const bot = await store.getBot(req.params.id);
  if (!bot || bot.userId !== req.user.id) return res.status(404).json({ error: "Bot not found" });
  const result = await startBot(bot);
  res.json({ ok: true, ...result, runtime: getStatus(bot.id) });
});

app.post("/api/bots/:id/stop", requireAuth, async (req, res) => {
  const bot = await store.getBot(req.params.id);
  if (!bot || bot.userId !== req.user.id) return res.status(404).json({ error: "Bot not found" });
  const result = await stopBot(bot.id);
  res.json({ ok: true, ...result });
});

app.post("/api/bots/:id/restart", requireAuth, async (req, res) => {
  const bot = await store.getBot(req.params.id);
  if (!bot || bot.userId !== req.user.id) return res.status(404).json({ error: "Bot not found" });
  const result = await restartBot(bot);
  res.json({ ok: true, ...result, runtime: getStatus(bot.id) });
});

app.get("/api/bots/:id/logs", requireAuth, async (req, res) => {
  const bot = await store.getBot(req.params.id);
  if (!bot || bot.userId !== req.user.id) return res.status(404).json({ error: "Bot not found" });
  res.json(getLogs(bot.id));
});

app.get("/api/bots/:id/logs/stream", requireAuth, async (req, res) => {
  const bot = await store.getBot(req.params.id);
  if (!bot || bot.userId !== req.user.id) return res.status(403).json({ error: "Forbidden" });
  subscribeLogs(bot.id, res);
});

// Static UI
app.use(express.static(path.join(__dirname, "public")));

app.use((err, _req, res, _next) => {
  console.error("[error]", err);
  res.status(500).json({ error: "Internal server error" });
});

await store.list(); // ensure data dir exists
app.listen(PORT, () => {
  console.log(`[panel] Bot hosting panel listening on http://localhost:${PORT}`);
});