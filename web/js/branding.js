import { $, api, escapeHtml, getCachedApi, state } from "./utils.js";
import { CERT_TEMPLATE_META, getCertArtworkSvg, normalizeCertTemplate } from "./cert-templates.js";

export const DEFAULT_LOGO_URL = "/assets/digital-tech-logo.jpg";
export const INSTITUTE_ADDRESS = "Simli, Opposite SBI Bank, Maharani Mandir Lane, Patna City, Patna-8";
export const INSTITUTE_PHONE = "9504977955";
export const INSTITUTE_DIRECTOR = "Suraj Kumar Jaiswal";

export const ISO_BADGE_SVG = `
  <svg class="iso-seal-svg" viewBox="0 0 80 80" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="ISO 9001:2015 Certified">
    <circle cx="40" cy="40" r="37" fill="#ffffff" stroke="#1d4ed8" stroke-width="2.5"/>
    <circle cx="40" cy="40" r="32" fill="#eff6ff" stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="3.5 2"/>
    <text x="40" y="23" text-anchor="middle" font-size="5.2" font-weight="800" fill="#0f2354" letter-spacing="0.4">QUALITY MGMT</text>
    <text x="40" y="42" text-anchor="middle" font-size="15.5" font-weight="900" fill="#1d4ed8">ISO</text>
    <text x="40" y="53.5" text-anchor="middle" font-size="8" font-weight="800" fill="#0f2354">9001:2015</text>
    <text x="40" y="64" text-anchor="middle" font-size="5.5" font-weight="800" fill="#b45309" letter-spacing="0.5">CERTIFIED</text>
  </svg>
`;

export function formatInstituteSplit(rawName = "", fallbackSub = "COMPUTER TRAINING CENTRE") {
  const clean = String(rawName || "").trim();
  if (!clean || clean === "My Educational Institute") {
    return { main: "DIGITAL TECH", sub: fallbackSub };
  }
  const m = /^(digital\s*tech)\s+(.+)$/i.exec(clean);
  if (m) {
    return { main: m[1].toUpperCase(), sub: m[2].trim().toUpperCase() };
  }
  if (/^digital\s*tech$/i.test(clean)) {
    return { main: "DIGITAL TECH", sub: fallbackSub };
  }
  return { main: clean, sub: "" };
}

export function getEffectiveLogoUrl(customLogo) {
  return customLogo && String(customLogo).trim() ? String(customLogo).trim() : DEFAULT_LOGO_URL;
}

export function getBrandInitials(name, fallback = "DT") {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return fallback;
}

let lastAppliedLogoSrc = "";

export function getCachedBranding() {
  try {
    const raw = localStorage.getItem("dt_branding_cache");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function applyLogoBranding(logoDataUrl, instituteName = "") {
  const src = getEffectiveLogoUrl(logoDataUrl);
  const alt = escapeHtml(instituteName || "DIGITAL TECH");
  if (src !== lastAppliedLogoSrc) {
    lastAppliedLogoSrc = src;
    document.querySelectorAll(".brand-logo-slot").forEach((el) => {
      el.innerHTML = `<img src="${escapeHtml(src)}" alt="${alt}" decoding="async" />`;
    });
  }
  const certLogo = $("cert-logo-slot");
  if (certLogo) {
    certLogo.innerHTML = `<img src="${escapeHtml(src)}" alt="${alt}" class="cert-inst-logo" decoding="async" />`;
  }
}

export function applyGlobalBranding(b = {}) {
  b = (b && typeof b === "object") ? b : {};
  state.branding = { ...state.branding, ...b };
  try {
    localStorage.setItem("dt_branding_cache", JSON.stringify(state.branding));
  } catch {}
  const rawInst = b.institute_name || state.settings?.institute_name || "";
  const instName = (!rawInst || rawInst === "My Educational Institute") ? "DIGITAL TECH" : rawInst;
  const tagline = b.institute_tagline ?? state.settings?.institute_tagline ?? "";
  const logo = b.institute_logo ?? state.settings?.institute_logo ?? "";
  const tpl = b.certificate_template || state.settings?.certificate_template || localStorage.getItem("dt_cert_template") || "classic-gold";

  const split = formatInstituteSplit(instName, "COMPUTER TRAINING CENTRE");
  const subLabel = split.sub || tagline || "COMPUTER TRAINING CENTRE";

  if ($("login-software-title")) $("login-software-title").textContent = split.main;
  if ($("login-institute-name")) $("login-institute-name").textContent = subLabel;
  if ($("login-showcase-institute")) $("login-showcase-institute").textContent = split.main;
  if ($("dash-hero-institute")) $("dash-hero-institute").textContent = instName;
  if ($("admin-showcase-institute")) $("admin-showcase-institute").textContent = split.main;

  if ($("sidebar-title")) $("sidebar-title").textContent = split.main;
  if ($("sidebar-subtitle")) $("sidebar-subtitle").textContent = subLabel;
  if ($("stu-shell-title")) $("stu-shell-title").textContent = instName;
  if ($("admin-gate-title")) $("admin-gate-title").textContent = instName;
  document.title = (!instName || instName.toUpperCase() === "DIGITAL TECH") ? "Digital Tech MCQ" : instName;

  if ($("cert-institute")) $("cert-institute").textContent = split.main;
  if ($("cert-institute-sub")) $("cert-institute-sub").textContent = subLabel;

  if ($("login-showcase-tagline")) {
    $("login-showcase-tagline").textContent = tagline || "Interactive Computerized Assessment & Certification Platform";
  }
  if ($("dash-hero-tagline")) {
    $("dash-hero-tagline").textContent = tagline || "Interactive MCQ Examination, AI Question Studio & Online Portal";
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
    const safeTpl = normalizeCertTemplate(tpl);
    $("cert-template-select").value = safeTpl;
    document.querySelectorAll("#certificate-flip-wrap .certificate-sheet").forEach((sheet) => {
      const isBack = sheet.classList.contains("cert-back");
      sheet.className = isBack
        ? `certificate-sheet cert-theme-${safeTpl} cert-face cert-back`
        : `certificate-sheet cert-theme-${safeTpl} cert-face cert-front`;
    });
    const artHost = $("cert-bg-artwork");
    if (artHost) artHost.innerHTML = getCertArtworkSvg(safeTpl);
    const meta = CERT_TEMPLATE_META[safeTpl] || CERT_TEMPLATE_META["scholarship-royal"];
    if (meta) {
      if ($("cert-kicker")) $("cert-kicker").textContent = meta.kicker;
      if ($("cert-sub-text")) $("cert-sub-text").textContent = meta.subText;
      if ($("cert-extra-line")) $("cert-extra-line").textContent = meta.extraLine;
      if ($("cert-stamp")) $("cert-stamp").innerHTML = meta.stampHtml;
    }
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
  const el = $("live-clock");
  if (!el) return;
  const update = () => {
    el.textContent = new Date().toLocaleString("en-IN", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
  };
  update();
  setInterval(update, 1000);
}

export function fillCourseSelect(selId, regMode = "course", currentVal = "", preserveIncompatible = false) {
  const sel = $(selId);
  if (!sel) return;
  const isScholarship = regMode === "scholarship";
  const targetType = isScholarship ? "class" : "course";
  const list = Array.isArray(state.courses) ? state.courses : [];
  const types = state.courseTypes && typeof state.courseTypes === "object" ? state.courseTypes : {};
  const filtered = list.filter((c) => (types[c] || "course") === targetType);
  const placeholder = isScholarship ? "Select Class" : "Select Course";
  const candidate = currentVal || sel.value;
  sel.innerHTML = `<option value="">${placeholder}</option>` + filtered.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("");
  if (candidate && filtered.includes(candidate)) {
    sel.value = candidate;
  } else if (preserveIncompatible && currentVal) {
    const opt = document.createElement("option");
    opt.value = currentVal;
    opt.textContent = currentVal;
    sel.appendChild(opt);
    sel.value = currentVal;
  } else {
    sel.value = "";
  }
}

export function renderCoursesList(list = [], courseTypes = null) {
  const safeList = Array.isArray(list) ? list : [];
  state.courses = safeList;
  if (courseTypes && typeof courseTypes === "object") {
    state.courseTypes = { ...courseTypes };
  } else if (!state.courseTypes || typeof state.courseTypes !== "object") {
    state.courseTypes = {};
  }

  fillCourseSelect("stu-course", $("stu-reg-type")?.value === "scholarship" ? "scholarship" : "course");
  fillCourseSelect("reg-stu-course", $("reg-stu-type")?.value === "scholarship" ? "scholarship" : "course");
  fillCourseSelect("self-stu-course", "course");

  const chips = $("settings-courses-list");
  if (chips) {
    if (!safeList.length) {
      chips.innerHTML = `<span class="muted small">No courses or classes added yet.</span>`;
    } else {
      const courseItems = safeList.filter((c) => (state.courseTypes[c] || "course") !== "class");
      const classItems = safeList.filter((c) => state.courseTypes[c] === "class");
      const renderGroup = (title, items) => `
        <div class="courses-group-block">
          <div class="courses-group-label">${escapeHtml(title)} (${items.length})</div>
          <div class="course-chips">
            ${items.length
              ? items.map((c) => `<span class="course-chip">${escapeHtml(c)} <button type="button" data-del-course="${escapeHtml(c)}" title="Remove" aria-label="Remove ${escapeHtml(c)}">&times;</button></span>`).join("")
              : `<span class="muted small">None added yet.</span>`}
          </div>
        </div>
      `;
      chips.innerHTML = renderGroup("Courses", courseItems) + renderGroup("Classes (Scholarship)", classItems);
    }
  }
  const showcaseCourses = $("login-courses-showcase");
  if (showcaseCourses) {
    showcaseCourses.innerHTML = safeList.slice(0, 6).map((c) => `<span class="showcase-course-pill">${escapeHtml(c)}</span>`).join("");
    showcaseCourses.classList.toggle("hidden", !safeList.length);
  }
}

export async function refreshCourses(force = false) {
  try {
    let data = await api("/api/courses", { freshMs: force ? 0 : 60_000, silent: !force });
    if (data && !data.course_types && navigator.onLine) {
      data = await api("/api/courses", { freshMs: 0, silent: true });
    }
    renderCoursesList(data.courses || [], data.course_types || null);
  } catch {}
}

function _applySubjectsData(data) {
  if (!data) return;
  const list = data.subjects || [];
  state.subjects = list;
  state.subjectCounts = data.counts || {};
  state.subjectMarks = data.marks || {};
  state.subjectCategories = data.categories || {};

  const filterSel = $("question-filter-subject");
  if (filterSel) {
    const currFilter = filterSel.value || "ALL";
    filterSel.innerHTML = `<option value="ALL">All Subjects</option>` + list.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)} (${state.subjectCounts[s] || 0})</option>`).join("");
    filterSel.value = list.includes(currFilter) || currFilter === "ALL" ? currFilter : "ALL";
  }

  const qModalSel = $("q-subject");
  if (qModalSel) {
    const currQSubj = qModalSel.value;
    qModalSel.innerHTML = `<option value="">Select Subject</option>` + list.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    if (list.includes(currQSubj)) qModalSel.value = currQSubj;
  }

  const aiSel = $("ai-subject");
  if (aiSel) {
    const currAiSubj = aiSel.value;
    aiSel.innerHTML = list.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
    if (list.includes(currAiSubj)) aiSel.value = currAiSubj;
  }

  const examSel = $("exam-subject-select");
  if (examSel) {
    const currExam = examSel.value || "ALL";
    const activeSubjects = list.filter((s) => (state.subjectCounts[s] || 0) > 0);
    examSel.innerHTML = `<option value="ALL">All Subjects</option>` + activeSubjects.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)} (${state.subjectCounts[s]})</option>`).join("");
    examSel.value = activeSubjects.includes(currExam) || currExam === "ALL" ? currExam : "ALL";
  }
}

export async function refreshSubjects(force = false) {
  try {
    if (!force && !state.subjects.length) {
      const cached = getCachedApi("/api/subjects", 1_800_000);
      if (cached) _applySubjectsData(cached);
    }
    const data = await api("/api/subjects", { freshMs: force ? 0 : 45_000, silent: !force });
    _applySubjectsData(data);
  } catch {}
}
