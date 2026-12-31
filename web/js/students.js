/**
 * Student CRUD, instant search, bulk delete, profile modal, and ID card tab.
 * @typedef {import("./contracts.js").StudentRecord} StudentRecord
 */
import {
  state, $, escapeHtml, copyToClipboard, api, getCachedApi, setCachedApi,
  fetchSWR, invalidateApiCache, withButtonLock, setBtnLoading, downloadWithAuth,
  showToast, confirmDialog, openModal, closeModal, debounce, compressImageFile,
  openLightbox, promptAdminCredentials, generateStudentPassword, renderAuditLogsHtml,
  navSeq, studentPhotoCache, renderTableSkeleton, showPhoneRequiredPopup,
  initDobPicker, setDobPickerValue, showStudentExistsPopup,
} from "./utils.js";
import { getBrandInitials, refreshCourses, fillCourseSelect } from "./branding.js";
import { emptyStateSvg } from "./illustrations.js";
import { renderStudentIdCardHtml, getStudentCustomSig } from "./signature.js";
import { openStudentExportStudio, openQuestionExportStudio } from "./export-studio.js";

const _studentPhotoCache = studentPhotoCache;
const _STUDENTS_BATCH_SIZE = 30;
let _studentsLazyObserver = null;

let _actions = {};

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

export function syncStudentBulkUi() {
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
      <td><code>${escapeHtml(s.reg_type === "scholarship" ? (s.reg_no || s.roll_no || "-") : (s.roll_no || s.reg_no || "-"))}</code></td>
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

export function renderStudentsTable(list) {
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

export async function loadStudents(query = "", reqSeq = null) {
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
    isStale: () => (reqSeq !== null && reqSeq !== navSeq.view) || _studentsMutationSeq !== mutSeq,
    onLoading: () => {
      if (!state.students.length) renderTableSkeleton($("students-tbody"), 7, 4);
    },
  });
}

export function switchAdminProfileTab(tab) {
  const isId = tab === "idcard";
  document.querySelectorAll("[data-admin-profile-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.adminProfileTab === tab);
  });
  $("admin-student-profile-body").classList.toggle("hidden", isId);
  $("admin-student-idcard-body").classList.toggle("hidden", !isId);
}

export function renderAdminIdCard() {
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

export async function openAdminStudentProfile(studentId) {
  const mySeq = ++navSeq.profileModal;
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
          <p class="muted">Reg No: <code>${escapeHtml(cachedStu.reg_type === "scholarship" ? (cachedStu.reg_no || cachedStu.roll_no || "-") : (cachedStu.roll_no || cachedStu.reg_no || "-"))}</code> &bull; ${escapeHtml(cachedStu.course)} &bull; Mobile: ${escapeHtml(cachedStu.mobile)}</p>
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
    if (mySeq !== navSeq.profileModal) return;
    if (cachedStu) {
      const skel = $("admin-student-profile-body")?.querySelector(".stack-sm");
      if (skel) skel.innerHTML = `<div class="empty-state">${escapeHtml(err?.message || "Could not load exam history. Please try again.")}</div>`;
    } else {
      showToast(err?.message || "Could not load student profile.", "error");
    }
    return;
  }
  if (mySeq !== navSeq.profileModal) return;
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
        <p class="muted">Reg No: <code>${escapeHtml(s.reg_type === "scholarship" ? (s.reg_no || s.roll_no || "-") : (s.roll_no || s.reg_no || "-"))}</code> &bull; ${escapeHtml(s.course)} &bull; Mobile: ${escapeHtml(s.mobile)}</p>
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

export function computeNextLocalRegNo() {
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

function setAdminRegType(type, currentVal = "", preserveIncompatible = false) {
  const mode = type === "scholarship" ? "scholarship" : "course";
  const isScholarship = mode === "scholarship";
  if ($("stu-reg-type")) $("stu-reg-type").value = mode;
  document.querySelectorAll("[data-stu-type-btn]").forEach((btn) => {
    const active = btn.dataset.stuTypeBtn === mode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-pressed", active ? "true" : "false");
  });
  $("stu-reg-no-group")?.classList.toggle("hidden", !isScholarship);
  $("stu-roll-group")?.classList.toggle("hidden", isScholarship);
  if ($("stu-roll")) {
    $("stu-roll").required = !isScholarship;
    if (isScholarship) $("stu-roll").value = "";
  }
  $("stu-scholarship-fields")?.classList.toggle("hidden", !isScholarship);
  if ($("stu-course-label")) {
    $("stu-course-label").textContent = isScholarship ? "Class *" : "Course *";
  }
  fillCourseSelect("stu-course", mode, currentVal, preserveIncompatible);
  ["stu-qualification", "stu-marks", "stu-passing-year"].forEach((id) => {
    const el = $(id);
    if (el) el.required = isScholarship;
  });
}

export async function openStudentModal(student = null) {
  $("student-form").reset();
  if (!state.courses.length) {
    refreshCourses(true).catch(() => {});
  }
  const regType = student?.reg_type === "scholarship" ? "scholarship" : "course";
  setAdminRegType(regType, student ? student.course : "", Boolean(student));
  setDobPickerValue("stu-dob", "stu-dob-day", "stu-dob-month", "stu-dob-year", student?.dob || "");
  if ($("stu-gender")) $("stu-gender").value = student?.gender || "";
  if ($("stu-qualification")) $("stu-qualification").value = student?.last_qualification || "";
  if ($("stu-marks")) $("stu-marks").value = student?.qualification_marks || "";
  if ($("stu-passing-year")) $("stu-passing-year").value = student?.passing_year || "";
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


/**
 * Initialize student management event listeners.
 * @param {Record<string, Function>} actions
 */
export function initStudents(actions = {}) {
  _actions = actions;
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

  initDobPicker("stu-dob", "stu-dob-day", "stu-dob-month", "stu-dob-year");
  document.querySelectorAll("[data-stu-type-btn]").forEach((btn) => {
    btn.addEventListener("click", () => setAdminRegType(btn.dataset.stuTypeBtn));
  });
  setAdminRegType("course");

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
    const regType = $("stu-reg-type")?.value === "scholarship" ? "scholarship" : "course";
    const rollNoVal = regType === "course" ? ($("stu-roll")?.value || "").trim() : "";
    if (regType === "course" && !rollNoVal) {
      showToast("Please enter a Registration Number for Course students.", "error");
      $("stu-roll")?.focus();
      return;
    }
    const regNoVal = regType === "scholarship" ? ($("stu-reg-no") ? $("stu-reg-no").value : "") : "";
    const dobVal = $("stu-dob")?.value || "";
    if (regType === "scholarship" && !dobVal) {
      showToast("Please select complete Date of Birth (Day, Month, and Year).", "error");
      return;
    }
    const submitBtn = $("student-form").querySelector('button[type="submit"]');
    await withButtonLock(submitBtn, "Saving...", async () => {
      setBtnLoading(submitBtn, true, id ? "Updating..." : "Registering...");
      try {
        const saved = await api(id ? `/api/students/${id}` : "/api/students", {
          method: id ? "PUT" : "POST",
          skipCacheInvalidate: true,
          body: JSON.stringify({
            student_name: $("stu-name").value,
            father_name: $("stu-father").value,
            mobile: rawMobile,
            roll_no: rollNoVal,
            reg_no: regNoVal,
            course: $("stu-course").value,
            batch: $("stu-batch").value,
            reg_type: regType,
            dob: dobVal,
            gender: $("stu-gender")?.value || "",
            last_qualification: regType === "scholarship" ? ($("stu-qualification")?.value || "") : "",
            qualification_marks: regType === "scholarship" ? ($("stu-marks")?.value || "") : "",
            passing_year: regType === "scholarship" ? ($("stu-passing-year")?.value || "") : "",
            photo: $("stu-photo").value,
            password: pwdVal,
          }),
        });
        const savedStu = saved?.student || {
          id: saved?.id || Number(id),
          student_name: $("stu-name").value.trim(),
          father_name: $("stu-father").value.trim(),
          mobile: rawMobile,
          roll_no: rollNoVal,
          reg_no: regType === "scholarship" ? (saved?.reg_no || regNoVal.trim().toUpperCase()) : "",
          course: $("stu-course").value.trim(),
          batch: $("stu-batch").value.trim(),
          reg_type: regType,
          dob: dobVal,
          gender: $("stu-gender")?.value || "",
          last_qualification: regType === "scholarship" ? ($("stu-qualification")?.value || "") : "",
          qualification_marks: regType === "scholarship" ? ($("stu-marks")?.value || "") : "",
          passing_year: regType === "scholarship" ? ($("stu-passing-year")?.value || "") : "",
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
        if (err?.code === "DUPLICATE_STUDENT") {
          showStudentExistsPopup(err.message, err.data?.existing_reg_no || "");
        } else {
          showToast(err.message, "error");
        }
      } finally {
        setBtnLoading(submitBtn, false);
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
          const removedKeys = new Set();
          state.students.forEach((s) => {
            if (!idSet.has(Number(s.id))) return;
            if (s.reg_no) removedKeys.add(String(s.reg_no).trim());
            if (s.roll_no) removedKeys.add(String(s.roll_no).trim());
          });
          _studentsMutationSeq++;
          state.students = state.students.filter((s) => !idSet.has(Number(s.id)));
          ids.forEach((id) => {
            _studentPhotoCache.delete(id);
            _selectedStudentIds.delete(id);
          });
          setCachedApi("/api/students?include_photos=0", state.students);
          invalidateApiCache("/api/students?compact=1");
          invalidateApiCache("/api/dashboard");
          invalidateApiCache("/api/results");
          if (Array.isArray(state.results) && removedKeys.size) {
            state.results = state.results.filter((r) => !removedKeys.has(String(r.roll_no || "").trim()));
          }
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
        const delStu = state.students.find((s) => Number(s.id) === delId);
        const delKeys = new Set([delStu?.reg_no, delStu?.roll_no].map((v) => String(v || "").trim()).filter(Boolean));
        state.students = state.students.filter((s) => Number(s.id) !== delId);
        _studentPhotoCache.delete(delId);
        _selectedStudentIds.delete(delId);
        setCachedApi("/api/students?include_photos=0", state.students);
        invalidateApiCache("/api/students?compact=1");
        invalidateApiCache("/api/dashboard");
        invalidateApiCache("/api/results");
        if (Array.isArray(state.results) && delKeys.size) {
          state.results = state.results.filter((r) => !delKeys.has(String(r.roll_no || "").trim()));
        }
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


}
