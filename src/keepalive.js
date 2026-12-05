import express from "express";

/**
 * Minimal HTTP server used as a keep-alive target for free hosting platforms.
 * Render/Railway/Koyeb perform health checks against this port; some platforms
 * sleep idle services, and an external pinger (e.g. UptimeRobot) hitting
 * /health keeps the bot awake 24/7 on free tiers.
 */
export function startKeepAlive() {
  const app = express();
  const port = process.env.PORT || 3000;

  app.get("/", (_req, res) => res.type("text").send("Discord bot is alive."));
  app.get("/health", (_req, res) => res.status(200).json({ status: "ok", uptime: process.uptime() }));

  const server = app.listen(port, () => {
    console.log(`[keepalive] HTTP server listening on port ${port}`);
  });

  server.on("error", (err) => {
    console.error("[keepalive] Server error:", err.message);
  });

  return server;
}