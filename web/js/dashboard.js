/**
 * Admin dashboard KPIs, charts, subject overview cards, and recent results.
 * @typedef {import("./contracts.js").SubjectsResponse} SubjectsResponse
 */
import { state, $, escapeHtml, fetchSWR, setCachedApi, navSeq } from "./utils.js";
import { applyGlobalBranding, applyLogoBranding, refreshSubjects } from "./branding.js";
import { emptyStateSvg, getSubjectVisual, renderPassDonutSvg } from "./illustrations.js";

let _actions = {};

export function countUp(id, target) {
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

export function renderDashboardData(data) {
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

export async function loadDashboard(reqSeq = null) {
  await fetchSWR("/api/dashboard", renderDashboardData, {
    freshMs: 25_000,
    staleMs: 1_800_000,
    isStale: () => reqSeq !== null && reqSeq !== navSeq.view,
  });
}

/**
 * Initialize dashboard module action hooks.
 * @param {Record<string, Function>} actions
 */
export function initDashboard(actions = {}) {
  _actions = actions;
}
