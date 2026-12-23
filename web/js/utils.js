export const state = {
  token: sessionStorage.getItem("dt_token") || "",
  role: sessionStorage.getItem("dt_role") || "",
  studentUser: JSON.parse(sessionStorage.getItem("dt_student") || "null"),
  students: [],
  questions: [],
  results: [],
  subjects: [],
  subjectCounts: {},
  subjectMarks: {},
  subjectCategories: {},
  questionStreamFilter: "all",
  examStreamFilter: "all",
  courses: [],
  qSessionAdded: 0,
  questionViewMode: "cards",
  settings: {},
  branding: {},
  aiGenerated: [],
  exam: {
    attemptId: null,
    student: null,
    subject: "ALL",
    questions: [],
    optionMaps: {},
    currentIndex: 0,
    answers: {},
    timerId: null,
    secondsLeft: 0,
    tabSwitches: 0,
    lastResult: null,
    runtimeSettings: {},
  },
};

export const $ = (id) => document.getElementById(id);

let _onUnauthorized = null;
export function setUnauthorizedHandler(fn) {
  _onUnauthorized = fn;
}

export function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand("copy");
  ta.remove();
  if (!ok) throw new Error("Clipboard copy blocked by browser");
  return true;
}

import { offlineCacheGet, offlineCacheSet, offlineMutate } from "./offline.js";

const _memApiCache = new Map(); // url -> { data, ts }
const _inflightGets = new Map(); // url -> Promise
let _activeNetRequests = 0;
let _barDelayTimer = null;
let _barWatchdogTimer = null;

function _syncTopBar() {
  const bar = $("top-loading-bar");
  if (!bar) return;
  if (_activeNetRequests > 0) {
    if (!_barDelayTimer && !bar.classList.contains("active")) {
      // 180ms grace delay: sub-180ms local/cached SPA actions never flash a loading bar
      _barDelayTimer = setTimeout(() => {
        _barDelayTimer = null;
        if (_activeNetRequests > 0) bar.classList.add("active");
      }, 180);
    }
    if (!_barWatchdogTimer) {
      // Hard watchdog: never allow the loading bar to get stuck indefinitely
      _barWatchdogTimer = setTimeout(() => {
        _barWatchdogTimer = null;
        _activeNetRequests = 0;
        bar.classList.remove("active");
      }, 14_000);
    }
  } else {
    if (_barDelayTimer) {
      clearTimeout(_barDelayTimer);
      _barDelayTimer = null;
    }
    if (_barWatchdogTimer) {
      clearTimeout(_barWatchdogTimer);
      _barWatchdogTimer = null;
    }
    bar.classList.remove("active");
  }
}

export function beginTopLoading() {
  _activeNetRequests += 1;
  _syncTopBar();
}

export function endTopLoading() {
  _activeNetRequests = Math.max(0, _activeNetRequests - 1);
  _syncTopBar();
}

export function resetTopLoading() {
  _activeNetRequests = 0;
  _syncTopBar();
}

export async function fetchWithTimeout(url, options = {}, timeoutMs = 10_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function getCachedApi(url, maxAgeMs = 120_000) {
  const entry = _memApiCache.get(url);
  if (!entry) return null;
  if (maxAgeMs > 0 && Date.now() - entry.ts > maxAgeMs) return null;
  return entry.data;
}

export function prefetchApi(url, freshMs = 30_000) {
  if (!navigator.onLine) return;
  if (getCachedApi(url, freshMs) !== null) return;
  api(url, { silent: true, freshMs }).catch(() => {});
}

export async function fetchSWR(url, onData, options = {}) {
  const {
    freshMs = 25_000,
    staleMs = 300_000,
    isStale = () => false,
    onLoading = null,
    forceNetwork = false,
  } = options;

  let renderedSig = null;
  const emit = (payload) => {
    if (isStale()) return;
    let sig = null;
    try {
      sig = JSON.stringify(payload);
    } catch {}
    if (sig !== null && sig === renderedSig) return;
    renderedSig = sig;
    onData(payload);
  };

  if (!forceNetwork) {
    const freshHit = getCachedApi(url, freshMs);
    if (freshHit !== null) {
      emit(freshHit);
      return freshHit;
    }

    const staleHit = getCachedApi(url, staleMs);
    if (staleHit !== null) {
      emit(staleHit);
      if (navigator.onLine) {
        api(url, { silent: true }).then((netData) => emit(netData)).catch(() => {});
      }
      return staleHit;
    }

    // Try persistent IndexedDB cache for instant 0ms first-paint (capped at 250ms so IDB never stalls UI)
    const idbHit = await Promise.race([
      offlineCacheGet(url).catch(() => null),
      new Promise((r) => setTimeout(() => r(null), 250)),
    ]);
    if (isStale()) return null;
    if (idbHit !== null) {
      emit(idbHit);
      if (navigator.onLine) {
        api(url, { silent: true }).then((netData) => emit(netData)).catch(() => {});
      }
      return idbHit;
    }
  }

  if (onLoading && !isStale()) onLoading();
  const netData = await api(url, { silent: false });
  emit(netData);
  return netData;
}

export function invalidateApiCache(prefix = "") {
  if (!prefix) {
    _memApiCache.clear();
    return;
  }
  for (const key of _memApiCache.keys()) {
    if (key.startsWith(prefix)) _memApiCache.delete(key);
  }
}

export function withButtonLock(btn, busyLabel, asyncFn) {
  if (!btn) return asyncFn();
  if (btn.dataset.busyLock === "1") return Promise.resolve();
  btn.dataset.busyLock = "1";
  const origHtml = btn.innerHTML;
  const wasDisabled = btn.disabled;
  btn.disabled = true;
  btn.classList.add("is-loading");
  if (busyLabel) {
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${escapeHtml(busyLabel)}</span>`;
  }
  return Promise.resolve()
    .then(() => asyncFn())
    .finally(() => {
      delete btn.dataset.busyLock;
      btn.classList.remove("is-loading");
      btn.innerHTML = origHtml;
      btn.disabled = wasDisabled;
    });
}

export async function api(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
  const isSilent = Boolean(options.silent);
  const skipDedupe = Boolean(options.noDedupe) || url.includes("issue=1");
  const freshMs = Number(options.freshMs || 0);

  if (method === "GET" && freshMs > 0 && !skipDedupe) {
    const fresh = getCachedApi(url, freshMs);
    if (fresh !== null) return fresh;
  }

  const readOfflineFallback = async () => {
    const mem = getCachedApi(url, 0);
    if (mem !== null) return mem;
    const cached = await offlineCacheGet(url);
    if (cached !== null) return cached;
    if (url === "/api/students?compact=1") {
      const fullStu = await offlineCacheGet("/api/students");
      if (fullStu !== null) return fullStu;
    }
    if (url.includes("&issue=1")) {
      const baseExam = await offlineCacheGet(url.replace("&issue=1", ""));
      if (baseExam !== null) return baseExam;
    }
    return null;
  };

  if (!navigator.onLine) {
    if (method === "GET") {
      const fallback = await readOfflineFallback();
      if (fallback !== null) return fallback;
      throw new Error("Offline: data not cached yet.");
    }
    invalidateApiCache();
    return offlineMutate(url, method, options.body);
  }

  // Deduplicate concurrent identical GET requests (prevents double-fetches on Vercel)
  if (method === "GET" && !skipDedupe && _inflightGets.has(url)) {
    return _inflightGets.get(url);
  }

  const runFetch = async () => {
    if (!isSilent) beginTopLoading();
    const timeoutMs = options.timeoutMs || (url.startsWith("/api/ai/") ? 90_000 : 12_000);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...options, headers, signal: ctrl.signal });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 401 && state.token && _onUnauthorized) _onUnauthorized();
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      if (method === "GET") {
        if (!url.includes("issue=1")) {
          _memApiCache.set(url, { data, ts: Date.now() });
          offlineCacheSet(url, data);
        }
      } else {
        // Any write invalidates stale GET caches so subsequent views stay 100% fresh
        invalidateApiCache();
      }
      return data;
    } catch (err) {
      const isNetFail = !navigator.onLine || err instanceof TypeError || (err && err.name === "AbortError");
      if (isNetFail) {
        if (method === "GET") {
          const fallback = await readOfflineFallback();
          if (fallback !== null) return fallback;
        } else {
          invalidateApiCache();
          return offlineMutate(url, method, options.body);
        }
      }
      if (err && err.name === "AbortError") {
        throw new Error("Server took too long to respond. Please try again.");
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (!isSilent) endTopLoading();
    }
  };

  if (method === "GET" && !skipDedupe) {
    const p = runFetch().finally(() => {
      if (_inflightGets.get(url) === p) _inflightGets.delete(url);
    });
    _inflightGets.set(url, p);
    return p;
  }
  return runFetch();
}

export async function downloadWithAuth(url, filename) {
  const res = await fetch(url, {
    headers: state.token ? { Authorization: `Bearer ${state.token}` } : {},
  });
  if (!res.ok) throw new Error("Download failed");
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(a.href);
}

export function showToast(message, type = "info") {
  const container = $("toast-container");
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3200);
}

export function confirmDialog(title, message) {
  return new Promise((resolve) => {
    $("confirm-title").textContent = title;
    $("confirm-message").textContent = message;
    $("confirm-modal").classList.remove("hidden");
    const cleanup = (ok) => {
      $("confirm-modal").classList.add("hidden");
      $("confirm-ok").onclick = null;
      $("confirm-cancel").onclick = null;
      resolve(ok);
    };
    $("confirm-ok").onclick = () => cleanup(true);
    $("confirm-cancel").onclick = () => cleanup(false);
  });
}

export function openModal(id) {
  $(id).classList.remove("hidden");
}

export function closeModal(id) {
  $(id).classList.add("hidden");
}

export function debounce(fn, wait = 180) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function compressImageFile(file, maxDim = 420) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const rawUrl = String(reader.result);
      if (file.type === "image/x-icon" || file.type === "image/svg+xml" || file.size < 60_000) {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function openLightbox(src, caption = "Photo Preview") {
  if (!src) return;
  $("lightbox-img").src = src;
  $("lightbox-caption").textContent = caption;
  openModal("image-lightbox-modal");
}

export function promptAdminCredentials(
  title = "Verify Admin Credentials",
  subtitle = "Enter admin username and password to continue"
) {
  return new Promise((resolve) => {
    $("admin-auth-title").textContent = title;
    $("admin-auth-sub").textContent = subtitle;
    $("admin-auth-form").reset();
    openModal("admin-auth-modal");
    setTimeout(() => $("auth-verify-user").focus(), 50);

    const cleanup = (creds) => {
      closeModal("admin-auth-modal");
      $("admin-auth-form").onsubmit = null;
      $("admin-auth-cancel").onclick = null;
      resolve(creds);
    };

    $("admin-auth-form").onsubmit = (e) => {
      e.preventDefault();
      cleanup({
        username: $("auth-verify-user").value.trim(),
        password: $("auth-verify-pass").value,
      });
    };
    $("admin-auth-cancel").onclick = () => cleanup(null);
  });
}

export function generateStudentPassword() {
  const randInt = (max) => {
    if (window.crypto && window.crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      window.crypto.getRandomValues(buf);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  };

  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const digits = "23456789";
  const symbols = "@#$!&*%?";

  // Vary both password length (7 to 12 chars) and complexity pool randomly every click
  const lengths = [7, 8, 9, 10, 11, 12];
  const targetLen = lengths[randInt(lengths.length)];

  // Choose one of 3 distinct complexity styles randomly
  const style = randInt(3);
  const pools = [upper, lower, digits];
  const required = [
    upper[randInt(upper.length)],
    lower[randInt(lower.length)],
    digits[randInt(digits.length)],
  ];
  if (style === 1 || style === 2) {
    pools.push(symbols);
    required.push(symbols[randInt(symbols.length)]);
  }
  if (style === 2) {
    // Extra random symbol or digit for higher complexity
    const extraPool = randInt(2) === 0 ? symbols : digits;
    required.push(extraPool[randInt(extraPool.length)]);
  }

  const all = pools.join("");
  const chars = [...required];
  while (chars.length < targetLen) {
    chars.push(all[randInt(all.length)]);
  }

  // Fisher-Yates shuffle so character order never follows a fixed pattern
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}

export function renderAuditLogsHtml(logs = []) {
  if (!logs.length) return "";
  return `
    <div class="stack-sm" style="margin-top:0.5rem;">
      <div class="actions-between">
        <h4>Profile Change History</h4>
        <span class="badge badge-info">Edited ${logs.length} time${logs.length === 1 ? "" : "s"}</span>
      </div>
      <div class="audit-log-list">
        ${logs.map((log) => `
          <div class="audit-log-item">
            <div class="audit-log-head">
              <strong>Changed by ${escapeHtml(log.changed_by || "Student")}</strong>
              <span class="muted small">${escapeHtml(log.changed_at || "")}</span>
            </div>
            ${(log.changes || []).map((c) => `
              <div class="audit-diff-row">
                <span class="badge" style="background:var(--surface);border:1px solid var(--border);">${escapeHtml(c.field)}</span>
                <span class="muted small">${escapeHtml(c.old)}</span>
                <span>&rarr;</span>
                <strong class="small">${escapeHtml(c.new)}</strong>
              </div>
            `).join("")}
          </div>
        `).join("")}
      </div>
    </div>
  `;
}
