import { getLang, t, applyLanguage, initLanguage } from "./js/i18n.js";
import {
  state, $, setUnauthorizedHandler, escapeHtml, copyToClipboard, api, getCachedApi, setCachedApi,
  fetchSWR, prefetchApi, invalidateApiCache, clearAllApiCaches, withButtonLock, downloadWithAuth,
  showToast, confirmDialog, openModal, closeModal, debounce, compressImageFile,
  openLightbox, promptAdminCredentials, generateStudentPassword, renderAuditLogsHtml,
  beginTopLoading, endTopLoading, resetTopLoading, fetchWithTimeout,
} from "./js/utils.js";
import {
  DEFAULT_LOGO_URL, ISO_BADGE_SVG, formatInstituteSplit, getEffectiveLogoUrl,
  getBrandInitials, getCachedBranding, applyLogoBranding, applyGlobalBranding,
  INSTITUTE_ADDRESS, applyTheme, initTheme, startClock, refreshCourses, refreshSubjects,
} from "./js/branding.js";
import {
  HERO_WORKSTATION_SVG, LOGIN_PORTAL_SVG, emptyStateSvg,
  SUBJECT_STREAMS, inferSubjectCategory, getSubjectVisual, renderPassDonutSvg,
} from "./js/illustrations.js";
import { formatRichText, SYMBOL_GROUPS } from "./js/math-format.js";
import { initHiddenDevVault, trackAdminToolVisit } from "./js/dev-panel.js";
import {
  prepareSignatureCanvas, processSignatureCanvas,
  getStudentCustomSig, setStudentCustomSig, renderStudentIdCardHtml,
} from "./js/signature.js";
import { openStudentExportStudio, openQuestionExportStudio } from "./js/export-studio.js";
import { initModalSwipeGestures } from "./js/mobile-gestures.js";
import { initCustomSelects } from "./js/custom-select.js";
import { initAppUpdater } from "./js/app-updater.js";
import { CERT_CANVAS_PALETTES, CERT_TEMPLATE_META, getCertArtworkSvg, normalizeCertTemplate } from "./js/cert-templates.js";
import { isNewCertTemplate, isPortraitCertTemplate, renderNewCertFrontHtml, fitNewCertScale } from "./js/cert-new-templates.js";

setUnauthorizedHandler(() => handleLogout());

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
let _viewNavSeq = 0;
let _activeViewName = "dashboard";
let _reviewModalSeq = 0;
let _profileModalSeq = 0;

function renderTableSkeleton(tbodyEl, cols = 6, rows = 4) {
  if (!tbodyEl) return;
  const widths = ["68%", "48%", "58%", "52%", "44%", "62%", "40%", "55%"];
  tbodyEl.innerHTML = Array.from({ length: rows }).map(() => `
    <tr>${Array.from({ length: cols }).map((_, i) => `<td><span class="skeleton-line" style="width:${widths[i % widths.length]}"></span></td>`).join("")}</tr>
  `).join("");
}

const ADMIN_VIEWS = new Set(Object.keys(VIEW_META));
const STUDENT_TABS = new Set(["exam", "results", "profile"]);
let _activeStudentTab = "exam";

function syncSpaHash(hashName, pushHash = true) {
  if (!pushHash || !hashName) return;
  const target = `#${hashName}`;
  if (window.location.hash !== target) {
    try { history.pushState({ spa: hashName }, "", `${window.location.pathname}${target}`); } catch {}
  }
}

async function switchView(viewName, { pushHash = true } = {}) {
  if (!ADMIN_VIEWS.has(viewName)) viewName = "dashboard";
  if (state.exam.timerId && viewName !== "exam") {
    showToast("An exam is currently running. Submit it before leaving Conduct Exam.", "error");
    return;
  }
  const seq = ++_viewNavSeq;
  _reviewModalSeq++;
  _profileModalSeq++;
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
    if (viewName === "dashboard") await loadDashboard(seq);
    else if (viewName === "students") await loadStudents($("student-search")?.value || "", seq);
    else if (viewName === "questions") await loadQuestions(seq);
    else if (viewName === "exam") await initExamSetup(seq);
    else if (viewName === "results") await loadResults($("result-search")?.value || "", seq);
    else if (viewName === "certificates") await loadCertificates(null, seq);
    else if (viewName === "settings") await loadSettings(seq);
  } catch (err) {
    if (seq === _viewNavSeq && err?.message) {
      showToast(err.message, "error");
    }
  }
}

async function switchStudentTab(tabName, { pushHash = true } = {}) {
  if (!STUDENT_TABS.has(tabName)) tabName = "exam";
  if (state.exam.timerId && tabName !== "exam") {
    showToast("Please submit your active exam before switching tabs.", "error");
    return;
  }
  const seq = ++_viewNavSeq;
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
    if (tabName === "exam") await initExamSetup(seq);
    if (tabName === "results" || tabName === "profile") await loadStudentProfileAndHistory(seq);
  } catch (err) {
    if (seq === _viewNavSeq && err?.message) showToast(err.message, "error");
  }
}

function renderStudentProfileAndHistory(data) {
  if (!data || !data.student) return;
  const s = data.student;
  const results = data.results || [];
  const auditLogs = data.audit_logs || [];
  state.studentUser = s;
  sessionStorage.setItem("dt_student", JSON.stringify(s));
  $("stu-shell-meta").textContent = `${s.student_name} • Roll ${s.roll_no} • ${s.course}`;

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
            <p class="muted">Roll Number: <code>${escapeHtml(s.roll_no)}</code> &bull; ${escapeHtml(s.course)}</p>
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

function renderStudentProfileSkeleton() {}

function _unusedStudentProfileSkeleton() {
  if ($("stu-profile-card") && !$("stu-profile-card").children.length) {
    $("stu-profile-card").innerHTML = `
      <div class="stack-md" style="padding:0.5rem 0;">
        <div style="display:flex;align-items:center;gap:1rem;">
          <span class="skeleton-line skeleton-circle-lg"></span>
          <div style="flex:1;display:flex;flex-direction:column;gap:0.5rem;">
            <span class="skeleton-line" style="width:45%;height:20px;"></span>
            <span class="skeleton-line" style="width:65%;height:14px;"></span>
          </div>
        </div>
        <div class="result-stats-grid">
          ${Array.from({ length: 6 }).map(() => `<div class="result-stat-box"><span class="skeleton-line" style="width:58%;height:12px;"></span><span class="skeleton-line" style="width:72%;height:18px;margin-top:6px;"></span></div>`).join("")}
        </div>
      </div>
    `;
  }
  if ($("stu-history-wrap") && !$("stu-history-wrap").children.length) {
    $("stu-history-wrap").innerHTML = `
      <div class="stack-sm" style="padding:0.5rem 0;">
        ${Array.from({ length: 3 }).map(() => `<span class="skeleton-line" style="width:100%;height:42px;border-radius:10px;"></span>`).join("")}
      </div>
    `;
  }
}

async function loadStudentProfileAndHistory(navSeq = null) {
  await fetchSWR("/api/student/profile", renderStudentProfileAndHistory, {
    freshMs: 25_000,
    staleMs: 1_800_000,
    isStale: () => navSeq !== null && navSeq !== _viewNavSeq,
    onLoading: renderStudentProfileSkeleton,
  });
}

function setBtnLoading(btn, isLoading, busyLabel = "Please wait...") {
  if (!btn) return;
  const card = btn.closest(".login-card, .modal-card");
  if (isLoading) {
    if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add("is-loading");
    btn.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span>${escapeHtml(busyLabel)}</span>`;
    if (card) card.classList.add("is-busy");
  } else {
    btn.disabled = false;
    btn.classList.remove("is-loading");
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
    if (card) card.classList.remove("is-busy");
  }
}

function enterSession() {
  resetTopLoading();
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
    $("stu-shell-meta").textContent = `${state.studentUser.student_name} • Roll ${state.studentUser.roll_no} • ${state.studentUser.course}`;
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
    setTimeout(() => { promptResumeSavedExamDraft().catch(() => {}); }, 800);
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
async function handleLogout() {
  if (_isLoggingOut) return;
  _isLoggingOut = true;
  try {
    if (state.exam.timerId) {
      clearInterval(state.exam.timerId);
      state.exam.timerId = null;
    }
    const prevToken = state.token;
    state.token = "";
    state.role = "";
    state.studentUser = null;
    _studentPhotoCache.clear();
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
function countUp(id, target) {
  const el = $(id);
  if (!el) return;
  const end = Number(target) || 0;
  const hasSkeleton = Boolean(el.querySelector(".skeleton-line"));
  if (!hasSkeleton && el.dataset.lastVal === String(end)) {
    el.textContent = end;
    return;
  }
  el.dataset.lastVal = String(end);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || end === 0) {
    el.textContent = end;
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const p = Math.min((now - start) / 220, 1);
    el.textContent = Math.round(end * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function renderDashboardSkeleton() {}

function _unusedDashboardSkeleton() {
  ["stat-students", "stat-questions", "stat-subjects", "stat-results"].forEach((id) => {
    const el = $(id);
    if (el && (!el.dataset.lastVal || el.dataset.lastVal === "")) {
      el.innerHTML = `<span class="skeleton-line skeleton-kpi"></span>`;
    }
  });
  if ($("dash-donut-wrap") && !$("dash-donut-wrap").children.length) {
    $("dash-donut-wrap").innerHTML = `<span class="skeleton-line skeleton-donut"></span>`;
  }
  if ($("dash-tiers-wrap") && !$("dash-tiers-wrap").children.length) {
    $("dash-tiers-wrap").innerHTML = Array.from({ length: 4 }).map(() => `
      <div class="tier-row">
        <div class="tier-row-head"><span class="skeleton-line" style="width:52%;height:12px;"></span><span class="skeleton-line" style="width:20%;height:12px;"></span></div>
        <span class="skeleton-line" style="width:100%;height:8px;border-radius:999px;"></span>
      </div>
    `).join("");
  }
  if ($("dash-subject-bars") && !$("dash-subject-bars").children.length) {
    $("dash-subject-bars").innerHTML = Array.from({ length: 4 }).map(() => `
      <div class="subj-bar-row">
        <div class="subj-bar-head"><span class="skeleton-line" style="width:42%;height:13px;"></span><span class="skeleton-line" style="width:28%;height:11px;"></span></div>
        <span class="skeleton-line" style="width:100%;height:8px;border-radius:999px;"></span>
      </div>
    `).join("");
  }
  if ($("dash-subject-catalog") && !$("dash-subject-catalog").children.length) {
    $("dash-subject-catalog").innerHTML = Array.from({ length: 4 }).map(() => `
      <div class="catalog-subj-card skeleton-card">
        <span class="skeleton-line" style="width:100%;height:88px;border-radius:12px 12px 0 0;"></span>
        <div class="catalog-subj-body">
          <span class="skeleton-line" style="width:68%;height:16px;"></span>
          <span class="skeleton-line" style="width:86%;height:12px;margin-top:8px;"></span>
          <div style="display:flex;gap:0.5rem;margin-top:12px;">
            <span class="skeleton-line" style="flex:1;height:30px;border-radius:8px;"></span>
            <span class="skeleton-line" style="flex:1;height:30px;border-radius:8px;"></span>
          </div>
        </div>
      </div>
    `).join("");
  }
  if ($("dashboard-recent-results") && !$("dashboard-recent-results").children.length) {
    $("dashboard-recent-results").innerHTML = `
      <div class="stack-sm" style="padding:0.25rem 0;">
        ${Array.from({ length: 4 }).map(() => `<span class="skeleton-line" style="width:100%;height:40px;border-radius:10px;"></span>`).join("")}
      </div>
    `;
  }
}

function renderDashboardData(data) {
  state.settings = data.settings || {};
  if (data.settings && Object.keys(data.settings).length) {
    setCachedApi("/api/settings", { ...data.settings, lan_url: data.lan_url || data.settings.lan_url || "" });
  }
  if (Array.isArray(data.courses)) {
    state.courses = data.courses;
    setCachedApi("/api/courses", { courses: data.courses });
  }

  countUp("stat-students", data.students_count);
  countUp("stat-questions", data.questions_count);
  countUp("stat-subjects", data.subjects_count);
  countUp("stat-results", data.results_count);
  $("stat-passrate").textContent = `${data.pass_rate}% pass rate`;
  $("dash-lan-url").textContent = data.lan_url;

  if ($("hero-pill-questions")) $("hero-pill-questions").textContent = `${data.questions_count}+`;
  if ($("hero-pill-passrate")) $("hero-pill-passrate").textContent = `${data.pass_rate}%`;
  if ($("hero-pill-subjects")) $("hero-pill-subjects").textContent = `${data.subjects_count}`;
  if ($("dash-avg-pill")) $("dash-avg-pill").textContent = `Avg Score: ${data.avg_percentage || 0}%`;

  const courseCounts = data.course_counts || [];
  if ($("stat-students-sub")) {
    $("stat-students-sub").textContent = courseCounts.length ? `Across ${courseCounts.length} course${courseCounts.length === 1 ? "" : "s"}` : "Enrolled learners";
  }

  applyGlobalBranding(state.settings);

  // Donut + Grade Tiers
  if ($("dash-donut-wrap")) {
    $("dash-donut-wrap").innerHTML = renderPassDonutSvg(data.pass_rate, data.pass_count || 0, data.fail_count || 0);
  }
  if ($("dash-tiers-wrap")) {
    const t = data.grade_tiers || {};
    const totalRes = Number(data.results_count || 0);
    const tiers = [
      { label: "Distinction (75%+)", count: t.distinction || 0, cls: "tier-dist" },
      { label: "First Division (60–74%)", count: t.first_div || 0, cls: "tier-first" },
      { label: "Standard Pass (<60%)", count: t.pass_only || 0, cls: "tier-pass" },
      { label: "Needs Review (Fail)", count: t.fail || 0, cls: "tier-fail" },
    ];
    $("dash-tiers-wrap").innerHTML = tiers.map((item) => {
      const pct = totalRes ? Math.round((item.count / totalRes) * 100) : 0;
      return `
        <div class="tier-row">
          <div class="tier-row-head">
            <span>${item.label}</span>
            <strong>${item.count} <span class="muted small">(${pct}%)</span></strong>
          </div>
          <div class="mini-progress-track"><div class="mini-progress-fill ${item.cls}" style="width:${pct}%"></div></div>
        </div>
      `;
    }).join("");
  }

  // Subject Bank Bars + Course Enrollment Chips
  const subjStats = data.subject_stats || [];
  if ($("dash-subject-bars")) {
    if (!subjStats.length) {
      $("dash-subject-bars").innerHTML = `<div class="empty-state-rich compact">${emptyStateSvg("questions")}<p>No questions added yet. Use <strong>Question Bank</strong> to add subjects.</p></div>`;
    } else {
      const maxQ = Math.max(...subjStats.map((s) => s.questions), 1);
      $("dash-subject-bars").innerHTML = subjStats.slice(0, 5).map((s) => {
        const w = Math.max(8, Math.round((s.questions / maxQ) * 100));
        return `
          <div class="subj-bar-row">
            <div class="subj-bar-head">
              <strong>${escapeHtml(s.subject)}</strong>
              <span class="muted small">${s.questions} Qs &bull; ${s.marks} Marks${s.attempts ? ` &bull; ${s.pass_rate}% pass` : ""}</span>
            </div>
            <div class="mini-progress-track"><div class="mini-progress-fill tier-first" style="width:${w}%"></div></div>
          </div>
        `;
      }).join("");
    }
  }

  if ($("dash-course-pills")) {
    $("dash-course-pills").innerHTML = courseCounts.length
      ? `<span class="muted small" style="font-weight:600;">Courses:</span>` + courseCounts.map((c) => `<span class="course-dist-pill">${escapeHtml(c.course)} <strong>${c.count}</strong></span>`).join("")
      : "";
  }

  // Subject Assessment Catalog Grid
  if ($("dash-subject-catalog")) {
    if (!subjStats.length) {
      $("dash-subject-catalog").innerHTML = `<div class="empty-state-rich" style="grid-column:1/-1;">${emptyStateSvg("questions")}<p>Create subjects and add MCQs to populate your institute's Subject Catalog.</p></div>`;
    } else {
      $("dash-subject-catalog").innerHTML = subjStats.slice(0, 8).map((s, idx) => {
        const vis = getSubjectVisual(s.subject, idx, state.subjectCategories[s.subject]);
        return `
          <div class="catalog-subj-card">
            <div class="catalog-subj-banner ${vis.cls}">
              <span class="catalog-subj-tag">${escapeHtml(vis.tag)}</span>
              <div class="catalog-subj-art">${vis.svg}</div>
            </div>
            <div class="catalog-subj-body">
              <h4>${escapeHtml(s.subject)}</h4>
              <div class="catalog-subj-meta">
                <span><strong>${s.questions}</strong> Questions</span>
                <span><strong>${s.marks}</strong> Marks</span>
                ${s.attempts ? `<span class="badge badge-pass">${s.pass_rate}% Pass</span>` : `<span class="muted small">Ready</span>`}
              </div>
              <div class="catalog-subj-actions">
                <button type="button" class="btn btn-sm btn-primary" data-dash-launch-exam="${escapeHtml(s.subject)}">Conduct Exam</button>
                <button type="button" class="btn btn-sm btn-secondary" data-dash-open-bank="${escapeHtml(s.subject)}">Open Bank</button>
              </div>
            </div>
          </div>
        `;
      }).join("");
    }
  }

  const recentBox = $("dashboard-recent-results");
  if (!data.recent_results.length) {
    recentBox.innerHTML = `<div class="empty-state-rich">${emptyStateSvg("results")}<p>No exams have been completed yet. Click <strong>Conduct Exam</strong> to run your first test.</p></div>`;
    return;
  }

  recentBox.innerHTML = `
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr><th>Student</th><th>Roll No</th><th>Subject</th><th>Score</th><th>Status</th><th class="text-right">Review</th></tr>
        </thead>
        <tbody>
          ${data.recent_results.map((r) => {
            const init = escapeHtml((r.student_name || "?").slice(0, 2).toUpperCase());
            return `
            <tr>
              <td>
                <div class="avatar-cell">
                  <div class="avatar-circle sm">${init}</div>
                  <div>
                    <strong>${escapeHtml(r.student_name)}</strong>
                    ${r.course ? `<div class="muted small">${escapeHtml(r.course)}</div>` : ""}
                  </div>
                </div>
              </td>
              <td><code>${escapeHtml(r.roll_no)}</code></td>
              <td>${escapeHtml(r.subject)}</td>
              <td>
                <div class="score-cell-bar">
                  <strong>${r.percentage}%</strong>
                  <span class="muted small">(${r.total_marks})</span>
                </div>
              </td>
              <td><span class="badge ${r.result_status === "PASS" ? "badge-pass" : "badge-fail"}">${escapeHtml(r.result_status)}</span></td>
              <td class="text-right"><button class="btn btn-sm btn-secondary" data-review-id="${r.id}">Review Answers</button></td>
            </tr>
          `;
          }).join("")}
        </tbody>
      </table>
    </div>
  `;
}

async function loadDashboard(navSeq = null) {
  await fetchSWR("/api/dashboard", renderDashboardData, {
    freshMs: 25_000,
    staleMs: 1_800_000,
    isStale: () => navSeq !== null && navSeq !== _viewNavSeq,
    onLoading: renderDashboardSkeleton,
  });
}

/* ---------------- STUDENTS ---------------- */
const _studentPhotoCache = new Map(); // id -> data:image/... URI
const _STUDENTS_BATCH_SIZE = 30;
let _studentsLazyObserver = null;

function _mergeCachedStudentPhotos(list) {
  if (!Array.isArray(list)) return [];
  for (const s of list) {
    if (s.photo && s.photo.startsWith("data:image/")) {
      _studentPhotoCache.set(Number(s.id), s.photo);
      s.has_photo = true;
    } else if (_studentPhotoCache.has(Number(s.id))) {
      s.photo = _studentPhotoCache.get(Number(s.id));
      s.has_photo = true;
    }
  }
  return list;
}

async function _lazyFetchStudentPhotos(studentsBatch) {
  const neededIds = studentsBatch
    .filter((s) => s.has_photo && !(s.photo && s.photo.startsWith("data:image/")) && !_studentPhotoCache.has(Number(s.id)))
    .map((s) => Number(s.id));
  if (!neededIds.length || !navigator.onLine) return;
  for (let i = 0; i < neededIds.length; i += 15) {
    const chunk = neededIds.slice(i, i + 15);
    try {
      const res = await api(`/api/students/photos?ids=${chunk.join(",")}`, { silent: true, freshMs: 300_000 });
      const photos = res?.photos || {};
      Object.entries(photos).forEach(([idStr, uri]) => {
        const sid = Number(idStr);
        if (!uri || !uri.startsWith("data:image/")) return;
        _studentPhotoCache.set(sid, uri);
        const stu = state.students.find((x) => Number(x.id) === sid);
        if (stu) stu.photo = uri;
        const avatarEl = document.querySelector(`[data-stu-avatar="${sid}"]`);
        if (avatarEl) {
          avatarEl.classList.add("clickable-photo");
          avatarEl.dataset.lightboxSrc = uri;
          avatarEl.dataset.lightboxCap = stu?.student_name || "";
          avatarEl.innerHTML = `<img src="${escapeHtml(uri)}" alt="" loading="lazy" decoding="async" />`;
        }
      });
    } catch {}
  }
}

const _selectedStudentIds = new Set();
let _visibleStudentIds = [];
let _studentsMutationSeq = 0;

function syncStudentBulkUi() {
  const bulkBtn = $("btn-bulk-delete-students");
  const selectAllEl = $("students-select-all");
  const count = _selectedStudentIds.size;
  if (bulkBtn) {
    bulkBtn.classList.toggle("hidden", count === 0);
    bulkBtn.textContent = `Delete Selected (${count})`;
  }
  if (selectAllEl) {
    const visCount = _visibleStudentIds.length;
    const selVisCount = visCount ? _visibleStudentIds.filter((id) => _selectedStudentIds.has(id)).length : 0;
    selectAllEl.checked = visCount > 0 && selVisCount === visCount;
    selectAllEl.indeterminate = selVisCount > 0 && selVisCount < visCount;
    selectAllEl.disabled = visCount === 0;
  }
}

function _studentRowHtml(s) {
  const initials = escapeHtml((s.student_name || "?").slice(0, 2).toUpperCase());
  const photoUri = (s.photo && s.photo.startsWith("data:image/")) ? s.photo : (_studentPhotoCache.get(Number(s.id)) || "");
  const hasDataImg = Boolean(photoUri);
  const avatar = hasDataImg ? `<img src="${escapeHtml(photoUri)}" alt="" loading="lazy" decoding="async" />` : initials;
  const editBadge = s.edit_count > 0 ? `<span class="badge badge-info" title="Student edited their profile ${s.edit_count} time(s)">${s.edit_count} edit${s.edit_count === 1 ? "" : "s"}</span>` : "";
  const isChecked = _selectedStudentIds.has(Number(s.id));
  return `
    <tr data-student-row="${s.id}">
      <td class="table-check-col"><input type="checkbox" data-select-student="${s.id}" ${isChecked ? "checked" : ""} aria-label="Select ${escapeHtml(s.student_name)}" /></td>
      <td>
        <div class="avatar-cell">
          <div class="avatar-circle ${hasDataImg ? "clickable-photo" : ""}" data-stu-avatar="${s.id}" ${hasDataImg ? `data-lightbox-src="${escapeHtml(photoUri)}" data-lightbox-cap="${escapeHtml(s.student_name)}"` : ""}>${avatar}</div>
          <div>
            <strong class="clickable-photo" data-view-student="${s.id}" style="cursor:pointer;">${escapeHtml(s.student_name)}</strong> ${editBadge}
            ${s.batch ? `<div class="muted small">${escapeHtml(s.batch)}</div>` : ""}
          </div>
        </div>
      </td>
      <td><code>${escapeHtml(s.reg_no || s.roll_no || "-")}</code>${s.roll_no && s.reg_no && s.roll_no !== s.reg_no ? `<div class="muted small">Reg (2): ${escapeHtml(s.roll_no)}</div>` : ""}</td>
      <td>${escapeHtml(s.father_name)}</td>
      <td><span class="badge badge-info">${escapeHtml(s.course)}</span></td>
      <td>${escapeHtml(s.mobile)}</td>
      <td class="text-right">
        <button class="btn btn-sm btn-secondary" data-view-student="${s.id}">Profile</button>
        <button class="btn btn-sm btn-secondary" data-edit-student="${s.id}">Edit</button>
        <button class="btn btn-sm btn-danger" data-del-student="${s.id}">Delete</button>
      </td>
    </tr>
  `;
}

function renderStudentsTable(list) {
  if (_studentsLazyObserver) { _studentsLazyObserver.disconnect(); _studentsLazyObserver = null; }
  const validIds = new Set((list || []).map((s) => Number(s.id)));
  for (const id of [..._selectedStudentIds]) {
    if (!validIds.has(id)) _selectedStudentIds.delete(id);
  }
  const courseFilterEl = $("student-course-filter");
  const allCourses = [...new Set(list.map((s) => s.course).filter(Boolean))].sort();
  if (courseFilterEl) {
    const prevCourse = courseFilterEl.value || "ALL";
    courseFilterEl.innerHTML = `<option value="ALL">All Courses</option>` + allCourses.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
    courseFilterEl.value = allCourses.includes(prevCourse) || prevCourse === "ALL" ? prevCourse : "ALL";
  }
  if ($("students-summary-strip")) {
    const withPhoto = list.filter((s) => s.has_photo || (s.photo && s.photo.startsWith("data:image/"))).length;
    const edited = list.filter((s) => (s.edit_count || 0) > 0).length;
    $("students-summary-strip").innerHTML = `
      <div class="mini-kpi"><span class="mini-kpi-label">Registered Students</span><strong>${list.length}</strong></div>
      <div class="mini-kpi"><span class="mini-kpi-label">Active Courses</span><strong>${allCourses.length}</strong></div>
      <div class="mini-kpi"><span class="mini-kpi-label">With Photo ID</span><strong>${withPhoto}</strong></div>
      <div class="mini-kpi"><span class="mini-kpi-label">Self-Updated Profiles</span><strong>${edited}</strong></div>
    `;
  }
  const courseFilter = courseFilterEl ? courseFilterEl.value : "ALL";
  const searchVal = ($("student-search")?.value || "").trim().toLowerCase();
  const visibleStudents = list.filter((s) => {
    if (courseFilter !== "ALL" && s.course !== courseFilter) return false;
    if (searchVal) {
      const hay = `${s.student_name || ""} ${s.roll_no || ""} ${s.course || ""} ${s.mobile || ""} ${s.reg_no || ""}`.toLowerCase();
      if (!hay.includes(searchVal)) return false;
    }
    return true;
  });
  _visibleStudentIds = visibleStudents.map((s) => Number(s.id));
  const tbody = $("students-tbody");
  if (!visibleStudents.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No students found. Click <strong>+ Register Student</strong> to add one.</td></tr>`;
    syncStudentBulkUi();
    return;
  }
  let renderedCount = 0;
  tbody.innerHTML = "";
  const appendBatch = () => {
    const oldSentinel = tbody.querySelector("tr[data-lazy-sentinel='students']");
    if (oldSentinel) oldSentinel.remove();
    const batch = visibleStudents.slice(renderedCount, renderedCount + _STUDENTS_BATCH_SIZE);
    if (!batch.length) return;
    tbody.insertAdjacentHTML("beforeend", batch.map(_studentRowHtml).join(""));
    renderedCount += batch.length;
    _lazyFetchStudentPhotos(batch);
    if (renderedCount < visibleStudents.length) {
      const remaining = visibleStudents.length - renderedCount;
      tbody.insertAdjacentHTML("beforeend", `<tr data-lazy-sentinel="students"><td colspan="7" style="text-align:center;padding:0.75rem;"><button type="button" class="btn btn-sm btn-secondary" data-load-more-students>Load More (${remaining} remaining)</button></td></tr>`);
      const sentinel = tbody.querySelector("tr[data-lazy-sentinel='students']");
      const btn = sentinel?.querySelector("[data-load-more-students]");
      if (btn) btn.addEventListener("click", appendBatch, { once: true });
      if (sentinel && "IntersectionObserver" in window) {
        _studentsLazyObserver = new IntersectionObserver((entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            _studentsLazyObserver?.disconnect();
            appendBatch();
          }
        }, { rootMargin: "240px" });
        _studentsLazyObserver.observe(sentinel);
      }
    }
  };
  appendBatch();
  syncStudentBulkUi();
}

async function loadStudents(query = "", navSeq = null) {
  const cleanQ = (query || "").trim();
  // Instant 0ms client-side search when students are already loaded in memory
  if (cleanQ && state.students.length) {
    renderStudentsTable(state.students);
    return;
  }
  const mutSeq = _studentsMutationSeq;
  const url = cleanQ ? `/api/students?include_photos=0&q=${encodeURIComponent(cleanQ)}` : "/api/students?include_photos=0";
  await fetchSWR(url, (list) => {
    if (_studentsMutationSeq !== mutSeq) return;
    const merged = _mergeCachedStudentPhotos(list);
    if (!cleanQ) state.students = merged;
    renderStudentsTable(cleanQ ? merged : state.students);
  }, {
    freshMs: cleanQ ? 15_000 : 45_000,
    staleMs: 600_000,
    isStale: () => (navSeq !== null && navSeq !== _viewNavSeq) || _studentsMutationSeq !== mutSeq,
    onLoading: () => {
      if (!state.students.length) renderTableSkeleton($("students-tbody"), 7, 4);
    },
  });
}

function switchAdminProfileTab(tab) {
  const isId = tab === "idcard";
  document.querySelectorAll("[data-admin-profile-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.adminProfileTab === tab);
  });
  $("admin-student-profile-body").classList.toggle("hidden", isId);
  $("admin-student-idcard-body").classList.toggle("hidden", !isId);
}

function renderAdminIdCard() {
  if (!state.activeProfileStudent) return;
  const s = state.activeProfileStudent;
  const hasCustom = Boolean(getStudentCustomSig(s.roll_no));
  state.idCardUi = state.idCardUi || { viewSide: "front", sizeMode: "pvc", sigMode: hasCustom ? "new" : "saved" };
  const branding = {
    institute_name: state.settings?.institute_name || state.branding?.institute_name,
    institute_tagline: state.settings?.institute_tagline ?? state.branding?.institute_tagline,
    institute_logo: state.settings?.institute_logo ?? state.branding?.institute_logo,
    auth_signature: state.settings?.auth_signature ?? state.branding?.auth_signature,
    cert_sign_right: state.settings?.cert_sign_right || state.branding?.cert_sign_right,
  };
  $("admin-student-idcard-body").innerHTML = renderStudentIdCardHtml(s, branding, true, state.idCardUi);
}

async function openAdminStudentProfile(studentId) {
  const mySeq = ++_profileModalSeq;
  const cachedStu = state.students.find((x) => Number(x.id) === Number(studentId));
  if (cachedStu) {
    state.activeProfileStudent = cachedStu;
    const hasCustom = Boolean(getStudentCustomSig(cachedStu.roll_no));
    state.idCardUi = { viewSide: "front", sizeMode: state.idCardUi?.sizeMode || "pvc", sigMode: hasCustom ? "new" : "saved" };
    const initials = escapeHtml((cachedStu.student_name || "?").slice(0, 2).toUpperCase());
    const hasImg = cachedStu.photo && cachedStu.photo.startsWith("data:image/");
    const avatarHtml = hasImg ? `<img src="${escapeHtml(cachedStu.photo)}" alt="" />` : initials;
    $("admin-student-profile-body").innerHTML = `
      <div class="profile-header">
        <div class="avatar-circle lg">${avatarHtml}</div>
        <div>
          <h2>${escapeHtml(cachedStu.student_name)}</h2>
          <p class="muted">Reg No (1): <code>${escapeHtml(cachedStu.reg_no || "-")}</code>${cachedStu.roll_no ? ` &bull; Reg No (2): <code>${escapeHtml(cachedStu.roll_no)}</code>` : ""} &bull; ${escapeHtml(cachedStu.course)} &bull; Mobile: ${escapeHtml(cachedStu.mobile)}</p>
          <p class="muted small">Father's Name: ${escapeHtml(cachedStu.father_name)} ${cachedStu.batch ? `&bull; Batch: ${escapeHtml(cachedStu.batch)}` : ""} &bull; Login Password: <code>${escapeHtml(String(cachedStu.mobile || "").replace(/\D/g, "") || "Mobile No")}</code></p>
        </div>
      </div>
      <div class="stack-sm" style="padding:0.75rem 0;">
        <span class="skeleton-line" style="width:100%;height:38px;border-radius:8px;"></span>
        <span class="skeleton-line" style="width:100%;height:38px;border-radius:8px;"></span>
      </div>
    `;
    renderAdminIdCard();
    switchAdminProfileTab("profile");
    openModal("student-profile-modal");
  }

  const cachedPhoto = cachedStu ? ((cachedStu.photo && cachedStu.photo.startsWith("data:image/")) ? cachedStu.photo : (_studentPhotoCache.get(Number(studentId)) || "")) : "";
  const skipPhoto = Boolean(cachedPhoto && cachedPhoto.startsWith("data:image/"));
  const profileUrl = `/api/students/${studentId}/profile${skipPhoto ? "?skip_photo=1" : ""}`;
  let data;
  try {
    data = await api(profileUrl, { freshMs: 60_000, silent: Boolean(cachedStu), timeoutMs: 12_000 });
  } catch (err) {
    if (mySeq !== _profileModalSeq) return;
    if (cachedStu) {
      const skel = $("admin-student-profile-body")?.querySelector(".stack-sm");
      if (skel) skel.innerHTML = `<div class="empty-state">${escapeHtml(err?.message || "Could not load exam history. Please try again.")}</div>`;
    } else {
      showToast(err?.message || "Could not load student profile.", "error");
    }
    return;
  }
  if (mySeq !== _profileModalSeq) return;
  if (cachedStu && $("student-profile-modal")?.classList.contains("hidden")) return;
  const s = data.student;
  if (skipPhoto && (!s.photo || !s.photo.startsWith("data:image/"))) {
    s.photo = cachedPhoto;
  } else if (s.photo && s.photo.startsWith("data:image/")) {
    _studentPhotoCache.set(Number(s.id), s.photo);
  }
  state.activeProfileStudent = s;
  const hasCustom = Boolean(getStudentCustomSig(s.roll_no));
  state.idCardUi = { viewSide: "front", sizeMode: state.idCardUi?.sizeMode || "pvc", sigMode: hasCustom ? "new" : "saved" };
  const results = data.results || [];
  const auditLogs = data.audit_logs || [];
  const initials = escapeHtml((s.student_name || "?").slice(0, 2).toUpperCase());
  const hasImg = s.photo && s.photo.startsWith("data:image/");
  const avatarHtml = hasImg ? `<img src="${escapeHtml(s.photo)}" alt="" />` : initials;
  const passedCount = results.filter((r) => r.result_status === "PASS").length;
  const bestPct = results.length ? Math.max(...results.map((r) => r.percentage)) : 0;

  $("admin-student-profile-body").innerHTML = `
    <div class="profile-header">
      <div class="avatar-circle lg ${hasImg ? "clickable-photo" : ""}" ${hasImg ? `data-lightbox-src="${escapeHtml(s.photo)}" data-lightbox-cap="${escapeHtml(s.student_name)}"` : ""}>${avatarHtml}</div>
      <div>
        <h2>${escapeHtml(s.student_name)}</h2>
        <p class="muted">Reg No (1): <code>${escapeHtml(s.reg_no || "-")}</code>${s.roll_no ? ` &bull; Reg No (2): <code>${escapeHtml(s.roll_no)}</code>` : ""} &bull; ${escapeHtml(s.course)} &bull; Mobile: ${escapeHtml(s.mobile)}</p>
        <p class="muted small">Father's Name: ${escapeHtml(s.father_name)} ${s.batch ? `&bull; Batch: ${escapeHtml(s.batch)}` : ""} &bull; Login Password: <code>${escapeHtml(String(s.mobile || "").replace(/\D/g, "") || "Mobile No")}</code></p>
      </div>
    </div>
    <div class="result-stats-grid">
      <div class="result-stat-box"><span>Exams Taken</span><strong>${results.length}</strong></div>
      <div class="result-stat-box"><span>Passed</span><strong style="color:var(--success)">${passedCount}</strong></div>
      <div class="result-stat-box"><span>Best Score</span><strong>${bestPct}%</strong></div>
    </div>
    ${results.length ? `
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr><th>Subject</th><th>Score</th><th>Percentage</th><th>Status</th><th>Date</th><th class="text-right">Review</th></tr></thead>
          <tbody>
            ${results.map((r) => `
              <tr>
                <td><strong>${escapeHtml(r.subject)}</strong></td>
                <td>${r.total_marks} (${r.correct_answers}/${r.total_questions})</td>
                <td><strong>${r.percentage}%</strong></td>
                <td><span class="badge ${r.result_status === "PASS" ? "badge-pass" : "badge-fail"}">${escapeHtml(r.result_status)}</span></td>
                <td class="muted small">${escapeHtml(r.created_at || "—")}</td>
                <td class="text-right"><button class="btn btn-sm btn-secondary" data-review-id="${r.id}">Review</button></td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    ` : `<div class="empty-state">No exams taken by this student yet.</div>`}
    ${renderAuditLogsHtml(auditLogs)}
  `;
  renderAdminIdCard();
  if (!cachedStu) {
    switchAdminProfileTab("profile");
    openModal("student-profile-modal");
  }
}

function computeNextLocalRegNo() {
  const usedNums = new Set();
  (state.students || []).forEach((s) => {
    const val = String(s.reg_no || "").trim();
    const m = /^DT-(\d+)-27$/i.exec(val) || /^DT(\d+)27$/i.exec(val);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n >= 1) usedNums.add(n);
    }
  });
  let nxt = 1;
  while (usedNums.has(nxt)) nxt += 1;
  return `DT-${String(nxt).padStart(2, "0")}-27`;
}

async function openStudentModal(student = null) {
  $("student-form").reset();
  if (!state.courses.length) {
    refreshCourses().catch(() => {});
  }
  $("stu-id").value = student ? student.id : "";
  $("stu-name").value = student ? student.student_name : "";
  $("stu-father").value = student ? student.father_name : "";
  $("stu-mobile").value = student ? student.mobile : "";
  $("stu-roll").value = student ? student.roll_no : "";
  if ($("stu-reg-no")) {
    if (student && student.reg_no) {
      $("stu-reg-no").value = student.reg_no;
    } else if (!student) {
      $("stu-reg-no").value = computeNextLocalRegNo();
      api("/api/students/next-reg-no", { silent: true }).then((d) => {
        if (d?.reg_no && !$("stu-id").value && $("stu-reg-no")) {
          $("stu-reg-no").value = d.reg_no;
        }
      }).catch(() => {});
    } else {
      $("stu-reg-no").value = "";
    }
  }
  if (student && student.course && !$("stu-course").querySelector(`option[value="${CSS.escape(student.course)}"]`)) {
    const opt = document.createElement("option");
    opt.value = student.course;
    opt.textContent = student.course;
    $("stu-course").appendChild(opt);
  }
  $("stu-course").value = student ? student.course : "";
  $("stu-batch").value = student ? student.batch || "" : "";
  $("stu-password").value = student ? String(student.mobile || "").replace(/\D/g, "") : "";
  const cachedPhoto = student ? ((student.photo && student.photo.startsWith("data:image/")) ? student.photo : (_studentPhotoCache.get(Number(student.id)) || "")) : "";
  const hasImg = cachedPhoto.startsWith("data:image/");
  if (student && student.has_photo && !hasImg) {
    $("stu-photo").value = "__KEEP__";
    $("stu-photo-preview").innerHTML = `<span class="muted small">...</span>`;
    $("stu-photo-preview").dataset.lightboxSrc = "";
    const targetId = Number(student.id);
    api(`/api/students/photos?ids=${targetId}`, { silent: true, freshMs: 300_000 }).then((res) => {
      const uri = res?.photos?.[String(targetId)] || "";
      if (uri && uri.startsWith("data:image/")) {
        _studentPhotoCache.set(targetId, uri);
        student.photo = uri;
        if (Number($("stu-id").value) === targetId && $("stu-photo").value === "__KEEP__") {
          $("stu-photo").value = uri;
          $("stu-photo-preview").innerHTML = `<img src="${escapeHtml(uri)}" alt="" />`;
          $("stu-photo-preview").dataset.lightboxSrc = uri;
        }
      }
    }).catch(() => {});
  } else {
    $("stu-photo").value = cachedPhoto;
    $("stu-photo-preview").innerHTML = hasImg ? `<img src="${escapeHtml(cachedPhoto)}" alt="" />` : "?";
    $("stu-photo-preview").dataset.lightboxSrc = hasImg ? cachedPhoto : "";
  }
  $("stu-photo-name").textContent = hasImg ? "Photo attached" : "No file selected";
  $("stu-photo-clear").classList.toggle("hidden", !hasImg);
  $("student-modal-title").textContent = student ? "Edit Student" : "Register Student";
  openModal("student-modal");
}

/* ---------------- QUESTIONS ---------------- */
function updateBulkDeleteButton() {
  const checked = document.querySelectorAll(".q-row-chk:checked").length;
  const btn = $("btn-bulk-del-q");
  if (!btn) return;
  btn.textContent = `Delete Selected (${checked})`;
  btn.classList.toggle("hidden", checked === 0);
}

function renderStreamPills(containerId, activeStream, subjectList, hideEmptyStreams = false) {
  const el = $(containerId);
  if (!el) return;
  const counts = { all: subjectList.length, computer: 0, academic: 0, gk: 0 };
  for (const subj of subjectList) {
    const cat = inferSubjectCategory(subj, state.subjectCategories[subj]);
    if (counts[cat] !== undefined) counts[cat] += 1;
  }
  const visibleStreams = SUBJECT_STREAMS.filter((st) => st.id === "all" || !hideEmptyStreams || counts[st.id] > 0);
  if (hideEmptyStreams && visibleStreams.length <= 2) {
    el.innerHTML = "";
    el.classList.add("hidden");
    return;
  }
  el.classList.remove("hidden");
  el.innerHTML = visibleStreams.map((st) => {
    const isActive = activeStream === st.id;
    return `<button type="button" class="stream-pill ${isActive ? "active" : ""}" data-stream-filter="${st.id}" role="tab" aria-selected="${isActive}">${escapeHtml(st.label)} <span class="stream-pill-count">${counts[st.id] || 0}</span></button>`;
  }).join("");
}

function renderSubjectCards() {
  const wrap = $("subject-cards-wrap");
  const allList = state.subjects || [];
  renderStreamPills("question-stream-pills", state.questionStreamFilter || "all", allList, false);

  const stream = state.questionStreamFilter || "all";
  const list = stream === "all"
    ? allList
    : allList.filter((subj) => inferSubjectCategory(subj, state.subjectCategories[subj]) === stream);

  if (!allList.length) {
    wrap.innerHTML = `
      <div class="card empty-state-rich" style="grid-column:1/-1;">
        ${emptyStateSvg("questions")}
        <p>No subjects yet. Click <strong>+ Add Subject</strong> or <strong>AI Generate / Extract</strong> to get started.</p>
      </div>
    `;
    return;
  }

  if (!list.length) {
    const streamLabel = (SUBJECT_STREAMS.find((s) => s.id === stream) || {}).label || "this stream";
    wrap.innerHTML = `
      <div class="card empty-state-rich" style="grid-column:1/-1;">
        ${emptyStateSvg("questions")}
        <p>No subjects in <strong>${escapeHtml(streamLabel)}</strong> yet. Click <strong>+ Add Subject</strong> above to create one cleanly.</p>
      </div>
    `;
    return;
  }

  wrap.innerHTML = list.map((subj, idx) => {
    const cnt = state.subjectCounts[subj] || 0;
    const totalMarks = state.subjectMarks[subj] || 0;
    const vis = getSubjectVisual(subj, idx, state.subjectCategories[subj]);
    return `
      <div class="subject-card" data-open-subject="${escapeHtml(subj)}">
        <div class="subject-card-banner ${vis.cls}">
          <div class="subject-card-banner-top">
            <span class="catalog-subj-tag">${escapeHtml(vis.tag)}</span>
            <div class="btn-group" style="gap:0.25rem;">
              <button type="button" class="btn-icon small banner-icon-btn" data-rename-subject="${escapeHtml(subj)}" title="Edit subject name or stream" aria-label="Edit ${escapeHtml(subj)}">
                <svg class="icon-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
              </button>
              <button type="button" class="btn-icon small banner-icon-btn danger" data-delete-subject="${escapeHtml(subj)}" title="Delete subject" aria-label="Delete ${escapeHtml(subj)}">
                <svg class="icon-svg-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
              </button>
            </div>
          </div>
          <div class="subject-card-banner-art">${vis.svg}</div>
        </div>
        <div class="subject-card-body">
          <h4 class="subject-card-title">${escapeHtml(subj)}</h4>
          <div class="subject-card-stats">
            <span class="badge ${cnt > 0 ? "badge-info" : ""}" style="${cnt === 0 ? "background:var(--surface-muted);color:var(--text-muted);" : ""}">${cnt} Question${cnt === 1 ? "" : "s"}</span>
            ${cnt > 0 ? `<span class="muted small">${totalMarks} Total Marks</span>` : `<span class="muted small">Empty Bank</span>`}
          </div>
          <div class="subject-card-actions">
            <button type="button" class="btn btn-sm btn-secondary" data-card-add-q="${escapeHtml(subj)}">+ Add Q</button>
            <button type="button" class="btn btn-sm btn-secondary" data-card-ai-q="${escapeHtml(subj)}">AI Generate</button>
            <span class="open-link-hint">Open &rarr;</span>
          </div>
        </div>
      </div>
    `;
  }).join("");
}

const _QUESTIONS_BATCH_SIZE = 40;
let _questionsLazyObserver = null;

function _questionRowHtml(item, idx) {
  return `
    <tr>
      <td><input type="checkbox" class="q-row-chk" value="${item.id}" /></td>
      <td>${idx + 1}</td>
      <td><span class="badge badge-info">${escapeHtml(item.subject)}</span></td>
      <td>
        <strong class="rich-q-text">${formatRichText(item.question)}</strong>
        <div class="muted small rich-q-text">A: ${formatRichText(item.option_a)} &bull; B: ${formatRichText(item.option_b)} &bull; C: ${formatRichText(item.option_c)} &bull; D: ${formatRichText(item.option_d)}</div>
      </td>
      <td><span class="badge badge-pass">${escapeHtml(item.correct_answer)}</span></td>
      <td>${item.marks}</td>
      <td class="text-right">
        <div class="btn-group" style="justify-content:flex-end;flex-wrap:nowrap;">
          <button class="btn btn-sm btn-secondary" data-edit-q="${item.id}">Edit</button>
          <button class="btn btn-sm btn-danger" data-del-q="${item.id}">Delete</button>
        </div>
      </td>
    </tr>
  `;
}

function renderQuestionsTable(list, subject, q) {
  if (_questionsLazyObserver) { _questionsLazyObserver.disconnect(); _questionsLazyObserver = null; }
  state.questions = list || [];
  const totalMarks = state.questions.reduce((sum, item) => sum + (item.marks || 1), 0);
  $("questions-drill-title").textContent = subject === "ALL" ? (q ? `Search Results for "${q}"` : "All Questions") : subject;
  $("questions-drill-meta").textContent = `${state.questions.length} question(s) • ${totalMarks} total marks`;
  $("btn-drill-add-q").classList.toggle("hidden", subject === "ALL");
  if ($("chk-all-questions")) $("chk-all-questions").checked = false;
  updateBulkDeleteButton();

  const tbody = $("questions-tbody");
  if (!state.questions.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-state">No questions found. Add one, import CSV, or use <strong>AI Generate</strong>.</td></tr>`;
    return;
  }
  let renderedCount = 0;
  tbody.innerHTML = "";
  const appendBatch = () => {
    const oldSentinel = tbody.querySelector("tr[data-lazy-sentinel='questions']");
    if (oldSentinel) oldSentinel.remove();
    const batch = state.questions.slice(renderedCount, renderedCount + _QUESTIONS_BATCH_SIZE);
    if (!batch.length) return;
    const startIdx = renderedCount;
    tbody.insertAdjacentHTML("beforeend", batch.map((item, i) => _questionRowHtml(item, startIdx + i)).join(""));
    renderedCount += batch.length;
    if (renderedCount < state.questions.length) {
      const remaining = state.questions.length - renderedCount;
      tbody.insertAdjacentHTML("beforeend", `<tr data-lazy-sentinel="questions"><td colspan="7" style="text-align:center;padding:0.75rem;"><button type="button" class="btn btn-sm btn-secondary" data-load-more-questions>Load More (${remaining} remaining)</button></td></tr>`);
      const sentinel = tbody.querySelector("tr[data-lazy-sentinel='questions']");
      const btn = sentinel?.querySelector("[data-load-more-questions]");
      if (btn) btn.addEventListener("click", appendBatch, { once: true });
      if (sentinel && "IntersectionObserver" in window) {
        _questionsLazyObserver = new IntersectionObserver((entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            _questionsLazyObserver?.disconnect();
            appendBatch();
          }
        }, { rootMargin: "280px" });
        _questionsLazyObserver.observe(sentinel);
      }
    }
  };
  appendBatch();
}

async function loadQuestions(navSeq = null) {
  const subject = $("question-filter-subject").value || "ALL";
  const q = $("question-search").value.trim();
  const showCards = subject === "ALL" && !q && state.questionViewMode === "cards";

  $("btn-toggle-q-view").textContent = state.questionViewMode === "cards" ? "All List View" : "Cards View";
  $("subject-cards-wrap").classList.toggle("hidden", !showCards);
  if ($("question-stream-pills")) $("question-stream-pills").classList.toggle("hidden", !showCards);
  $("questions-list-wrap").classList.toggle("hidden", showCards);

  if (showCards) {
    renderSubjectCards();
    return;
  }

  const params = new URLSearchParams();
  if (subject && subject !== "ALL") params.set("subject", subject);
  if (q) params.set("q", q);
  const url = `/api/questions?${params.toString()}`;

  await fetchSWR(url, (list) => renderQuestionsTable(list, subject, q), {
    freshMs: q ? 15_000 : 45_000,
    staleMs: 600_000,
    isStale: () => navSeq !== null && navSeq !== _viewNavSeq,
    onLoading: () => renderTableSkeleton($("questions-tbody"), 7, 5),
  });
}

function setQuickAnswerValue(val) {
  $("q-correct").value = val || "";
  document.querySelectorAll("#q-answer-pills .quick-answer-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.pickAns === val);
  });
}

function updateQuestionLivePreview() {
  const box = $("q-live-preview-box");
  const qEl = $("q-live-preview-question");
  const optsEl = $("q-live-preview-options");
  if (!box || !qEl || !optsEl) return;
  const qText = ($("q-text")?.value || "").trim();
  const opts = [
    { k: "A", v: ($("q-a")?.value || "").trim() },
    { k: "B", v: ($("q-b")?.value || "").trim() },
    { k: "C", v: ($("q-c")?.value || "").trim() },
    { k: "D", v: ($("q-d")?.value || "").trim() },
  ];
  const hasAny = Boolean(qText || opts.some((o) => o.v));
  box.classList.toggle("hidden", !hasAny);
  if (!hasAny) return;
  qEl.innerHTML = qText ? formatRichText(qText) : `<span class="muted">Question preview...</span>`;
  optsEl.innerHTML = opts
    .filter((o) => o.v)
    .map((o) => `<div class="q-live-preview-opt"><span class="q-live-preview-key">${o.k}</span><span class="rich-q-text">${formatRichText(o.v)}</span></div>`)
    .join("");
}

function openQuestionModal(item = null, forcedSubject = "") {
  $("question-form").reset();
  const filterSubj = $("question-filter-subject").value;
  const defaultSubj = item ? item.subject : (forcedSubject || (filterSubj && filterSubj !== "ALL" ? filterSubj : ""));

  $("q-id").value = item ? item.id : "";
  $("q-subject").value = defaultSubj;
  $("q-marks").value = item ? item.marks : 1;
  $("q-text").value = item ? item.question : "";
  $("q-a").value = item ? item.option_a : "";
  $("q-b").value = item ? item.option_b : "";
  $("q-c").value = item ? item.option_c : "";
  $("q-d").value = item ? item.option_d : "";
  setQuickAnswerValue(item ? item.correct_answer : "");
  $("question-modal-title").textContent = item ? "Edit Question" : "Add Question";
  $("btn-save-next-q").classList.toggle("hidden", Boolean(item));
  if (!item) {
    state.qSessionAdded = 0;
    $("q-session-count").textContent = "Added: 0";
    $("q-session-count").classList.remove("hidden");
  } else {
    $("q-session-count").classList.add("hidden");
  }
  updateQuestionLivePreview();
  openModal("question-modal");
  setTimeout(() => $("q-text").focus(), 50);
}

async function saveQuestionFromModal(keepOpenForNext = false) {
  const id = $("q-id").value;
  const subject = $("q-subject").value;
  if (!$("q-correct").value) {
    showToast("Please select the Correct Answer (A, B, C, or D).", "error");
    return;
  }
  const payload = {
    subject,
    marks: Number($("q-marks").value),
    question: $("q-text").value,
    option_a: $("q-a").value,
    option_b: $("q-b").value,
    option_c: $("q-c").value,
    option_d: $("q-d").value,
    correct_answer: $("q-correct").value,
  };
  const submitBtn = $("question-form").querySelector('button[type="submit"]');
  const runSave = async () => {
    const saved = await api(id ? `/api/questions/${id}` : "/api/questions", {
      method: id ? "PUT" : "POST",
      body: JSON.stringify(payload),
      skipCacheInvalidate: true,
    });
    const qObj = saved?.question || { ...payload, id: saved?.id || Number(id) };
    const prevQ = id ? state.questions.find((x) => x.id === Number(id)) : null;

    if (id) {
      const idx = state.questions.findIndex((x) => x.id === Number(id));
      if (idx >= 0) state.questions[idx] = qObj;
      if (prevQ && prevQ.subject !== qObj.subject) {
        state.subjectCounts[prevQ.subject] = Math.max(0, (state.subjectCounts[prevQ.subject] || 1) - 1);
        state.subjectCounts[qObj.subject] = (state.subjectCounts[qObj.subject] || 0) + 1;
      }
    } else {
      state.questions.unshift(qObj);
      if (!state.subjects.includes(qObj.subject)) state.subjects.push(qObj.subject);
      state.subjectCounts[qObj.subject] = (state.subjectCounts[qObj.subject] || 0) + 1;
      state.subjectMarks[qObj.subject] = (state.subjectMarks[qObj.subject] || 0) + (qObj.marks || 1);
    }

    invalidateApiCache("/api/dashboard");
    invalidateApiCache("/api/questions");
    invalidateApiCache("/api/subjects");
    invalidateApiCache("/api/exam/questions");

    showToast(id ? "Question updated!" : "Question saved!", "success");

    if (keepOpenForNext && !id) {
      state.qSessionAdded += 1;
      $("q-session-count").textContent = `Added: ${state.qSessionAdded}`;
      const keepMarks = $("q-marks").value || 1;
      $("question-form").reset();
      $("q-subject").value = subject;
      $("q-marks").value = keepMarks;
      setQuickAnswerValue("");
      updateQuestionLivePreview();
      $("q-text").focus();
    } else {
      closeModal("question-modal");
    }

    // Re-render current questions view in background (non-blocking)
    loadQuestions().catch(() => {});
  };

  if (submitBtn && !keepOpenForNext) {
    await withButtonLock(submitBtn, "Saving...", runSave);
  } else {
    await runSave();
  }
}

/* ---------------- EXAM FLOW ---------------- */
function showExamPanel(panelId) {
  ["exam-setup-panel", "exam-instructions-panel", "exam-runner-panel", "exam-result-panel"].forEach((id) => {
    $(id).classList.toggle("hidden", id !== panelId);
  });
  document.body.classList.toggle("exam-live-active", panelId === "exam-runner-panel");
  if ($("student-welcome-banner")) {
    const showBanner = panelId === "exam-setup-panel" && state.role === "student" && Boolean(state.studentUser);
    $("student-welcome-banner").classList.toggle("hidden", !showBanner);
  }
  if (window.innerWidth <= 900) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

function renderExamSubjectCards() {
  const picker = $("exam-subject-cards-picker");
  if (!picker) return;
  const activeSubjects = (state.subjects || []).filter((s) => (state.subjectCounts[s] || 0) > 0);
  const selected = $("exam-subject-select").value || "ALL";
  const totalQ = activeSubjects.reduce((sum, s) => sum + (state.subjectCounts[s] || 0), 0);

  if (!activeSubjects.length) {
    if ($("exam-stream-pills")) $("exam-stream-pills").classList.add("hidden");
    picker.innerHTML = "";
    return;
  }

  renderStreamPills("exam-stream-pills", state.examStreamFilter || "all", activeSubjects, true);
  const stream = state.examStreamFilter || "all";
  const filteredActive = stream === "all"
    ? activeSubjects
    : activeSubjects.filter((s) => inferSubjectCategory(s, state.subjectCategories[s]) === stream);

  const allCard = stream === "all" ? `
    <button type="button" class="exam-subj-tile ${selected === "ALL" ? "active" : ""}" data-pick-exam-subj="ALL">
      <div class="exam-subj-tile-icon subj-theme-cobalt">
        <svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
      </div>
      <div class="exam-subj-tile-info">
        <strong>All Subjects Combined</strong>
        <span class="muted small">${totalQ} Questions Ready</span>
      </div>
    </button>
  ` : "";

  const cards = filteredActive.map((s, idx) => {
    const vis = getSubjectVisual(s, idx, state.subjectCategories[s]);
    const cnt = state.subjectCounts[s] || 0;
    const marks = state.subjectMarks[s] || cnt;
    return `
      <button type="button" class="exam-subj-tile ${selected === s ? "active" : ""}" data-pick-exam-subj="${escapeHtml(s)}">
        <div class="exam-subj-tile-icon ${vis.cls}">${vis.svg}</div>
        <div class="exam-subj-tile-info">
          <strong>${escapeHtml(s)}</strong>
          <span class="muted small">${cnt} Qs &bull; ${marks} Marks</span>
        </div>
      </button>
    `;
  }).join("");

  picker.innerHTML = allCard + cards;
}

let _examSetupSeq = 0;
let _examAvailSeq = 0;

function populateExamStudentDropdown(list) {
  const stuSel = $("exam-student-select");
  if (!stuSel) return;
  const prevVal = stuSel.value;
  stuSel.innerHTML = list.length
    ? list.map((s) => `<option value="${s.id}">${escapeHtml(s.student_name)} (${escapeHtml(s.reg_no || s.roll_no || "-")} &bull; ${escapeHtml(s.course)})</option>`).join("")
    : `<option value="">No registered students found</option>`;
  if (prevVal && list.some((s) => String(s.id) === String(prevVal))) {
    stuSel.value = prevVal;
  }
}

function isExamBeyondSetup() {
  const inst = $("exam-instructions-panel");
  const run = $("exam-runner-panel");
  return Boolean(
    state.exam.timerId ||
    state.exam.isStarting ||
    (inst && !inst.classList.contains("hidden")) ||
    (run && !run.classList.contains("hidden"))
  );
}

async function initExamSetup(navSeq = null, forceResetToSetup = false) {
  if (state.exam.timerId || state.exam.isStarting) return;
  const mySeq = ++_examSetupSeq;
  if (state.role === "admin") {
    $("exam-module-root")?.classList.remove("hidden");
  }

  if (forceResetToSetup || !isExamBeyondSetup()) {
    showExamPanel("exam-setup-panel");
  }

  if (state.role === "admin") {
    const cachedCompact = getCachedApi("/api/students?compact=1", 60_000) || (state.examStudents?.length ? state.examStudents : (state.students.length ? state.students : null));
    if (cachedCompact && cachedCompact.length) {
      state.examStudents = cachedCompact;
      populateExamStudentDropdown(cachedCompact);
    } else if ($("exam-student-select")) {
      $("exam-student-select").innerHTML = `<option value="">Select Student</option>`;
    }
  }
  if (state.subjects.length) {
    renderExamSubjectCards();
  }

  // Start question availability check in parallel (no waterfall after refreshSubjects)
  const availTask = updateExamAvailability().catch(() => {});

  const tasks = [refreshSubjects(), availTask];
  if (state.role === "admin") {
    tasks.push(
      api("/api/students?compact=1", { freshMs: 30_000, silent: Boolean(state.examStudents?.length) }).then((list) => {
        if (mySeq !== _examSetupSeq) return;
        if (Array.isArray(list)) {
          state.examStudents = list;
          if (!state.students.length) state.students = list;
          populateExamStudentDropdown(list);
        }
      })
    );
  } else if (state.role === "student" && state.studentUser) {
    if ($("stu-welcome-title")) {
      $("stu-welcome-title").textContent = `Welcome, ${state.studentUser.student_name}!`;
    }
    const cachedProf = getCachedApi("/api/student/profile", 1_800_000);
    const paintStudentHero = (prof) => {
      const resList = prof?.results || [];
      const passed = resList.filter((r) => r.result_status === "PASS").length;
      const best = resList.length ? Math.max(...resList.map((r) => r.percentage)) : 0;
      if ($("stu-welcome-stats")) {
        $("stu-welcome-stats").innerHTML = `
          <div class="stu-hero-kpi"><span>Course</span><strong>${escapeHtml(state.studentUser.course)}</strong></div>
          <div class="stu-hero-kpi"><span>Exams Taken</span><strong>${resList.length}</strong></div>
          <div class="stu-hero-kpi"><span>Passed</span><strong>${passed}</strong></div>
          <div class="stu-hero-kpi"><span>Best Score</span><strong>${best}%</strong></div>
        `;
      }
    };
    if (cachedProf) {
      paintStudentHero(cachedProf);
    } else if ($("stu-welcome-stats") && !$("stu-welcome-stats").children.length) {
      $("stu-welcome-stats").innerHTML = Array.from({ length: 4 }).map(() => `
        <div class="stu-hero-kpi"><span class="skeleton-line" style="width:48px;height:10px;"></span><span class="skeleton-line" style="width:38px;height:18px;margin-top:4px;"></span></div>
      `).join("");
    }
    tasks.push(
      api("/api/student/profile", { freshMs: 25_000, silent: true }).then((prof) => {
        if (mySeq !== _examSetupSeq) return;
        paintStudentHero(prof);
      }).catch(() => {
        if (mySeq === _examSetupSeq && !cachedProf) paintStudentHero({ results: [] });
      })
    );
  }

  await Promise.all(tasks);
  if (mySeq !== _examSetupSeq) return;
  if (navSeq !== null && navSeq !== _viewNavSeq) return;
  if (isExamBeyondSetup()) return;

  renderExamSubjectCards();
}

async function updateExamAvailability() {
  if (isExamBeyondSetup()) return;
  const mySeq = ++_examAvailSeq;
  const subject = $("exam-subject-select").value || "ALL";
  document.querySelectorAll("[data-pick-exam-subj]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.pickExamSubj === subject);
  });
  const note = $("exam-availability-note");
  const btn = $("btn-to-instructions");

  // Instant zero-latency availability from already-loaded subject counts + cached settings.
  // Actual shuffled question paper is issued cleanly when clicking Start Exam (issue=1).
  const cachedSettings = getCachedApi("/api/settings", 3_600_000) || {};
  const qLimit = Math.max(1, Number(cachedSettings.questions_per_exam || 50));
  const durationMins = Number(cachedSettings.exam_duration_minutes || 60);
  const passPct = Number(cachedSettings.pass_percentage || 40);
  const negMark = Number(cachedSettings.negative_marking || 0);

  const paintInstant = () => {
    if (mySeq !== _examAvailSeq || isExamBeyondSetup()) return false;
    if (!state.subjects.length) return false;
    let avail = 0;
    if (subject === "ALL") {
      avail = state.subjects.reduce((sum, s) => {
        const key = typeof s === "string" ? s : s?.name;
        const cnt = typeof s === "object" && s !== null && s.question_count != null
          ? Number(s.question_count)
          : Number(state.subjectCounts?.[key] || 0);
        return sum + cnt;
      }, 0);
    } else {
      const matched = state.subjects.find((s) => (typeof s === "string" ? s : s?.name) === subject);
      if (typeof matched === "object" && matched !== null && matched.question_count != null) {
        avail = Number(matched.question_count || 0);
      } else {
        avail = Number(state.subjectCounts?.[subject] || 0);
      }
    }
    const readyCount = Math.min(avail, qLimit);
    state.exam.previewCount = readyCount;
    state.exam.runtimeSettings = {
      exam_duration_minutes: durationMins,
      pass_percentage: passPct,
      negative_marking: negMark,
      shuffle_options: cachedSettings.shuffle_options !== "0",
      lock_previous_questions: cachedSettings.lock_previous_questions === "1",
      require_answer_before_next: cachedSettings.require_answer_before_next === "1",
    };
    const stuList = state.examStudents?.length ? state.examStudents : state.students;
    if (!readyCount) {
      note.className = "alert alert-warning";
      note.textContent = "No questions available for this subject yet.";
      btn.disabled = true;
    } else {
      note.className = "alert alert-info";
      note.textContent = `${readyCount} question(s) ready • Duration: ${durationMins} mins • Pass: ${passPct}%`;
      btn.disabled = state.role === "admin" && !stuList.length;
    }
    return true;
  };

  if (paintInstant()) return;
  note.className = "alert alert-info";
  note.textContent = "Loading subjects...";
  btn.disabled = true;
  try {
    await refreshSubjects();
    paintInstant();
  } catch {
    if (mySeq === _examAvailSeq) {
      note.className = "alert alert-warning";
      note.textContent = "Could not load subject info. Please retry.";
    }
  }
}

function goToInstructions() {
  let student = state.studentUser;
  if (state.role === "admin") {
    const stuId = Number($("exam-student-select").value);
    const pool = state.examStudents?.length ? state.examStudents : state.students;
    student = pool.find((s) => Number(s.id) === stuId);
  }
  if (!student) {
    showToast("Please select a registered student first.", "error");
    return;
  }

  state.exam.student = student;
  state.exam.subject = $("exam-subject-select").value;
  const rs = state.exam.runtimeSettings || {};
  const qCount = state.exam.previewCount || state.exam.questions.length || 0;
  const totalMarks = state.exam.questions.length
    ? state.exam.questions.reduce((sum, q) => sum + (q.marks || 1), 0)
    : qCount;

  $("inst-student-badge").textContent = `${student.student_name} (${student.reg_no || student.roll_no || "-"})`;
  $("inst-meta-grid").innerHTML = `
    <div class="inst-meta-box"><span>Subject</span><strong>${escapeHtml(state.exam.subject === "ALL" ? "All Subjects" : state.exam.subject)}</strong></div>
    <div class="inst-meta-box"><span>Questions</span><strong>${qCount}</strong></div>
    <div class="inst-meta-box"><span>Total Marks</span><strong>${totalMarks}</strong></div>
    <div class="inst-meta-box"><span>Duration</span><strong>${rs.exam_duration_minutes || 60} Mins</strong></div>
    <div class="inst-meta-box"><span>Passing Score</span><strong>${rs.pass_percentage || 40}%</strong></div>
  `;

  const rules = [
    rs.lock_previous_questions
      ? "<strong>Strict Sequential Mode:</strong> You cannot go back to previous questions or jump ahead once you move forward."
      : "Use <strong>Previous</strong>, <strong>Next</strong>, or the Question Palette to navigate.",
    rs.require_answer_before_next
      ? "<strong>Answer Required:</strong> You must select an option for the current question before moving to the next."
      : "You may skip questions and return to them later.",
    "Keyboard shortcuts: press <code>A</code>/<code>B</code>/<code>C</code>/<code>D</code> to select an option.",
    "Switching browser tabs or windows during the test is monitored and recorded.",
    "The exam auto-submits when the timer reaches <code>00:00</code>.",
  ];
  $("inst-rules-list").innerHTML = rules.map((r) => `<li>${r}</li>`).join("");

  $("chk-agree-instructions").checked = false;
  $("btn-start-exam").disabled = true;
  showExamPanel("exam-instructions-panel");
}

function buildOptionMaps() {
  const shuffleOpts = Boolean(state.exam.runtimeSettings?.shuffle_options);
  state.exam.optionMaps = {};
  const keys = ["A", "B", "C", "D"];

  for (const q of state.exam.questions) {
    const base = [
      { origKey: "A", text: q.option_a },
      { origKey: "B", text: q.option_b },
      { origKey: "C", text: q.option_c },
      { origKey: "D", text: q.option_d },
    ];
    if (shuffleOpts) {
      for (let i = base.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [base[i], base[j]] = [base[j], base[i]];
      }
    }
    state.exam.optionMaps[String(q.id)] = base.map((item, idx) => ({
      displayKey: keys[idx],
      origKey: item.origKey,
      text: item.text,
    }));
  }
}

/* ---------------- SAFE EXAM DRAFT RECOVERY ---------------- */
const EXAM_DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

function getExamDraftKey(rollNo) {
  const clean = String(rollNo || state.studentUser?.roll_no || state.exam?.student?.roll_no || "").trim().toUpperCase();
  return clean ? `dt_exam_draft_${clean}` : "";
}

function saveExamDraft() {
  try {
    if (!state.exam || !state.exam.attemptId || !state.exam.student?.roll_no || !state.exam.questions?.length) return;
    const key = getExamDraftKey(state.exam.student.roll_no);
    if (!key) return;
    const payload = {
      attemptId: state.exam.attemptId,
      student: state.exam.student,
      subject: state.exam.subject || "ALL",
      questions: state.exam.questions,
      optionMaps: state.exam.optionMaps || {},
      currentIndex: Number(state.exam.currentIndex || 0),
      answers: state.exam.answers || {},
      secondsLeft: Math.max(0, Number(state.exam.secondsLeft || 0)),
      tabSwitches: Number(state.exam.tabSwitches || 0),
      runtimeSettings: state.exam.runtimeSettings || {},
      savedAt: Date.now(),
    };
    localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function loadExamDraft(rollNo) {
  try {
    const key = getExamDraftKey(rollNo);
    if (!key) return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (!draft || !draft.attemptId || !Array.isArray(draft.questions) || !draft.questions.length) {
      localStorage.removeItem(key);
      return null;
    }
    if (!draft.savedAt || (Date.now() - Number(draft.savedAt)) > EXAM_DRAFT_TTL_MS) {
      localStorage.removeItem(key);
      return null;
    }
    return draft;
  } catch {
    return null;
  }
}

function clearExamDraft(rollNo) {
  try {
    const key = getExamDraftKey(rollNo);
    if (key) localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

async function promptResumeSavedExamDraft() {
  if (state.role !== "student" || !state.studentUser?.roll_no) return;
  if (state.exam.timerId || state.exam.attemptId) return;
  const draft = loadExamDraft(state.studentUser.roll_no);
  if (!draft) return;
  const ansCount = Object.keys(draft.answers || {}).length;
  const totalQ = draft.questions.length;
  const minsLeft = Math.max(0, Math.ceil(Number(draft.secondsLeft || 0) / 60));
  const ok = await confirmDialog(
    "Resume Saved Exam Draft?",
    `We saved your unfinished exam (${ansCount}/${totalQ} answered, ~${minsLeft} min left) at Question ${Number(draft.currentIndex || 0) + 1}. Resume now?`
  );
  if (!ok) {
    clearExamDraft(state.studentUser.roll_no);
    return;
  }
  state.exam.attemptId = draft.attemptId;
  state.exam.student = draft.student || state.studentUser;
  state.exam.subject = draft.subject || "ALL";
  state.exam.questions = draft.questions;
  state.exam.optionMaps = draft.optionMaps || {};
  if (!Object.keys(state.exam.optionMaps).length) buildOptionMaps();
  state.exam.currentIndex = Math.min(Math.max(0, Number(draft.currentIndex || 0)), draft.questions.length - 1);
  state.exam.answers = draft.answers || {};
  state.exam.tabSwitches = Number(draft.tabSwitches || 0);
  state.exam.runtimeSettings = draft.runtimeSettings || {};
  state.exam.secondsLeft = Math.max(10, Number(draft.secondsLeft || 60));
  if ($("runner-student-info")) {
    $("runner-student-info").textContent = `${state.exam.student.student_name} • ${state.exam.student.reg_no || state.exam.student.roll_no || "-"} • ${state.exam.student.course}`;
  }
  if ($("tab-warning-badge")) {
    $("tab-warning-badge").classList.toggle("hidden", state.exam.tabSwitches <= 0);
    $("tab-warning-badge").textContent = `Tab Switches: ${state.exam.tabSwitches}`;
  }
  showExamPanel("exam-runner-panel");
  renderCurrentQuestion();
  startExamTimer();
  showToast("Exam draft restored. Continue where you left off.", "success");
}

async function startExamRunner() {
  if (state.exam.isStarting || state.exam.timerId) return;
  state.exam.isStarting = true;
  const startBtn = $("btn-start-exam");
  try {
    await withButtonLock(startBtn, "Starting Exam...", async () => {
      const res = await api(`/api/exam/questions?subject=${encodeURIComponent(state.exam.subject || "ALL")}&issue=1`, { noDedupe: true });
      const qs = res.questions || [];
      if (!qs.length) {
        showToast("No questions available for this subject.", "error");
        return;
      }
      if (!res.attempt_id) {
        showToast("Could not initialize exam session. Please try again.", "error");
        return;
      }
      state.exam.attemptId = res.attempt_id;
      state.exam.questions = qs;
      state.exam.runtimeSettings = res.settings || {};

      state.exam.currentIndex = 0;
      state.exam.answers = {};
      state.exam.tabSwitches = 0;
      $("tab-warning-badge").classList.add("hidden");
      buildOptionMaps();

      const durationMins = Number(state.exam.runtimeSettings?.exam_duration_minutes || 60);
      state.exam.secondsLeft = durationMins * 60;
      $("runner-student-info").textContent = `${state.exam.student.student_name} • ${state.exam.student.reg_no || state.exam.student.roll_no || "-"} • ${state.exam.student.course}`;

      showExamPanel("exam-runner-panel");
      renderCurrentQuestion();
      startExamTimer();
      saveExamDraft();
    });
  } catch (err) {
    showToast(err.message || "Could not start exam. Please try again.", "error");
  } finally {
    state.exam.isStarting = false;
  }
}

function startExamTimer() {
  if (state.exam.timerId) clearInterval(state.exam.timerId);
  const renderClock = () => {
    const mins = Math.floor(state.exam.secondsLeft / 60);
    const secs = state.exam.secondsLeft % 60;
    const badge = $("exam-timer");
    badge.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    badge.classList.remove("warning", "danger");
    if (state.exam.secondsLeft <= 60) badge.classList.add("danger");
    else if (state.exam.secondsLeft <= 300) badge.classList.add("warning");
  };

  renderClock();
  state.exam.timerId = setInterval(() => {
    state.exam.secondsLeft -= 1;
    renderClock();
    if (state.exam.secondsLeft > 0 && state.exam.secondsLeft % 5 === 0) saveExamDraft();
    if (state.exam.secondsLeft <= 0) {
      clearInterval(state.exam.timerId);
      state.exam.timerId = null;
      showToast("Time is up! Submitting exam automatically.", "info");
      submitExam(true);
    }
  }, 1000);
}

function renderCurrentQuestion() {
  const qs = state.exam.questions;
  const idx = state.exam.currentIndex;
  const q = qs[idx];
  const qid = String(q.id);
  const selectedOrig = state.exam.answers[qid] || "";
  const opts = state.exam.optionMaps[qid] || [];
  const lockPrev = Boolean(state.exam.runtimeSettings?.lock_previous_questions);

  $("runner-q-number").textContent = `Question ${idx + 1} of ${qs.length} (${q.marks} Mark${q.marks > 1 ? "s" : ""})`;
  $("runner-q-text").innerHTML = formatRichText(q.question);

  const answeredCount = Object.keys(state.exam.answers).length;
  $("exam-progress-bar").style.width = `${Math.round((answeredCount / qs.length) * 100)}%`;

  $("runner-options").innerHTML = opts.map((o) => `
    <div class="option-card ${selectedOrig === o.origKey ? "selected" : ""}" data-orig="${o.origKey}">
      <span class="option-key">${o.displayKey}</span>
      <span class="rich-q-text">${formatRichText(o.text)}</span>
    </div>
  `).join("");

  $("btn-prev-q").classList.toggle("hidden", lockPrev);
  $("btn-prev-q").disabled = idx === 0;
  $("btn-next-q").disabled = idx === qs.length - 1;
  $("palette-hint").textContent = lockPrev ? "Sequential mode: navigation locked" : "Click any number to jump";

  $("question-palette").innerHTML = qs.map((item, i) => {
    const isCurr = i === idx;
    const isAns = Boolean(state.exam.answers[String(item.id)]);
    return `<button type="button" class="palette-btn ${isCurr ? "current" : isAns ? "answered" : ""}" data-jump="${i}" ${lockPrev && !isCurr ? "disabled" : ""}>${i + 1}</button>`;
  }).join("");
  if (state.exam.attemptId) saveExamDraft();
}

async function tryAdvanceQuestion() {
  const qs = state.exam.questions;
  if (state.exam.currentIndex >= qs.length - 1) return;
  const currQ = qs[state.exam.currentIndex];
  const hasAns = Boolean(state.exam.answers[String(currQ.id)]);
  if (!hasAns) {
    if (state.exam.runtimeSettings?.require_answer_before_next) {
      showToast("Please select an answer before moving to the next question.", "error");
      return;
    }
    const ok = await confirmDialog(t("skip_q_title"), t("skip_q_msg"));
    if (!ok) return;
  }
  state.exam.currentIndex += 1;
  renderCurrentQuestion();
}

function renderReviewHtml(reviewList) {
  if (!reviewList || !reviewList.length) {
    return `<div class="empty-state">Detailed question review is not available for this legacy record.</div>`;
  }
  return reviewList.map((item, idx) => {
    const statusClass = !item.selected ? "skipped" : item.is_correct ? "correct" : "wrong";
    const statusLabel = !item.selected ? "Skipped" : item.is_correct ? "Correct" : "Wrong";
    const badgeClass = !item.selected ? "badge-info" : item.is_correct ? "badge-pass" : "badge-fail";
    const yourText = item.selected ? `${item.selected}: ${item.options[item.selected] || ""}` : "Not Answered";
    const corrText = `${item.correct_answer}: ${item.options[item.correct_answer] || ""}`;
    return `
      <div class="review-item ${statusClass}">
        <div class="review-item-head">
          <span class="rich-q-text">Q${idx + 1}. ${formatRichText(item.question)}</span>
          <span class="badge ${badgeClass}">${statusLabel}</span>
        </div>
        <div class="review-answers">
          <span class="rich-q-text"><strong>Your Answer:</strong> ${formatRichText(yourText)}</span>
          <span class="rich-q-text"><strong>Correct Answer:</strong> ${formatRichText(corrText)}</span>
        </div>
      </div>
    `;
  }).join("");
}

async function submitExam(skipConfirm = false) {
  if (state.exam.isSubmitting) return;
  if (!skipConfirm) {
    const answeredCount = Object.keys(state.exam.answers).length;
    const ok = await confirmDialog(
      "Submit Exam?",
      `You have answered ${answeredCount} out of ${state.exam.questions.length} questions.`
    );
    if (!ok) return;
  }
  state.exam.isSubmitting = true;
  const submitBtn = $("btn-submit-exam");
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.classList.add("is-loading");
  }

  if (state.exam.timerId) {
    clearInterval(state.exam.timerId);
    state.exam.timerId = null;
  }
  try {

  const submitPayload = {
    attempt_id: state.exam.attemptId,
    student_name: state.exam.student.student_name,
    reg_no: state.exam.student.reg_no || "",
    roll_no: state.exam.student.reg_no || state.exam.student.roll_no || "",
    course: state.exam.student.course,
    subject: state.exam.subject === "ALL" ? "All Subjects" : state.exam.subject,
    question_ids: state.exam.questions.map((q) => q.id),
    answers: state.exam.answers,
    tab_switches: state.exam.tabSwitches,
  };

  if (!navigator.onLine) {
    saveExamDraft();
    showToast("Internet is unavailable. Your exam draft is safely saved - reconnect and click Submit Exam again.", "error");
    return;
  }
  let res;
  try {
    res = await api("/api/exam/submit", {
      method: "POST",
      body: JSON.stringify(submitPayload),
    });
  } catch (err) {
    saveExamDraft();
    showToast(err.message || "Could not submit exam. Your draft is safely saved - please reconnect and click Submit again.", "error");
    return;
  }
  clearExamDraft(submitPayload.roll_no);
  state.exam.attemptId = null;

  state.exam.lastResult = res;
  const isPass = res.result_status === "PASS";
  $("res-status-badge").className = `badge ${isPass ? "badge-pass" : "badge-fail"}`;
  $("res-status-badge").textContent = res.result_status;
  $("res-percentage").textContent = `${res.percentage}%`;
  $("res-student-summary").textContent = `${res.student_name} (${res.roll_no}) • ${res.course} • ${res.subject}`;

  $("res-stats-grid").innerHTML = `
    <div class="result-stat-box"><span>Questions</span><strong>${res.total_questions}</strong></div>
    <div class="result-stat-box"><span>Correct</span><strong style="color:var(--success)">${res.correct_answers}</strong></div>
    <div class="result-stat-box"><span>Wrong</span><strong style="color:var(--danger)">${res.wrong_answers}</strong></div>
    <div class="result-stat-box"><span>Skipped</span><strong>${res.not_attempted}</strong></div>
    <div class="result-stat-box"><span>Score</span><strong>${res.total_marks} / ${res.max_marks}</strong></div>
    <div class="result-stat-box"><span>Tab Switches</span><strong>${res.tab_switches || 0}</strong></div>
  `;

  $("instant-review-list").innerHTML = renderReviewHtml(res.review);
  $("btn-print-this-cert").classList.toggle("hidden", !isPass || state.role === "student");
  showExamPanel("exam-result-panel");
  showToast("Exam submitted and saved!", "success");
  } catch (err) {
    showToast(err.message || "Failed to submit exam.", "error");
  } finally {
    state.exam.isSubmitting = false;
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.classList.remove("is-loading");
    }
  }
}

/* ---------------- RESULTS & REVIEW MODAL ---------------- */
function renderReviewInto(container, reviewList, isStillActive) {
  if (!container) return;
  if (!reviewList || !reviewList.length) {
    container.innerHTML = `<div class="empty-state">Detailed question review is not available for this legacy record.</div>`;
    return;
  }
  const CHUNK = 15;
  if (reviewList.length <= CHUNK) {
    container.innerHTML = renderReviewHtml(reviewList);
    return;
  }
  container.innerHTML = renderReviewHtml(reviewList.slice(0, CHUNK));
  let offset = CHUNK;
  const pump = () => {
    if (isStillActive && !isStillActive()) return;
    const slice = reviewList.slice(offset, offset + CHUNK);
    if (!slice.length) return;
    const html = slice.map((item, i) => {
      const idx = offset + i;
      const statusClass = !item.selected ? "skipped" : item.is_correct ? "correct" : "wrong";
      const statusLabel = !item.selected ? "Skipped" : item.is_correct ? "Correct" : "Wrong";
      const badgeClass = !item.selected ? "badge-info" : item.is_correct ? "badge-pass" : "badge-fail";
      const yourText = item.selected ? `${item.selected}: ${item.options[item.selected] || ""}` : "Not Answered";
      const corrText = `${item.correct_answer}: ${item.options[item.correct_answer] || ""}`;
      return `
        <div class="review-item ${statusClass}">
          <div class="review-item-head">
            <span class="rich-q-text">Q${idx + 1}. ${formatRichText(item.question)}</span>
            <span class="badge ${badgeClass}">${statusLabel}</span>
          </div>
          <div class="review-answers">
            <span class="rich-q-text"><strong>Your Answer:</strong> ${formatRichText(yourText)}</span>
            <span class="rich-q-text"><strong>Correct Answer:</strong> ${formatRichText(corrText)}</span>
          </div>
        </div>
      `;
    }).join("");
    container.insertAdjacentHTML("beforeend", html);
    offset += slice.length;
    if (offset < reviewList.length) requestAnimationFrame(pump);
  };
  requestAnimationFrame(pump);
}

async function openReviewModal(resultId) {
  const mySeq = ++_reviewModalSeq;
  const isStillActive = () => mySeq === _reviewModalSeq && !$("review-modal")?.classList.contains("hidden");
  const url = `/api/results/${resultId}`;
  const cachedFull = getCachedApi(url, 300_000);
  if (cachedFull) {
    $("review-modal-title").textContent = `${cachedFull.student_name} — ${cachedFull.percentage}% (${cachedFull.result_status})`;
    $("review-modal-sub").textContent = `Roll: ${cachedFull.roll_no} • ${cachedFull.course} • ${cachedFull.subject} • Tab Switches: ${cachedFull.tab_switches || 0}`;
    openModal("review-modal");
    renderReviewInto($("review-modal-body"), cachedFull.review, isStillActive);
    return;
  }
  const cachedSummary = (state.results || []).find((r) => Number(r.id) === Number(resultId));
  if (cachedSummary) {
    $("review-modal-title").textContent = `${cachedSummary.student_name} — ${cachedSummary.percentage}% (${cachedSummary.result_status})`;
    $("review-modal-sub").textContent = `Roll: ${cachedSummary.roll_no} • ${cachedSummary.course} • ${cachedSummary.subject} • Tab Switches: ${cachedSummary.tab_switches || 0}`;
  } else {
    $("review-modal-title").textContent = "Answer Sheet Review";
    $("review-modal-sub").textContent = "Loading answer sheet...";
  }
  $("review-modal-body").innerHTML = `
    <div class="stack-sm" style="padding:0.5rem 0;">
      <span class="skeleton-line" style="width:100%;height:54px;border-radius:10px;"></span>
      <span class="skeleton-line" style="width:100%;height:54px;border-radius:10px;"></span>
      <span class="skeleton-line" style="width:100%;height:54px;border-radius:10px;"></span>
    </div>
  `;
  openModal("review-modal");
  try {
    const data = await api(url, { freshMs: 300_000, silent: true, timeoutMs: 12_000 });
    if (!isStillActive()) return;
    $("review-modal-title").textContent = `${data.student_name} — ${data.percentage}% (${data.result_status})`;
    $("review-modal-sub").textContent = `Roll: ${data.roll_no} • ${data.course} • ${data.subject} • Tab Switches: ${data.tab_switches || 0}`;
    renderReviewInto($("review-modal-body"), data.review, isStillActive);
  } catch (err) {
    if (!isStillActive()) return;
    $("review-modal-body").innerHTML = `<div class="empty-state">${escapeHtml(err?.message || "Could not load answer sheet. Please try again.")}</div>`;
  }
}

function renderResultsView(filter = "") {
  const subjSel = $("result-filter-subject");
  const allSubjs = [...new Set(state.results.map((r) => r.subject).filter(Boolean))].sort();
  if (subjSel) {
    const prevS = subjSel.value || "ALL";
    subjSel.innerHTML = `<option value="ALL">All Subjects</option>` + allSubjs.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    subjSel.value = allSubjs.includes(prevS) || prevS === "ALL" ? prevS : "ALL";
  }
  if ($("results-summary-strip")) {
    const total = state.results.length;
    const passed = state.results.filter((r) => r.result_status === "PASS").length;
    const avg = total ? Math.round((state.results.reduce((s, r) => s + Number(r.percentage || 0), 0) / total) * 10) / 10 : 0;
    const best = total ? Math.max(...state.results.map((r) => Number(r.percentage || 0))) : 0;
    const passRate = total ? Math.round((passed / total) * 1000) / 10 : 0;
    $("results-summary-strip").innerHTML = `
      <div class="mini-kpi"><span class="mini-kpi-label">Total Submissions</span><strong>${total}</strong></div>
      <div class="mini-kpi"><span class="mini-kpi-label">Pass Rate</span><strong style="color:var(--success)">${passRate}% (${passed}/${total})</strong></div>
      <div class="mini-kpi"><span class="mini-kpi-label">Average Score</span><strong>${avg}%</strong></div>
      <div class="mini-kpi"><span class="mini-kpi-label">Top Score</span><strong style="color:var(--accent)">${best}%</strong></div>
    `;
  }
  const tbody = $("results-tbody");
  const q = filter.trim().toLowerCase();
  const subjFilter = subjSel ? subjSel.value : "ALL";
  const statusFilter = $("result-filter-status") ? $("result-filter-status").value : "ALL";
  const list = state.results.filter((r) => {
    if (subjFilter !== "ALL" && r.subject !== subjFilter) return false;
    if (statusFilter !== "ALL" && r.result_status !== statusFilter) return false;
    if (!q) return true;
    return (
      (r.student_name || "").toLowerCase().includes(q) ||
      (r.roll_no || "").toLowerCase().includes(q) ||
      (r.course || "").toLowerCase().includes(q) ||
      (r.subject || "").toLowerCase().includes(q)
    );
  });
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state">No exam results match the current filter.</td></tr>`;
    return;
  }
  tbody.innerHTML = list.map((r) => `
    <tr>
      <td><strong>${escapeHtml(r.student_name)}</strong></td>
      <td><code>${escapeHtml(r.roll_no)}</code></td>
      <td>${escapeHtml(r.course)}</td>
      <td>${escapeHtml(r.subject)}</td>
      <td>${r.total_marks} (${r.correct_answers}/${r.total_questions})</td>
      <td>
        <div class="score-cell-bar">
          <strong>${r.percentage}%</strong>
          <div class="mini-progress-track"><div class="mini-progress-fill ${r.result_status === "PASS" ? "pass" : "fail"}" style="width:${Math.min(100, Math.max(0, r.percentage))}%"></div></div>
        </div>
      </td>
      <td><span class="badge ${r.result_status === "PASS" ? "badge-pass" : "badge-fail"}">${escapeHtml(r.result_status)}</span></td>
      <td class="text-right">
        <button class="btn btn-sm btn-secondary" data-review-id="${r.id}">Review</button>
        ${r.result_status === "PASS" ? `<button class="btn btn-sm btn-primary" data-cert-id="${r.id}">Certificate</button>` : ""}
        <button class="btn btn-sm btn-danger" data-del-result="${r.id}">Delete</button>
      </td>
    </tr>
  `).join("");
}

async function loadResults(filter = "", navSeq = null) {
  await fetchSWR("/api/results", (list) => {
    state.results = Array.isArray(list) ? list : [];
    renderResultsView(filter);
  }, {
    freshMs: 25_000,
    staleMs: 1_800_000,
    isStale: () => navSeq !== null && navSeq !== _viewNavSeq,
    onLoading: () => {
      if (!state.results.length) renderTableSkeleton($("results-tbody"), 8, 5);
    },
  });
}

/* ---------------- CERTIFICATES ---------------- */
function getGradeInfo(pct) {
  const n = Number(pct) || 0;
  if (n >= 75) return { letter: "A", division: "Distinction" };
  if (n >= 60) return { letter: "B", division: "First Division" };
  if (n >= 45) return { letter: "C", division: "Second Division" };
  if (n >= 30) return { letter: "D", division: "Third Division" };
  return { letter: "E", division: "Needs Improvement" };
}

function renderCertEligibleList(preselectId = null) {
  const passed = (state.results || []).filter((r) => r.result_status === "PASS");
  const q = ($("cert-search")?.value || "").trim().toLowerCase();
  const filtered = q
    ? passed.filter((r) =>
        (r.student_name || "").toLowerCase().includes(q) ||
        (r.course || "").toLowerCase().includes(q) ||
        (r.subject || "").toLowerCase().includes(q) ||
        (r.roll_no || "").toLowerCase().includes(q))
    : passed;
  const listEl = $("cert-eligible-list");

  if (!passed.length) {
    listEl.innerHTML = `<div class="empty-state-rich compact">${emptyStateSvg("certificate")}<p>No passing exam results yet.</p></div>`;
    $("cert-empty").classList.remove("hidden");
    $("cert-content").classList.add("hidden");
    $("btn-print-cert").disabled = true;
    return;
  }

  if (!filtered.length) {
    listEl.innerHTML = `<div class="empty-state">No passed students match "${escapeHtml(q)}".</div>`;
    return;
  }

  listEl.innerHTML = filtered.map((r) => {
    const g = getGradeInfo(r.percentage);
    return `
      <button type="button" class="cert-item" data-pick-cert="${r.id}">
        <div>
          <strong>${escapeHtml(r.student_name)}</strong>
          <div class="muted small">${escapeHtml(r.course)} &bull; ${escapeHtml(r.subject)}</div>
        </div>
        <span class="badge badge-pass">${r.percentage}% (${g.letter})</span>
      </button>
    `;
  }).join("");

  const target = preselectId ? filtered.find((r) => r.id === preselectId) : filtered[0];
  if (target) renderCertificate(target);
}

async function loadCertificates(preselectId = null, navSeq = null) {
  await fetchSWR("/api/results", (results) => {
    state.results = Array.isArray(results) ? results : [];
    renderCertEligibleList(preselectId || state.activeCertResult?.id || null);
  }, {
    freshMs: 25_000,
    staleMs: 1_800_000,
    isStale: () => navSeq !== null && navSeq !== _viewNavSeq,
    onLoading: () => {
      if (!state.results.length && $("cert-eligible-list")) {
        $("cert-eligible-list").innerHTML = `<div class="stack-sm" style="padding:0.5rem;"><span class="skeleton-line" style="width:88%;height:42px;"></span><span class="skeleton-line" style="width:80%;height:42px;"></span><span class="skeleton-line" style="width:84%;height:42px;"></span></div>`;
      }
    },
  });
}

function renderCertificate(res) {
  state.activeCertResult = res;
  document.querySelectorAll(".cert-item").forEach((el) => {
    el.classList.toggle("active", Number(el.dataset.pickCert) === res.id);
  });

  const prefix = state.settings.certificate_prefix || state.branding?.certificate_prefix || "CERT";
  const dateStr = (res.created_at ? new Date(res.created_at) : new Date()).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const rawInst = state.settings.institute_name || state.branding?.institute_name || "";
  const instName = (!rawInst || rawInst === "My Educational Institute") ? "DIGITAL TECH" : rawInst;
  const split = formatInstituteSplit(instName, "COMPUTER TRAINING CENTRE");
  const subLabel = split.sub || "COMPUTER TRAINING CENTRE";
  const tagline = state.settings.institute_tagline ?? state.branding?.institute_tagline ?? "";
  const authSig = state.settings.auth_signature ?? state.branding?.auth_signature ?? "";
  const logoSrc = getEffectiveLogoUrl(state.settings.institute_logo || state.branding?.institute_logo || "");
  const g = getGradeInfo(res.percentage);
  const certSerial = `${prefix}-${String(res.id).padStart(4, "0")}`;

  $("cert-empty").classList.add("hidden");
  $("cert-content").classList.remove("hidden");
  $("btn-print-cert").disabled = false;
  if ($("btn-preview-cert")) $("btn-preview-cert").disabled = false;
  if ($("btn-download-cert")) $("btn-download-cert").disabled = false;

  $("cert-serial").textContent = `CERT NO: ${certSerial}`;
  $("cert-date-top").textContent = `DATE: ${dateStr.toUpperCase()}`;
  $("cert-institute").textContent = split.main;
  if ($("cert-institute-sub")) $("cert-institute-sub").textContent = subLabel;
  if ($("cert-tagline")) {
    $("cert-tagline").textContent = tagline;
    $("cert-tagline").classList.toggle("hidden", !tagline);
  }
  if ($("cert-iso-slot")) $("cert-iso-slot").innerHTML = `<img src="/assets/banner/iso-9001-certified-badge.png" alt="ISO 9001:2015 Certified" class="cert-iso-img" decoding="async" />`;
  if ($("cert-sign-left-label")) {
    $("cert-sign-left-label").textContent = state.settings.cert_sign_left || "Controller of Examinations";
  }
  if ($("cert-sign-right-label")) {
    $("cert-sign-right-label").textContent = state.settings.cert_sign_right || "Director / Principal";
  }
  if ($("cert-right-sign-slot")) {
    $("cert-right-sign-slot").innerHTML = authSig
      ? `<img src="${escapeHtml(authSig)}" alt="Authorized Signature" class="cert-sign-img" />`
      : "";
  }
  $("cert-student-name").textContent = res.student_name;
  $("cert-details").innerHTML = `has successfully completed the prescribed examination in <strong class="cert-inline-subject">${escapeHtml(res.subject)}</strong> under the <strong>${escapeHtml(res.course)}</strong> programme and is hereby awarded Grade <strong>${escapeHtml(g.letter)}</strong> (${escapeHtml(g.division)}) with <strong>${escapeHtml(String(res.percentage))}%</strong> marks on ${escapeHtml(dateStr)}.`;

  const matchedStu = (state.students || []).find((s) => String(s.roll_no) === String(res.roll_no));
  if ($("cert-reg-no")) $("cert-reg-no").textContent = res.reg_no || matchedStu?.reg_no || "—";
  $("cert-roll").textContent = res.roll_no;
  if ($("cert-course")) $("cert-course").textContent = res.course || "—";
  $("cert-grade").textContent = `Grade ${g.letter} • ${g.division}`;

  // Sync certificate back side
  if ($("cert-back-institute")) $("cert-back-institute").textContent = split.main;
  if ($("cert-back-institute-sub")) $("cert-back-institute-sub").textContent = subLabel;
  if ($("cert-back-serial")) $("cert-back-serial").textContent = certSerial;
  if ($("cert-back-issued")) $("cert-back-issued").textContent = `${res.student_name} • ${res.course} (${res.subject}) • ${dateStr}`;
  if ($("cert-back-logo-slot")) $("cert-back-logo-slot").innerHTML = `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(split.main)}" class="cert-inst-logo" decoding="async" />`;
  if ($("cert-back-iso-slot")) $("cert-back-iso-slot").innerHTML = `<img src="/assets/banner/iso-9001-certified-badge.png" alt="ISO 9001:2015 Certified" class="cert-iso-img" decoding="async" />`;

  // Isolated New Certificate Front Templates (all 6 original templates stay untouched)
  const activeTpl = normalizeCertTemplate($("cert-template-select")?.value || localStorage.getItem("dt_cert_template") || "scholarship-royal");
  const frontSheet = document.querySelector("#certificate-flip-wrap .cert-front");
  const flipWrap = $("certificate-flip-wrap");
  if (frontSheet) {
    let mount = frontSheet.querySelector(".dt-new-cert-mount");
    const outerFrame = frontSheet.querySelector(".cert-outer-frame");
    const bgArt = frontSheet.querySelector(".cert-bg-artwork");
    if (isNewCertTemplate(activeTpl)) {
      if (!mount) {
        mount = document.createElement("div");
        mount.className = "dt-new-cert-mount";
        frontSheet.appendChild(mount);
      }
      frontSheet.classList.add("is-new-cert-active");
      frontSheet.classList.toggle("is-portrait-cert", isPortraitCertTemplate(activeTpl));
      if (flipWrap) flipWrap.classList.toggle("is-portrait-cert", isPortraitCertTemplate(activeTpl));
      if (outerFrame) outerFrame.style.display = "none";
      if (bgArt) bgArt.style.display = "none";
      mount.style.display = "block";
      mount.innerHTML = renderNewCertFrontHtml(activeTpl, {
        studentName: res.student_name,
        rollNo: res.roll_no,
        regNo: res.reg_no || matchedStu?.reg_no || "",
        course: res.course || "",
        subject: res.subject || "",
        marksPct: res.percentage,
        grade: g.letter,
        division: g.division,
        certNo: certSerial,
        dateStr,
        instMain: split.main,
        instSub: subLabel,
        address: state.settings.institute_address || state.branding?.institute_address || INSTITUTE_ADDRESS,
        logoSrc,
        isoSrc: "/assets/banner/iso-9001-certified-badge.png",
        authSig,
        signLeft: state.settings.cert_sign_left || "Controller of Examinations",
        signRight: state.settings.cert_sign_right || "Director / Principal",
      });
      requestAnimationFrame(() => fitNewCertScale(frontSheet));
    } else {
      frontSheet.classList.remove("is-new-cert-active", "is-portrait-cert");
      if (flipWrap) flipWrap.classList.remove("is-portrait-cert");
      if (mount) mount.style.display = "none";
      if (outerFrame) outerFrame.style.display = "";
      if (bgArt) bgArt.style.display = "";
    }
  }

  applyLogoBranding(state.settings.institute_logo || state.branding?.institute_logo || "", instName);
}

/* ---------------- SETTINGS ---------------- */
function renderSettingsForm(s) {
  if (!s) return;
  state.settings = s;
  $("set-institute").value = (!s.institute_name || s.institute_name === "My Educational Institute") ? "DIGITAL TECH" : s.institute_name;
  if ($("set-title")) $("set-title").value = s.software_title || "DIGITAL TECH";
  if ($("set-tagline")) $("set-tagline").value = s.institute_tagline || "";
  $("set-logo-data").value = s.institute_logo || "";
  $("set-logo-preview").innerHTML = `<img src="${escapeHtml(getEffectiveLogoUrl(s.institute_logo))}" alt="Logo" />`;
  if ($("set-sign-preview")) {
    $("set-sign-preview").innerHTML = s.auth_signature
      ? `<img src="${escapeHtml(s.auth_signature)}" alt="Signature" />`
      : "Not Set";
  }
  $("set-duration").value = s.exam_duration_minutes || 60;
  $("set-pass").value = s.pass_percentage || 40;
  $("set-q-limit").value = s.questions_per_exam || 50;
  $("set-neg").value = s.negative_marking || 0;
  $("set-cert-prefix").value = s.certificate_prefix || "";
  $("set-exam-pin").value = s.exam_pin || "";
  if ($("set-sign-left")) $("set-sign-left").value = s.cert_sign_left || "Controller of Examinations";
  if ($("set-sign-right")) $("set-sign-right").value = s.cert_sign_right || "Director / Principal";
  $("set-shuffle-q").checked = s.shuffle_questions === "1";
  $("set-shuffle-opt").checked = s.shuffle_options === "1";
  $("set-lock-prev").checked = s.lock_previous_questions === "1";
  $("set-req-ans").checked = s.require_answer_before_next === "1";
  if ($("set-admin-host-only")) $("set-admin-host-only").checked = s.admin_host_only === "1";

  if ($("gemini-key-status")) {
    $("gemini-key-status").textContent = s.has_gemini_key ? "Configured" : "Not set";
    $("gemini-key-status").className = `badge ${s.has_gemini_key ? "badge-pass" : "badge-info"}`;
  }
  $("btn-copy-gemini")?.classList.toggle("hidden", !s.has_gemini_key);
  $("btn-remove-gemini")?.classList.toggle("hidden", !s.has_gemini_key);
  if ($("groq-key-status")) {
    $("groq-key-status").textContent = s.has_groq_key ? "Configured" : "Not set";
    $("groq-key-status").className = `badge ${s.has_groq_key ? "badge-pass" : "badge-info"}`;
  }
  $("btn-copy-groq")?.classList.toggle("hidden", !s.has_groq_key);
  $("btn-remove-groq")?.classList.toggle("hidden", !s.has_groq_key);
  if ($("set-gemini-key")) $("set-gemini-key").value = "";
  if ($("set-groq-key")) $("set-groq-key").value = "";
  if ($("set-new-password")) $("set-new-password").value = "";
}

async function loadSettings(navSeq = null) {
  await Promise.all([
    fetchSWR("/api/settings", renderSettingsForm, {
      freshMs: 120_000,
      staleMs: 1_800_000,
      isStale: () => navSeq !== null && navSeq !== _viewNavSeq,
    }),
    refreshCourses(),
  ]);
}

/* ---------------- AI HELPERS ---------------- */
async function loadAiModels(forceRefresh = false) {
  try {
    const res = await api(`/api/ai/models${forceRefresh ? "?refresh=1" : ""}`);
    $("ai-light-gemini").className = `status-dot ${res.has_gemini_key ? "green" : "red"}`;
    $("ai-light-groq").className = `status-dot ${res.has_groq_key ? "green" : "red"}`;
    const sel = $("ai-groq-model");
    const prev = sel.value;
    const models = res.groq_models || [];
    if (models.length) {
      sel.innerHTML = models.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.label)}</option>`).join("");
      if (models.some((m) => m.id === prev)) sel.value = prev;
    }
    if (forceRefresh) {
      showToast(res.source === "live" ? `Synced ${models.length} live Groq model(s)!` : "Using verified free-tier Groq models.", "info");
    }
  } catch {}
}

function renderAiStagedList(statusLabel = "") {
  const wrap = $("ai-preview-wrap");
  const list = $("ai-preview-list");
  if (!state.aiGenerated.length) {
    wrap.classList.add("hidden");
    list.innerHTML = "";
    return;
  }
  wrap.classList.remove("hidden");
  $("ai-preview-count").textContent = `${state.aiGenerated.length} Questions Staged${statusLabel ? ` (${statusLabel})` : ""}`;
  list.innerHTML = state.aiGenerated.map((q, i) => `
    <div class="review-item correct">
      <div class="review-item-head">
        <label class="checkbox-row" style="padding:0;border:none;background:none;margin:0;flex:1;">
          <input type="checkbox" class="ai-pick-chk" data-ai-idx="${i}" ${q._selected !== false ? "checked" : ""} />
          <span class="rich-q-text">Q${i + 1}. ${formatRichText(q.question)}</span>
        </label>
        <div class="ai-staged-actions">
          <span class="badge badge-pass">${escapeHtml(q.correct_answer)}</span>
          <button type="button" class="btn-icon small" data-ai-remove="${i}" title="Remove from staged list" aria-label="Remove question">&times;</button>
        </div>
      </div>
      <div class="muted small rich-q-text">A: ${formatRichText(q.option_a)} &bull; B: ${formatRichText(q.option_b)} &bull; C: ${formatRichText(q.option_c)} &bull; D: ${formatRichText(q.option_d)}</div>
    </div>
  `).join("");
  const allChecked = state.aiGenerated.every((q) => q._selected !== false);
  $("btn-ai-toggle-all").textContent = allChecked ? "Deselect All" : "Select All";
}

/* ---------------- EVENT WIRING ---------------- */
document.addEventListener("DOMContentLoaded", async () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  }
  initTheme();
  initCustomSelects();
  initAppUpdater();
  initModalSwipeGestures();
  initHiddenDevVault();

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
        refreshCourses();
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
      const regPayload = {
        student_name: $("reg-stu-name").value,
        father_name: $("reg-stu-father").value,
        mobile: $("reg-stu-mobile").value,
        roll_no: $("reg-stu-roll").value,
        course: $("reg-stu-course").value,
        batch: $("reg-stu-batch").value,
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
        if (!r.ok) throw new Error(res.error || "Registration failed");
      } catch (netErr) {
        if (netErr && netErr.name === "AbortError") {
          throw new Error("Server is waking up and took too long. Please click Register once more.");
        }
        throw netErr;
      }
      $("student-register-form").reset();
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
      const assignedReg = res.student?.reg_no ? ` (Regd. No: ${res.student.reg_no})` : "";
      showToast(`Registration successful!${assignedReg}`, "success");
      enterSession();
    } catch (err) {
      $("stu-reg-error").textContent = err.message;
      $("stu-reg-error").classList.remove("hidden");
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
        await updateExamAvailability();
      }
      return;
    }

    const openBankBtn = e.target.closest("[data-dash-open-bank]");
    if (openBankBtn) {
      const subj = openBankBtn.dataset.dashOpenBank;
      await switchView("questions");
      $("question-filter-subject").value = subj;
      await loadQuestions();
      return;
    }

    const pickExamTile = e.target.closest("[data-pick-exam-subj]");
    if (pickExamTile) {
      $("exam-subject-select").value = pickExamTile.dataset.pickExamSubj;
      await updateExamAvailability();
      return;
    }

    const admProfTab = e.target.closest("[data-admin-profile-tab]");
    if (admProfTab) {
      switchAdminProfileTab(admProfTab.dataset.adminProfileTab);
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
      renderAdminIdCard();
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
      openSignatureModal(fromIdCard);
      return;
    }

    if (e.target.closest("#btn-print-id-card")) {
      triggerIdCardPrint();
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
    if (revBtn) await openReviewModal(revBtn.dataset.reviewId);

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
      const hasPhoto = Boolean((cachedStu?.photo && cachedStu.photo.startsWith("data:image/")) || _studentPhotoCache.get(sid));
      prefetchApi(`/api/students/${sid}/profile${hasPhoto ? "?skip_photo=1" : ""}`, 60_000);
    }
  }, true);

  // Students (instant 0ms client-side search & course filter — zero network round-trips)
  $("student-search").addEventListener("input", debounce((e) => {
    if (state.students.length) {
      renderStudentsTable(state.students);
    } else {
      loadStudents(e.target.value);
    }
  }, 90));
  if ($("student-course-filter")) {
    $("student-course-filter").addEventListener("change", () => renderStudentsTable(state.students));
  }
  $("btn-add-student").addEventListener("click", () => openStudentModal());
  if ($("btn-export-students")) {
    $("btn-export-students").addEventListener("click", () => openStudentExportStudio());
  }
  if ($("btn-export-questions")) {
    $("btn-export-questions").addEventListener("click", () => openQuestionExportStudio());
  }
  $("stu-photo-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $("stu-photo-name").textContent = file.name;
    const dataUrl = await compressImageFile(file, 420);
    $("stu-photo").value = dataUrl;
    $("stu-photo-preview").innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="" />`;
    $("stu-photo-preview").dataset.lightboxSrc = dataUrl;
    $("stu-photo-clear").classList.remove("hidden");
  });
  $("stu-photo-clear").addEventListener("click", () => {
    $("stu-photo").value = "";
    $("stu-photo-file").value = "";
    $("stu-photo-preview").innerHTML = "?";
    $("stu-photo-preview").dataset.lightboxSrc = "";
    $("stu-photo-name").textContent = "No file selected";
    $("stu-photo-clear").classList.add("hidden");
  });

  $("student-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("stu-id").value;
    const rawMobile = ($("stu-mobile").value || "").trim();
    const digits = rawMobile.replace(/\D/g, "");
    if (digits.length < 10) {
      showPhoneRequiredPopup("Please enter a valid 10-digit mobile number first before registering the student.");
      return;
    }
    const pwdVal = digits;
    if ($("stu-password")) $("stu-password").value = pwdVal;
    const submitBtn = $("student-form").querySelector('button[type="submit"]');
    await withButtonLock(submitBtn, "Saving...", async () => {
      try {
        const saved = await api(id ? `/api/students/${id}` : "/api/students", {
          method: id ? "PUT" : "POST",
          skipCacheInvalidate: true,
          body: JSON.stringify({
            student_name: $("stu-name").value,
            father_name: $("stu-father").value,
            mobile: rawMobile,
            roll_no: $("stu-roll").value,
            reg_no: $("stu-reg-no") ? $("stu-reg-no").value : "",
            course: $("stu-course").value,
            batch: $("stu-batch").value,
            photo: $("stu-photo").value,
            password: pwdVal,
          }),
        });
        const savedStu = saved?.student || {
          id: saved?.id || Number(id),
          student_name: $("stu-name").value.trim(),
          father_name: $("stu-father").value.trim(),
          mobile: rawMobile,
          roll_no: $("stu-roll").value.trim(),
          reg_no: saved?.reg_no || ($("stu-reg-no") ? $("stu-reg-no").value.trim().toUpperCase() : ""),
          course: $("stu-course").value.trim(),
          batch: $("stu-batch").value.trim(),
          photo: $("stu-photo").value,
          has_password: Boolean(pwdVal),
          admin_password: pwdVal,
          edit_count: 0,
        };
        if (savedStu.photo && savedStu.photo.startsWith("data:image/")) {
          _studentPhotoCache.set(Number(savedStu.id), savedStu.photo);
          savedStu.has_photo = true;
        }
        if (id) {
          const idx = state.students.findIndex((s) => s.id === Number(id));
          if (idx >= 0) state.students[idx] = savedStu;
          else state.students.unshift(savedStu);
        } else {
          state.students.unshift(savedStu);
        }
        _studentsMutationSeq++;
        setCachedApi("/api/students?include_photos=0", state.students);
        invalidateApiCache("/api/students?compact=1");
        invalidateApiCache("/api/dashboard");
        if (state.examStudents) {
          state.examStudents = state.students.map((s) => ({
            id: s.id, student_name: s.student_name, reg_no: s.reg_no, roll_no: s.roll_no, course: s.course, batch: s.batch,
          }));
        }
        renderStudentsTable(state.students);
        closeModal("student-modal");
        const regTag = savedStu?.reg_no ? ` (Regd. No: ${savedStu.reg_no})` : "";
        showToast(id ? "Student updated!" : `Student registered!${regTag}`, "success");
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  const _deleteRequestWithRetry = async (url, opts) => {
    try {
      return await api(url, opts);
    } catch (err) {
      if (navigator.onLine && /took too long|Failed to fetch|NetworkError/i.test(err?.message || "")) {
        await new Promise((r) => setTimeout(r, 300));
        return await api(url, opts);
      }
      throw err;
    }
  };

  if ($("students-select-all")) {
    $("students-select-all").addEventListener("change", (e) => {
      const checked = Boolean(e.target.checked);
      _visibleStudentIds.forEach((id) => {
        if (checked) _selectedStudentIds.add(id);
        else _selectedStudentIds.delete(id);
      });
      $("students-tbody").querySelectorAll("input[data-select-student]").forEach((cb) => {
        cb.checked = checked;
      });
      syncStudentBulkUi();
    });
  }

  if ($("btn-bulk-delete-students")) {
    $("btn-bulk-delete-students").addEventListener("click", async () => {
      const ids = [..._selectedStudentIds];
      if (!ids.length) return;
      const ok = await confirmDialog(
        "Delete Selected Students",
        `Permanently remove ${ids.length} selected student record${ids.length === 1 ? "" : "s"}?`
      );
      if (!ok) return;
      const bulkBtn = $("btn-bulk-delete-students");
      await withButtonLock(bulkBtn, "Deleting...", async () => {
        const prevText = bulkBtn.textContent;
        bulkBtn.disabled = true;
        bulkBtn.textContent = `Deleting ${ids.length}...`;
        ids.forEach((id) => {
          const row = $("students-tbody")?.querySelector(`tr[data-student-row="${id}"]`);
          if (row) row.classList.add("student-row-deleting");
        });
        try {
          await _deleteRequestWithRetry("/api/students/bulk-delete", {
            method: "POST",
            body: JSON.stringify({ ids }),
            keepalive: true,
            skipCacheInvalidate: true,
          });
          const idSet = new Set(ids);
          _studentsMutationSeq++;
          state.students = state.students.filter((s) => !idSet.has(Number(s.id)));
          ids.forEach((id) => {
            _studentPhotoCache.delete(id);
            _selectedStudentIds.delete(id);
          });
          setCachedApi("/api/students?include_photos=0", state.students);
          invalidateApiCache("/api/students?compact=1");
          invalidateApiCache("/api/dashboard");
          if (state.examStudents) {
            state.examStudents = state.examStudents.filter((s) => !idSet.has(Number(s.id)));
          }
          renderStudentsTable(state.students);
          showToast(`Deleted ${ids.length} student${ids.length === 1 ? "" : "s"}.`, "info");
        } catch (err) {
          ids.forEach((id) => {
            const row = $("students-tbody")?.querySelector(`tr[data-student-row="${id}"]`);
            if (row) row.classList.remove("student-row-deleting");
          });
          bulkBtn.textContent = prevText;
          showToast(err.message || "Bulk delete failed. Please try again.", "error");
        } finally {
          bulkBtn.disabled = false;
        }
      });
    });
  }

  $("students-tbody").addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-select-student]");
    if (!cb) return;
    const sid = Number(cb.dataset.selectStudent);
    if (cb.checked) _selectedStudentIds.add(sid);
    else _selectedStudentIds.delete(sid);
    syncStudentBulkUi();
  });

  $("students-tbody").addEventListener("click", async (e) => {
    if (e.target.closest("input[data-select-student]")) return;
    const viewEl = e.target.closest("[data-view-student]");
    const editEl = e.target.closest("[data-edit-student]");
    const delEl = e.target.closest("[data-del-student]");
    if (viewEl) {
      await openAdminStudentProfile(viewEl.dataset.viewStudent);
    } else if (editEl) {
      const stu = state.students.find((s) => s.id === Number(editEl.dataset.editStudent));
      if (stu) openStudentModal(stu);
    } else if (delEl) {
      if (delEl.disabled) return;
      if (!(await confirmDialog("Delete Student", "Remove this student record?"))) return;
      const delId = Number(delEl.dataset.delStudent);
      const rowEl = delEl.closest("tr");
      delEl.disabled = true;
      delEl.textContent = "Deleting...";
      if (rowEl) rowEl.classList.add("student-row-deleting");
      try {
        await _deleteRequestWithRetry(`/api/students/${delId}`, {
          method: "DELETE",
          keepalive: true,
          skipCacheInvalidate: true,
        });
        _studentsMutationSeq++;
        state.students = state.students.filter((s) => Number(s.id) !== delId);
        _studentPhotoCache.delete(delId);
        _selectedStudentIds.delete(delId);
        setCachedApi("/api/students?include_photos=0", state.students);
        invalidateApiCache("/api/students?compact=1");
        invalidateApiCache("/api/dashboard");
        if (state.examStudents) {
          state.examStudents = state.examStudents.filter((s) => Number(s.id) !== delId);
        }
        renderStudentsTable(state.students);
        showToast("Student deleted.", "info");
      } catch (err) {
        delEl.disabled = false;
        delEl.textContent = "Delete";
        if (rowEl) rowEl.classList.remove("student-row-deleting");
        showToast(err.message || "Could not delete student. Please try again.", "error");
      }
    }
  });

  // Subjects & Questions
  function openSubjectModal(oldName = "") {
    $("subject-form").reset();
    $("subject-old-name").value = oldName;
    $("new-subject-name").value = oldName;
    if ($("new-subject-category")) {
      if (oldName) {
        $("new-subject-category").value = state.subjectCategories[oldName] || "";
      } else {
        const currStream = state.questionStreamFilter || "all";
        $("new-subject-category").value = currStream !== "all" ? currStream : "";
      }
    }
    $("subject-modal-title").textContent = oldName ? "Edit Subject" : "Add New Subject";
    $("subject-modal-submit").textContent = oldName ? "Save Changes" : "Add Subject";
    openModal("subject-modal");
    setTimeout(() => $("new-subject-name").focus(), 50);
  }

  $("btn-add-subject").addEventListener("click", () => openSubjectModal(""));

  if ($("question-stream-pills")) {
    $("question-stream-pills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-stream-filter]");
      if (!btn) return;
      state.questionStreamFilter = btn.dataset.streamFilter || "all";
      renderSubjectCards();
    });
  }

  if ($("exam-stream-pills")) {
    $("exam-stream-pills").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-stream-filter]");
      if (!btn) return;
      state.examStreamFilter = btn.dataset.streamFilter || "all";
      renderExamSubjectCards();
    });
  }

  $("subject-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const oldName = $("subject-old-name").value.trim();
    const name = $("new-subject-name").value.trim();
    const category = $("new-subject-category") ? $("new-subject-category").value : "";
    try {
      if (oldName) {
        await api("/api/subjects", { method: "PUT", invalidatePrefix: ["/api/subjects", "/api/questions", "/api/dashboard"], body: JSON.stringify({ old_name: oldName, new_name: name, category }) });
        showToast(oldName === name ? `Subject "${name}" updated!` : `Subject renamed to "${name}"!`, "success");
      } else {
        await api("/api/subjects", { method: "POST", invalidatePrefix: ["/api/subjects", "/api/dashboard"], body: JSON.stringify({ name, category }) });
        showToast(`Subject "${name}" added!`, "success");
      }
      closeModal("subject-modal");
      await refreshSubjects(true);
      if ($("question-filter-subject").value === oldName) {
        $("question-filter-subject").value = name;
      }
      await loadQuestions();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("subject-cards-wrap").addEventListener("click", async (e) => {
    const renameBtn = e.target.closest("[data-rename-subject]");
    const delBtn = e.target.closest("[data-delete-subject]");
    const addBtn = e.target.closest("[data-card-add-q]");
    const aiBtn = e.target.closest("[data-card-ai-q]");
    const card = e.target.closest("[data-open-subject]");

    if (renameBtn) {
      e.stopPropagation();
      openSubjectModal(renameBtn.dataset.renameSubject);
      return;
    }
    if (delBtn) {
      e.stopPropagation();
      const subj = delBtn.dataset.deleteSubject;
      const cnt = state.subjectCounts[subj] || 0;
      const msg = cnt > 0
        ? `Remove subject "${subj}" AND all ${cnt} question(s) inside it? This cannot be undone.`
        : `Delete empty subject "${subj}"?`;
      if (!(await confirmDialog("Delete Subject", msg))) return;
      await api(`/api/subjects?name=${encodeURIComponent(subj)}&delete_questions=1`, { method: "DELETE", invalidatePrefix: ["/api/subjects", "/api/questions", "/api/dashboard"] });
      showToast(`Subject "${subj}" removed.`, "info");
      await refreshSubjects();
      await loadQuestions();
      return;
    }
    if (addBtn) {
      e.stopPropagation();
      openQuestionModal(null, addBtn.dataset.cardAddQ);
      return;
    }
    if (aiBtn) {
      e.stopPropagation();
      $("ai-subject").value = aiBtn.dataset.cardAiQ;
      setAiStudioMode("generate");
      openModal("ai-modal");
      await loadAiModels(false);
      renderAiStagedList();
      return;
    }
    if (card) {
      $("question-filter-subject").value = card.dataset.openSubject;
      await loadQuestions();
    }
  });

  $("btn-back-to-cards").addEventListener("click", async () => {
    $("question-filter-subject").value = "ALL";
    $("question-search").value = "";
    state.questionViewMode = "cards";
    await loadQuestions();
  });

  $("btn-toggle-q-view").addEventListener("click", async () => {
    state.questionViewMode = state.questionViewMode === "cards" ? "list" : "cards";
    if (state.questionViewMode === "cards") {
      $("question-filter-subject").value = "ALL";
    }
    await loadQuestions();
  });

  $("btn-drill-add-q").addEventListener("click", () => {
    const subj = $("question-filter-subject").value;
    openQuestionModal(null, subj !== "ALL" ? subj : "");
  });

  $("question-filter-subject").addEventListener("change", loadQuestions);
  $("question-search").addEventListener("input", debounce(loadQuestions, 180));
  $("btn-add-question").addEventListener("click", () => openQuestionModal());
  $("btn-open-ai").addEventListener("click", async () => {
    const filterSubj = $("question-filter-subject").value;
    if (filterSubj && filterSubj !== "ALL") $("ai-subject").value = filterSubj;
    setAiStudioMode("generate");
    openModal("ai-modal");
    renderAiStagedList();
    await loadAiModels(false);
  });
  $("btn-open-extract").addEventListener("click", async () => {
    const filterSubj = $("question-filter-subject").value;
    if (filterSubj && filterSubj !== "ALL") $("ai-subject").value = filterSubj;
    setAiStudioMode("extract");
    openModal("ai-modal");
    renderAiStagedList();
    await loadAiModels(false);
  });

  $("question-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    try { await saveQuestionFromModal(false); } catch (err) { showToast(err.message, "error"); }
  });
  $("btn-save-next-q").addEventListener("click", async () => {
    if (!$("question-form").reportValidity()) return;
    try { await saveQuestionFromModal(true); } catch (err) { showToast(err.message, "error"); }
  });

  $("q-answer-pills").addEventListener("click", (e) => {
    const pill = e.target.closest("[data-pick-ans]");
    if (pill) setQuickAnswerValue(pill.dataset.pickAns);
  });

  // Math / Science Symbol Picker & Live Clean Preview inside Question Modal
  let activeSymbolGroup = SYMBOL_GROUPS[0].id;
  let lastFocusedQField = $("q-text");
  ["q-text", "q-a", "q-b", "q-c", "q-d"].forEach((fid) => {
    const el = $(fid);
    if (!el) return;
    el.addEventListener("focus", () => { lastFocusedQField = el; });
    el.addEventListener("input", updateQuestionLivePreview);
  });

  function renderSymbolPicker() {
    const tabsEl = $("q-symbol-tabs");
    const gridEl = $("q-symbol-grid");
    if (!tabsEl || !gridEl) return;
    tabsEl.innerHTML = SYMBOL_GROUPS.map((g) =>
      `<button type="button" class="q-symbol-tab ${g.id === activeSymbolGroup ? "active" : ""}" data-sym-tab="${g.id}" role="tab" aria-selected="${g.id === activeSymbolGroup}">${escapeHtml(g.label)}</button>`
    ).join("");
    const group = SYMBOL_GROUPS.find((g) => g.id === activeSymbolGroup) || SYMBOL_GROUPS[0];
    gridEl.innerHTML = group.items.map((item, idx) =>
      `<button type="button" class="q-symbol-btn" data-sym-idx="${idx}" title="${escapeHtml(item.title)}">${escapeHtml(item.label)}</button>`
    ).join("");
  }
  renderSymbolPicker();

  if ($("q-symbol-tabs")) {
    $("q-symbol-tabs").addEventListener("click", (e) => {
      const tab = e.target.closest("[data-sym-tab]");
      if (!tab) return;
      activeSymbolGroup = tab.dataset.symTab;
      renderSymbolPicker();
    });
  }

  if ($("q-symbol-grid")) {
    $("q-symbol-grid").addEventListener("mousedown", (e) => {
      // Keep focus on active text input so cursor position is preserved
      if (e.target.closest("[data-sym-idx]")) e.preventDefault();
    });
    $("q-symbol-grid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-sym-idx]");
      if (!btn) return;
      const group = SYMBOL_GROUPS.find((g) => g.id === activeSymbolGroup) || SYMBOL_GROUPS[0];
      const item = group.items[Number(btn.dataset.symIdx)];
      if (!item) return;
      const target = lastFocusedQField || $("q-text");
      if (!target) return;
      const start = target.selectionStart ?? target.value.length;
      const end = target.selectionEnd ?? target.value.length;
      const before = target.value.slice(0, start);
      const after = target.value.slice(end);
      target.value = before + item.insert + after;
      const nextPos = start + item.insert.length + (item.cursorOffset || 0);
      target.focus();
      if (typeof target.setSelectionRange === "function") {
        target.setSelectionRange(nextPos, nextPos);
      }
      updateQuestionLivePreview();
    });
  }

  $("question-modal").addEventListener("keydown", async (e) => {
    if (e.ctrlKey && e.key === "Enter") {
      e.preventDefault();
      if ($("q-id").value) {
        if ($("question-form").reportValidity()) {
          try { await saveQuestionFromModal(false); } catch (err) { showToast(err.message, "error"); }
        }
      } else if ($("question-form").reportValidity()) {
        try { await saveQuestionFromModal(true); } catch (err) { showToast(err.message, "error"); }
      }
      return;
    }
    if (e.ctrlKey && ["1", "2", "3", "4"].includes(e.key)) {
      e.preventDefault();
      const map = { "1": "Option A", "2": "Option B", "3": "Option C", "4": "Option D" };
      setQuickAnswerValue(map[e.key]);
    }
  });

  $("chk-all-questions").addEventListener("change", (e) => {
    document.querySelectorAll(".q-row-chk").forEach((chk) => { chk.checked = e.target.checked; });
    updateBulkDeleteButton();
  });

  $("btn-bulk-del-q").addEventListener("click", async () => {
    const ids = Array.from(document.querySelectorAll(".q-row-chk:checked")).map((c) => Number(c.value));
    if (!ids.length) return;
    if (!(await confirmDialog("Delete Selected Questions", `Permanently delete ${ids.length} selected question(s)?`))) return;
    await api("/api/questions/bulk-delete", { method: "POST", invalidatePrefix: ["/api/questions", "/api/subjects", "/api/dashboard"], body: JSON.stringify({ ids }) });
    showToast(`Deleted ${ids.length} question(s).`, "info");
    await refreshSubjects();
    await loadQuestions();
  });

  $("questions-tbody").addEventListener("click", async (e) => {
    if (e.target.classList.contains("q-row-chk")) {
      updateBulkDeleteButton();
      return;
    }
    const editBtn = e.target.closest("[data-edit-q]");
    const delBtn = e.target.closest("[data-del-q]");
    if (editBtn) {
      const item = state.questions.find((q) => q.id === Number(editBtn.dataset.editQ));
      if (item) openQuestionModal(item);
    } else if (delBtn) {
      if (!(await confirmDialog("Delete Question", "Delete this question permanently?"))) return;
      await api(`/api/questions/${delBtn.dataset.delQ}`, { method: "DELETE", invalidatePrefix: ["/api/questions", "/api/subjects", "/api/dashboard"] });
      showToast("Question deleted.", "info");
      await refreshSubjects();
      await loadQuestions();
    }
  });

  // AI Question Studio (Generate vs Extract Modes)
  let aiStudioMode = "generate";
  let aiAutoCount = false;

  function updateAutoCountUi() {
    const autoBtn = $("btn-ai-auto-count");
    const countInput = $("ai-count");
    autoBtn.classList.toggle("active", aiAutoCount);
    autoBtn.classList.toggle("btn-primary", aiAutoCount);
    autoBtn.classList.toggle("btn-secondary", !aiAutoCount);
    countInput.disabled = aiAutoCount;
    if (aiAutoCount) {
      countInput.placeholder = "Auto (All)";
      countInput.value = "";
    } else if (!countInput.value) {
      countInput.value = "10";
    }
  }

  function setAiStudioMode(mode) {
    aiStudioMode = mode === "extract" ? "extract" : "generate";
    const isExtract = aiStudioMode === "extract";
    $("ai-mode-generate").classList.toggle("active", !isExtract);
    $("ai-mode-extract").classList.toggle("active", isExtract);
    $("ai-extract-box").classList.toggle("hidden", !isExtract);
    $("btn-ai-auto-count").classList.toggle("hidden", !isExtract);
    $("ai-groq-model-group").classList.toggle("hidden", isExtract);
    $("ai-provider-group").classList.toggle("hidden", isExtract);
    if (isExtract) {
      $("ai-provider").value = "gemini";
      $("ai-count-label").textContent = "Questions";
      $("ai-prompt-label").textContent = "Extraction Instructions (Optional)";
      $("ai-prompt-hint").textContent = "Options are auto-created if your file only has Q&A or notes";
      $("ai-prompt").placeholder = "e.g. Extract all questions cleanly; create 4 options where missing (optional)";
      $("btn-ai-generate").textContent = "Extract & Append Questions";
      aiAutoCount = true;
    } else {
      $("ai-provider").value = "auto";
      $("ai-count-label").textContent = "Questions (1–30)";
      $("ai-prompt-label").textContent = "Topic or Instructions";
      $("ai-prompt-hint").textContent = "Auto-structured into a curriculum-grade prompt for the selected subject";
      $("ai-prompt").placeholder = "e.g. Beginner to advanced MCQs on formulas, shortcuts, and practical scenarios (or leave blank for full syllabus coverage)";
      $("btn-ai-generate").textContent = "Generate & Append Questions";
      aiAutoCount = false;
    }
    updateAutoCountUi();
  }

  $("ai-mode-generate").addEventListener("click", () => setAiStudioMode("generate"));
  $("ai-mode-extract").addEventListener("click", () => setAiStudioMode("extract"));
  $("btn-ai-auto-count").addEventListener("click", () => {
    aiAutoCount = !aiAutoCount;
    updateAutoCountUi();
  });

  $("btn-refresh-groq-models").addEventListener("click", () => loadAiModels(true));

  $("ai-count").addEventListener("input", () => {
    if (aiAutoCount) return;
    const raw = $("ai-count").value;
    if (raw === "") return;
    const n = Number(raw);
    if (Number.isNaN(n)) { $("ai-count").value = 10; return; }
    if (n > 30) {
      $("ai-count").value = 30;
      showToast("Maximum 30 questions per generation batch.", "info");
    } else if (n < 1) {
      $("ai-count").value = 1;
    }
  });
  $("ai-count").addEventListener("blur", () => {
    if (aiAutoCount) return;
    const n = Math.trunc(Number($("ai-count").value) || 1);
    $("ai-count").value = Math.min(30, Math.max(1, n));
  });

  $("ai-file").addEventListener("change", (e) => {
    const file = e.target.files[0];
    $("ai-file-name").textContent = file ? file.name : "No file selected";
    $("ai-file-clear").classList.toggle("hidden", !file);
  });
  $("ai-file-clear").addEventListener("click", () => {
    $("ai-file").value = "";
    $("ai-file-name").textContent = "No file selected";
    $("ai-file-clear").classList.add("hidden");
  });

  $("btn-ai-generate").addEventListener("click", async () => {
    const btn = $("btn-ai-generate");
    const isExtract = aiStudioMode === "extract";
    const subject = $("ai-subject").value;
    const provider = isExtract ? "gemini" : $("ai-provider").value;
    const groq_model = $("ai-groq-model").value;
    const count = aiAutoCount ? 35 : Math.min(30, Math.max(1, Math.trunc(Number($("ai-count").value) || 10)));
    if (!aiAutoCount) $("ai-count").value = count;
    const difficulty = $("ai-difficulty").value;
    const language = $("ai-language").value;
    const prompt = $("ai-prompt").value.trim();
    const file = isExtract ? $("ai-file").files[0] : null;

    if (isExtract && !file) {
      showToast("Please upload an Image, PDF, or TXT file first.", "error");
      return;
    }

    let file_b64 = null;
    let file_mime = null;
    if (file) {
      if (file.type && file.type.startsWith("image/") && file.type !== "image/svg+xml") {
        const compressedUrl = await compressImageFile(file, 1600);
        const [meta, b64] = String(compressedUrl).split(",");
        const m = /data:([^;]+);/.exec(meta || "");
        file_mime = m ? m[1] : "image/jpeg";
        file_b64 = b64;
      } else {
        file_mime = file.type || "text/plain";
        file_b64 = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.readAsDataURL(file);
        });
      }
    }

    let elapsed = 0;
    $("ai-loading-bar").classList.remove("hidden");
    $("ai-loading-text").textContent = isExtract ? "Extracting with Gemini... 0s" : "Generating with AI... 0s";
    const loadingTimer = setInterval(() => {
      elapsed += 1;
      $("ai-loading-text").textContent = `${isExtract ? "Extracting with Gemini" : "Generating with AI"}... ${elapsed}s`;
    }, 1000);

    btn.disabled = true;
    btn.textContent = isExtract ? "Extracting..." : "Generating...";
    try {
      const existing_questions = state.aiGenerated.map((q) => q.question);
      const res = await api("/api/ai/generate", {
        method: "POST",
        body: JSON.stringify({
          subject, provider, groq_model, count, difficulty, language, prompt,
          file_b64, file_mime, existing_questions, auto_count: aiAutoCount,
        }),
      });

      const norm = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
      const seen = new Set(state.aiGenerated.map((q) => norm(q.question)));
      let addedCount = 0;
      for (const q of (res.questions || [])) {
        const key = norm(q.question);
        if (key && !seen.has(key)) {
          seen.add(key);
          state.aiGenerated.push({ ...q, _selected: true });
          addedCount += 1;
        }
      }
      renderAiStagedList(`+${addedCount} added via ${res.provider_used || "AI"}`);
      if (addedCount > 0) {
        showToast(`Added ${addedCount} unique question(s) (${state.aiGenerated.length} total staged).`, "success");
      } else {
        showToast("No new unique questions were returned; try adjusting the topic.", "info");
      }
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      clearInterval(loadingTimer);
      $("ai-loading-bar").classList.add("hidden");
      btn.disabled = false;
      btn.textContent = isExtract ? "Extract & Append Questions" : "Generate & Append Questions";
    }
  });

  $("ai-preview-list").addEventListener("click", (e) => {
    const remBtn = e.target.closest("[data-ai-remove]");
    if (remBtn) {
      state.aiGenerated.splice(Number(remBtn.dataset.aiRemove), 1);
      renderAiStagedList();
      return;
    }
    if (e.target.classList.contains("ai-pick-chk")) {
      const idx = Number(e.target.dataset.aiIdx);
      if (state.aiGenerated[idx]) state.aiGenerated[idx]._selected = e.target.checked;
      const allChecked = state.aiGenerated.length && state.aiGenerated.every((q) => q._selected !== false);
      $("btn-ai-toggle-all").textContent = allChecked ? "Deselect All" : "Select All";
    }
  });

  $("btn-ai-toggle-all").addEventListener("click", () => {
    const allChecked = state.aiGenerated.every((q) => q._selected !== false);
    state.aiGenerated.forEach((q) => { q._selected = !allChecked; });
    renderAiStagedList();
  });

  $("btn-ai-clear").addEventListener("click", async () => {
    if (!state.aiGenerated.length) return;
    if (!(await confirmDialog("Clear Staged Questions", `Remove all ${state.aiGenerated.length} staged question(s)?`))) return;
    state.aiGenerated = [];
    renderAiStagedList();
  });

  $("btn-ai-save-all").addEventListener("click", async () => {
    const picked = state.aiGenerated.filter((q) => q._selected !== false);
    if (!picked.length) { showToast("Select at least one question.", "error"); return; }
    await withButtonLock($("btn-ai-save-all"), "Saving...", async () => {
      try {
        const res = await api("/api/questions/bulk", {
          method: "POST",
          body: JSON.stringify({ questions: picked }),
        });
        state.aiGenerated = state.aiGenerated.filter((q) => q._selected === false);
        renderAiStagedList();
        if (!state.aiGenerated.length) closeModal("ai-modal");
        showToast(`Saved ${res.inserted} unique question(s) to Question Bank${res.skipped ? ` (${res.skipped} duplicate skipped)` : ""}!`, "success");
        await Promise.all([refreshSubjects(), loadQuestions()]);
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  // Exam flow + Lock + Anti-Cheat + Keyboard Shortcuts
  $("exam-subject-select").addEventListener("change", updateExamAvailability);
  $("btn-to-instructions").addEventListener("click", goToInstructions);
  $("btn-back-setup").addEventListener("click", () => showExamPanel("exam-setup-panel"));
  $("chk-agree-instructions").addEventListener("change", (e) => { $("btn-start-exam").disabled = !e.target.checked; });
  $("btn-start-exam").addEventListener("click", startExamRunner);

  $("runner-options").addEventListener("click", (e) => {
    const card = e.target.closest("[data-orig]");
    if (!card) return;
    const q = state.exam.questions[state.exam.currentIndex];
    state.exam.answers[String(q.id)] = card.dataset.orig;
    renderCurrentQuestion();
  });

  $("question-palette").addEventListener("click", (e) => {
    if (state.exam.runtimeSettings?.lock_previous_questions) return;
    if (e.target.dataset.jump !== undefined) {
      state.exam.currentIndex = Number(e.target.dataset.jump);
      renderCurrentQuestion();
    }
  });

  $("btn-prev-q").addEventListener("click", () => {
    if (state.exam.runtimeSettings?.lock_previous_questions) return;
    if (state.exam.currentIndex > 0) { state.exam.currentIndex -= 1; renderCurrentQuestion(); }
  });
  $("btn-next-q").addEventListener("click", tryAdvanceQuestion);
  $("btn-clear-q").addEventListener("click", () => {
    const q = state.exam.questions[state.exam.currentIndex];
    delete state.exam.answers[String(q.id)];
    renderCurrentQuestion();
  });
  $("btn-submit-exam").addEventListener("click", () => submitExam(false));
  $("btn-new-exam").addEventListener("click", () => initExamSetup(null, true));
  $("btn-view-all-results").addEventListener("click", () => switchView("results"));
  $("btn-print-this-cert").addEventListener("click", async () => {
    await switchView("certificates");
    if (state.exam.lastResult) await loadCertificates(state.exam.lastResult.id);
  });

  $("exam-runner-panel").addEventListener("contextmenu", (e) => {
    if (state.exam.timerId) e.preventDefault();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state.exam.timerId) {
      state.exam.tabSwitches += 1;
      const badge = $("tab-warning-badge");
      badge.textContent = `Tab Switches: ${state.exam.tabSwitches}`;
      badge.classList.remove("hidden");
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!state.exam.timerId || state.exam.isSubmitting) return;
    if (!$("confirm-modal").classList.contains("hidden")) return;
    const tag = (document.activeElement?.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (e.key === "ArrowLeft" && !state.exam.runtimeSettings?.lock_previous_questions && state.exam.currentIndex > 0) {
      state.exam.currentIndex -= 1;
      renderCurrentQuestion();
    } else if (e.key === "ArrowRight" || (e.key === "Enter" && tag !== "BUTTON")) {
      e.preventDefault();
      tryAdvanceQuestion();
    } else {
      const upper = e.key.toUpperCase();
      if (["A", "B", "C", "D"].includes(upper)) {
        const q = state.exam.questions[state.exam.currentIndex];
        const opts = state.exam.optionMaps[String(q.id)] || [];
        const match = opts.find((o) => o.displayKey === upper);
        if (match) {
          state.exam.answers[String(q.id)] = match.origKey;
          renderCurrentQuestion();
        }
      }
    }
  });

  // Results
  $("result-search").addEventListener("input", debounce((e) => loadResults(e.target.value), 180));
  if ($("result-filter-subject")) {
    $("result-filter-subject").addEventListener("change", () => loadResults($("result-search").value));
  }
  if ($("result-filter-status")) {
    $("result-filter-status").addEventListener("change", () => loadResults($("result-search").value));
  }
  $("btn-export-results").addEventListener("click", () => downloadWithAuth("/api/results/export", "exam_results.csv"));
  $("results-tbody").addEventListener("click", async (e) => {
    const certBtn = e.target.closest("[data-cert-id]");
    const delBtn = e.target.closest("[data-del-result]");
    if (certBtn) {
      await switchView("certificates");
      await loadCertificates(Number(certBtn.dataset.certId));
    } else if (delBtn) {
      if (!(await confirmDialog("Delete Result", "Remove this exam result?"))) return;
      await api(`/api/results/${delBtn.dataset.delResult}`, { method: "DELETE", invalidatePrefix: ["/api/results", "/api/dashboard"] });
      showToast("Result deleted.", "info");
      await loadResults($("result-search").value);
    }
  });

  function setDynamicPrintPageRule(pageCss) {
    let styleEl = $("dynamic-print-page-style");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "dynamic-print-page-style";
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { ${pageCss} } }`;
  }

  let printCleanupTimer = null;

  function clearPrintSandbox() {
    if (printCleanupTimer) { clearTimeout(printCleanupTimer); printCleanupTimer = null; }
    const box = $("print-sandbox");
    document.body.classList.remove("printing-sandbox");
    if (box) {
      box.className = "print-sandbox";
      box.innerHTML = "";
    }
  }

  function printIntoSandbox(cloneNode, modeClass, pageCss = "size: A4 portrait; margin: 8mm;") {
    clearPrintSandbox();
    setDynamicPrintPageRule(pageCss);
    const box = $("print-sandbox");
    if (!box || !cloneNode) { window.print(); return; }
    box.className = `print-sandbox ${modeClass}`;
    box.appendChild(cloneNode);
    document.body.classList.add("printing-sandbox");

    const scheduleCleanup = () => {
      if (printCleanupTimer) clearTimeout(printCleanupTimer);
      printCleanupTimer = setTimeout(clearPrintSandbox, 1200);
    };
    window.addEventListener("afterprint", scheduleCleanup, { once: true });

    // Small 40ms commit tick ensures WebView2 applies @page & print-sandbox CSS reliably every single time
    setTimeout(() => {
      window.print();
      if (!printCleanupTimer) {
        printCleanupTimer = setTimeout(clearPrintSandbox, 60000);
      }
    }, 40);
  }

  function triggerIdCardPrint() {
    const scope = document.querySelector("#student-profile-modal:not(.hidden) #admin-student-idcard-body:not(.hidden)")
      || document.querySelector("#stu-idcard-view-panel:not(.hidden)");
    const wrap = scope?.querySelector("#student-id-card-sheet")
      || document.querySelector("#student-profile-modal:not(.hidden) #student-id-card-sheet")
      || document.querySelector("#stu-idcard-view-panel:not(.hidden) #student-id-card-sheet");
    if (!wrap) return;

    const sizeCls = wrap.classList.contains("size-student") ? "print-size-student" : "print-size-pvc";
    const isLarge = sizeCls === "print-size-student";
    const layoutSelect = scope?.querySelector("#idcard-layout-select") || $("idcard-layout-select");
    const layout = layoutSelect?.value || "both-side";

    const frontFace = wrap.querySelector(".idcard-front");
    const backFace = wrap.querySelector(".idcard-back");
    if (!frontFace) return;

    const cleanFace = (face) => {
      const c = face.cloneNode(true);
      c.classList.remove("idcard-face", "idcard-back", "idcard-front");
      return c;
    };

    if (layout === "single" || !backFace) {
      const isBack = wrap.classList.contains("side-back") || wrap.classList.contains("flipped-3d");
      const target = isBack && backFace ? backFace : frontFace;
      printIntoSandbox(cleanFace(target), `print-mode-idcard ${sizeCls}`, "size: A4 portrait; margin: 8mm;");
      return;
    }

    if (layout === "both-duplex") {
      const container = document.createElement("div");
      container.className = "cyber-cafe-sheet";
      const p1 = document.createElement("div");
      p1.className = "cyber-duplex-page";
      p1.appendChild(cleanFace(frontFace));
      const p2 = document.createElement("div");
      p2.className = "cyber-duplex-page";
      p2.appendChild(cleanFace(backFace));
      container.appendChild(p1);
      container.appendChild(p2);
      printIntoSandbox(container, `print-mode-idcard print-layout-duplex ${sizeCls}`, "size: A4 portrait; margin: 8mm;");
      return;
    }

    // Default: "both-side" (Cyber Cafe Lamination / Cut Sheet: Clean Front + Back Side-by-Side, zero extra text)
    const sheet = document.createElement("div");
    sheet.className = "cyber-cafe-sheet";
    const pair = document.createElement("div");
    pair.className = "cyber-cafe-pair";

    const slotFront = document.createElement("div");
    slotFront.className = "cyber-cut-slot";
    slotFront.appendChild(cleanFace(frontFace));

    const slotBack = document.createElement("div");
    slotBack.className = "cyber-cut-slot";
    slotBack.appendChild(cleanFace(backFace));

    pair.appendChild(slotFront);
    pair.appendChild(slotBack);
    sheet.appendChild(pair);

    const pageRule = isLarge ? "size: A4 landscape; margin: 6mm;" : "size: A4 portrait; margin: 8mm;";
    printIntoSandbox(sheet, `print-mode-idcard print-layout-side ${sizeCls}`, pageRule);
  }

  function executeCertificatePrint(mode = "front") {
    const wrap = $("certificate-flip-wrap");
    if (!wrap) return;
    const front = wrap.querySelector(".cert-front");
    const back = wrap.querySelector(".cert-back");
    const prepCert = (node) => {
      const c = node.cloneNode(true);
      // Preserve IDs inside <svg> so <linearGradient>, <radialGradient>, <pattern>,
      // <clipPath>, and <filter> url(#...) references continue rendering in print/PDF.
      c.querySelectorAll("[id]").forEach((el) => {
        if (el.closest("svg")) return;
        el.removeAttribute("id");
      });
      c.classList.remove("cert-face", "cert-back", "cert-front");
      c.style.display = c.classList.contains("is-new-cert-active") ? "block" : "flex";
      c.style.transform = "none";
      c.querySelectorAll("[data-cert-scale-canvas], .dt-mithila-canvas").forEach((cv) => {
        cv.style.transform = "none";
      });
      return c;
    };

    if (mode === "both" && front && back) {
      const container = document.createElement("div");
      container.style.width = "100%";
      const isNewFront = front.classList.contains("is-new-cert-active");
      const isNewBack = back.classList.contains("is-new-cert-active");
      const p1 = document.createElement("div");
      p1.className = isNewFront ? "cert-print-page is-new-cert-page" : "cert-print-page";
      p1.appendChild(prepCert(front));
      const p2 = document.createElement("div");
      p2.className = isNewBack ? "cert-print-page is-new-cert-page" : "cert-print-page";
      p2.appendChild(prepCert(back));
      container.appendChild(p1);
      container.appendChild(p2);
      printIntoSandbox(container, "print-mode-cert", "size: A4 landscape; margin: 0;");
      return;
    }

    const target = (mode === "back" && back) ? back : front;
    if (!target) return;
    const isNewFront = target === front && target.classList.contains("is-new-cert-active");
    const pageWrap = document.createElement("div");
    pageWrap.className = isNewFront ? "cert-print-page is-new-cert-page" : "cert-print-page";
    pageWrap.appendChild(prepCert(target));
    printIntoSandbox(pageWrap, "print-mode-cert", "size: A4 landscape; margin: 0;");
  }

  function triggerCertificatePrint() {
    if (!state.activeCertResult) return;
    openModal("cert-print-choice-modal");
  }

  document.body.addEventListener("change", (e) => {
    if (e.target && e.target.id === "idcard-size-select") {
      const sizeMode = e.target.value;
      if (e.target.closest("#stu-idcard-view-panel") && state.studentUser) {
        state.stuIdCardUi = { ...(state.stuIdCardUi || {}), sizeMode };
        $("stu-idcard-view-panel").innerHTML = renderStudentIdCardHtml(state.studentUser, state.stuBrandingCache || state.branding, false, state.stuIdCardUi);
      } else {
        state.idCardUi = { ...(state.idCardUi || {}), sizeMode };
        renderAdminIdCard();
      }
    } else if (e.target && e.target.id === "idcard-layout-select") {
      const printLayout = e.target.value;
      if (e.target.closest("#stu-idcard-view-panel") && state.studentUser) {
        state.stuIdCardUi = { ...(state.stuIdCardUi || {}), printLayout };
      } else {
        state.idCardUi = { ...(state.idCardUi || {}), printLayout };
      }
    }
  });

  // Ultra-lightweight Interactive 3D Card Showcase (RAF-throttled, zero lag)
  const drag3d = { active: false, stage: null, inner: null, startX: 0, startY: 0, baseX: 0, baseY: 0, curX: 0, curY: 0, raf: 0 };
  document.body.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.target.closest("button, select, input, a")) return;
    const stage = e.target.closest(".card-3d-stage.mode-3d");
    if (!stage) return;
    const inner = stage.firstElementChild;
    if (!inner) return;
    inner.classList.remove("auto-spin-3d");
    drag3d.active = true;
    drag3d.stage = stage;
    drag3d.inner = inner;
    drag3d.startX = e.clientX;
    drag3d.startY = e.clientY;
    drag3d.baseY = inner.dataset.rotY ? Number(inner.dataset.rotY) : (inner.classList.contains("flipped-3d") ? 180 : 0);
    drag3d.baseX = inner.dataset.rotX ? Number(inner.dataset.rotX) : 0;
    stage.classList.add("is-dragging");
  });
  window.addEventListener("mousemove", (e) => {
    if (drag3d.raf) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    const target = e.target;
    drag3d.raf = requestAnimationFrame(() => {
      drag3d.raf = 0;
      if (drag3d.active && drag3d.inner) {
        const dx = clientX - drag3d.startX;
        const dy = clientY - drag3d.startY;
        const rotY = drag3d.baseY + dx * 0.45;
        const rotX = Math.max(-35, Math.min(35, drag3d.baseX - dy * 0.35));
        drag3d.curY = rotY;
        drag3d.curX = rotX;
        drag3d.inner.style.transform = `rotateY(${rotY.toFixed(1)}deg) rotateX(${rotX.toFixed(1)}deg)`;
        return;
      }
      const stage = target?.closest?.(".card-3d-stage.mode-3d");
      if (!stage) return;
      const inner = stage.firstElementChild;
      if (!inner || inner.classList.contains("auto-spin-3d")) return;
      const rect = stage.getBoundingClientRect();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      const ny = ((clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      const rotY = (nx * 16).toFixed(1);
      const rotX = (-ny * 11).toFixed(1);
      const baseFlip = inner.classList.contains("flipped-3d") ? 180 : 0;
      inner.style.transform = `rotateY(${baseFlip + Number(rotY)}deg) rotateX(${rotX}deg)`;
    });
  });
  window.addEventListener("mouseup", () => {
    if (!drag3d.active) return;
    if (drag3d.inner) {
      drag3d.inner.dataset.rotY = String(drag3d.curY || drag3d.baseY);
      drag3d.inner.dataset.rotX = String(drag3d.curX || drag3d.baseX);
    }
    if (drag3d.stage) drag3d.stage.classList.remove("is-dragging");
    drag3d.active = false;
    drag3d.stage = null;
    drag3d.inner = null;
  });
  document.body.addEventListener("mouseleave", (e) => {
    if (drag3d.active) return;
    const stage = e.target?.closest?.(".card-3d-stage.mode-3d");
    if (stage && stage.firstElementChild && !stage.firstElementChild.classList.contains("auto-spin-3d")) {
      delete stage.firstElementChild.dataset.rotY;
      delete stage.firstElementChild.dataset.rotX;
      stage.firstElementChild.style.transform = "";
    }
  }, true);

  // Global Ctrl+P Print Handler for ID Card & Certificate (using capture phase so WebView intercepts cleanly)
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
      const profModalOpen = !$("student-profile-modal").classList.contains("hidden");
      const adminIdVisible = profModalOpen && !$("admin-student-idcard-body").classList.contains("hidden");
      const stuIdVisible = !$("student-shell").classList.contains("hidden") &&
        !$("stu-tab-profile").classList.contains("hidden") &&
        $("stu-idcard-view-panel") && !$("stu-idcard-view-panel").classList.contains("hidden");
      if (adminIdVisible || stuIdVisible) {
        e.preventDefault();
        triggerIdCardPrint();
        return;
      }
      const certViewActive = $("view-certificates")?.classList.contains("active") && !$("cert-content").classList.contains("hidden");
      if (certViewActive) {
        e.preventDefault();
        triggerCertificatePrint();
      }
    }
  }, true);

  // Certificates (6 Distinct Printed Formats with Unique Layouts & Typography)
  const applyCertTemplateUI = (rawTpl) => {
    const tpl = normalizeCertTemplate(rawTpl);
    if ($("cert-template-select")) $("cert-template-select").value = tpl;
    document.querySelectorAll("#certificate-flip-wrap .certificate-sheet").forEach((s) => {
      s.className = s.classList.contains("cert-back")
        ? `certificate-sheet cert-theme-${tpl} cert-face cert-back`
        : `certificate-sheet cert-theme-${tpl} cert-face cert-front`;
    });
    const artHost = $("cert-bg-artwork");
    if (artHost) artHost.innerHTML = getCertArtworkSvg(tpl);
    const meta = CERT_TEMPLATE_META[tpl] || CERT_TEMPLATE_META["scholarship-royal"];
    if ($("cert-kicker")) $("cert-kicker").textContent = meta.kicker;
    if ($("cert-sub-text")) $("cert-sub-text").textContent = meta.subText;
    if ($("cert-extra-line")) $("cert-extra-line").textContent = meta.extraLine;
    if ($("cert-stamp")) $("cert-stamp").innerHTML = meta.stampHtml;
    return tpl;
  };
  const savedTpl = applyCertTemplateUI(localStorage.getItem("dt_cert_template") || "scholarship-royal");
  $("cert-template-select").addEventListener("change", (e) => {
    const tpl = applyCertTemplateUI(e.target.value);
    localStorage.setItem("dt_cert_template", tpl);
    if (state.activeCertResult) renderCertificate(state.activeCertResult);
    if (state.role === "admin") {
      api("/api/settings", { method: "PUT", body: JSON.stringify({ certificate_template: tpl }) }).catch(() => {});
    }
  });
  window.addEventListener("resize", debounce(() => {
    const activeFront = document.querySelector("#certificate-flip-wrap .cert-front");
    if (activeFront && activeFront.classList.contains("is-new-cert-active")) fitNewCertScale(activeFront);
    const modalWrap = $("fs-certificate-flip-wrap");
    if (modalWrap) fitNewCertScale(modalWrap);
  }, 120));

  $("cert-eligible-list").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-pick-cert]");
    if (!btn) return;
    const res = state.results.find((r) => r.id === Number(btn.dataset.pickCert));
    if (res) renderCertificate(res);
  });
  if ($("cert-search")) {
    $("cert-search").addEventListener("input", debounce(() => renderCertEligibleList(), 150));
  }
  $("btn-print-cert").addEventListener("click", triggerCertificatePrint);

  function openCertificatePreviewModal() {
    const wrap = $("certificate-flip-wrap");
    const body = $("cert-preview-modal-body");
    if (!wrap || !body || !state.activeCertResult) return;
    body.innerHTML = "";
    const stage = document.createElement("div");
    stage.className = "card-3d-stage";
    stage.id = "fs-cert-3d-stage";
    const cloneWrap = wrap.cloneNode(true);
    cloneWrap.querySelectorAll("[id]").forEach((el) => {
      if (el.closest("svg")) return;
      el.removeAttribute("id");
    });
    cloneWrap.id = "fs-certificate-flip-wrap";
    cloneWrap.classList.remove("side-back", "side-3d", "flipped-3d", "auto-spin-3d");
    cloneWrap.classList.add("side-front");
    cloneWrap.style.transform = "";
    cloneWrap.querySelectorAll(".certificate-sheet").forEach((s) => { s.style.display = ""; });
    stage.appendChild(cloneWrap);
    body.appendChild(stage);

    document.querySelectorAll("[data-fs-cert-side]").forEach((b) => {
      b.classList.toggle("active", b.dataset.fsCertSide === "front");
    });
    openModal("cert-preview-modal");
    requestAnimationFrame(() => fitNewCertScale(cloneWrap));
  }

  document.body.addEventListener("click", (e) => {
    const fsSide = e.target.closest("[data-fs-cert-side]");
    if (fsSide) {
      const side = fsSide.dataset.fsCertSide;
      document.querySelectorAll("[data-fs-cert-side]").forEach((b) => b.classList.toggle("active", b.dataset.fsCertSide === side));
      const wrap = $("fs-certificate-flip-wrap");
      const stage = $("fs-cert-3d-stage");
      if (wrap && stage) {
        wrap.classList.remove("side-front", "side-back", "side-3d", "flipped-3d", "auto-spin-3d", "flip-anim");
        wrap.style.transform = "";
        delete wrap.dataset.rotY;
        delete wrap.dataset.rotX;
        wrap.querySelectorAll(".certificate-sheet").forEach((s) => { s.style.display = ""; });
        wrap.classList.add(`side-${side}`);
        stage.classList.toggle("mode-3d", side === "3d");
      }
      return;
    }
    if (e.target.closest("#btn-fs-flip-cert")) {
      const wrap = $("fs-certificate-flip-wrap");
      if (wrap) {
        wrap.classList.remove("auto-spin-3d", "side-front", "side-back");
        wrap.style.transform = "";
        wrap.classList.toggle("flipped-3d");
      }
      return;
    }
    if (e.target.closest("#btn-fs-spin-cert")) {
      const wrap = $("fs-certificate-flip-wrap");
      const stage = $("fs-cert-3d-stage");
      if (wrap && stage) {
        const willSpin = !wrap.classList.contains("auto-spin-3d");
        wrap.style.transform = "";
        if (willSpin) {
          stage.classList.add("mode-3d");
          wrap.classList.remove("side-front", "side-back", "flipped-3d");
          wrap.classList.add("side-3d", "auto-spin-3d");
        } else {
          wrap.classList.remove("auto-spin-3d");
        }
      }
    }
  });

  // Convert any same-origin <img> into an embedded data:image/png URL so SVG foreignObject never taints canvas
  const inlineImageToDataUrl = (src) => new Promise((resolve) => {
    if (!src || src.startsWith("data:")) { resolve(src || ""); return; }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = img.naturalWidth || img.width || 200;
        c.height = img.naturalHeight || img.height || 200;
        c.getContext("2d").drawImage(img, 0, 0);
        resolve(c.toDataURL("image/png"));
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });

  // Pixel-identical 2x HiDPI PNG renderer directly from the active #certificate-sheet DOM
  async function downloadCertificatePng() {
    const res = state.activeCertResult;
    const sheet = $("certificate-sheet");
    if (!res || !sheet) return;

    const btn = $("btn-download-cert");
    if (btn) btn.disabled = true;
    try {
      // Capture exact live rendered dimensions so downloaded PNG matches preview 100% pixel-for-pixel
      const rect = sheet.getBoundingClientRect();
      const exportW = Math.round(rect.width || sheet.offsetWidth || 860);
      const exportH = Math.round(rect.height || sheet.offsetHeight || 610);
      const scale = Math.max(2, Math.min(3, Math.round(1920 / exportW)));

      const clone = sheet.cloneNode(true);
      clone.classList.remove("cert-face", "cert-front");
      clone.style.position = "relative";
      clone.style.margin = "0";
      clone.style.width = `${exportW}px`;
      clone.style.height = `${exportH}px`;
      clone.style.minHeight = `${exportH}px`;
      clone.style.maxWidth = `${exportW}px`;
      clone.style.boxSizing = "border-box";
      clone.style.boxShadow = "none";
      clone.style.transform = "none";
      clone.style.borderRadius = getComputedStyle(sheet).borderRadius || "0px";

      // Inline all <img> elements (Logo, ISO badge, Director Signature)
      const imgs = Array.from(clone.querySelectorAll("img"));
      await Promise.all(imgs.map(async (im) => {
        const src = im.getAttribute("src") || "";
        if (src && !src.startsWith("data:")) {
          const dataUri = await inlineImageToDataUrl(src);
          if (dataUri) im.setAttribute("src", dataUri);
        }
      }));

      // Collect all active CSS rules relevant to certificate rendering (excluding @media print)
      let cssText = "";
      for (const ss of Array.from(document.styleSheets)) {
        let rules;
        try { rules = ss.cssRules; } catch { continue; }
        if (!rules) continue;
        for (const r of Array.from(rules)) {
          if (r.type === CSSRule.MEDIA_RULE && /print/i.test(r.conditionText || "")) continue;
          const txt = r.cssText || "";
          if (
            txt.includes(".cert") ||
            txt.includes(".sign-line") ||
            txt.includes(".hidden") ||
            txt.includes(":root") ||
            txt.includes("data-theme")
          ) {
            cssText += txt + "\n";
          }
        }
      }
      const computedRootFont = getComputedStyle(sheet).fontFamily || "'Segoe UI', system-ui, -apple-system, sans-serif";
      cssText += `
        * { box-sizing: border-box; }
        html, body { margin: 0; padding: 0; font-family: ${computedRootFont}; }
        .hidden { display: none !important; }
      `;

      const safeCss = cssText.replace(/<\/style>/gi, "").replace(/\]\]>/g, "]]]]><![CDATA[>");
      const xhtml = new XMLSerializer().serializeToString(clone);
      const svgString = `<svg xmlns="http://www.w3.org/2000/svg" width="${exportW}" height="${exportH}" viewBox="0 0 ${exportW} ${exportH}">
        <foreignObject x="0" y="0" width="100%" height="100%">
          <div xmlns="http://www.w3.org/1999/xhtml" style="width:${exportW}px;height:${exportH}px;margin:0;padding:0;overflow:hidden;font-family:${computedRootFont.replace(/"/g, "'")};">
            <style><![CDATA[${safeCss}]]></style>
            ${xhtml}
          </div>
        </foreignObject>
      </svg>`;

      const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
      const svgObjectUrl = URL.createObjectURL(svgBlob);
      const canvas = document.createElement("canvas");
      canvas.width = exportW * scale;
      canvas.height = exportH * scale;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);

      try {
        await new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            ctx.drawImage(img, 0, 0, exportW, exportH);
            resolve();
          };
          img.onerror = (err) => reject(err);
          img.src = svgObjectUrl;
        });
      } finally {
        URL.revokeObjectURL(svgObjectUrl);
      }

      const safeName = (res.student_name || "Certificate").replace(/[^a-z0-9]+/gi, "_");
      const filename = `${safeName}_Certificate.png`;
      const dataUrl = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast("Certificate downloaded as PNG!", "success");
    } catch (err) {
      console.error("Certificate PNG export failed:", err);
      showToast("Could not export PNG. Try Print / PDF instead.", "error");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  if ($("btn-preview-cert")) $("btn-preview-cert").addEventListener("click", openCertificatePreviewModal);
  if ($("btn-download-cert")) $("btn-download-cert").addEventListener("click", downloadCertificatePng);
  if ($("btn-modal-download-cert")) $("btn-modal-download-cert").addEventListener("click", downloadCertificatePng);
  if ($("btn-modal-print-cert")) $("btn-modal-print-cert").addEventListener("click", () => {
    closeModal("cert-preview-modal");
    if ($("cert-preview-modal-body")) $("cert-preview-modal-body").innerHTML = "";
    triggerCertificatePrint();
  });
  if ($("btn-cert-print-both")) $("btn-cert-print-both").addEventListener("click", () => {
    closeModal("cert-print-choice-modal");
    executeCertificatePrint("both");
  });
  if ($("btn-cert-print-front")) $("btn-cert-print-front").addEventListener("click", () => {
    closeModal("cert-print-choice-modal");
    executeCertificatePrint("front");
  });
  if ($("btn-cert-print-back")) $("btn-cert-print-back").addEventListener("click", () => {
    closeModal("cert-print-choice-modal");
    executeCertificatePrint("back");
  });

  // Settings & Logo Upload & Backup
  $("set-logo-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $("set-logo-name").textContent = file.name;
    const dataUrl = await compressImageFile(file, 360);
    $("set-logo-data").value = dataUrl;
    $("set-logo-preview").innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="Logo" />`;
    $("set-logo-preview").dataset.lightboxSrc = dataUrl;
  });
  $("btn-clear-logo").addEventListener("click", () => {
    $("set-logo-data").value = "";
    $("set-logo-file").value = "";
    $("set-logo-name").textContent = "";
    $("set-logo-preview").innerHTML = `<img src="${DEFAULT_LOGO_URL}" alt="DIGITAL TECH" />`;
    $("set-logo-preview").dataset.lightboxSrc = "";
  });

  // Zero-Lag Signature Studio Modal (Auto-Crop, Tilt & Enhance)
  const sigState = { srcCanvas: null, rotateDeg: 0, tiltDeg: 0, processedUrl: "", rafId: 0 };

  function scheduleSignaturePreview() {
    if (!sigState.srcCanvas) return;
    if (sigState.rafId) cancelAnimationFrame(sigState.rafId);
    sigState.rafId = requestAnimationFrame(() => {
      sigState.rafId = 0;
      const threshold = Number($("sig-threshold").value || 205);
      const tiltDeg = Number($("sig-tilt").value || 0);
      sigState.tiltDeg = tiltDeg;
      $("sig-threshold-val").textContent = String(threshold);
      $("sig-tilt-val").textContent = String(tiltDeg);
      const url = processSignatureCanvas(sigState.srcCanvas, {
        threshold,
        inkMode: $("sig-ink-mode").value,
        bold: $("sig-bold-chk").checked,
        rotateDeg: sigState.rotateDeg,
        tiltDeg,
      });
      sigState.processedUrl = url;
      $("sig-preview-img").src = url;
      $("sig-preview-img").classList.remove("hidden");
      $("sig-preview-empty").classList.add("hidden");
      $("btn-sig-save").disabled = false;
    });
  }

  function openSignatureModal(fromIdCard = false) {
    sigState.srcCanvas = null;
    sigState.rotateDeg = 0;
    sigState.tiltDeg = 0;
    sigState.processedUrl = "";
    $("sig-file-input").value = "";
    $("sig-file-name").textContent = "Upload photo or scan of signature";
    $("sig-threshold").value = 205;
    $("sig-threshold-val").textContent = "205";
    $("sig-tilt").value = 0;
    $("sig-tilt-val").textContent = "0";
    $("sig-ink-mode").value = "blue";
    $("sig-bold-chk").checked = false;

    const showScope = fromIdCard && Boolean(state.activeProfileStudent);
    $("sig-scope-group").classList.toggle("hidden", !showScope);
    $("sig-save-scope").value = (showScope && state.idCardUi?.sigMode === "new") ? "student" : "default";

    const roll = state.activeProfileStudent?.roll_no;
    const customSig = showScope ? getStudentCustomSig(roll) : "";
    const savedSig = state.settings?.auth_signature || state.branding?.auth_signature || "";
    const existingSig = ($("sig-save-scope").value === "student" && customSig) ? customSig : savedSig;

    if (existingSig) {
      $("sig-preview-img").src = existingSig;
      $("sig-preview-img").classList.remove("hidden");
      $("sig-preview-empty").classList.add("hidden");
      $("btn-sig-save").disabled = false;
      sigState.processedUrl = existingSig;
      const img = new Image();
      img.onload = () => { sigState.srcCanvas = prepareSignatureCanvas(img, 380); };
      img.src = existingSig;
    } else {
      $("sig-preview-img").classList.add("hidden");
      $("sig-preview-empty").classList.remove("hidden");
      $("btn-sig-save").disabled = true;
    }
    $("btn-sig-remove").classList.toggle("hidden", !existingSig);
    openModal("signature-modal");
  }

  $("sig-file-input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $("sig-file-name").textContent = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        sigState.srcCanvas = prepareSignatureCanvas(img, 380);
        sigState.rotateDeg = 0;
        sigState.tiltDeg = 0;
        $("sig-tilt").value = 0;
        $("sig-tilt-val").textContent = "0";
        scheduleSignaturePreview();
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });

  $("sig-threshold").addEventListener("input", scheduleSignaturePreview);
  $("sig-tilt").addEventListener("input", scheduleSignaturePreview);
  $("btn-sig-tilt-reset").addEventListener("click", () => {
    $("sig-tilt").value = 0;
    sigState.tiltDeg = 0;
    $("sig-tilt-val").textContent = "0";
    scheduleSignaturePreview();
  });
  $("sig-ink-mode").addEventListener("change", scheduleSignaturePreview);
  $("sig-bold-chk").addEventListener("change", scheduleSignaturePreview);
  $("btn-sig-rotate-left").addEventListener("click", () => {
    sigState.rotateDeg -= 90;
    scheduleSignaturePreview();
  });
  $("btn-sig-rotate-right").addEventListener("click", () => {
    sigState.rotateDeg += 90;
    scheduleSignaturePreview();
  });

  $("btn-sig-save").addEventListener("click", async () => {
    if (!sigState.processedUrl) return;
    const scope = $("sig-save-scope")?.value || "default";
    try {
      if (scope === "student" && state.activeProfileStudent) {
        setStudentCustomSig(state.activeProfileStudent.roll_no, sigState.processedUrl);
        state.idCardUi = { ...(state.idCardUi || {}), sigMode: "new" };
        renderAdminIdCard();
        closeModal("signature-modal");
        showToast("Custom signature applied to this Student ID Card!", "success");
        return;
      }

      await api("/api/settings", {
        method: "PUT",
        invalidatePrefix: ["/api/settings", "/api/branding", "/api/dashboard"],
        body: JSON.stringify({ auth_signature: sigState.processedUrl }),
      });
      state.settings.auth_signature = sigState.processedUrl;
      state.branding.auth_signature = sigState.processedUrl;
      if ($("set-sign-preview")) {
        $("set-sign-preview").innerHTML = `<img src="${escapeHtml(sigState.processedUrl)}" alt="Signature" />`;
      }
      if (state.activeProfileStudent) {
        state.idCardUi = { ...(state.idCardUi || {}), sigMode: "saved" };
        renderAdminIdCard();
      }
      if (state.activeCertResult) renderCertificate(state.activeCertResult);
      closeModal("signature-modal");
      showToast("Signature saved as default & applied!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("btn-sig-remove").addEventListener("click", async () => {
    const scope = $("sig-save-scope")?.value || "default";
    try {
      if (scope === "student" && state.activeProfileStudent) {
        setStudentCustomSig(state.activeProfileStudent.roll_no, "");
        state.idCardUi = { ...(state.idCardUi || {}), sigMode: "saved" };
        renderAdminIdCard();
        closeModal("signature-modal");
        showToast("Custom student signature removed (reverted to default).", "info");
        return;
      }

      await api("/api/settings", {
        method: "PUT",
        invalidatePrefix: ["/api/settings", "/api/branding", "/api/dashboard"],
        body: JSON.stringify({ auth_signature: "" }),
      });
      state.settings.auth_signature = "";
      state.branding.auth_signature = "";
      if ($("set-sign-preview")) $("set-sign-preview").textContent = "Not Set";
      renderAdminIdCard();
      if (state.activeCertResult) renderCertificate(state.activeCertResult);
      closeModal("signature-modal");
      showToast("Saved signature removed.", "info");
    } catch (err) {
      showToast(err.message, "error");
    }
  });
  $("btn-backup-db").addEventListener("click", () => downloadWithAuth("/api/backup", "exam_backup.db"));

  $("btn-add-course").addEventListener("click", async () => {
    const name = $("set-new-course").value.trim();
    if (!name) { showToast("Enter a course or class name first.", "error"); return; }
    try {
      await api("/api/courses", { method: "POST", invalidatePrefix: ["/api/courses", "/api/dashboard"], body: JSON.stringify({ name }) });
      $("set-new-course").value = "";
      showToast(`Course "${name}" added!`, "success");
      await refreshCourses(true);
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("settings-courses-list").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-del-course]");
    if (!btn) return;
    const name = btn.dataset.delCourse;
    if (!(await confirmDialog("Remove Course / Class", `Remove "${name}" from selectable courses? Existing student records will keep their text.`))) return;
    try {
      await api(`/api/courses?name=${encodeURIComponent(name)}`, { method: "DELETE", invalidatePrefix: ["/api/courses", "/api/dashboard"] });
      showToast(`Course "${name}" removed.`, "info");
      await refreshCourses();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  async function copyApiKeyProtected(keyType, label) {
    const creds = await promptAdminCredentials(`Copy ${label} API Key`, "Admin username and password required to reveal and copy key");
    if (!creds) return;
    try {
      const res = await api("/api/ai-keys/reveal", {
        method: "POST",
        skipCacheInvalidate: true,
        body: JSON.stringify({ username: creds.username, password: creds.password, key_type: keyType }),
      });
      await copyToClipboard(res.key);
      showToast(`${label} API key copied to clipboard!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function removeApiKeyProtected(field, label) {
    const creds = await promptAdminCredentials(`Remove ${label} API Key`, "Admin username and password required to remove key");
    if (!creds) return;
    try {
      await api("/api/settings", {
        method: "PUT",
        invalidatePrefix: ["/api/settings", "/api/dashboard"],
        body: JSON.stringify({
          [field]: true,
          admin_username: creds.username,
          admin_password: creds.password,
        }),
      });
      showToast(`${label} API key removed.`, "info");
      await loadSettings();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  $("btn-get-gemini")?.addEventListener("click", () => {
    showToast("Create & copy your Gemini key in the new tab, then click Paste here!", "info");
  });
  $("btn-get-groq")?.addEventListener("click", () => {
    showToast("Create & copy your Groq key in the new tab, then click Paste here!", "info");
  });
  $("btn-paste-gemini")?.addEventListener("click", async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) { showToast("Clipboard is empty.", "error"); return; }
      if ($("set-gemini-key")) $("set-gemini-key").value = text;
      showToast("Gemini key pasted! Click Save Settings to apply.", "success");
    } catch {
      showToast("Please paste using Ctrl+V into the Gemini box.", "info");
    }
  });
  $("btn-paste-groq")?.addEventListener("click", async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) { showToast("Clipboard is empty.", "error"); return; }
      if ($("set-groq-key")) $("set-groq-key").value = text;
      showToast("Groq key pasted! Click Save Settings to apply.", "success");
    } catch {
      showToast("Please paste using Ctrl+V into the Groq box.", "info");
    }
  });

  $("btn-copy-gemini")?.addEventListener("click", () => copyApiKeyProtected("gemini", "Gemini"));
  $("btn-copy-groq")?.addEventListener("click", () => copyApiKeyProtected("groq", "Groq"));
  $("btn-remove-gemini")?.addEventListener("click", () => removeApiKeyProtected("remove_gemini_key", "Gemini"));
  $("btn-remove-groq")?.addEventListener("click", () => removeApiKeyProtected("remove_groq_key", "Groq"));

  let _savingSettings = false;
  $("settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (_savingSettings) return;
    _savingSettings = true;
    const saveBtn = $("settings-form").querySelector('button[type="submit"]');
    try {
      await withButtonLock(saveBtn, "Saving...", async () => {
        const newPwd = ($("set-new-password").value || "").trim();
        let adminCreds = {};
        if (newPwd) {
          const creds = await promptAdminCredentials("Confirm Admin Password Change", "Enter current admin username and password");
          if (!creds) return;
          adminCreds = { admin_username: creds.username, admin_password: creds.password };
        }
        await api("/api/settings", {
          method: "PUT",
          invalidatePrefix: ["/api/settings", "/api/branding", "/api/dashboard"],
          body: JSON.stringify({
            ...adminCreds,
            institute_name: $("set-institute").value,
            software_title: $("set-title").value,
            institute_tagline: $("set-tagline") ? $("set-tagline").value : "",
            institute_logo: $("set-logo-data").value,
            exam_duration_minutes: $("set-duration").value,
            pass_percentage: $("set-pass").value,
            questions_per_exam: $("set-q-limit").value,
            negative_marking: $("set-neg").value,
            certificate_prefix: $("set-cert-prefix").value,
            exam_pin: $("set-exam-pin").value,
            cert_sign_left: $("set-sign-left") ? $("set-sign-left").value : "Controller of Examinations",
            cert_sign_right: $("set-sign-right") ? $("set-sign-right").value : "Director / Principal",
            shuffle_questions: $("set-shuffle-q").checked ? "1" : "0",
            shuffle_options: $("set-shuffle-opt").checked ? "1" : "0",
            lock_previous_questions: $("set-lock-prev").checked ? "1" : "0",
            require_answer_before_next: $("set-req-ans").checked ? "1" : "0",
            new_password: newPwd,
          }),
        });
        $("set-new-password").value = "";
        showToast("Settings saved!", "success");
        loadSettings().catch(() => {});
        loadDashboard().catch(() => {});
      });
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      _savingSettings = false;
    }
  });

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
    if (state.exam && state.exam.attemptId) saveExamDraft();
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
    if (state.exam && state.exam.attemptId) saveExamDraft();
  });
  window.addEventListener("beforeunload", () => {
    if (state.exam && state.exam.attemptId) saveExamDraft();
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

  if (state.token && state.role) {
    enterSession();
  }
  updateNetStatusPill();
});
