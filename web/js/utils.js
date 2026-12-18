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

export async function api(url, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.token) headers["Authorization"] = `Bearer ${state.token}`;
  if (!navigator.onLine) {
    if (method === "GET") {
      const cached = await offlineCacheGet(url);
      if (cached !== null) return cached;
      throw new Error("Offline: data not cached yet.");
    }
    return offlineMutate(url, method, options.body);
  }
  try {
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && state.token && _onUnauthorized) _onUnauthorized();
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    if (method === "GET") {
      offlineCacheSet(url, data);
    }
    return data;
  } catch (err) {
    if (!navigator.onLine || err instanceof TypeError) {
      if (method === "GET") {
        const cached = await offlineCacheGet(url);
        if (cached !== null) return cached;
      } else {
        return offlineMutate(url, method, options.body);
      }
    }
    throw err;
  }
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
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let out = "Stu@";
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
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
