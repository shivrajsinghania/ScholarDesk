/**
 * Exam results table, answer review modal, filtering, and CSV export.
 * @typedef {import("./contracts.js").StudentRecord} StudentRecord
 */
import {
  state, $, escapeHtml, api, getCachedApi, fetchSWR, invalidateApiCache, downloadWithAuth,
  showToast, confirmDialog, openModal, debounce, navSeq, renderTableSkeleton,
} from "./utils.js";
import { emptyStateSvg } from "./illustrations.js";
import { formatRichText } from "./math-format.js";

let _actions = {};

export function renderReviewInto(container, reviewList, isStillActive) {
  if (!container) return;
  if (!reviewList || !reviewList.length) {
    container.innerHTML = `<div class="empty-state">Detailed question review is not available for this legacy record.</div>`;
    return;
  }
  const CHUNK = 15;
  if (reviewList.length <= CHUNK) {
    container.innerHTML = _actions.renderReviewHtml(reviewList);
    return;
  }
  container.innerHTML = _actions.renderReviewHtml(reviewList.slice(0, CHUNK));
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

export async function openReviewModal(resultId) {
  const mySeq = ++navSeq.reviewModal;
  const isStillActive = () => mySeq === navSeq.reviewModal && !$("review-modal")?.classList.contains("hidden");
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

export function renderResultsView(filter = "") {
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

export async function loadResults(filter = "", reqSeq = null) {
  await fetchSWR("/api/results", (list) => {
    state.results = Array.isArray(list) ? list : [];
    renderResultsView(filter);
  }, {
    freshMs: 25_000,
    staleMs: 1_800_000,
    isStale: () => reqSeq !== null && reqSeq !== navSeq.view,
    onLoading: () => {
      if (!state.results.length) renderTableSkeleton($("results-tbody"), 8, 5);
    },
  });
}

/* ---------------- CERTIFICATES ---------------- */


/**
 * Initialize results search, export, review modal, and delete/certificate actions.
 * @param {Record<string, Function>} actions
 */
export function initResults(actions = {}) {
  _actions = actions;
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
      await _actions.switchView("certificates");
      await _actions.loadCertificates(Number(certBtn.dataset.certId));
    } else if (delBtn) {
      if (!(await confirmDialog("Delete Result", "Remove this exam result?"))) return;
      await api(`/api/results/${delBtn.dataset.delResult}`, { method: "DELETE", invalidatePrefix: ["/api/results", "/api/dashboard"] });
      showToast("Result deleted.", "info");
      await loadResults($("result-search").value);
    }
  });


}
