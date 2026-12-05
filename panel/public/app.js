const $ = (sel) => document.querySelector(sel);

const state = { mode: "login", user: null, bots: [], logsBot: null, logStream: null };

// ---------- API helper ----------
async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// ---------- Auth view ----------
function setMode(mode) {
  state.mode = mode;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.mode === mode));
  $("#auth-submit").textContent = mode === "login" ? "Login" : "Register";
  $("#password").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("#auth-err").textContent = "";
}

document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => setMode(t.dataset.mode)));

$("#auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#auth-err").textContent = "";
  try {
    const user = await api(`/api/auth/${state.mode}`, {
      method: "POST",
      body: JSON.stringify({ username: $("#username").value, password: $("#password").value }),
    });
    state.user = user;
    await enterDashboard();
  } catch (err) {
    $("#auth-err").textContent = err.message;
  }
});

// ---------- Dashboard ----------
async function enterDashboard() {
  $("#auth-view").classList.add("hidden");
  $("#dash-view").classList.remove("hidden");
  $("#who").textContent = `@${state.user.username}`;
  await refreshBots();
}

$("#logout").addEventListener("click", async () => {
  await api("/api/auth/logout", { method: "POST" }).catch(() => {});
  state.user = null;
  state.bots = [];
  $("#dash-view").classList.add("hidden");
  $("#auth-view").classList.remove("hidden");
});

async function refreshBots() {
  state.bots = await api("/api/bots");
  renderBots();
}

function statusPill(status) {
  return `<span class="pill ${status}">${status}</span>`;
}

function renderBots() {
  const grid = $("#bot-grid");
  grid.innerHTML = "";
  $("#empty").classList.toggle("hidden", state.bots.length > 0);

  for (const bot of state.bots) {
    const rt = bot.runtime || { status: "stopped", uptime: 0, pid: null };
    const card = document.createElement("div");
    card.className = "bot-card";
    card.innerHTML = `
      <div>
        <h3>${escapeHtml(bot.name)}</h3>
        <div class="bot-meta">
          ${statusPill(rt.status)}
          ${rt.pid ? `<span>pid ${rt.pid}</span>` : ""}
          ${rt.uptime ? `<span>up ${rt.uptime}s</span>` : ""}
          ${bot.autoRestart ? `<span>auto-restart</span>` : ""}
        </div>
      </div>
      <div class="bot-actions">
        <button class="btn small" data-act="start">Start</button>
        <button class="btn small" data-act="stop">Stop</button>
        <button class="btn small" data-act="restart">Restart</button>
        <button class="btn small" data-act="logs">Logs</button>
        <button class="btn small danger" data-act="delete">Delete</button>
      </div>`;
    card.querySelectorAll("button").forEach((btn) =>
      btn.addEventListener("click", () => handleAction(bot.id, btn.dataset.act))
    );
    grid.appendChild(card);
  }
}

async function handleAction(id, act) {
  try {
    if (act === "logs") return openLogs(id);
    if (act === "delete") {
      if (!confirm("Delete this bot and its files?")) return;
      await api(`/api/bots/${id}`, { method: "DELETE" });
    } else {
      await api(`/api/bots/${id}/${act}`, { method: "POST" });
    }
    await refreshBots();
    if (state.logsBot === id) updateLogsStatus();
  } catch (err) {
    alert(err.message);
  }
}

// ---------- Create bot modal ----------
$("#new-bot").addEventListener("click", () => {
  $("#bot-form").reset();
  $("#b-auto").checked = true;
  $("#bot-err").textContent = "";
  $("#modal").classList.remove("hidden");
});
$("#cancel-bot").addEventListener("click", () => $("#modal").classList.add("hidden"));

$("#bot-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#bot-err").textContent = "";
  let env = {};
  const rawEnv = $("#b-env").value.trim();
  if (rawEnv) {
    try {
      env = JSON.parse(rawEnv);
    } catch {
      return ($("#bot-err").textContent = "Environment variables must be valid JSON");
    }
  }
  try {
    await api("/api/bots", {
      method: "POST",
      body: JSON.stringify({
        name: $("#b-name").value,
        repoUrl: $("#b-repo").value,
        startCommand: $("#b-cmd").value,
        env,
        autoRestart: $("#b-auto").checked,
      }),
    });
    $("#modal").classList.add("hidden");
    await refreshBots();
  } catch (err) {
    $("#bot-err").textContent = err.message;
  }
});

// ---------- Logs drawer (SSE) ----------
async function openLogs(id) {
  closeLogs();
  state.logsBot = id;
  const bot = state.bots.find((b) => b.id === id);
  $("#logs-title").textContent = bot ? bot.name : "Logs";
  $("#logs-body").textContent = "";
  $("#logs").classList.remove("hidden");
  updateLogsStatus();

  const stream = new EventSource(`/api/bots/${id}/logs/stream`);
  state.logStream = stream;
  stream.onmessage = (ev) => {
    try {
      const entry = JSON.parse(ev.data);
      appendLog(entry);
    } catch {
      /* ignore keep-alive comments */
    }
  };
  stream.onerror = () => {
    // EventSource auto-reconnects; nothing to do.
  };
}

function appendLog(entry) {
  const body = $("#logs-body");
  const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 40;
  const line = document.createElement("div");
  line.className = `log-line ${entry.stream === "stderr" ? "err" : ""} ${entry.line.startsWith("[panel]") ? "sys" : ""}`;
  const t = new Date(entry.ts).toLocaleTimeString();
  line.textContent = `${t} ${entry.line}`;
  body.appendChild(line);
  while (body.childElementCount > 2000) body.removeChild(body.firstChild);
  if (nearBottom) body.scrollTop = body.scrollHeight;
}

async function updateLogsStatus() {
  if (!state.logsBot) return;
  try {
    const bot = await api(`/api/bots/${state.logsBot}`);
    $("#logs-status").textContent = bot.runtime.status;
    $("#logs-status").className = `pill ${bot.runtime.status}`;
  } catch {
    /* ignore */
  }
}

function closeLogs() {
  if (state.logStream) {
    state.logStream.close();
    state.logStream = null;
  }
  state.logsBot = null;
  $("#logs").classList.add("hidden");
}
$("#logs-close").addEventListener("click", closeLogs);

// Poll status while logs open
setInterval(() => {
  if (state.logsBot) updateLogsStatus();
}, 2000);

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- Boot ----------
(async function boot() {
  try {
    const me = await api("/api/auth/me");
    state.user = me;
    await enterDashboard();
  } catch {
    setMode("login");
  }
})();