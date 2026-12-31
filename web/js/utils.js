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
  courseTypes: {},
  qSessionAdded: 0,
  questionViewMode: "cards",
  settings: {},
  branding: {},
  stuBrandingCache: null,
  activeCertResult: null,
  activeProfileStudent: null,
  examStudents: null,
  idCardUi: null,
  stuIdCardUi: null,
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


const _memApiCache = new Map(); // url -> { data, ts }
const _inflightGets = new Map(); // url -> Promise
const _SWR_STORE_PREFIX = "dt_swr2:";
// Only persist safe, low-churn config/catalog data across reloads.
// Live operational tables (students, results, dashboard, questions) stay strictly in-memory
// during the active session and always revalidate fresh data in the background.
const _PERSIST_PREFIXES = [
  "/api/branding",
  "/api/settings",
  "/api/subjects",
  "/api/courses",
];

function _canPersistUrl(url) {
  if (!url || url.includes("issue=1") || url.includes("?q=") || url.includes("next-reg-no")) return false;
  return _PERSIST_PREFIXES.some((p) => url === p || url.startsWith(p));
}

function _getPersistStore() {
  try {
    return window.localStorage || window.sessionStorage;
  } catch {
    return sessionStorage;
  }
}

function _readPersistCache(url) {
  if (!_canPersistUrl(url)) return null;
  try {
    const raw = _getPersistStore().getItem(_SWR_STORE_PREFIX + url);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.ts !== "number" || !("data" in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function _writePersistCache(url, data, ts) {
  if (!_canPersistUrl(url)) return;
  try {
    const serialized = JSON.stringify({ data, ts });
    if (serialized.length > 450_000) return; // Keep storage fast & safe from quota errors
    _getPersistStore().setItem(_SWR_STORE_PREFIX + url, serialized);
  } catch {}
}

export function setCachedApi(url, data) {
  if (!url || url.includes("issue=1") || url.includes("next-reg-no")) return;
  const ts = Date.now();
  _memApiCache.set(url, { data, ts });
  _writePersistCache(url, data, ts);
}

function _clearPersistCache(prefix = "") {
  try {
    const store = _getPersistStore();
    const keys = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith(_SWR_STORE_PREFIX)) {
        if (!prefix || k.slice(_SWR_STORE_PREFIX.length).startsWith(prefix)) keys.push(k);
      }
    }
    keys.forEach((k) => store.removeItem(k));
  } catch {}
}

export function beginTopLoading() {}
export function endTopLoading() {}
export function resetTopLoading() {
  const bar = $("top-loading-bar");
  if (bar) bar.classList.remove("active");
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
  let entry = _memApiCache.get(url);
  if (!entry) {
    const persisted = _readPersistCache(url);
    if (persisted) {
      entry = persisted;
      _memApiCache.set(url, entry);
    }
  }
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
  }

  if (onLoading && !isStale()) onLoading();
  const netData = await api(url, { silent: true });
  emit(netData);
  return netData;
}

export function invalidateApiCache(prefix = "") {
  if (!prefix) {
    _memApiCache.clear();
    _clearPersistCache("");
    return;
  }
  for (const key of _memApiCache.keys()) {
    if (key.startsWith(prefix)) _memApiCache.delete(key);
  }
  _clearPersistCache(prefix);
}

export function clearAllApiCaches() {
  _memApiCache.clear();
  _inflightGets.clear();
  _clearPersistCache("");
}

export function withButtonLock(btn, _busyLabel, asyncFn) {
  if (!btn) return asyncFn();
  if (btn.dataset.busyLock === "1") return Promise.resolve();
  btn.dataset.busyLock = "1";
  return Promise.resolve()
    .then(() => asyncFn())
    .finally(() => {
      delete btn.dataset.busyLock;
    });
}

export async function api(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  const isSilent = Boolean(options.silent);
  const skipDedupe = Boolean(options.noDedupe) || url.includes("issue=1");
  const freshMs = Number(options.freshMs || 0);

  if (method === "GET" && freshMs > 0 && !skipDedupe) {
    const fresh = getCachedApi(url, freshMs);
    if (fresh !== null) return fresh;
  }

  const reqToken = state.token;
  if (reqToken) headers["Authorization"] = `Bearer ${reqToken}`;

  if (!navigator.onLine) {
    if (method === "GET") {
      const mem = getCachedApi(url, 0);
      if (mem !== null) return mem;
    }
    throw new Error("No internet connection. Please reconnect and try again.");
  }

  // Deduplicate concurrent identical GET requests (prevents double-fetches on Vercel)
  if (method === "GET" && !skipDedupe && _inflightGets.has(url)) {
    return _inflightGets.get(url);
  }

  const runFetch = async (attempt = 0) => {
    if (!isSilent && attempt === 0) beginTopLoading();
    const isWrite = method !== "GET";
    const defaultTimeout = url.startsWith("/api/ai/") ? 90_000 : (isWrite ? 25_000 : 18_000);
    const timeoutMs = options.timeoutMs || defaultTimeout;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...options, headers, signal: ctrl.signal });
      const rawText = await res.text();
      let data = {};
      let parseOk = true;
      if (rawText) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = {};
          parseOk = false;
        }
      }
      if (!res.ok) {
        // Only log out on genuine session 401s matching the active online token (never on password-confirm modals or stale requests)
        const isPasswordConfirmEndpoint = url.includes("/api/ai-keys/reveal") || (url === "/api/settings" && method === "PUT") || url.includes("/api/logout");
        if (res.status === 401 && reqToken && reqToken === state.token && !isPasswordConfirmEndpoint && _onUnauthorized) {
          _onUnauthorized();
        }
        const err = new Error(data.error || `Request failed (${res.status})`);
        err.status = res.status;
        err.code = data.code || "";
        err.data = data;
        throw err;
      }
      if (method === "GET") {
        if (!url.includes("issue=1") && parseOk && rawText) {
          setCachedApi(url, data);
        }
      } else if (!options.skipCacheInvalidate) {
        // Any write invalidates stale GET caches so subsequent views stay 100% fresh
        if (options.invalidatePrefix) {
          const prefixes = Array.isArray(options.invalidatePrefix)
            ? options.invalidatePrefix
            : [options.invalidatePrefix];
          prefixes.forEach((p) => {
            if (p) invalidateApiCache(String(p));
          });
        } else {
          invalidateApiCache();
        }
      }
      return data;
    } catch (err) {
      const isTransient = err && (err.name === "AbortError" || err instanceof TypeError);
      if (method === "GET" && attempt === 0 && isTransient && navigator.onLine && !url.includes("issue=1")) {
        clearTimeout(timer);
        await new Promise((r) => setTimeout(r, 350));
        return runFetch(1);
      }
      if (err && err.name === "AbortError") {
        throw new Error("Server took too long to respond. Please try again.");
      }
      if (!navigator.onLine) {
        throw new Error("No internet connection. Please reconnect and try again.");
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (!isSilent && attempt === 0) endTopLoading();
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

export const navSeq = { view: 0, reviewModal: 0, profileModal: 0 };
export const studentPhotoCache = new Map(); // id -> data:image/... URI

export function renderTableSkeleton(tbodyEl, cols = 6, rows = 4) {
  if (!tbodyEl) return;
  const widths = ["68%", "48%", "58%", "52%", "44%", "62%", "40%", "55%"];
  tbodyEl.innerHTML = Array.from({ length: rows }).map(() => `
    <tr>${Array.from({ length: cols }).map((_, i) => `<td><span class="skeleton-line" style="width:${widths[i % widths.length]}"></span></td>`).join("")}</tr>
  `).join("");
}

export function setBtnLoading(btn, isLoading, busyLabel = "Please wait...") {
  if (!btn) return;
  if (isLoading) {
    if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add("is-loading");
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${escapeHtml(busyLabel)}</span>`;
  } else {
    btn.disabled = false;
    btn.classList.remove("is-loading");
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
  }
}

export function showPhoneRequiredPopup(msg) {
  if ($("phone-req-msg") && msg) $("phone-req-msg").textContent = msg;
  openModal("phone-required-modal");
}

export function showStudentExistsPopup(msg, existingRegNo = "") {
  if ($("stu-exists-msg") && msg) $("stu-exists-msg").textContent = msg;
  const regWrap = $("stu-exists-reg-wrap");
  const regEl = $("stu-exists-reg-no");
  if (regWrap && regEl) {
    if (existingRegNo) {
      regEl.textContent = existingRegNo;
      regWrap.classList.remove("hidden");
    } else {
      regWrap.classList.add("hidden");
    }
  }
  if ($("student-exists-modal")) {
    openModal("student-exists-modal");
  } else {
    showToast(msg || "Account already exists!", "error");
  }
}

const _DOB_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function initDobPicker(hiddenId, dayId, monthId, yearId) {
  const dayEl = $(dayId);
  const monEl = $(monthId);
  const yrEl = $(yearId);
  const hidEl = $(hiddenId);
  if (!dayEl || !monEl || !yrEl) return;

  if (!dayEl.options.length) {
    dayEl.innerHTML = `<option value="">Day</option>` + Array.from({ length: 31 }, (_, i) => {
      const v = String(i + 1).padStart(2, "0");
      return `<option value="${v}">${v}</option>`;
    }).join("");
  }
  if (!monEl.options.length) {
    monEl.innerHTML = `<option value="">Month</option>` + _DOB_MONTHS.map((m, i) => {
      const v = String(i + 1).padStart(2, "0");
      return `<option value="${v}">${m}</option>`;
    }).join("");
  }
  if (!yrEl.options.length) {
    const maxY = new Date().getFullYear() - 3;
    const minY = 1975;
    let opts = `<option value="">Year</option>`;
    for (let y = maxY; y >= minY; y--) {
      opts += `<option value="${y}">${y}</option>`;
    }
    yrEl.innerHTML = opts;
  }

  const sync = () => {
    const d = dayEl.value;
    const m = monEl.value;
    const y = yrEl.value;
    if (hidEl) hidEl.value = (d && m && y) ? `${y}-${m}-${d}` : "";
  };
  if (dayEl.dataset.dobBound !== "1") {
    dayEl.dataset.dobBound = "1";
    dayEl.addEventListener("change", sync);
    monEl.addEventListener("change", sync);
    yrEl.addEventListener("change", sync);
  }
}

export function setDobPickerValue(hiddenId, dayId, monthId, yearId, isoVal = "") {
  initDobPicker(hiddenId, dayId, monthId, yearId);
  const dayEl = $(dayId);
  const monEl = $(monthId);
  const yrEl = $(yearId);
  const hidEl = $(hiddenId);
  const clean = String(isoVal || "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (m) {
    if (yrEl) yrEl.value = m[1];
    if (monEl) monEl.value = m[2];
    if (dayEl) dayEl.value = m[3];
    if (hidEl) hidEl.value = clean;
  } else {
    if (yrEl) yrEl.value = "";
    if (monEl) monEl.value = "";
    if (dayEl) dayEl.value = "";
    if (hidEl) hidEl.value = "";
  }
}
