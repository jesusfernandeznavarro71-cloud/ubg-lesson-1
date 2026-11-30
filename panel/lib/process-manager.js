import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { promises as fs } from "node:fs";
import path from "node:path";
import { store } from "./store.js";

const execFileAsync = promisify(execFile);
const MAX_LOG_LINES = 500;
const RESTART_DELAY_MS = 3000;

/** botId -> runtime record */
const runtimes = new Map();

function makeRuntime() {
  return {
    child: null,
    status: "stopped", // stopped | starting | running
    startedAt: null,
    exitCode: null,
    logs: [],
    listeners: new Set(),
    manualStop: false,
    restartTimer: null,
    partialOut: "",
    partialErr: "",
  };
}

function getRuntime(id) {
  let rt = runtimes.get(id);
  if (!rt) {
    rt = makeRuntime();
    runtimes.set(id, rt);
  }
  return rt;
}

function pushLog(rt, line, stream = "stdout") {
  const entry = { ts: Date.now(), stream, line };
  rt.logs.push(entry);
  if (rt.logs.length > MAX_LOG_LINES) rt.logs.splice(0, rt.logs.length - MAX_LOG_LINES);
  const payload = `data: ${JSON.stringify(entry)}\n\n`;
  for (const res of rt.listeners) {
    try {
      res.write(payload);
    } catch {
      rt.listeners.delete(res);
    }
  }
}

function attachStream(rt, stream, name, bufKey) {
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    rt[bufKey] += chunk;
    let idx;
    while ((idx = rt[bufKey].indexOf("\n")) !== -1) {
      const line = rt[bufKey].slice(0, idx).replace(/\r$/, "");
      rt[bufKey] = rt[bufKey].slice(idx + 1);
      if (line.length) pushLog(rt, line, name);
    }
  });
}

async function prepareDir(bot) {
  const dir = path.join(store.BOTS_DIR, bot.id);
  await fs.mkdir(dir, { recursive: true });

  if (bot.repoUrl) {
    const entries = await fs.readdir(dir);
    if (entries.length === 0) {
      pushLog(getRuntime(bot.id), `[panel] Cloning ${bot.repoUrl} ...`, "stdout");
      try {
        await execFileAsync("git", ["clone", "--depth", "1", bot.repoUrl, "."], { cwd: dir });
        pushLog(getRuntime(bot.id), "[panel] Clone complete.", "stdout");
      } catch (err) {
        pushLog(getRuntime(bot.id), `[panel] Clone failed: ${err.message}`, "stderr");
        throw err;
      }
    }
  }
  return dir;
}

export async function startBot(bot) {
  const rt = getRuntime(bot.id);
  if (rt.child && rt.status === "running") return { started: false, reason: "already-running" };
  if (rt.restartTimer) {
    clearTimeout(rt.restartTimer);
    rt.restartTimer = null;
  }

  rt.status = "starting";
  rt.exitCode = null;
  rt.startedAt = Date.now();
  rt.manualStop = false;
  rt.partialOut = "";
  rt.partialErr = "";

  let dir;
  try {
    dir = await prepareDir(bot);
  } catch {
    rt.status = "stopped";
    return { started: false, reason: "prepare-failed" };
  }

  const env = { ...process.env, ...(bot.env || {}) };
  const child = spawn(bot.startCommand, {
    cwd: dir,
    env,
    shell: true,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
  rt.child = child;
  rt.status = "running";
  pushLog(rt, `[panel] Starting: ${bot.startCommand}`, "stdout");

  attachStream(rt, child.stdout, "stdout", "partialOut");
  attachStream(rt, child.stderr, "stderr", "partialErr");

  child.on("error", (err) => {
    pushLog(rt, `[panel] Process error: ${err.message}`, "stderr");
  });

  child.on("exit", (code, signal) => {
    rt.status = "stopped";
    rt.exitCode = code;
    rt.child = null;
    pushLog(rt, `[panel] Process exited (code=${code}, signal=${signal || "none"}).`, "stderr");

    if (bot.autoRestart && !rt.manualStop) {
      pushLog(rt, `[panel] Auto-restart in ${RESTART_DELAY_MS / 1000}s...`, "stdout");
      rt.restartTimer = setTimeout(() => {
        rt.restartTimer = null;
        startBot(bot).catch(() => {});
      }, RESTART_DELAY_MS);
    }
  });

  return { started: true };
}

export async function stopBot(id) {
  const rt = getRuntime(id);
  rt.manualStop = true;
  if (rt.restartTimer) {
    clearTimeout(rt.restartTimer);
    rt.restartTimer = null;
  }
  if (!rt.child) {
    rt.status = "stopped";
    return { stopped: false, reason: "not-running" };
  }
  const pid = rt.child.pid;
  try {
    // Kill the whole process group (detached: true makes the child a group leader).
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      rt.child.kill("SIGTERM");
    } catch {
      /* already gone */
    }
  }
  pushLog(rt, `[panel] Stop requested (pid ${pid}).`, "stdout");
  return { stopped: true };
}

export async function restartBot(bot) {
  await stopBot(bot.id);
  await new Promise((r) => setTimeout(r, 400));
  return startBot(bot);
}

export function getStatus(id) {
  const rt = getRuntime(id);
  const uptime = rt.startedAt && rt.status === "running" ? Math.floor((Date.now() - rt.startedAt) / 1000) : 0;
  return {
    status: rt.status,
    pid: rt.child?.pid || null,
    exitCode: rt.exitCode,
    uptime,
  };
}

export function getLogs(id) {
  return getRuntime(id).logs;
}

export function subscribeLogs(id, res) {
  const rt = getRuntime(id);
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write(": connected\n\n");
  for (const entry of rt.logs) {
    res.write(`data: ${JSON.stringify(entry)}\n\n`);
  }
  rt.listeners.add(res);
  const hb = setInterval(() => {
    try {
      res.write(": ping\n\n");
    } catch {
      /* closed */
    }
  }, 25000);
  res.on("close", () => {
    clearInterval(hb);
    rt.listeners.delete(res);
  });
}

export async function dropRuntime(id) {
  const rt = getRuntime(id);
  rt.manualStop = true;
  if (rt.restartTimer) clearTimeout(rt.restartTimer);
  if (rt.child) {
    try {
      process.kill(-rt.child.pid, "SIGKILL");
    } catch {
      /* ignore */
    }
  }
  for (const res of rt.listeners) {
    try {
      res.end();
    } catch {
      /* ignore */
    }
  }
  runtimes.delete(id);
  await fs.rm(path.join(store.BOTS_DIR, id), { recursive: true, force: true }).catch(() => {});
}