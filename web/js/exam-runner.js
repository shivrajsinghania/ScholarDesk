/**
 * Exam subject picker, availability checks, instructions, timer, anti-cheat, draft persistence & submission.
 * @typedef {import("./contracts.js").SubjectsResponse} SubjectsResponse
 */
import { t } from "./i18n.js";
import { getSubjectCount } from "./contracts.js";
import {
  state, $, escapeHtml, api, getCachedApi, setCachedApi, invalidateApiCache,
  withButtonLock, setBtnLoading, showToast, confirmDialog, navSeq,
} from "./utils.js";
import { refreshSubjects } from "./branding.js";
import { emptyStateSvg, inferSubjectCategory, getSubjectVisual } from "./illustrations.js";
import { formatRichText } from "./math-format.js";

let _actions = {};

export function showExamPanel(panelId) {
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

export function resetExamState() {
  if (state.exam.timerId) {
    clearInterval(state.exam.timerId);
    state.exam.timerId = null;
  }
  state.exam.isStarting = false;
  state.exam.attemptId = "";
  state.exam.student = null;
  state.exam.subject = "";
  state.exam.questions = [];
  state.exam.answers = {};
  state.exam.optionMaps = {};
  state.exam.currentIndex = 0;
  state.exam.remainingSeconds = 0;
  state.exam.tabSwitches = 0;
  document.body.classList.remove("exam-live-active");
  showExamPanel("exam-setup-panel");
}

export function renderExamSubjectCards() {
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

  _actions.renderStreamPills("exam-stream-pills", state.examStreamFilter || "all", activeSubjects, true);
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

export function populateExamStudentDropdown(list) {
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

export function isExamBeyondSetup() {
  const inst = $("exam-instructions-panel");
  const run = $("exam-runner-panel");
  return Boolean(
    state.exam.timerId ||
    state.exam.isStarting ||
    (inst && !inst.classList.contains("hidden")) ||
    (run && !run.classList.contains("hidden"))
  );
}

export async function initExamSetup(reqSeq = null, forceResetToSetup = false) {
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
  if (reqSeq !== null && reqSeq !== navSeq.view) return;
  if (isExamBeyondSetup()) return;

  renderExamSubjectCards();
}

export async function updateExamAvailability() {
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
    const avail = getSubjectCount(state, subject);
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

export function goToInstructions() {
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

export function buildOptionMaps() {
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

export function getExamDraftKey(rollNo) {
  const clean = String(rollNo || state.studentUser?.roll_no || state.exam?.student?.roll_no || "").trim().toUpperCase();
  return clean ? `dt_exam_draft_${clean}` : "";
}

export function saveExamDraft() {
  try {
    const stuKey = state.exam?.student?.reg_no || state.exam?.student?.roll_no || "";
    if (!state.exam || !state.exam.attemptId || !stuKey || !state.exam.questions?.length) return;
    const key = getExamDraftKey(stuKey);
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

export function loadExamDraft(rollNo) {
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

export function clearExamDraft(rollNo) {
  try {
    const key = getExamDraftKey(rollNo);
    if (key) localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export async function promptResumeSavedExamDraft() {
  const stuKey = state.studentUser?.reg_no || state.studentUser?.roll_no || "";
  if (state.role !== "student" || !stuKey) return;
  if (state.exam.timerId || state.exam.attemptId) return;
  const draft = loadExamDraft(stuKey);
  if (!draft) return;
  const ansCount = Object.keys(draft.answers || {}).length;
  const totalQ = draft.questions.length;
  const minsLeft = Math.max(0, Math.ceil(Number(draft.secondsLeft || 0) / 60));
  const ok = await confirmDialog(
    "Resume Saved Exam Draft?",
    `We saved your unfinished exam (${ansCount}/${totalQ} answered, ~${minsLeft} min left) at Question ${Number(draft.currentIndex || 0) + 1}. Resume now?`
  );
  if (!ok) {
    clearExamDraft(stuKey);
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

export async function startExamRunner() {
  if (state.exam.isStarting || state.exam.timerId) return;
  state.exam.isStarting = true;
  const startBtn = $("btn-start-exam");
  try {
    await withButtonLock(startBtn, "Starting Exam...", async () => {
      setBtnLoading(startBtn, true, "Starting Exam...");
      const issueUrl = `/api/exam/questions?subject=${encodeURIComponent(state.exam.subject || "ALL")}&issue=1`;
      let res;
      try {
        res = await api(issueUrl, { noDedupe: true, timeoutMs: 30_000 });
      } catch (firstErr) {
        if (navigator.onLine && /took too long|Failed to fetch|NetworkError/i.test(firstErr?.message || "")) {
          res = await api(issueUrl, { noDedupe: true, timeoutMs: 30_000 });
        } else {
          throw firstErr;
        }
      }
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
    setBtnLoading(startBtn, false);
    state.exam.isStarting = false;
  }
}

export function startExamTimer() {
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

export function renderCurrentQuestion() {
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

export async function tryAdvanceQuestion() {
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

export function renderReviewHtml(reviewList) {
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

export async function submitExam(skipConfirm = false) {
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
    setBtnLoading(submitBtn, true, "Submitting...");
  }
  const runnerPanel = $("exam-runner-panel");
  let overlay = $("exam-submitting-overlay");
  if (!overlay && runnerPanel) {
    overlay = document.createElement("div");
    overlay.id = "exam-submitting-overlay";
    overlay.className = "exam-submitting-overlay";
    overlay.setAttribute("role", "status");
    overlay.setAttribute("aria-live", "polite");
    overlay.innerHTML = `<div class="exam-submitting-card"><span class="exam-submit-spinner" aria-hidden="true"></span><span>Submitting exam...</span></div>`;
    runnerPanel.appendChild(overlay);
  }
  if (overlay) overlay.classList.remove("hidden");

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
    const errMsg = err?.message || "";
    if (/invalid exam attempt/i.test(errMsg)) {
      clearExamDraft(submitPayload.roll_no);
      clearExamDraft(state.exam.student?.reg_no);
      clearExamDraft(state.exam.student?.roll_no);
      state.exam.attemptId = null;
      showToast("This exam session expired or was reset. Please start a fresh exam attempt.", "error");
      showExamPanel("exam-setup-panel");
      return;
    }
    saveExamDraft();
    showToast(errMsg || "Could not submit exam. Your draft is safely saved - please reconnect and click Submit again.", "error");
    return;
  }
  clearExamDraft(submitPayload.roll_no);
  clearExamDraft(state.exam.student?.reg_no);
  clearExamDraft(state.exam.student?.roll_no);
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
    if (overlay) overlay.classList.add("hidden");
    if (submitBtn) {
      setBtnLoading(submitBtn, false);
    }
  }
}

/* ---------------- RESULTS & REVIEW MODAL ---------------- */


/**
 * Initialize exam setup, navigation, lock/anti-cheat, and keyboard shortcuts.
 * @param {Record<string, Function>} actions
 */
export function initExamRunner(actions = {}) {
  _actions = actions;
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
  $("btn-view-all-results").addEventListener("click", () => _actions.switchView("results"));
  $("btn-print-this-cert").addEventListener("click", async () => {
    await _actions.switchView("certificates");
    if (state.exam.lastResult) await _actions.loadCertificates(state.exam.lastResult.id);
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


}
