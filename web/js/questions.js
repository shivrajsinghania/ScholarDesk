/**
 * Question bank CRUD, subject catalog, stream filters, math symbol picker, and AI MCQ studio.
 * @typedef {import("./contracts.js").SubjectsResponse} SubjectsResponse
 */
import { getSubjectCount } from "./contracts.js";
import {
  state, $, escapeHtml, api, fetchSWR, invalidateApiCache, withButtonLock,
  downloadWithAuth, showToast, confirmDialog, openModal, closeModal, debounce,
  compressImageFile, navSeq, renderTableSkeleton, setBtnLoading,
} from "./utils.js";
import { refreshSubjects } from "./branding.js";
import { emptyStateSvg, SUBJECT_STREAMS, inferSubjectCategory, getSubjectVisual } from "./illustrations.js";
import { formatRichText, SYMBOL_GROUPS } from "./math-format.js";
import { openQuestionExportStudio } from "./export-studio.js";

let _actions = {};

export function updateBulkDeleteButton() {
  const checked = document.querySelectorAll(".q-row-chk:checked").length;
  const btn = $("btn-bulk-del-q");
  if (!btn) return;
  btn.textContent = `Delete Selected (${checked})`;
  btn.classList.toggle("hidden", checked === 0);
}

export function renderStreamPills(containerId, activeStream, subjectList, hideEmptyStreams = false) {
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

export function renderSubjectCards() {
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

export function renderQuestionsTable(list, subject, q) {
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

export async function loadQuestions(reqSeq = null) {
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
    isStale: () => reqSeq !== null && reqSeq !== navSeq.view,
    onLoading: () => renderTableSkeleton($("questions-tbody"), 7, 5),
  });
}

export function setQuickAnswerValue(val) {
  $("q-correct").value = val || "";
  document.querySelectorAll("#q-answer-pills .quick-answer-pill").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.pickAns === val);
  });
}

export function updateQuestionLivePreview() {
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

export function openQuestionModal(item = null, forcedSubject = "") {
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

export async function saveQuestionFromModal(keepOpenForNext = false) {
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
export async function loadAiModels(forceRefresh = false) {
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

export function renderAiStagedList(statusLabel = "") {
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


/**
 * Initialize question bank, subject modal, symbol picker, and AI MCQ studio listeners.
 * @param {Record<string, Function>} actions
 */
export function initQuestions(actions = {}) {
  _actions = actions;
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
      _actions.renderExamSubjectCards();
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


}
