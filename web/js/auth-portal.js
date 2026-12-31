/**
 * Portal chooser, admin/student login, registration, logout, SPA routing & session boot.
 * @typedef {import("./contracts.js").StudentRecord} StudentRecord
 */
import { getLang, t, applyLanguage, initLanguage } from "./i18n.js";
import {
  state, $, setUnauthorizedHandler, escapeHtml, copyToClipboard, api,
  fetchSWR, prefetchApi, invalidateApiCache, clearAllApiCaches, withButtonLock,
  showToast, confirmDialog, openModal, closeModal, compressImageFile,
  openLightbox, renderAuditLogsHtml, resetTopLoading,
  fetchWithTimeout, generateStudentPassword,
  navSeq, studentPhotoCache, renderTableSkeleton, setBtnLoading,
  initDobPicker, setDobPickerValue, showStudentExistsPopup,
} from "./utils.js";
import {
  DEFAULT_LOGO_URL, getEffectiveLogoUrl, getBrandInitials, getCachedBranding,
  applyLogoBranding, applyGlobalBranding, applyTheme, initTheme, startClock,
  refreshCourses, refreshSubjects, fillCourseSelect,
} from "./branding.js";
import { HERO_WORKSTATION_SVG, LOGIN_PORTAL_SVG, emptyStateSvg } from "./illustrations.js";
import { trackAdminToolVisit } from "./dev-panel.js";
import { renderStudentIdCardHtml } from "./signature.js";

let _actions = {};

const VIEW_META = {
  dashboard: { title: "Dashboard", subtitle: "Institute overview, live portal access, and recent results" },
  students: { title: "Student Registration", subtitle: "Manage student profiles, courses, and roll numbers" },
  questions: { title: "Question Bank", subtitle: "Create, filter, edit, or AI-generate MCQ questions" },
  exam: { title: "Conduct Exam", subtitle: "Run a timed MCQ test with live anti-cheat monitoring" },
  results: { title: "Result Reports", subtitle: "View scores, review answer sheets, and export CSV" },
  certificates: { title: "Certificates", subtitle: "Generate and print official achievement certificates" },
  settings: { title: "Exam Settings", subtitle: "Institute branding, strict exam rules, AI key, and backups" },
  shortcuts: { title: "Shortcut Keys", subtitle: "Keyboard shortcuts and quick controls across the platform" },
};

/* ---------------- NAVIGATION & SHELLS ---------------- */
const ADMIN_VIEWS = new Set(Object.keys(VIEW_META));
const STUDENT_TABS = new Set(["exam", "results", "profile"]);
let _activeStudentTab = "exam";
let _activeViewName = "dashboard";

export function syncSpaHash(hashName, pushHash = true) {
  if (!pushHash || !hashName) return;
  const target = `#${hashName}`;
  if (window.location.hash !== target) {
    try { history.pushState({ spa: hashName }, "", `${window.location.pathname}${target}`); } catch {}
  }
}

export async function switchView(viewName, { pushHash = true } = {}) {
  if (!ADMIN_VIEWS.has(viewName)) viewName = "dashboard";
  if (state.exam.timerId && viewName !== "exam") {
    showToast("An exam is currently running. Submit it before leaving Conduct Exam.", "error");
    return;
  }
  const seq = ++navSeq.view;
  navSeq.reviewModal++;
  navSeq.profileModal++;
  _activeViewName = viewName;
  let activeNavBtn = null;
  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    const isAct = btn.dataset.view === viewName;
    btn.classList.toggle("active", isAct);
    if (isAct) activeNavBtn = btn;
  });
  if (activeNavBtn && window.innerWidth <= 900) {
    activeNavBtn.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }
  document.querySelectorAll(".view").forEach((sec) => {
    sec.classList.toggle("active", sec.id === `view-${viewName}`);
  });

  const meta = VIEW_META[viewName] || { title: viewName, subtitle: "" };
  $("page-title").textContent = meta.title;
  $("page-subtitle").textContent = meta.subtitle;
  syncSpaHash(viewName, pushHash);
  trackAdminToolVisit(meta.title);
  if (window.scrollY > 120) window.scrollTo({ top: 0, behavior: "instant" });

  try {
    if (viewName === "dashboard") await _actions.loadDashboard(seq);
    else if (viewName === "students") await _actions.loadStudents($("student-search")?.value || "", seq);
    else if (viewName === "questions") await _actions.loadQuestions(seq);
    else if (viewName === "exam") await _actions.initExamSetup(seq);
    else if (viewName === "results") await _actions.loadResults($("result-search")?.value || "", seq);
    else if (viewName === "certificates") await _actions.loadCertificates(null, seq);
    else if (viewName === "settings") await _actions.loadSettings(seq);
  } catch (err) {
    if (seq === navSeq.view && err?.message) {
      showToast(err.message, "error");
    }
  }
}

export async function switchStudentTab(tabName, { pushHash = true } = {}) {
  if (!STUDENT_TABS.has(tabName)) tabName = "exam";
  if (state.exam.timerId && tabName !== "exam") {
    showToast("Please submit your active exam before switching tabs.", "error");
    return;
  }
  const seq = ++navSeq.view;
  _activeStudentTab = tabName;
  document.querySelectorAll(".stu-tab").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.stuTab === tabName);
  });
  $("exam-module-root").classList.toggle("hidden", tabName !== "exam");
  $("stu-tab-results").classList.toggle("hidden", tabName !== "results");
  $("stu-tab-profile").classList.toggle("hidden", tabName !== "profile");
  syncSpaHash(tabName, pushHash);
  if (window.scrollY > 80) window.scrollTo({ top: 0, behavior: "instant" });

  try {
    if (tabName === "exam") await _actions.initExamSetup(seq);
    if (tabName === "results" || tabName === "profile") await loadStudentProfileAndHistory(seq);
  } catch (err) {
    if (seq === navSeq.view && err?.message) showToast(err.message, "error");
  }
}

export function renderStudentProfileAndHistory(data) {
  if (!data || !data.student) return;
  const s = data.student;
  const results = data.results || [];
  const auditLogs = data.audit_logs || [];
  state.studentUser = s;
  sessionStorage.setItem("dt_student", JSON.stringify(s));
  $("stu-shell-meta").textContent = `${s.student_name} • Reg. No. ${s.reg_no || s.roll_no || "—"} • ${s.course}`;

  const initials = escapeHtml((s.student_name || "?").slice(0, 2).toUpperCase());
  const hasImg = s.photo && s.photo.startsWith("data:image/");
  const avatarHtml = hasImg ? `<img src="${escapeHtml(s.photo)}" alt="" />` : initials;
  const passedCount = results.filter((r) => r.result_status === "PASS").length;
  const bestPct = results.length ? Math.max(...results.map((r) => r.percentage)) : 0;
  const avgPct = results.length ? Math.round((results.reduce((s, r) => s + Number(r.percentage || 0), 0) / results.length) * 10) / 10 : 0;

  if ($("stu-results-summary")) {
    $("stu-results-summary").innerHTML = `
      <div class="mini-kpi"><span class="mini-kpi-label">Exams Taken</span><strong>${results.length}</strong></div>
      <div class="mini-kpi"><span class="mini-kpi-label">Exams Passed</span><strong style="color:var(--success)">${passedCount}</strong></div>
      <div class="mini-kpi"><span class="mini-kpi-label">Average Score</span><strong>${avgPct}%</strong></div>
      <div class="mini-kpi"><span class="mini-kpi-label">Best Score</span><strong style="color:var(--accent)">${bestPct}%</strong></div>
    `;
  }

  const stuBranding = {
    institute_name: data.institute_name || state.branding?.institute_name,
    institute_tagline: data.institute_tagline ?? state.branding?.institute_tagline,
    institute_logo: data.institute_logo ?? state.branding?.institute_logo,
    auth_signature: data.auth_signature ?? state.branding?.auth_signature,
    cert_sign_right: data.cert_sign_right || state.branding?.cert_sign_right,
  };

  state.stuBrandingCache = stuBranding;
  state.stuIdCardUi = state.stuIdCardUi || { viewSide: "front", sizeMode: "pvc", sigMode: "saved" };

  $("stu-profile-card").innerHTML = `
    <div class="profile-toggle-bar no-print">
      <div class="tab-bar" role="tablist">
        <button type="button" class="tab-btn active" data-stu-profile-tab="profile">My Profile</button>
        <button type="button" class="tab-btn" data-stu-profile-tab="idcard">My ID Card</button>
      </div>
    </div>
    <div id="stu-profile-view-panel" class="stack-md">
      <div class="profile-header" style="justify-content:space-between;flex-wrap:wrap;">
        <div class="avatar-cell" style="gap:1.1rem;">
          <div class="avatar-circle lg ${hasImg ? "clickable-photo" : ""}" ${hasImg ? `data-lightbox-src="${escapeHtml(s.photo)}" data-lightbox-cap="${escapeHtml(s.student_name)}"` : ""}>${avatarHtml}</div>
          <div>
            <h2>${escapeHtml(s.student_name)}</h2>
            <p class="muted">Reg. No.: <code>${escapeHtml(s.reg_type === "scholarship" ? (s.reg_no || s.roll_no || "—") : (s.roll_no || s.reg_no || "—"))}</code> &bull; ${escapeHtml(s.course)}</p>
          </div>
        </div>
      </div>
      <div class="result-stats-grid">
        <div class="result-stat-box"><span>Father's Name</span><strong>${escapeHtml(s.father_name || "—")}</strong></div>
        <div class="result-stat-box"><span>Mobile</span><strong>${escapeHtml(s.mobile || "—")}</strong></div>
        <div class="result-stat-box"><span>Batch</span><strong>${escapeHtml(s.batch || "Standard")}</strong></div>
        <div class="result-stat-box"><span>Exams Taken</span><strong>${results.length}</strong></div>
        <div class="result-stat-box"><span>Exams Passed</span><strong style="color:var(--success)">${passedCount}</strong></div>
        <div class="result-stat-box"><span>Best Score</span><strong>${bestPct}%</strong></div>
      </div>
      ${renderAuditLogsHtml(auditLogs)}
    </div>
    <div id="stu-idcard-view-panel" class="stack-md hidden">
      ${renderStudentIdCardHtml(s, stuBranding, false, state.stuIdCardUi)}
    </div>
  `;

  const histWrap = $("stu-history-wrap");
  if (!results.length) {
    histWrap.innerHTML = `<div class="empty-state-rich">${emptyStateSvg("results")}<p>You haven't taken any exams yet. Switch to <strong>Take Exam</strong> to start!</p></div>`;
    return;
  }

  histWrap.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Subject</th><th>Score</th><th>Percentage</th><th>Status</th><th>Date</th><th class="text-right">Action</th></tr>
        </thead>
        <tbody>
          ${results.map((r) => `
            <tr>
              <td><strong>${escapeHtml(r.subject)}</strong></td>
              <td>${r.total_marks} (${r.correct_answers}/${r.total_questions})</td>
              <td>
                <div class="score-cell-bar">
                  <strong>${r.percentage}%</strong>
                  <div class="mini-progress-track"><div class="mini-progress-fill ${r.result_status === "PASS" ? "pass" : "fail"}" style="width:${Math.min(100, Math.max(0, r.percentage))}%"></div></div>
                </div>
              </td>
              <td><span class="badge ${r.result_status === "PASS" ? "badge-pass" : "badge-fail"}">${escapeHtml(r.result_status)}</span></td>
              <td class="muted small">${escapeHtml(r.created_at || "—")}</td>
              <td class="text-right"><button class="btn btn-sm btn-secondary" data-review-id="${r.id}">Review Answers</button></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

export async function loadStudentProfileAndHistory(reqSeq = null) {
  await fetchSWR("/api/student/profile", renderStudentProfileAndHistory, {
    freshMs: 25_000,
    staleMs: 1_800_000,
    isStale: () => reqSeq !== null && reqSeq !== navSeq.view,
  });
}

export function enterSession() {
  resetTopLoading();
  _actions.resetExamState?.();
  $("login-view").classList.add("hidden");
  $("admin-gate-view").classList.add("hidden");
  document.body.classList.remove("exam-live-active");
  if (!state.branding?.institute_name) {
    api("/api/branding", { freshMs: 120_000, silent: true, timeoutMs: 8_000 }).then(applyGlobalBranding).catch(() => {});
  }
  const initialHash = window.location.hash.replace(/^#/, "");

  if (state.role === "student" && state.studentUser) {
    $("app-shell").classList.add("hidden");
    $("student-shell").classList.remove("hidden");
    const primaryReg = state.studentUser.reg_no || state.studentUser.roll_no || "—";
    $("stu-shell-meta").textContent = `${state.studentUser.student_name} • Reg. No. ${primaryReg} • ${state.studentUser.course}`;
    $("student-main-host").prepend($("exam-module-root"));
    $("exam-student-picker-group").classList.add("hidden");
    $("btn-view-all-results").classList.add("hidden");
    const startTab = STUDENT_TABS.has(initialHash) ? initialHash : "exam";
    if (startTab === "exam") {
      switchStudentTab(startTab, { pushHash: false }).catch(() => {});
    } else {
      Promise.all([refreshSubjects(), switchStudentTab(startTab, { pushHash: false })]).catch(() => {});
    }
    setTimeout(() => {
      if (startTab !== "results" && startTab !== "profile") prefetchApi("/api/student/profile", 30_000);
    }, 450);
    setTimeout(() => { _actions.promptResumeSavedExamDraft().catch(() => {}); }, 800);
  } else {
    $("student-shell").classList.add("hidden");
    $("app-shell").classList.remove("hidden");
    $("view-exam").appendChild($("exam-module-root"));
    $("exam-module-root").classList.remove("hidden");
    $("exam-student-picker-group").classList.remove("hidden");
    $("btn-view-all-results").classList.remove("hidden");
    const startView = ADMIN_VIEWS.has(initialHash) ? initialHash : "dashboard";
    Promise.all([refreshSubjects(), switchView(startView, { pushHash: false })]).catch(() => {});
    setTimeout(() => {
      if (state.exam.timerId) return;
      if (startView !== "settings") prefetchApi("/api/settings", 120_000);
      if (startView !== "students") prefetchApi("/api/students?include_photos=0", 45_000);
      if (startView !== "results" && startView !== "certificates") prefetchApi("/api/results", 45_000);
    }, 650);
  }
}

let _isLoggingOut = false;
export async function handleLogout() {
  if (_isLoggingOut) return;
  _isLoggingOut = true;
  try {
    _actions.resetExamState?.();
    if (state.exam.timerId) {
      clearInterval(state.exam.timerId);
      state.exam.timerId = null;
    }
    const prevToken = state.token;
    state.token = "";
    state.role = "";
    state.studentUser = null;
    studentPhotoCache.clear();
    clearAllApiCaches();
    sessionStorage.removeItem("dt_token");
    sessionStorage.removeItem("dt_role");
    sessionStorage.removeItem("dt_student");
    document.body.classList.remove("exam-live-active");
    document.body.classList.add("signing-out");
    if (prevToken && navigator.onLine) {
      fetch("/api/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${prevToken}` },
        body: "{}",
      }).catch(() => {});
    }
    $("app-shell").classList.add("hidden");
    $("student-shell").classList.add("hidden");
    $("admin-gate-view").classList.add("hidden");
    $("login-view").classList.remove("hidden");
    if ($("portal-chooser-panel")) $("portal-chooser-panel").classList.remove("hidden");
    if ($("student-auth-panel")) $("student-auth-panel").classList.add("hidden");
    const card = document.querySelector("#login-view .login-card");
    if (card) card.classList.remove("wide-register");
    if (window.location.pathname !== "/") {
      history.replaceState({}, "", "/");
    }
    $("login-password").value = "";
    $("stu-login-password").value = "";
    $("stu-login-pin").value = "";
    requestAnimationFrame(() => document.body.classList.remove("signing-out"));
  } finally {
    _isLoggingOut = false;
  }
}

/* ---------------- DASHBOARD ---------------- */


/**
 * Initialize portal routing, login/register forms, navigation shells, and network/session boot.
 * @param {Record<string, Function>} actions
 */
export function initAuthPortal(actions = {}) {
  _actions = actions;
  setUnauthorizedHandler(() => handleLogout());
  initTheme();

  // Global SPA Keyboard Shortcuts (Alt+1..7, Alt+K, Esc)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      const fsCert = $("cert-fullscreen-modal");
      if (fsCert && !fsCert.classList.contains("hidden")) {
        fsCert.classList.add("hidden");
        return;
      }
      const openModals = Array.from(document.querySelectorAll(".modal-backdrop:not(.hidden)"));
      if (openModals.length) {
        const topModal = openModals[openModals.length - 1];
        if (topModal.id) closeModal(topModal.id);
      }
      return;
    }
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    if (state.role !== "admin" || !state.token || state.exam.timerId) return;
    const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target?.isContentEditable) return;
    const key = e.key.toLowerCase();
    const altMap = {
      "1": "dashboard",
      "2": "students",
      "3": "questions",
      "4": "exam",
      "5": "results",
      "6": "certificates",
      "7": "settings",
      "k": "shortcuts",
    };
    if (altMap[key]) {
      e.preventDefault();
      switchView(altMap[key]);
    }
  });
  if ($("login-illustration-slot") && !$("login-illustration-slot").querySelector(".lp-ad-stage")) {
    $("login-illustration-slot").innerHTML = LOGIN_PORTAL_SVG;
  }
  if ($("admin-illustration-slot")) $("admin-illustration-slot").innerHTML = LOGIN_PORTAL_SVG;
  if ($("dash-hero-art")) $("dash-hero-art").innerHTML = HERO_WORKSTATION_SVG;

  // Welcome Pamphlet Modal (appears on PWA / website open; user clicks X or Continue to start)
  const welcomePamphlet = $("dt-welcome-pamphlet");
  const dismissPamphlet = () => {
    if (!welcomePamphlet) return;
    welcomePamphlet.classList.add("hidden");
  };
  if ($("btn-close-pamphlet")) $("btn-close-pamphlet").addEventListener("click", dismissPamphlet);
  if ($("btn-pamphlet-enter")) $("btn-pamphlet-enter").addEventListener("click", dismissPamphlet);
  if (welcomePamphlet) {
    welcomePamphlet.addEventListener("click", (e) => {
      if (e.target === welcomePamphlet) dismissPamphlet();
    });
  }

  // Press-and-hold on ads pauses animation (plain hover never pauses)
  const bindHoldPause = (selector) => {
    document.querySelectorAll(selector).forEach((el) => {
      const startHold = () => el.classList.add("is-holding");
      const endHold = () => el.classList.remove("is-holding");
      el.addEventListener("pointerdown", startHold);
      el.addEventListener("pointerup", endHold);
      el.addEventListener("pointercancel", endHold);
      el.addEventListener("pointerleave", endHold);
    });
  };
  bindHoldPause(".dash-ad-billboard");
  bindHoldPause(".lp-ad-stage");

  initLanguage();
  startClock();
  applyGlobalBranding(getCachedBranding() || {});

  // Silent background refresh on boot: 0ms paint from cache, never flashes top loading bar
  api("/api/branding", { silent: true, freshMs: 60_000, timeoutMs: 8_000 }).then((b) => {
    applyGlobalBranding(b);
  }).catch(() => {});
  refreshCourses();
  if (navigator.onLine && !state.token) {
    fetchWithTimeout("/api/health", { cache: "no-store" }, 5_000).catch(() => {});
  }

  // Portal routing: "/" shows Digital Tech portal chooser (Institute Login / Student Login)
  function showPortalChooser(pushUrl = false) {
    $("admin-gate-view").classList.add("hidden");
    $("login-view").classList.remove("hidden");
    if ($("portal-chooser-panel")) $("portal-chooser-panel").classList.remove("hidden");
    if ($("student-auth-panel")) $("student-auth-panel").classList.add("hidden");
    const card = document.querySelector("#login-view .login-card");
    if (card) card.classList.remove("wide-register");
    if (pushUrl && window.location.pathname !== "/") {
      history.pushState({}, "", "/");
    }
  }
  function showAdminGate(pushUrl = false) {
    $("login-view").classList.add("hidden");
    $("admin-gate-view").classList.remove("hidden");
    if (pushUrl && window.location.pathname !== "/admin") {
      history.pushState({}, "", "/admin");
    }
    setTimeout(() => $("login-username").focus(), 50);
  }
  function showStudentPortal(pushUrl = false) {
    $("admin-gate-view").classList.add("hidden");
    $("login-view").classList.remove("hidden");
    if ($("portal-chooser-panel")) $("portal-chooser-panel").classList.add("hidden");
    if ($("student-auth-panel")) $("student-auth-panel").classList.remove("hidden");
    if (pushUrl && window.location.pathname !== "/student") {
      history.pushState({}, "", "/student");
    }
    setTimeout(() => $("stu-login-roll").focus(), 50);
  }

  function syncPortalFromPath() {
    if (state.token) return;
    const p = window.location.pathname.replace(/\/+$/, "") || "/";
    if (p === "/admin" || p === "/institute") {
      showAdminGate(false);
    } else if (p === "/student") {
      showStudentPortal(false);
    } else {
      showPortalChooser(false);
    }
  }
  syncPortalFromPath();
  const handleSpaHistory = () => {
    if (!state.token) {
      syncPortalFromPath();
      return;
    }
    const h = window.location.hash.replace(/^#/, "");
    if (state.role === "student" && STUDENT_TABS.has(h) && h !== _activeStudentTab) {
      switchStudentTab(h, { pushHash: false });
    } else if (state.role === "admin" && ADMIN_VIEWS.has(h) && h !== _activeViewName) {
      switchView(h, { pushHash: false });
    }
  };
  window.addEventListener("popstate", handleSpaHistory);
  window.addEventListener("hashchange", handleSpaHistory);

  if ($("btn-choose-institute")) $("btn-choose-institute").addEventListener("click", () => showAdminGate(true));
  if ($("btn-choose-student")) $("btn-choose-student").addEventListener("click", () => showStudentPortal(true));
  if ($("btn-stu-back-portal")) $("btn-stu-back-portal").addEventListener("click", () => showPortalChooser(true));
  if ($("btn-switch-institute")) $("btn-switch-institute").addEventListener("click", () => showAdminGate(true));
  if ($("btn-switch-student")) $("btn-switch-student").addEventListener("click", () => showStudentPortal(true));
  $("btn-back-student-portal").addEventListener("click", () => showPortalChooser(true));
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && e.shiftKey && e.key.toUpperCase() === "A" && !state.token) {
      e.preventDefault();
      showAdminGate(true);
    }
  });

  const loadLandingNextRegNo = async () => {
    const el = $("reg-stu-reg-no");
    if (!el) return;
    if (!el.value) el.value = "DT-01-27";
    try {
      const r = await fetchWithTimeout("/api/public/next-reg-no", { cache: "no-store" }, 10_000);
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.reg_no && $("reg-stu-reg-no")) {
        $("reg-stu-reg-no").value = d.reg_no;
      }
    } catch {}
  };

  // Login role tabs (Student Login / Register Student)
  document.querySelectorAll(".role-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".role-tab").forEach((t) => t.classList.toggle("active", t === tab));
      const mode = tab.dataset.loginTab;
      $("student-login-form").classList.toggle("hidden", mode !== "student");
      $("student-register-form").classList.toggle("hidden", mode !== "register");
      const card = document.querySelector("#login-view .login-card");
      if (card) card.classList.toggle("wide-register", mode === "register");
      if (mode === "register") {
        refreshCourses(true);
        loadLandingNextRegNo();
      }
    });
  });

  if ($("btn-gen-setup-pwd")) {
    $("btn-gen-setup-pwd").addEventListener("click", async () => {
      const pwd = generateStudentPassword();
      if ($("stu-setup-password")) $("stu-setup-password").value = pwd;
      try { await copyToClipboard(pwd); } catch {}
      showToast(`Password generated & copied (${pwd}). Save it safely!`, "info");
    });
  }
  $("reg-stu-mobile")?.addEventListener("input", () => {
    const digits = $("reg-stu-mobile").value.replace(/\D/g, "");
    if ($("reg-stu-password")) $("reg-stu-password").value = digits;
  });
  const showPhoneRequiredPopup = (msg) => {
    if ($("phone-req-msg") && msg) $("phone-req-msg").textContent = msg;
    openModal("phone-required-modal");
  };
  if ($("btn-phone-req-ok")) {
    $("btn-phone-req-ok").addEventListener("click", () => {
      closeModal("phone-required-modal");
      setTimeout(() => $("stu-mobile")?.focus(), 60);
    });
  }
  if ($("btn-stu-exists-ok")) {
    $("btn-stu-exists-ok").addEventListener("click", () => {
      closeModal("student-exists-modal");
    });
  }
  $("stu-mobile")?.addEventListener("input", () => {
    const digits = $("stu-mobile").value.replace(/\D/g, "");
    if ($("stu-password")) $("stu-password").value = digits;
  });

  $("reg-photo-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $("reg-photo-name").textContent = file.name;
    const dataUrl = await compressImageFile(file, 420);
    $("reg-stu-photo").value = dataUrl;
    $("reg-photo-preview").innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="" />`;
  });

  $("student-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("stu-login-error").classList.add("hidden");
    const submitBtn = e.currentTarget.querySelector('button[type="submit"]');
    setBtnLoading(submitBtn, true, "Signing In...");
    try {
      const loginReg = ($("stu-login-roll").value || "").trim().toUpperCase();
      const payload = {
        reg_no: loginReg,
        roll_no: loginReg,
        password: ($("stu-login-password").value || "").trim(),
        exam_pin: $("stu-login-pin").value,
      };
      if (!navigator.onLine) {
        throw new Error("No internet connection. Please connect to sign in.");
      }
      let data;
      try {
        const res = await fetchWithTimeout("/api/student-login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }, 22_000);
        data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (data.needs_password_setup) {
            $("stu-setup-pwd-group")?.classList.remove("hidden");
            $("stu-login-pwd-group")?.classList.add("hidden");
            setTimeout(() => $("stu-setup-password")?.focus(), 50);
          }
          throw new Error(data.error || "Login failed");
        }
      } catch (netErr) {
        if (netErr && netErr.name === "AbortError") {
          throw new Error("Server is waking up and took too long. Please click Sign In once more.");
        }
        throw netErr;
      }
      $("stu-setup-pwd-group")?.classList.add("hidden");
      $("stu-login-pwd-group")?.classList.remove("hidden");
      if ($("stu-setup-password")) $("stu-setup-password").value = "";
      clearAllApiCaches();
      state.token = data.token;
      state.role = "student";
      state.studentUser = data.student;
      sessionStorage.setItem("dt_token", data.token);
      sessionStorage.setItem("dt_role", "student");
      sessionStorage.setItem("dt_student", JSON.stringify(data.student));
      enterSession();
    } catch (err) {
      $("stu-login-error").textContent = err.message;
      $("stu-login-error").classList.remove("hidden");
    } finally {
      setBtnLoading(submitBtn, false);
    }
  });

  initDobPicker("reg-stu-dob", "reg-stu-dob-day", "reg-stu-dob-month", "reg-stu-dob-year");

  const setPublicRegType = (type) => {
    const mode = type === "scholarship" ? "scholarship" : "course";
    const isScholarship = mode === "scholarship";
    if ($("reg-stu-type")) $("reg-stu-type").value = mode;
    document.querySelectorAll("[data-reg-type-btn]").forEach((btn) => {
      const active = btn.dataset.regTypeBtn === mode;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    $("reg-stu-reg-no-group")?.classList.toggle("hidden", !isScholarship);
    $("reg-stu-roll-group")?.classList.toggle("hidden", isScholarship);
    if ($("reg-stu-roll")) {
      $("reg-stu-roll").required = !isScholarship;
      if (isScholarship) $("reg-stu-roll").value = "";
    }
    $("reg-scholarship-fields")?.classList.toggle("hidden", !isScholarship);
    if ($("reg-stu-course-label")) {
      $("reg-stu-course-label").textContent = isScholarship ? "Class *" : "Course *";
    }
    fillCourseSelect("reg-stu-course", mode);
    ["reg-stu-qualification", "reg-stu-marks", "reg-stu-passing-year"].forEach((id) => {
      const el = $(id);
      if (el) el.required = isScholarship;
    });
  };
  document.querySelectorAll("[data-reg-type-btn]").forEach((btn) => {
    btn.addEventListener("click", () => setPublicRegType(btn.dataset.regTypeBtn));
  });
  setPublicRegType("course");

  $("student-register-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("stu-reg-error").classList.add("hidden");
    const submitBtn = e.currentTarget.querySelector('button[type="submit"]');
    setBtnLoading(submitBtn, true, "Creating Account...");
    try {
      const mobileDigits = ($("reg-stu-mobile").value || "").replace(/\D/g, "");
      if (mobileDigits.length < 10) {
        throw new Error("Please enter a valid 10-digit mobile number (used as your login password).");
      }
      const regType = $("reg-stu-type")?.value === "scholarship" ? "scholarship" : "course";
      const rollNoVal = regType === "course" ? ($("reg-stu-roll")?.value || "").trim() : "";
      if (regType === "course" && !rollNoVal) {
        throw new Error("Please enter your Registration Number.");
      }
      const dobVal = $("reg-stu-dob")?.value || "";
      if (!dobVal) {
        throw new Error("Please select your complete Date of Birth (Day, Month, and Year).");
      }
      const regPayload = {
        student_name: $("reg-stu-name").value,
        father_name: $("reg-stu-father").value,
        mobile: $("reg-stu-mobile").value,
        roll_no: rollNoVal,
        course: $("reg-stu-course").value,
        batch: $("reg-stu-batch").value,
        reg_type: regType,
        dob: dobVal,
        gender: $("reg-stu-gender")?.value || "",
        last_qualification: regType === "scholarship" ? ($("reg-stu-qualification")?.value || "") : "",
        qualification_marks: regType === "scholarship" ? ($("reg-stu-marks")?.value || "") : "",
        passing_year: regType === "scholarship" ? ($("reg-stu-passing-year")?.value || "") : "",
        password: mobileDigits,
        photo: $("reg-stu-photo").value,
        exam_pin: $("reg-stu-pin").value,
      };
      if (!navigator.onLine) {
        throw new Error("No internet connection. Please connect to register.");
      }
      let res;
      try {
        const r = await fetchWithTimeout("/api/student-register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(regPayload),
        }, 22_000);
        res = await r.json().catch(() => ({}));
        if (!r.ok) {
          const regErr = new Error(res.error || "Registration failed");
          regErr.status = r.status;
          regErr.code = res.code || "";
          regErr.existingRegNo = res.existing_reg_no || "";
          throw regErr;
        }
      } catch (netErr) {
        if (netErr && netErr.name === "AbortError") {
          throw new Error("Server is waking up and took too long. Please click Register once more.");
        }
        throw netErr;
      }
      $("student-register-form").reset();
      setDobPickerValue("reg-stu-dob", "reg-stu-dob-day", "reg-stu-dob-month", "reg-stu-dob-year", "");
      setPublicRegType("course");
      $("reg-photo-preview").innerHTML = "?";
      $("reg-photo-name").textContent = "No file selected";
      $("reg-stu-photo").value = "";
      clearAllApiCaches();
      state.token = res.token;
      state.role = "student";
      state.studentUser = res.student;
      sessionStorage.setItem("dt_token", res.token);
      sessionStorage.setItem("dt_role", "student");
      sessionStorage.setItem("dt_student", JSON.stringify(res.student));
      const assignedId = res.student?.reg_type === "scholarship" ? res.student?.reg_no : (res.student?.roll_no || res.student?.reg_no);
      const assignedReg = assignedId ? ` (Reg No: ${assignedId})` : "";
      showToast(`Registration successful!${assignedReg}`, "success");
      enterSession();
    } catch (err) {
      $("stu-reg-error").textContent = err.message;
      $("stu-reg-error").classList.remove("hidden");
      if (err?.code === "DUPLICATE_STUDENT") {
        showStudentExistsPopup(err.message, err.existingRegNo || "");
      }
    } finally {
      setBtnLoading(submitBtn, false);
    }
  });

  $("admin-login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("login-error").classList.add("hidden");
    const submitBtn = e.currentTarget.querySelector('button[type="submit"]');
    setBtnLoading(submitBtn, true, "Signing In...");
    try {
      const loginPayload = {
        username: $("login-username").value,
        password: $("login-password").value,
      };
      if (!navigator.onLine) {
        throw new Error("No internet connection. Please connect to sign in.");
      }
      let res;
      try {
        const r = await fetchWithTimeout("/api/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(loginPayload),
        }, 22_000);
        res = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(res.error || "Invalid admin username or password");
      } catch (netErr) {
        if (netErr && netErr.name === "AbortError") {
          throw new Error("Server is waking up and took too long. Please click Sign In once more.");
        }
        throw netErr;
      }
      clearAllApiCaches();
      state.token = res.token;
      state.role = "admin";
      state.studentUser = null;
      sessionStorage.setItem("dt_token", res.token);
      sessionStorage.setItem("dt_role", "admin");
      sessionStorage.removeItem("dt_student");
      enterSession();
    } catch (err) {
      $("login-error").textContent = err.message;
      $("login-error").classList.remove("hidden");
    } finally {
      setBtnLoading(submitBtn, false);
    }
  });

  $("btn-logout").addEventListener("click", handleLogout);
  if ($("btn-logout-mobile")) $("btn-logout-mobile").addEventListener("click", handleLogout);
  $("btn-stu-logout").addEventListener("click", handleLogout);

  if ($("dash-btn-ai-studio")) {
    $("dash-btn-ai-studio").addEventListener("click", async () => {
      await switchView("questions");
      $("btn-open-ai").click();
    });
  }

  // Student Portal tabs
  document.querySelectorAll(".stu-tab").forEach((btn) => {
    btn.addEventListener("click", () => switchStudentTab(btn.dataset.stuTab));
  });

  $("btn-copy-lan").addEventListener("click", async () => {
    await copyToClipboard($("dash-lan-url").textContent);
    showToast("Portal URL copied to clipboard!", "success");
  });

  document.querySelectorAll(".nav-item[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.body.addEventListener("click", async (e) => {
    const goto = e.target.closest("[data-goto]");
    if (goto) switchView(goto.dataset.goto);

    const launchExamBtn = e.target.closest("[data-dash-launch-exam]");
    if (launchExamBtn) {
      const subj = launchExamBtn.dataset.dashLaunchExam;
      await switchView("exam");
      if (Array.from($("exam-subject-select").options).some((o) => o.value === subj)) {
        $("exam-subject-select").value = subj;
        await _actions.updateExamAvailability();
      }
      return;
    }

    const openBankBtn = e.target.closest("[data-dash-open-bank]");
    if (openBankBtn) {
      const subj = openBankBtn.dataset.dashOpenBank;
      await switchView("questions");
      $("question-filter-subject").value = subj;
      await _actions.loadQuestions();
      return;
    }

    const pickExamTile = e.target.closest("[data-pick-exam-subj]");
    if (pickExamTile) {
      $("exam-subject-select").value = pickExamTile.dataset.pickExamSubj;
      await _actions.updateExamAvailability();
      return;
    }

    const admProfTab = e.target.closest("[data-admin-profile-tab]");
    if (admProfTab) {
      _actions.switchAdminProfileTab(admProfTab.dataset.adminProfileTab);
      return;
    }

    const stuProfTab = e.target.closest("[data-stu-profile-tab]");
    if (stuProfTab) {
      const tab = stuProfTab.dataset.stuProfileTab;
      document.querySelectorAll("[data-stu-profile-tab]").forEach((b) => {
        b.classList.toggle("active", b.dataset.stuProfileTab === tab);
      });
      if ($("stu-profile-view-panel")) $("stu-profile-view-panel").classList.toggle("hidden", tab !== "profile");
      if ($("stu-idcard-view-panel")) $("stu-idcard-view-panel").classList.toggle("hidden", tab !== "idcard");
      return;
    }

    const idSideBtn = e.target.closest("[data-idcard-side]");
    if (idSideBtn) {
      const side = idSideBtn.dataset.idcardSide;
      const scope = idSideBtn.closest("#stu-idcard-view-panel") || idSideBtn.closest("#admin-student-idcard-body") || document;
      if (idSideBtn.closest("#stu-idcard-view-panel") && state.studentUser) {
        state.stuIdCardUi = { ...(state.stuIdCardUi || {}), viewSide: side };
      } else {
        state.idCardUi = { ...(state.idCardUi || {}), viewSide: side };
      }
      scope.querySelectorAll("[data-idcard-side]").forEach((b) => b.classList.toggle("active", b.dataset.idcardSide === side));
      const wrap = scope.querySelector("#student-id-card-sheet");
      const stage = scope.querySelector("[data-3d-stage='idcard']");
      if (wrap && stage) {
        wrap.classList.remove("side-front", "side-back", "side-3d", "flipped-3d", "auto-spin-3d", "flip-anim");
        wrap.classList.add(`side-${side}`);
        wrap.style.transform = "";
        const fFace = wrap.querySelector(".idcard-front");
        const bFace = wrap.querySelector(".idcard-back");
        if (fFace) fFace.style.display = (side === "back") ? "none" : "";
        if (bFace) bFace.style.display = (side === "front") ? "none" : "";
        stage.classList.toggle("mode-3d", side === "3d");
        if (side !== "3d") {
          void wrap.offsetWidth;
          wrap.classList.add("flip-anim");
        }
      }
      const ctrl3d = scope.querySelector("#idcard-3d-controls");
      if (ctrl3d) ctrl3d.classList.toggle("hidden", side !== "3d");
      return;
    }

    const idSigBtn = e.target.closest("[data-idcard-sigmode]");
    if (idSigBtn) {
      state.idCardUi = { ...(state.idCardUi || {}), sigMode: idSigBtn.dataset.idcardSigmode };
      _actions.renderAdminIdCard();
      return;
    }

    if (e.target.closest("#btn-flip-3d-idcard")) {
      const wrap = e.target.closest("#stu-idcard-view-panel, #admin-student-idcard-body")?.querySelector(".idcard-flip-wrap")
        || document.querySelector(".idcard-flip-wrap");
      if (wrap) {
        wrap.classList.remove("auto-spin-3d");
        wrap.style.transform = "";
        wrap.classList.toggle("flipped-3d");
      }
      return;
    }

    if (e.target.closest("#btn-spin-3d-idcard")) {
      const wrap = e.target.closest("#stu-idcard-view-panel, #admin-student-idcard-body")?.querySelector(".idcard-flip-wrap")
        || document.querySelector(".idcard-flip-wrap");
      if (wrap) {
        wrap.style.transform = "";
        wrap.classList.toggle("auto-spin-3d");
      }
      return;
    }

    const syncCertSpinButtons = (isSpinning) => {
      const tb = $("btn-toolbar-spin-cert");
      if (tb) {
        tb.classList.toggle("btn-spin-active", isSpinning);
        const sp = tb.querySelector("span");
        if (sp) sp.textContent = isSpinning ? "Stop Spin" : "Spin";
      }
      const hb = $("btn-spin-3d-cert");
      if (hb) hb.textContent = isSpinning ? "Stop Spin" : "Auto Spin";
    };

    if (e.target.closest("#btn-flip-3d-cert")) {
      const wrap = $("certificate-flip-wrap");
      if (wrap) {
        wrap.classList.remove("auto-spin-3d", "side-front", "side-back");
        syncCertSpinButtons(false);
        wrap.style.transform = "";
        wrap.classList.toggle("flipped-3d");
      }
      return;
    }

    if (e.target.closest("#btn-spin-3d-cert") || e.target.closest("#btn-toolbar-spin-cert")) {
      const wrap = $("certificate-flip-wrap");
      const stage = $("cert-3d-stage");
      if (wrap && stage) {
        const willSpin = !wrap.classList.contains("auto-spin-3d");
        wrap.style.transform = "";
        delete wrap.dataset.rotY;
        delete wrap.dataset.rotX;
        if (willSpin) {
          wrap.classList.remove("side-front", "side-back", "flipped-3d");
          wrap.classList.add("side-3d", "auto-spin-3d");
          stage.classList.add("mode-3d");
          document.querySelectorAll("[data-cert-side]").forEach((b) => b.classList.toggle("active", b.dataset.certSide === "3d"));
          if ($("cert-3d-hint")) $("cert-3d-hint").classList.remove("hidden");
        } else {
          wrap.classList.remove("auto-spin-3d");
        }
        syncCertSpinButtons(willSpin);
      }
      return;
    }

    const certSideBtn = e.target.closest("[data-cert-side]");
    if (certSideBtn) {
      const side = certSideBtn.dataset.certSide;
      document.querySelectorAll("[data-cert-side]").forEach((b) => b.classList.toggle("active", b.dataset.certSide === side));
      const wrap = $("certificate-flip-wrap");
      const stage = $("cert-3d-stage");
      if (wrap && stage) {
        wrap.classList.remove("side-front", "side-back", "side-3d", "flipped-3d", "auto-spin-3d", "flip-anim");
        syncCertSpinButtons(false);
        wrap.style.transform = "";
        delete wrap.dataset.rotY;
        delete wrap.dataset.rotX;
        // Clear any legacy inline display overrides so CSS 3D backface-visibility handles the flip cleanly
        wrap.querySelectorAll(".certificate-sheet").forEach((s) => { s.style.display = ""; });
        wrap.classList.add(`side-${side}`);
        stage.classList.toggle("mode-3d", side === "3d");
        stage.style.transform = "";
      }
      if ($("cert-3d-hint")) $("cert-3d-hint").classList.toggle("hidden", side !== "3d");
      return;
    }

    if (e.target.closest("#btn-open-signature-editor") || e.target.closest("#btn-settings-open-sig")) {
      const fromIdCard = Boolean(e.target.closest("#admin-student-idcard-body"));
      _actions.openSignatureModal(fromIdCard);
      return;
    }

    if (e.target.closest("#btn-print-id-card")) {
      _actions.triggerIdCardPrint();
      return;
    }

    const closeBtn = e.target.closest("[data-close-modal]");
    if (closeBtn) {
      closeModal(closeBtn.dataset.closeModal);
      if (closeBtn.dataset.closeModal === "cert-preview-modal" && $("cert-preview-modal-body")) {
        $("cert-preview-modal-body").innerHTML = "";
      }
    }

    const revBtn = e.target.closest("[data-review-id]");
    if (revBtn) await _actions.openReviewModal(revBtn.dataset.reviewId);

    const lbEl = e.target.closest("[data-lightbox-src]");
    if (lbEl && lbEl.dataset.lightboxSrc) {
      openLightbox(lbEl.dataset.lightboxSrc, lbEl.dataset.lightboxCap || "Photo Preview");
    }
  });

  // Prefetch answer sheet & student profile on hover so clicking opens in 0ms
  document.addEventListener("pointerenter", (e) => {
    if (!(e.target instanceof Element)) return;
    const revBtn = e.target.closest("[data-review-id]");
    if (revBtn?.dataset?.reviewId) {
      prefetchApi(`/api/results/${revBtn.dataset.reviewId}`, 300_000);
      return;
    }
    const profBtn = e.target.closest("[data-view-student]");
    if (profBtn?.dataset?.viewStudent) {
      const sid = Number(profBtn.dataset.viewStudent);
      const cachedStu = state.students.find((x) => Number(x.id) === sid);
      const hasPhoto = Boolean((cachedStu?.photo && cachedStu.photo.startsWith("data:image/")) || studentPhotoCache.get(sid));
      prefetchApi(`/api/students/${sid}/profile${hasPhoto ? "?skip_photo=1" : ""}`, 60_000);
    }
  }, true);


  function updateNetStatusPill() {
    const pill = $("net-status-pill");
    if (!pill) return;
    if (!navigator.onLine) {
      pill.className = "net-status-pill is-offline";
      pill.innerHTML = `<span class="net-dot"></span>No Internet`;
      return;
    }
    pill.className = "net-status-pill hidden";
  }

  let _offlineToastTimer = null;
  window.addEventListener("offline", () => {
    updateNetStatusPill();
    if (state.exam && state.exam.attemptId) _actions.saveExamDraft();
    clearTimeout(_offlineToastTimer);
    _offlineToastTimer = setTimeout(() => {
      _offlineToastTimer = null;
      if (!navigator.onLine) {
        if (state.exam && state.exam.attemptId) {
          showToast("Internet lost. Your exam draft is safely saved - reconnect before submitting.", "error");
        } else {
          showToast("Internet connection lost. Reconnect before saving or submitting.", "error");
        }
      }
    }, 1500);
  });
  window.addEventListener("pagehide", () => {
    if (state.exam && state.exam.attemptId) _actions.saveExamDraft();
  });
  window.addEventListener("beforeunload", () => {
    if (state.exam && state.exam.attemptId) _actions.saveExamDraft();
  });

  window.addEventListener("online", () => {
    const hadOfflineToast = Boolean(_offlineToastTimer);
    clearTimeout(_offlineToastTimer);
    _offlineToastTimer = null;
    updateNetStatusPill();
    if (!hadOfflineToast) {
      showToast("Internet connection restored.", "success");
    }
  });

  updateNetStatusPill();
}

export function bootSession() {
  if (state.token && state.role) {
    enterSession();
  }
}
