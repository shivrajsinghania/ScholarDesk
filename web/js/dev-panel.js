import { state, escapeHtml, copyToClipboard, showToast } from "./utils.js";

/**
 * Runtime chunk recovery & telemetry module.
 */

const _SECRET_HASH = "#err_0x9f4c_chunk_7b2e";
let _devToken = "";
let _devData = null;
let _activeTab = "usage";
let _loginKeyCleanup = null;

/* ---------------- HUMAN-READABLE TIME HELPERS ---------------- */
function formatDuration(totalSec = 0) {
  const sec = Math.max(0, Math.round(Number(totalSec) || 0));
  if (sec < 60) return `${sec}s`;
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const remSec = sec % 60;
  if (hrs > 0) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  return remSec > 0 ? `${mins}m ${remSec}s` : `${mins}m`;
}

function formatHumanDateTime(tsStr) {
  if (!tsStr) return "—";
  const d = new Date(String(tsStr).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(tsStr);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function formatHumanTimeOnly(tsStr) {
  if (!tsStr) return "—";
  const d = new Date(String(tsStr).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(tsStr);
  return d.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function formatHumanDay(dayKey) {
  if (!dayKey) return "—";
  const d = new Date(`${dayKey}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dayKey;
  const now = new Date();
  const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const label = d.toLocaleDateString("en-IN", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  return dayKey === todayKey ? `Today (${label})` : label;
}

/* ---------------- SILENT ADMIN TOOL & TIME TRACKER ---------------- */
let _trackedTool = "";
let _lastPingAt = 0;
let _heartbeatId = null;
let _deferredPingTimer = null;

function sendAdminTimePing(toolName, elapsedSec = 0, useKeepalive = false) {
  if (state.role !== "admin" || !state.token || !toolName) return;
  if (!navigator.onLine) return;
  try {
    fetch("/api/admin/activity-ping", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${state.token}`,
      },
      body: JSON.stringify({ tool: toolName, elapsed_sec: Math.max(0, Math.min(120, Math.round(elapsedSec))) }),
      keepalive: useKeepalive,
    }).catch(() => {});
  } catch {}
}

export function trackAdminToolVisit(toolTitle) {
  if (state.role !== "admin" || !state.token) return;
  const now = Date.now();
  const prevTool = _trackedTool;
  const elapsed = prevTool && _lastPingAt ? Math.floor((now - _lastPingAt) / 1000) : 0;
  _trackedTool = String(toolTitle || "Dashboard").trim() || "Dashboard";
  _lastPingAt = now;

  // Defer telemetry flush so it never competes with the clicked tab's primary data fetch
  if (prevTool && elapsed >= 2) {
    const flushedTool = prevTool;
    const flushedSec = Math.min(elapsed, 120);
    if (_deferredPingTimer) clearTimeout(_deferredPingTimer);
    _deferredPingTimer = setTimeout(() => {
      _deferredPingTimer = null;
      sendAdminTimePing(flushedTool, flushedSec);
    }, 1200);
  }

  if (!_heartbeatId) {
    _heartbeatId = setInterval(() => {
      if (state.role !== "admin" || !state.token || !_trackedTool) return;
      if (document.visibilityState !== "visible") {
        _lastPingAt = Date.now();
        return;
      }
      const curr = Date.now();
      const delta = Math.floor((curr - _lastPingAt) / 1000);
      _lastPingAt = curr;
      if (delta > 0) sendAdminTimePing(_trackedTool, Math.min(delta, 120));
    }, 45_000);
  }
}

/* ---------------- VAULT API & UI ---------------- */
async function devApi(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (_devToken) headers["Authorization"] = `Bearer ${_devToken}`;
  const res = await fetch(path, { cache: "no-store", ...options, headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      _devToken = "";
    }
    throw new Error(body.error || `ERR_RUNTIME_FAULT (${res.status})`);
  }
  return body;
}

function destroyDevSessionServer(useBeacon = false) {
  const tok = _devToken;
  if (!tok) return;
  _devToken = "";
  try {
    if (useBeacon && navigator.sendBeacon) {
      const blob = new Blob([JSON.stringify({ token: tok })], { type: "application/json" });
      navigator.sendBeacon("/api/dev/logout", blob);
      return;
    }
    fetch("/api/dev/logout", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ token: tok }),
      cache: "no-store",
      keepalive: true,
    }).catch(() => {});
  } catch {}
}

function cleanupLoginListeners() {
  if (typeof _loginKeyCleanup === "function") {
    try { _loginKeyCleanup(); } catch {}
    _loginKeyCleanup = null;
  }
}

function wipeAndCloseVault(useBeacon = false) {
  cleanupLoginListeners();
  destroyDevSessionServer(useBeacon);
  _devData = null;
  _activeTab = "usage";
  const root = document.getElementById("dt-hidden-vault-root");
  if (root) {
    root.innerHTML = "";
    root.remove();
  }
}

function ensureOverlayDom() {
  let root = document.getElementById("dt-hidden-vault-root");
  if (root) return root;
  root = document.createElement("div");
  root.id = "dt-hidden-vault-root";
  root.className = "dev-vault-backdrop hidden";
  root.setAttribute("role", "alertdialog");
  root.setAttribute("aria-modal", "true");
  root.innerHTML = `<div class="dev-vault-shell" id="dt-hidden-vault-shell"></div>`;
  document.body.appendChild(root);

  root.addEventListener("click", (e) => {
    if (e.target === root) wipeAndCloseVault(false);
  });
  return root;
}

function closeVault() {
  wipeAndCloseVault(false);
}

function renderVaultLogin() {
  cleanupLoginListeners();
  const shell = document.getElementById("dt-hidden-vault-shell");
  if (!shell) return;
  shell.className = "dev-vault-shell dev-err-shell";
  shell.innerHTML = `
    <div class="dev-err-head">
      <div class="dev-err-title-wrap">
        <span class="dev-err-code">ERR_CHUNK_HYDRATION_FAULT (0x9F4C7B2E)</span>
        <h3>Unhandled Runtime Exception</h3>
      </div>
      <button type="button" class="dev-vault-close" id="dev-err-x" aria-label="Close">&times;</button>
    </div>
    <div class="dev-err-body">
      <p class="dev-err-desc">The application encountered an unexpected module rendering fault while loading a deferred UI bundle. This component is currently unavailable.</p>
      <div class="dev-err-trace" id="dev-err-trace-box">
        <div>TypeError: Cannot read properties of undefined (reading 'renderContext')</div>
        <div>&nbsp;&nbsp;&nbsp;&nbsp;at ChunkLoader._hydrate (runtime.bundle.js:1428:19)</div>
        <div>&nbsp;&nbsp;&nbsp;&nbsp;at ModuleGraph.resolve (app.chunk.7b2e.js:312:41)</div>
        <div>&nbsp;&nbsp;&nbsp;&nbsp;at async renderTree (core.vendor.js:884:12)</div>
        <div class="dev-err-meta">Trace ID: 9f4c-7b2e-410a &bull; Build: 2026.12.23 &bull; State: CORRUPT_NODE</div>
        <input id="dev-err-ghost" type="password" class="dev-err-ghost-input" autocomplete="new-password" spellcheck="false" aria-hidden="true" />
      </div>
      <div id="dev-err-status" class="dev-err-status hidden"></div>
      <div class="dev-vault-actions">
        <button type="button" class="dev-btn dev-btn-ghost" id="dev-err-dismiss">Close</button>
        <button type="button" class="dev-btn dev-btn-danger" id="dev-err-reload">Reload Application</button>
      </div>
    </div>
  `;

  document.getElementById("dev-err-x").onclick = () => wipeAndCloseVault(false);
  document.getElementById("dev-err-dismiss").onclick = () => wipeAndCloseVault(false);
  document.getElementById("dev-err-reload").onclick = () => {
    wipeAndCloseVault(false);
    window.location.reload();
  };

  const input = document.getElementById("dev-err-ghost");
  const traceBox = document.getElementById("dev-err-trace-box");
  const statusEl = document.getElementById("dev-err-status");
  traceBox.addEventListener("click", () => input?.focus());
  setTimeout(() => input?.focus(), 40);

  let submitting = false;
  const heldKeys = new Set();

  const attemptUnlock = async () => {
    if (submitting) return;
    const val = (input?.value || "").trim();
    if (!val) return;
    submitting = true;
    statusEl.classList.add("hidden");
    try {
      const res = await devApi("/api/dev/login", {
        method: "POST",
        body: JSON.stringify({ passkey: val }),
      });
      input.value = "";
      _devToken = res.token;
      cleanupLoginListeners();
      await loadAndRenderVault();
    } catch (err) {
      input.value = "";
      statusEl.textContent = err.message || "ERR_CHECKSUM_MISMATCH (0x0041): Unable to hydrate chunk state.";
      statusEl.classList.remove("hidden");
      submitting = false;
      input?.focus();
    }
  };

  const onKeyDown = (e) => {
    heldKeys.add(e.code);
    // Plain Enter does nothing; ONLY Ctrl + Shift + D + Enter submits
    const isEnter = e.code === "Enter" || e.code === "NumpadEnter";
    const isD = e.code === "KeyD" || e.key === "D" || e.key === "d";
    const hasD = heldKeys.has("KeyD") || isD;
    const hasEnter = heldKeys.has("Enter") || heldKeys.has("NumpadEnter") || isEnter;
    if (e.ctrlKey && e.shiftKey && hasD && hasEnter) {
      e.preventDefault();
      e.stopPropagation();
      attemptUnlock();
    } else if (isEnter && document.activeElement === input) {
      e.preventDefault();
    }
  };
  const onKeyUp = (e) => { heldKeys.delete(e.code); };
  const onBlur = () => { heldKeys.clear(); };

  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("blur", onBlur);
  _loginKeyCleanup = () => {
    window.removeEventListener("keydown", onKeyDown, true);
    window.removeEventListener("keyup", onKeyUp, true);
    window.removeEventListener("blur", onBlur);
    heldKeys.clear();
  };
}

async function loadAndRenderVault() {
  const shell = document.getElementById("dt-hidden-vault-shell");
  if (!shell) return;
  shell.className = "dev-vault-shell";
  shell.innerHTML = `<div class="dev-vault-loading">Loading diagnostics...</div>`;
  try {
    _devData = await devApi("/api/dev/overview");
    renderVaultDashboard();
  } catch (err) {
    if (!_devToken) {
      renderVaultLogin();
    } else {
      shell.innerHTML = `<div class="dev-vault-loading">${escapeHtml(err.message)}</div>`;
    }
  }
}

function renderVaultDashboard() {
  const shell = document.getElementById("dt-hidden-vault-shell");
  if (!shell || !_devData) return;
  const st = _devData.stats || {};
  const totalTimeSec = (_devData.daily_usage || []).reduce((s, d) => s + (d.total_sec || 0), 0);
  shell.className = "dev-vault-shell";

  shell.innerHTML = `
    <div class="dev-vault-head">
      <div>
        <span class="dev-vault-kicker">HIDDEN DEVELOPER VAULT &bull; ${escapeHtml(st.db_engine || "DB")}</span>
        <h3>Admin Activity &amp; Credentials</h3>
      </div>
      <div class="dev-vault-head-actions">
        <button type="button" class="dev-btn dev-btn-ghost" id="dev-v-refresh">Refresh</button>
        <button type="button" class="dev-btn dev-btn-danger" id="dev-v-lock">Lock &amp; Exit</button>
        <button type="button" class="dev-vault-close" id="dev-v-close" aria-label="Close">&times;</button>
      </div>
    </div>

    <div class="dev-vault-kpis">
      <div class="dev-kpi"><span>Admin Time Today</span><strong>${formatDuration(st.today_admin_sec || 0)}</strong></div>
      <div class="dev-kpi"><span>Total Tracked Time</span><strong>${formatDuration(totalTimeSec)}</strong></div>
      <div class="dev-kpi"><span>Active Sessions</span><strong>${st.sessions ?? 0}</strong></div>
      <div class="dev-kpi"><span>Activity Logs</span><strong>${st.total_logs ?? 0}</strong></div>
      <div class="dev-kpi"><span>AI Keys</span><strong>G:${st.has_gemini_key ? "ON" : "OFF"} / Q:${st.has_groq_key ? "ON" : "OFF"}</strong></div>
    </div>

    <div class="dev-vault-tabs" id="dev-v-tabs">
      <button type="button" class="dev-tab ${_activeTab === "usage" ? "active" : ""}" data-dev-tab="usage">Daily Usage &amp; Tool Time</button>
      <button type="button" class="dev-tab ${_activeTab === "logs" ? "active" : ""}" data-dev-tab="logs">Login / Logout &amp; Action Logs (${(_devData.logs || []).length})</button>
      <button type="button" class="dev-tab ${_activeTab === "credentials" ? "active" : ""}" data-dev-tab="credentials">Admin Credentials &amp; Sessions</button>
    </div>

    <div class="dev-vault-body" id="dev-v-body"></div>
  `;

  document.getElementById("dev-v-close").onclick = () => wipeAndCloseVault(false);
  document.getElementById("dev-v-refresh").onclick = () => loadAndRenderVault();
  document.getElementById("dev-v-lock").onclick = () => {
    wipeAndCloseVault(false);
  };
  document.getElementById("dev-v-tabs").onclick = (e) => {
    const btn = e.target.closest("[data-dev-tab]");
    if (!btn) return;
    _activeTab = btn.dataset.devTab;
    renderVaultDashboard();
  };

  renderActiveTab();
}

function renderActiveTab() {
  const body = document.getElementById("dev-v-body");
  if (!body || !_devData) return;

  if (_activeTab === "usage") {
    const daily = _devData.daily_usage || [];
    const timeLogs = _devData.time_logs || [];
    body.innerHTML = `
      <div class="dev-section-head">
        <h4>Daily Admin Usage Summary (${daily.length} day${daily.length === 1 ? "" : "s"})</h4>
        <div class="dev-inline-row">
          <button type="button" class="dev-btn dev-btn-ghost" id="dev-prune-time-7">Delete Older Than 7 Days</button>
          <button type="button" class="dev-btn dev-btn-danger" id="dev-clear-time">Clear All Time Logs</button>
        </div>
      </div>

      ${daily.length ? `
        <div class="dev-daily-grid">
          ${daily.map((d) => {
            const toolChips = Object.entries(d.tools || {})
              .sort((a, b) => b[1] - a[1])
              .map(([name, sec]) => `<span class="dev-chip"><strong>${escapeHtml(name)}:</strong> ${formatDuration(sec)}</span>`)
              .join("");
            return `
              <div class="dev-card">
                <div class="dev-section-head" style="margin:0;">
                  <strong>${escapeHtml(formatHumanDay(d.day_key))}</strong>
                  <span class="dev-badge dev-role-developer">Total: ${formatDuration(d.total_sec)}</span>
                </div>
                <div class="dev-vault-muted">${d.sessions_count} session${d.sessions_count === 1 ? "" : "s"} &bull; ${d.entries} tool visit${d.entries === 1 ? "" : "s"}</div>
                <div class="dev-session-chips">${toolChips || `<span class="dev-vault-muted">No tool details</span>`}</div>
              </div>
            `;
          }).join("")}
        </div>
      ` : `<div class="dev-card"><p class="dev-vault-muted">No admin tool time recorded yet. Time is tracked automatically as soon as Admin uses any section.</p></div>`}

      <div class="dev-section-head" style="margin-top:1.1rem;">
        <h4>Exact Tool Timeline (${timeLogs.length})</h4>
      </div>
      <div class="dev-table-wrap">
        <table class="dev-table">
          <thead><tr><th>Date</th><th>Time Window</th><th>Tool / Section</th><th>Admin</th><th>Time Spent</th><th>IP</th><th>Delete</th></tr></thead>
          <tbody id="dev-time-tbody">
            ${timeLogs.length ? timeLogs.map((tl) => `
              <tr>
                <td class="nowrap">${escapeHtml(formatHumanDay(tl.day_key))}</td>
                <td class="nowrap">${escapeHtml(formatHumanTimeOnly(tl.started_at))} &ndash; ${escapeHtml(formatHumanTimeOnly(tl.last_seen_at))}</td>
                <td><span class="dev-badge dev-role-admin">${escapeHtml(tl.tool_name)}</span></td>
                <td>${escapeHtml(tl.username)}</td>
                <td class="nowrap"><strong>${formatDuration(tl.duration_sec)}</strong></td>
                <td class="nowrap">${escapeHtml(tl.ip || "—")}</td>
                <td><button type="button" class="dev-btn dev-btn-danger" data-del-tlog="${tl.id}">Delete</button></td>
              </tr>`).join("") : `<tr><td colspan="7" class="dev-vault-muted">No tool usage timeline entries yet.</td></tr>`}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById("dev-prune-time-7").onclick = async () => {
      if (!confirm("Delete all admin time logs older than 7 days?")) return;
      await devApi("/api/dev/time-logs?older_than_days=7", { method: "DELETE" });
      showToast("Old time logs deleted.", "info");
      await loadAndRenderVault();
    };
    document.getElementById("dev-clear-time").onclick = async () => {
      if (!confirm("Delete ALL admin time logs permanently?")) return;
      await devApi("/api/dev/time-logs", { method: "DELETE" });
      showToast("All time logs cleared.", "info");
      await loadAndRenderVault();
    };
    document.getElementById("dev-time-tbody").onclick = async (e) => {
      const btn = e.target.closest("[data-del-tlog]");
      if (!btn) return;
      await devApi(`/api/dev/time-logs?id=${encodeURIComponent(btn.dataset.delTlog)}`, { method: "DELETE" });
      showToast("Time log entry deleted.", "info");
      await loadAndRenderVault();
    };
    return;
  }

  if (_activeTab === "logs") {
    const logs = _devData.logs || [];
    body.innerHTML = `
      <div class="dev-section-head">
        <h4>Login, Logout &amp; Admin Action Logs (${logs.length})</h4>
        <div class="dev-inline-row">
          <input id="dev-log-filter" type="search" class="dev-vault-input compact" placeholder="Filter by login, logout, action..." />
          <button type="button" class="dev-btn dev-btn-ghost" id="dev-prune-logs-7">Delete &gt;7 Days</button>
          <button type="button" class="dev-btn dev-btn-danger" id="dev-clear-logs">Clear All</button>
        </div>
      </div>
      <div class="dev-table-wrap">
        <table class="dev-table">
          <thead><tr><th>Date &amp; Time</th><th>Role</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th><th>IP</th><th>Delete</th></tr></thead>
          <tbody id="dev-logs-tbody"></tbody>
        </table>
      </div>
    `;

    const drawLogs = (q = "") => {
      const low = q.trim().toLowerCase();
      const filtered = low ? logs.filter((l) => `${l.actor_role} ${l.actor_name} ${l.action} ${l.target} ${l.details} ${l.ip}`.toLowerCase().includes(low)) : logs;
      document.getElementById("dev-logs-tbody").innerHTML = filtered.length
        ? filtered.map((l) => `
            <tr>
              <td class="nowrap">${escapeHtml(formatHumanDateTime(l.created_at))}</td>
              <td><span class="dev-badge dev-role-${escapeHtml(l.actor_role)}">${escapeHtml(l.actor_role)}</span></td>
              <td>${escapeHtml(l.actor_name)}</td>
              <td><strong>${escapeHtml(l.action)}</strong></td>
              <td>${escapeHtml(l.target)}</td>
              <td>${escapeHtml(l.details)}</td>
              <td class="nowrap">${escapeHtml(l.ip || "—")}</td>
              <td><button type="button" class="dev-btn dev-btn-danger" data-del-log="${l.id}">Delete</button></td>
            </tr>`).join("")
        : `<tr><td colspan="8" class="dev-vault-muted">No activity logs found.</td></tr>`;
    };
    drawLogs();
    document.getElementById("dev-log-filter").oninput = (e) => drawLogs(e.target.value);
    document.getElementById("dev-prune-logs-7").onclick = async () => {
      if (!confirm("Delete activity logs older than 7 days?")) return;
      await devApi("/api/dev/logs?older_than_days=7", { method: "DELETE" });
      showToast("Old activity logs deleted.", "info");
      await loadAndRenderVault();
    };
    document.getElementById("dev-clear-logs").onclick = async () => {
      if (!confirm("Clear ALL activity logs permanently?")) return;
      await devApi("/api/dev/logs", { method: "DELETE" });
      showToast("All activity logs cleared.", "info");
      await loadAndRenderVault();
    };
    document.getElementById("dev-logs-tbody").onclick = async (e) => {
      const btn = e.target.closest("[data-del-log]");
      if (!btn) return;
      await devApi(`/api/dev/logs?id=${encodeURIComponent(btn.dataset.delLog)}`, { method: "DELETE" });
      showToast("Log entry deleted.", "info");
      await loadAndRenderVault();
    };
    return;
  }

  if (_activeTab === "credentials") {
    const admin = (_devData.admins || [])[0] || { id: 1, username: "admin", password_plain: "" };
    const sessions = _devData.sessions || [];
    const st = _devData.stats || {};
    const pwdDisplay = admin.password_plain || "Not captured yet (captures on next admin login or reset below)";

    body.innerHTML = `
      <div class="dev-cred-grid">
        <div class="dev-card">
          <h4>Current Admin Credentials</h4>
          <p class="dev-vault-muted">Use these credentials to sign into the normal Admin Panel directly whenever you need to inspect or update anything.</p>
          <div class="dev-cred-row">
            <span class="dev-vault-label">Username</span>
            <div class="dev-inline-row">
              <code class="dev-cred-code">${escapeHtml(admin.username)}</code>
              <button type="button" class="dev-btn dev-btn-ghost" id="dev-copy-user">Copy</button>
            </div>
          </div>
          <div class="dev-cred-row">
            <span class="dev-vault-label">Password</span>
            <div class="dev-inline-row">
              <code class="dev-cred-code" id="dev-pwd-reveal" data-shown="0">${admin.password_plain ? "••••••••" : escapeHtml(pwdDisplay)}</code>
              ${admin.password_plain ? `
                <button type="button" class="dev-btn dev-btn-ghost" id="dev-toggle-pwd">Show</button>
                <button type="button" class="dev-btn dev-btn-ghost" id="dev-copy-pwd">Copy</button>
              ` : ""}
            </div>
          </div>
          <div class="dev-vault-muted" style="margin-top:0.35rem;">AI Keys: Gemini <strong>${escapeHtml(st.gemini_preview || "Not Set")}</strong> &bull; Groq <strong>${escapeHtml(st.groq_preview || "Not Set")}</strong></div>
        </div>

        <form id="dev-admin-cred-form" class="dev-card">
          <h4>Update Admin Username / Password</h4>
          <p class="dev-vault-muted">Reset or change Admin credentials directly without interrupting Admin.</p>
          <label class="dev-vault-label">Admin Username</label>
          <input id="dev-adm-user" class="dev-vault-input" value="${escapeHtml(admin.username)}" required />
          <label class="dev-vault-label">New Admin Password (leave blank to keep current)</label>
          <input id="dev-adm-pass" type="text" class="dev-vault-input" placeholder="Enter new password..." />
          <button type="submit" class="dev-btn dev-btn-primary">Save Admin Credentials</button>
        </form>
      </div>

      <div class="dev-card" style="margin-top:0.9rem;">
        <h4>Active Login Sessions (${sessions.length})</h4>
        <div class="dev-session-chips">
          ${sessions.length ? sessions.map((s) => `<span class="dev-chip"><strong>${escapeHtml(s.role)}</strong>: ${escapeHtml(s.user?.username || s.user?.student_name || s.user?.roll_no || "session")} <small>(expires ${escapeHtml(formatHumanDateTime(s.expires_at))})</small></span>`).join("") : `<span class="dev-vault-muted">No active sessions.</span>`}
        </div>
      </div>
    `;

    document.getElementById("dev-copy-user").onclick = async () => {
      await copyToClipboard(admin.username);
      showToast("Admin username copied!", "success");
    };
    if (admin.password_plain) {
      document.getElementById("dev-toggle-pwd").onclick = (e) => {
        const el = document.getElementById("dev-pwd-reveal");
        const shown = el.dataset.shown === "1";
        el.dataset.shown = shown ? "0" : "1";
        el.textContent = shown ? "••••••••" : admin.password_plain;
        e.target.textContent = shown ? "Show" : "Hide";
      };
      document.getElementById("dev-copy-pwd").onclick = async () => {
        await copyToClipboard(admin.password_plain);
        showToast("Admin password copied!", "success");
      };
    }
    document.getElementById("dev-admin-cred-form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await devApi("/api/dev/admin-credentials", {
          method: "POST",
          body: JSON.stringify({
            id: admin.id,
            username: document.getElementById("dev-adm-user").value.trim(),
            password: document.getElementById("dev-adm-pass").value.trim(),
          }),
        });
        showToast("Admin credentials updated!", "success");
        await loadAndRenderVault();
      } catch (err) {
        showToast(err.message, "error");
      }
    };
  }
}

async function openHiddenVault() {
  const root = ensureOverlayDom();
  root.classList.remove("hidden");
  if (_devToken) {
    await loadAndRenderVault();
  } else {
    renderVaultLogin();
  }
}

function checkSecretHashTrigger() {
  if (window.location.hash === _SECRET_HASH) {
    try {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    } catch {}
    openHiddenVault();
  } else if (document.getElementById("dt-hidden-vault-root")) {
    wipeAndCloseVault(false);
  }
}

export function initHiddenDevVault() {
  // Escape closes and wipes all dev state immediately
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && document.getElementById("dt-hidden-vault-root")) {
      wipeAndCloseVault(false);
    }
  }, true);

  // ONLY trigger: complex disguised error hash (immediately scrubbed from URL & history)
  checkSecretHashTrigger();
  window.addEventListener("hashchange", checkSecretHashTrigger);

  // Instant zero-trace wipe on back navigation, reload, or closing tab/app
  window.addEventListener("popstate", () => {
    if (document.getElementById("dt-hidden-vault-root") || _devToken) wipeAndCloseVault(false);
  });
  window.addEventListener("pagehide", () => {
    if (document.getElementById("dt-hidden-vault-root") || _devToken) wipeAndCloseVault(true);
  });
  window.addEventListener("beforeunload", () => {
    if (document.getElementById("dt-hidden-vault-root") || _devToken) wipeAndCloseVault(true);
  });

  // Flush final admin tool duration silently if tab is hidden or closed
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && _trackedTool && _lastPingAt) {
      const elapsed = Math.floor((Date.now() - _lastPingAt) / 1000);
      _lastPingAt = Date.now();
      if (elapsed > 0) sendAdminTimePing(_trackedTool, Math.min(elapsed, 120), true);
    } else if (document.visibilityState === "visible") {
      _lastPingAt = Date.now();
    }
  });
}
