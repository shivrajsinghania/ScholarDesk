import { $, api, escapeHtml, state } from "./utils.js";

export const DEFAULT_CERT_EMBLEM_SVG = `
  <svg class="cert-emblem" viewBox="0 0 64 64" fill="none">
    <circle cx="32" cy="32" r="28" stroke="#b45309" stroke-width="2.5" stroke-dasharray="4 3"/>
    <circle cx="32" cy="32" r="22" fill="#fef3c7" stroke="#b45309" stroke-width="1.5"/>
    <path d="M32 16l4.5 9.2 10.1 1.5-7.3 7.1 1.7 10.1L32 39.1l-9 4.8 1.7-10.1-7.3-7.1 10.1-1.5L32 16z" fill="#b45309"/>
  </svg>
`;

export function getBrandInitials(name, fallback = "ES") {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return fallback;
}

export function applyLogoBranding(logoDataUrl, instituteName = "") {
  const initials = escapeHtml(
    getBrandInitials(instituteName || state.branding?.institute_name || state.settings?.institute_name, "ES")
  );
  document.querySelectorAll(".brand-logo-slot").forEach((el) => {
    el.innerHTML = logoDataUrl ? `<img src="${escapeHtml(logoDataUrl)}" alt="Logo" />` : initials;
  });
  const certLogo = $("cert-logo-slot");
  if (certLogo) {
    certLogo.innerHTML = logoDataUrl
      ? `<img src="${escapeHtml(logoDataUrl)}" alt="Institute Logo" style="width:64px;height:64px;object-fit:contain;border-radius:8px;" />`
      : DEFAULT_CERT_EMBLEM_SVG;
  }
}

export function applyGlobalBranding(b = {}) {
  state.branding = { ...state.branding, ...b };
  const instName = b.institute_name || state.settings?.institute_name || "";
  const swTitle = b.software_title || state.settings?.software_title || "Exam Suite";
  const tagline = b.institute_tagline ?? state.settings?.institute_tagline ?? "";
  const logo = b.institute_logo ?? state.settings?.institute_logo ?? "";
  const tpl = b.certificate_template || state.settings?.certificate_template || localStorage.getItem("dt_cert_template") || "classic-gold";

  if (instName) {
    $("login-institute-name").textContent = instName;
    $("cert-institute").textContent = instName;
  }
  if (swTitle) {
    $("login-software-title").textContent = swTitle;
    $("sidebar-title").textContent = swTitle;
    $("stu-shell-title").textContent = swTitle;
    document.title = swTitle;
  }
  if ($("sidebar-subtitle")) {
    $("sidebar-subtitle").textContent = instName || "Control Panel";
  }
  if ($("cert-tagline")) {
    $("cert-tagline").textContent = tagline;
    $("cert-tagline").classList.toggle("hidden", !tagline);
  }
  if ($("cert-sign-left-label")) {
    $("cert-sign-left-label").textContent = b.cert_sign_left || state.settings?.cert_sign_left || "Controller of Examinations";
  }
  if ($("cert-sign-right-label")) {
    $("cert-sign-right-label").textContent = b.cert_sign_right || state.settings?.cert_sign_right || "Director / Principal";
  }
  if ($("default-admin-hint") && typeof b.is_default_admin === "boolean") {
    $("default-admin-hint").classList.toggle("hidden", !b.is_default_admin);
  }
  if ($("reg-pin-group") && typeof b.requires_exam_pin === "boolean") {
    $("reg-pin-group").classList.toggle("hidden", !b.requires_exam_pin);
  }
  if ($("stu-pin-group") && typeof b.requires_exam_pin === "boolean") {
    $("stu-pin-group").classList.toggle("hidden", !b.requires_exam_pin);
  }
  if (tpl && $("cert-template-select")) {
    $("cert-template-select").value = tpl;
    $("certificate-sheet").className = `certificate-sheet cert-theme-${tpl}`;
  }
  applyLogoBranding(logo, instName);
}

const systemMedia = window.matchMedia("(prefers-color-scheme: dark)");

export function applyTheme(mode) {
  localStorage.setItem("dt_theme", mode);
  const resolved = mode === "system" ? (systemMedia.matches ? "dark" : "light") : mode;
  document.documentElement.setAttribute("data-theme", resolved);
  document.querySelectorAll(".theme-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.themeSet === mode);
  });
}

export function initTheme() {
  const saved = localStorage.getItem("dt_theme") || "system";
  applyTheme(saved);
  systemMedia.addEventListener("change", () => {
    if ((localStorage.getItem("dt_theme") || "system") === "system") applyTheme("system");
  });
  document.querySelectorAll(".theme-btn").forEach((btn) => {
    btn.addEventListener("click", () => applyTheme(btn.dataset.themeSet));
  });
}

export function startClock() {
  const update = () => {
    $("live-clock").textContent = new Date().toLocaleString("en-IN", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
  };
  update();
  setInterval(update, 1000);
}

export async function refreshCourses() {
  try {
    const data = await api("/api/courses");
    const list = data.courses || [];
    state.courses = list;

    const fillSelect = (selId, currentVal = "") => {
      const sel = $(selId);
      if (!sel) return;
      const prev = currentVal || sel.value;
      sel.innerHTML = `<option value="">Select Course / Class</option>` + list.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
      if (prev && !list.includes(prev)) {
        sel.innerHTML += `<option value="${escapeHtml(prev)}">${escapeHtml(prev)}</option>`;
      }
      if (prev) sel.value = prev;
    };
    fillSelect("stu-course");
    fillSelect("reg-stu-course");
    fillSelect("self-stu-course");

    const chips = $("settings-courses-list");
    if (chips) {
      chips.innerHTML = list.length
        ? list.map((c) => `<span class="course-chip">${escapeHtml(c)} <button type="button" data-del-course="${escapeHtml(c)}" title="Remove course" aria-label="Remove ${escapeHtml(c)}">&times;</button></span>`).join("")
        : `<span class="muted small">No courses added yet.</span>`;
    }
  } catch {}
}

export async function refreshSubjects() {
  try {
    const data = await api("/api/subjects");
    const list = data.subjects || [];
    state.subjects = list;
    state.subjectCounts = data.counts || {};
    state.subjectMarks = data.marks || {};

    const filterSel = $("question-filter-subject");
    const currFilter = filterSel.value || "ALL";
    filterSel.innerHTML = `<option value="ALL">All Subjects</option>` + list.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)} (${state.subjectCounts[s] || 0})</option>`).join("");
    filterSel.value = list.includes(currFilter) || currFilter === "ALL" ? currFilter : "ALL";

    const qModalSel = $("q-subject");
    const currQSubj = qModalSel.value;
    qModalSel.innerHTML = `<option value="">Select Subject</option>` + list.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    if (list.includes(currQSubj)) qModalSel.value = currQSubj;

    const aiSel = $("ai-subject");
    const currAiSubj = aiSel.value;
    aiSel.innerHTML = list.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    if (list.includes(currAiSubj)) aiSel.value = currAiSubj;

    const examSel = $("exam-subject-select");
    const currExam = examSel.value || "ALL";
    const activeSubjects = list.filter((s) => (state.subjectCounts[s] || 0) > 0);
    examSel.innerHTML = `<option value="ALL">All Subjects</option>` + activeSubjects.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)} (${state.subjectCounts[s]})</option>`).join("");
    examSel.value = activeSubjects.includes(currExam) || currExam === "ALL" ? currExam : "ALL";
  } catch {
    // Ignore when logged out
  }
}
