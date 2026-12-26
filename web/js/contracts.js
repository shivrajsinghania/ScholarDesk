/**
 * Canonical API & Frontend State Contracts (zero-build JSDoc typedefs + runtime helpers).
 *
 * Keep this file in sync with backend/handler.py and verify changes via:
 *   python scripts/check_app.py
 *   python -m pytest tests/test_app_smoke.py
 */

/**
 * @typedef {Object} SubjectsResponse
 * @property {string[]} subjects Sorted list of subject names.
 * @property {Record<string, number>} counts Map of subject name -> question count.
 * @property {Record<string, number>} marks Map of subject name -> total marks.
 * @property {Record<string, string>} categories Map of subject name -> stream category.
 */

/**
 * @typedef {Object} StudentRecord
 * @property {number} id
 * @property {string} student_name
 * @property {string} reg_no
 * @property {string} [roll_no]
 * @property {string} course
 * @property {string} [father_name]
 * @property {string} [mobile]
 * @property {string} [batch]
 * @property {string} [photo]
 */

/**
 * Safely extract a subject's question count regardless of whether `subjects`
 * contains strings (the canonical API shape) or legacy `{ name, question_count }` objects.
 *
 * @param {{ subjects?: Array<string|{name?: string, question_count?: number}>, subjectCounts?: Record<string, number> }} appState
 * @param {string} subject Subject name or "ALL".
 * @returns {number}
 */
export function getSubjectCount(appState, subject) {
  const list = Array.isArray(appState?.subjects) ? appState.subjects : [];
  const counts = appState?.subjectCounts && typeof appState.subjectCounts === "object"
    ? appState.subjectCounts
    : {};

  if (!subject || subject === "ALL") {
    return list.reduce((sum, entry) => {
      if (typeof entry === "object" && entry !== null && entry.question_count != null) {
        return sum + Number(entry.question_count || 0);
      }
      const key = typeof entry === "string" ? entry : entry?.name;
      return sum + Number((key && counts[key]) || 0);
    }, 0);
  }

  const matched = list.find((entry) => (typeof entry === "string" ? entry : entry?.name) === subject);
  if (typeof matched === "object" && matched !== null && matched.question_count != null) {
    return Number(matched.question_count || 0);
  }
  return Number(counts[subject] || 0);
}

/**
 * Normalize a raw `/api/subjects` payload into the canonical frontend structure.
 *
 * @param {any} payload
 * @returns {SubjectsResponse}
 */
export function normalizeSubjectsPayload(payload) {
  const rawSubjects = Array.isArray(payload?.subjects) ? payload.subjects : [];
  const counts = payload?.counts && typeof payload.counts === "object" ? { ...payload.counts } : {};
  const marks = payload?.marks && typeof payload.marks === "object" ? { ...payload.marks } : {};
  const categories = payload?.categories && typeof payload.categories === "object" ? { ...payload.categories } : {};

  const subjects = rawSubjects
    .map((entry) => {
      if (typeof entry === "string") return entry;
      if (entry && typeof entry === "object" && entry.name) {
        if (entry.question_count != null && counts[entry.name] == null) {
          counts[entry.name] = Number(entry.question_count) || 0;
        }
        return String(entry.name);
      }
      return "";
    })
    .filter(Boolean);

  return { subjects, counts, marks, categories };
}

/**
 * Safe DOM element lookup by ID.
 * @param {string} id
 * @returns {HTMLElement|null}
 */
export function safeEl(id) {
  return id ? document.getElementById(id) : null;
}

/**
 * Clone a certificate node while preserving IDs inside `<svg>` elements so
 * `<linearGradient>`, `<radialGradient>`, `<pattern>`, `<clipPath>`, and `<filter>`
 * `url(#...)` references remain intact during print/PDF and preview cloning.
 *
 * @param {HTMLElement} node
 * @returns {HTMLElement}
 */
export function clonePreservingSvgIds(node) {
  const clone = /** @type {HTMLElement} */ (node.cloneNode(true));
  clone.querySelectorAll("[id]").forEach((el) => {
    if (el.closest("svg")) return;
    el.removeAttribute("id");
  });
  return clone;
}
