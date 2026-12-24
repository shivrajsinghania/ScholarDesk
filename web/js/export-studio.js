import { $, api, downloadWithAuth, escapeHtml, showToast, state } from "./utils.js";
import {
  INSTITUTE_ADDRESS,
  INSTITUTE_PHONE,
  formatInstituteSplit,
  getEffectiveLogoUrl,
} from "./branding.js";
import { SUBJECT_STREAMS, inferSubjectCategory } from "./illustrations.js";
import { formatRichText } from "./math-format.js";

const STREAM_ORDER = ["computer", "academic", "gk", "other"];

function getStreamMeta(catKey) {
  const found = SUBJECT_STREAMS.find((s) => s.key === catKey);
  return found || { key: "other", label: "Other & Custom Subjects" };
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function downloadRawFile(content, mimeType, filename) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Builds a true MHTML (.doc) Word file so Microsoft Word natively displays
 * embedded student photos without red-X broken image placeholders.
 */
function buildWordMhtmlDocument(htmlBody, mediaParts = []) {
  const boundary = "----=_DT_WORD_MHTML_2026_BOUNDARY";
  const parts = [];

  parts.push(
    `--${boundary}\r\n` +
    `Content-Type: text/html; charset="utf-8"\r\n` +
    `Content-Transfer-Encoding: 8bit\r\n` +
    `Content-Location: file:///C:/dt_export/document.htm\r\n\r\n` +
    `${htmlBody}\r\n`
  );

  for (const part of mediaParts) {
    const wrappedB64 = part.base64.replace(/(.{76})/g, "$1\r\n");
    parts.push(
      `--${boundary}\r\n` +
      `Content-Type: ${part.mime}\r\n` +
      `Content-Transfer-Encoding: base64\r\n` +
      `Content-Location: ${part.location}\r\n\r\n` +
      `${wrappedB64}\r\n`
    );
  }

  return (
    `MIME-Version: 1.0\r\n` +
    `Content-Type: multipart/related; boundary="${boundary}"; type="text/html"\r\n\r\n` +
    parts.join("") +
    `--${boundary}--\r\n`
  );
}

function parseDataUri(dataUri) {
  if (!dataUri || typeof dataUri !== "string" || !dataUri.startsWith("data:image/")) return null;
  const commaIdx = dataUri.indexOf(",");
  if (commaIdx < 0) return null;
  const header = dataUri.slice(5, commaIdx);
  const mime = header.split(";")[0].trim().toLowerCase();
  const extMap = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
  const ext = extMap[mime];
  if (!ext) return null;
  return { mime, ext, base64: dataUri.slice(commaIdx + 1).replace(/\s+/g, "") };
}

/**
 * Opens a clean A4 preview tab WITHOUT auto-launching window.print().
 */
function openDocumentPreviewWindow(htmlDoc, title = "Document Preview") {
  const win = window.open("", "_blank", "width=1060,height=820");
  if (!win) {
    showToast("Popup blocked by browser. Please allow popups to preview and save PDF.", "error");
    return false;
  }
  win.document.open();
  win.document.write(htmlDoc);
  win.document.close();
  win.document.title = title;
  try { win.focus(); } catch {}
  return true;
}

/* ==================== PROCESSING ANIMATION OVERLAY ==================== */
function ensureOverlayRoot() {
  let root = $("dt-export-studio-root");
  if (!root) {
    root = document.createElement("div");
    root.id = "dt-export-studio-root";
    document.body.appendChild(root);
  }
  return root;
}

export async function runExportWithAnimation(title, steps, taskFn) {
  const root = ensureOverlayRoot();
  root.innerHTML = `
    <div class="modal-backdrop dt-export-backdrop" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-card modal-sm dt-export-proc-card">
        <div class="dt-export-proc-icon" id="dt-exp-icon">
          <div class="dt-export-ring" id="dt-exp-ring"></div>
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>
        </div>
        <h3>${escapeHtml(title)}</h3>
        <p id="dt-exp-status" class="dt-export-proc-sub">${escapeHtml(steps[0] || "Preparing document...")}</p>
        <div class="dt-export-bar-track">
          <div id="dt-exp-bar-fill" class="dt-export-bar-fill" style="width:12%"></div>
        </div>
        <div class="dt-export-steps" id="dt-exp-steps">
          ${steps.map((s, i) => `<div data-step="${i}" class="dt-export-step ${i === 0 ? "active" : ""}"><span class="dot"></span><span>${escapeHtml(s)}</span></div>`).join("")}
        </div>
      </div>
    </div>
  `;

  const setStep = (idx, pct, customMsg = null) => {
    const fill = $("dt-exp-bar-fill");
    const status = $("dt-exp-status");
    if (fill) fill.style.width = `${Math.min(100, Math.max(8, pct))}%`;
    if (status) status.textContent = customMsg || steps[Math.min(idx, steps.length - 1)] || "Working...";
    root.querySelectorAll("#dt-exp-steps .dt-export-step").forEach((el) => {
      const n = Number(el.dataset.step);
      el.classList.toggle("done", n < idx);
      el.classList.toggle("active", n === idx);
    });
  };

  try {
    const result = await taskFn(setStep);
    setStep(steps.length, 100, "Document ready!");
    const icon = $("dt-exp-icon");
    if (icon) {
      icon.innerHTML = `<div class="dt-export-ring done"></div><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#10b981" stroke-width="2.8"><polyline points="20 6 9 17 4 12"/></svg>`;
    }
    await sleep(420);
    root.innerHTML = "";
    return result;
  } catch (err) {
    root.innerHTML = "";
    throw err;
  }
}

/* ==================== 1. STUDENT DIRECTORY EXPORT (PHOTOS, NO PASSWORD, NO ID CARDS) ==================== */
function buildStudentsWordMhtml(students, branding) {
  const split = formatInstituteSplit(branding.institute_name || "DIGITAL TECH", "COMPUTER TRAINING CENTRE");
  const today = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
  const mediaParts = [];

  const rowsHtml = students.map((s, idx) => {
    const parsed = parseDataUri(s.photo);
    let photoCell = `<div style="width:46px;height:56px;border:1px solid #cbd5e1;background:#f1f5f9;text-align:center;line-height:56px;font-size:8pt;color:#64748b;margin:0 auto;">N/A</div>`;
    if (parsed) {
      const loc = `file:///C:/dt_export/stu_${idx + 1}.${parsed.ext}`;
      mediaParts.push({ mime: parsed.mime, base64: parsed.base64, location: loc });
      photoCell = `<img src="${loc}" width="46" height="56" style="width:46px;height:56px;border:1px solid #94a3b8;" alt="" />`;
    }
    const bg = idx % 2 === 1 ? "#f8fafc" : "#ffffff";
    return `
      <tr style="background:${bg};">
        <td width="5%" align="center" style="border:1px solid #cbd5e1;padding:6pt 4pt;vertical-align:middle;font-size:9.5pt;">${idx + 1}</td>
        <td width="11%" align="center" style="border:1px solid #cbd5e1;padding:5pt 4pt;vertical-align:middle;">${photoCell}</td>
        <td width="24%" style="border:1px solid #cbd5e1;padding:6pt 6pt;vertical-align:middle;">
          <div style="font-weight:bold;font-size:10.5pt;color:#0f172a;">${escapeHtml(s.student_name)}</div>
          <div style="font-size:8.5pt;color:#475569;margin-top:2pt;">Regd: ${escapeHtml(s.reg_no || "—")}</div>
        </td>
        <td width="11%" align="center" style="border:1px solid #cbd5e1;padding:6pt 4pt;vertical-align:middle;font-weight:bold;font-size:10pt;">${escapeHtml(s.roll_no)}</td>
        <td width="19%" style="border:1px solid #cbd5e1;padding:6pt 6pt;vertical-align:middle;font-size:9.5pt;">${escapeHtml(s.father_name || "—")}</td>
        <td width="16%" style="border:1px solid #cbd5e1;padding:6pt 6pt;vertical-align:middle;font-size:9.5pt;">
          <strong>${escapeHtml(s.course || "—")}</strong>${s.batch ? `<br/><span style="font-size:8.5pt;color:#475569;">${escapeHtml(s.batch)}</span>` : ""}
        </td>
        <td width="14%" style="border:1px solid #cbd5e1;padding:6pt 5pt;vertical-align:middle;font-size:9.5pt;">${escapeHtml(s.mobile || "—")}</td>
      </tr>
    `;
  }).join("");

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(split.main)} — Student Directory</title>
<style>
  @page WordSection1 { size: 595.3pt 841.9pt; margin: 36pt 32pt 36pt 32pt; mso-header-margin: 18pt; mso-footer-margin: 18pt; }
  div.WordSection1 { page: WordSection1; }
  body { font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; font-size: 10pt; }
  table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
</style>
</head>
<body>
<div class="WordSection1">
  <table width="100%" cellpadding="0" cellspacing="0" style="border-bottom:2.25pt solid #1e3a8a;margin-bottom:12pt;">
    <tr>
      <td align="center" style="padding-bottom:8pt;">
        <div style="font-size:18pt;font-weight:bold;color:#0f2c6e;letter-spacing:0.6pt;">${escapeHtml(split.main)}</div>
        <div style="font-size:10pt;font-weight:bold;color:#1e40af;margin-top:2pt;">${escapeHtml(split.sub)}</div>
        <div style="font-size:8.5pt;color:#475569;margin-top:3pt;">${escapeHtml(INSTITUTE_ADDRESS)} &bull; Helpline: +91 ${escapeHtml(INSTITUTE_PHONE)}</div>
      </td>
    </tr>
  </table>
  <table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:10pt;background:#eff6ff;border:1px solid #bfdbfe;">
    <tr>
      <td style="padding:6pt 10pt;font-size:10pt;font-weight:bold;color:#1e3a8a;">Complete Student Directory (With Photos)</td>
      <td align="right" style="padding:6pt 10pt;font-size:9pt;color:#334155;">Total Students: <strong>${students.length}</strong> &nbsp;|&nbsp; Date: ${escapeHtml(today)}</td>
    </tr>
  </table>
  <table width="100%" cellpadding="0" cellspacing="0" style="width:100%;table-layout:fixed;border-collapse:collapse;">
    <thead>
      <tr style="background:#1e3a8a;color:#ffffff;">
        <th width="5%" style="border:1px solid #1e3a8a;padding:7pt 4pt;font-size:9.5pt;text-align:center;">#</th>
        <th width="11%" style="border:1px solid #1e3a8a;padding:7pt 4pt;font-size:9.5pt;text-align:center;">Photo</th>
        <th width="24%" style="border:1px solid #1e3a8a;padding:7pt 6pt;font-size:9.5pt;text-align:left;">Student Name &amp; Regd.</th>
        <th width="11%" style="border:1px solid #1e3a8a;padding:7pt 4pt;font-size:9.5pt;text-align:center;">Roll No</th>
        <th width="19%" style="border:1px solid #1e3a8a;padding:7pt 6pt;font-size:9.5pt;text-align:left;">Father's Name</th>
        <th width="16%" style="border:1px solid #1e3a8a;padding:7pt 6pt;font-size:9.5pt;text-align:left;">Course &amp; Batch</th>
        <th width="14%" style="border:1px solid #1e3a8a;padding:7pt 5pt;font-size:9.5pt;text-align:left;">Mobile</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
</div>
</body>
</html>`;

  return buildWordMhtmlDocument(html, mediaParts);
}

function buildStudentsPdfPreviewHtml(students, branding) {
  const split = formatInstituteSplit(branding.institute_name || "DIGITAL TECH", "COMPUTER TRAINING CENTRE");
  const today = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
  const logoSrc = getEffectiveLogoUrl(branding.institute_logo || "");

  const rowsHtml = students.map((s, idx) => {
    const hasPhoto = s.photo && s.photo.startsWith("data:image/");
    const photoHtml = hasPhoto
      ? `<img src="${s.photo}" class="stu-thumb" alt="" />`
      : `<div class="stu-thumb stu-thumb-empty">N/A</div>`;
    return `
      <tr>
        <td class="c-center">${idx + 1}</td>
        <td class="c-center">${photoHtml}</td>
        <td>
          <div class="stu-name">${escapeHtml(s.student_name)}</div>
          <div class="stu-sub">Regd: ${escapeHtml(s.reg_no || "—")}</div>
        </td>
        <td class="c-center"><strong>${escapeHtml(s.roll_no)}</strong></td>
        <td>${escapeHtml(s.father_name || "—")}</td>
        <td><strong>${escapeHtml(s.course || "—")}</strong>${s.batch ? `<div class="stu-sub">${escapeHtml(s.batch)}</div>` : ""}</td>
        <td>${escapeHtml(s.mobile || "—")}</td>
      </tr>
    `;
  }).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(split.main)} — Student Directory (PDF)</title>
<style>
  @page { size: A4 portrait; margin: 12mm 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #cbd5e1; font-family: 'Segoe UI', Calibri, Arial, sans-serif; color: #0f172a; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .preview-bar { position: sticky; top: 0; z-index: 20; background: #0f172a; color: #fff; padding: 11px 22px; display: flex; align-items: center; justify-content: space-between; gap: 12px; box-shadow: 0 2px 10px rgba(0,0,0,0.22); }
  .preview-bar-title { font-size: 14px; font-weight: 600; }
  .preview-bar-sub { font-size: 12px; color: #94a3b8; margin-left: 8px; }
  .preview-actions { display: flex; gap: 10px; }
  .p-btn { border: none; border-radius: 8px; padding: 8px 16px; font-size: 13px; font-weight: 700; cursor: pointer; }
  .p-btn-primary { background: #2563eb; color: #fff; }
  .p-btn-primary:hover { background: #1d4ed8; }
  .p-btn-ghost { background: #334155; color: #f8fafc; }
  .a4-sheet { width: 210mm; min-height: 297mm; margin: 20px auto 36px; background: #fff; padding: 14mm 13mm; box-shadow: 0 12px 32px rgba(15,23,42,0.22); border-radius: 4px; }
  .doc-head { display: flex; align-items: center; gap: 14px; border-bottom: 2.5px solid #1e3a8a; padding-bottom: 10px; margin-bottom: 14px; }
  .doc-logo { width: 52px; height: 52px; border-radius: 50%; object-fit: contain; border: 1.5px solid #cbd5e1; }
  .doc-head-text { flex: 1; }
  .doc-head-text h1 { margin: 0; font-size: 19pt; color: #0f2c6e; letter-spacing: 0.4px; }
  .doc-head-text .sub { font-size: 10pt; font-weight: 700; color: #1e40af; margin-top: 2px; }
  .doc-head-text .addr { font-size: 8.8pt; color: #475569; margin-top: 3px; }
  .meta-bar { display: flex; justify-content: space-between; align-items: center; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; font-size: 10pt; }
  table.roster { width: 100%; border-collapse: collapse; font-size: 9.8pt; }
  table.roster th { background: #1e3a8a; color: #fff; padding: 8px 7px; border: 1px solid #1e3a8a; text-align: left; font-size: 9.5pt; }
  table.roster td { padding: 7px; border: 1px solid #cbd5e1; vertical-align: middle; }
  table.roster tr:nth-child(even) td { background: #f8fafc; }
  table.roster tr { page-break-inside: avoid; }
  .c-center { text-align: center; }
  .stu-thumb { width: 46px; height: 56px; object-fit: cover; border-radius: 5px; border: 1px solid #94a3b8; display: block; margin: 0 auto; }
  .stu-thumb-empty { background: #f1f5f9; color: #64748b; font-size: 8.5pt; display: flex; align-items: center; justify-content: center; }
  .stu-name { font-weight: 700; font-size: 10.5pt; color: #0f172a; }
  .stu-sub { font-size: 8.5pt; color: #475569; margin-top: 2px; }
  @media print {
    body { background: #fff; }
    .preview-bar { display: none !important; }
    .a4-sheet { width: auto; min-height: auto; margin: 0; padding: 0; box-shadow: none; border-radius: 0; }
  }
</style>
</head>
<body>
  <div class="preview-bar">
    <div>
      <span class="preview-bar-title">Student Directory Preview (A4 PDF)</span>
      <span class="preview-bar-sub">${students.length} students &bull; Photos included &bull; No passwords</span>
    </div>
    <div class="preview-actions">
      <button class="p-btn p-btn-primary" onclick="window.print()">Save as PDF / Print</button>
      <button class="p-btn p-btn-ghost" onclick="window.close()">Close</button>
    </div>
  </div>
  <div class="a4-sheet">
    <div class="doc-head">
      ${logoSrc ? `<img class="doc-logo" src="${escapeHtml(logoSrc)}" alt="" />` : ""}
      <div class="doc-head-text">
        <h1>${escapeHtml(split.main)}</h1>
        <div class="sub">${escapeHtml(split.sub)}</div>
        <div class="addr">${escapeHtml(INSTITUTE_ADDRESS)} &bull; Helpline: +91 ${escapeHtml(INSTITUTE_PHONE)}</div>
      </div>
    </div>
    <div class="meta-bar">
      <strong>Complete Student Directory (With Photos)</strong>
      <span>Total Students: <strong>${students.length}</strong> &nbsp;|&nbsp; Date: ${escapeHtml(today)}</span>
    </div>
    <table class="roster">
      <thead>
        <tr>
          <th style="width:5%;text-align:center;">#</th>
          <th style="width:11%;text-align:center;">Photo</th>
          <th style="width:24%;">Student Name &amp; Regd.</th>
          <th style="width:11%;text-align:center;">Roll No</th>
          <th style="width:19%;">Father's Name</th>
          <th style="width:16%;">Course &amp; Batch</th>
          <th style="width:14%;">Mobile</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
  </div>
</body>
</html>`;
}

export function openStudentExportStudio() {
  const root = ensureOverlayRoot();
  root.innerHTML = `
    <div class="modal-backdrop dt-export-backdrop" id="dt-stu-export-modal" role="dialog" aria-modal="true">
      <div class="modal-card modal-sm">
        <div class="modal-header">
          <div>
            <h3>Export Student Directory</h3>
            <p class="muted small">Includes full student details &amp; photos (passwords excluded)</p>
          </div>
          <button type="button" class="btn-icon" id="dt-stu-exp-close">&times;</button>
        </div>
        <div class="stack-sm">
          <button type="button" class="dt-exp-choice-btn" data-stu-exp="pdf">
            <span class="choice-text">
              <strong>A4 PDF Preview &amp; Print</strong>
              <span>Clean A4 table with embedded student photos (preview first, save PDF when ready)</span>
            </span>
            <span class="dt-exp-badge">PDF</span>
          </button>
          <button type="button" class="dt-exp-choice-btn" data-stu-exp="word">
            <span class="choice-text">
              <strong>Microsoft Word (.doc)</strong>
              <span>Editable Word file with natively embedded photos &amp; locked A4 alignment</span>
            </span>
            <span class="dt-exp-badge word">WORD</span>
          </button>
          <button type="button" class="dt-exp-choice-btn" data-stu-exp="xlsx">
            <span class="choice-text">
              <strong>Microsoft Excel (.xlsx)</strong>
              <span>Structured spreadsheet with embedded student photos inside the Photo column</span>
            </span>
            <span class="dt-exp-badge excel">EXCEL</span>
          </button>
        </div>
      </div>
    </div>
  `;

  const close = () => { root.innerHTML = ""; };
  $("dt-stu-exp-close").addEventListener("click", close);
  $("dt-stu-export-modal").addEventListener("click", (e) => {
    if (e.target.id === "dt-stu-export-modal") close();
  });

  root.querySelectorAll("[data-stu-exp]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mode = btn.dataset.stuExp;
      if (mode === "xlsx") {
        try {
          await runExportWithAnimation(
            "Generating Excel Workbook",
            ["Fetching student records & photos", "Embedding photos into worksheet", "Downloading Digital_Tech_Students.xlsx"],
            async (step) => {
              step(0, 30);
              await sleep(200);
              step(1, 68);
              await downloadWithAuth("/api/students/export", "Digital_Tech_Students.xlsx");
              step(2, 95);
            }
          );
          showToast("Student Excel (.xlsx) with photos downloaded!", "success");
        } catch (err) {
          showToast(err.message || "Excel export failed.", "error");
        }
        return;
      }

      try {
        await runExportWithAnimation(
          mode === "word" ? "Preparing Word Directory" : "Preparing A4 PDF Preview",
          [
            "Fetching complete student records",
            "Encoding student photos for layout",
            mode === "word" ? "Building MHTML Word document" : "Formatting A4 preview sheet",
          ],
          async (step) => {
            step(0, 25);
            const data = await api("/api/students", { silent: true });
            const students = Array.isArray(data) ? data : (data?.students || []);
            if (!students.length) throw new Error("No students registered to export.");
            step(1, 62, `Encoding photos for ${students.length} student(s)...`);
            await sleep(220);
            const branding = { ...(state.branding || {}), ...(state.settings || {}) };
            if (mode === "word") {
              step(2, 90, "Building Word (.doc) file...");
              const mhtml = buildStudentsWordMhtml(students, branding);
              downloadRawFile(mhtml, "application/msword", "Digital_Tech_Students_Directory.doc");
            } else {
              step(2, 90, "Opening clean A4 PDF preview...");
              const html = buildStudentsPdfPreviewHtml(students, branding);
              openDocumentPreviewWindow(html, "Digital Tech — Student Directory");
            }
          }
        );
        showToast(mode === "word" ? "Word directory (.doc) downloaded!" : "Student PDF preview opened — click 'Save as PDF / Print' when ready.", "success");
      } catch (err) {
        showToast(err.message || "Export failed.", "error");
      }
    });
  });
}

/* ==================== 2. HUMAN-TYPED QUESTION BANK EXPORT (WORD / PDF, STREAM & SUBJECT WISE) ==================== */
function groupQuestionsByStreamAndSubject(questions, streamFilter, subjectFilter) {
  const catMap = state.subjectCategories || {};
  const grouped = new Map();

  for (const q of questions) {
    const subj = String(q.subject || "General").trim();
    if (subjectFilter && subjectFilter !== "ALL" && subj !== subjectFilter) continue;
    const cat = catMap[subj] || inferSubjectCategory(subj) || "other";
    if (streamFilter && streamFilter !== "ALL" && cat !== streamFilter) continue;

    if (!grouped.has(cat)) grouped.set(cat, new Map());
    const subjMap = grouped.get(cat);
    if (!subjMap.has(subj)) subjMap.set(subj, []);
    subjMap.get(subj).push(q);
  }

  const ordered = [];
  for (const catKey of STREAM_ORDER) {
    if (!grouped.has(catKey)) continue;
    const subjMap = grouped.get(catKey);
    const subjects = Array.from(subjMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, list]) => ({ name, questions: list }));
    ordered.push({ streamKey: catKey, streamLabel: getStreamMeta(catKey).label, subjects });
  }
  return ordered;
}

function buildQuestionPaperBodyHtml(groups, opts, branding) {
  const split = formatInstituteSplit(branding.institute_name || "DIGITAL TECH", "COMPUTER TRAINING CENTRE");
  const today = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
  let totalQ = 0;
  let totalMarks = 0;
  groups.forEach((g) => g.subjects.forEach((s) => {
    totalQ += s.questions.length;
    s.questions.forEach((q) => { totalMarks += Number(q.marks || 1); });
  }));

  const sectionsHtml = groups.map((g, gIdx) => {
    const subjBlocks = g.subjects.map((subj) => {
      const subjMarks = subj.questions.reduce((acc, q) => acc + Number(q.marks || 1), 0);
      const qItems = subj.questions.map((q, qi) => {
        const optA = String(q.option_a || "");
        const optB = String(q.option_b || "");
        const optC = String(q.option_c || "");
        const optD = String(q.option_d || "");
        const isLongOpt = [optA, optB, optC, optD].some((x) => x.length > 44);
        const marksTag = opts.includeMarks
          ? `<span class="q-marks">[${Number(q.marks || 1)} Mark${Number(q.marks || 1) > 1 ? "s" : ""}]</span>`
          : "";

        const optionsHtml = isLongOpt
          ? `
            <table class="opt-table opt-single" width="100%" cellpadding="0" cellspacing="0">
              <tr><td class="opt-cell"><strong>(A)</strong> ${formatRichText(optA)}</td></tr>
              <tr><td class="opt-cell"><strong>(B)</strong> ${formatRichText(optB)}</td></tr>
              <tr><td class="opt-cell"><strong>(C)</strong> ${formatRichText(optC)}</td></tr>
              <tr><td class="opt-cell"><strong>(D)</strong> ${formatRichText(optD)}</td></tr>
            </table>
          `
          : `
            <table class="opt-table" width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td width="50%" class="opt-cell"><strong>(A)</strong> ${formatRichText(optA)}</td>
                <td width="50%" class="opt-cell"><strong>(B)</strong> ${formatRichText(optB)}</td>
              </tr>
              <tr>
                <td width="50%" class="opt-cell"><strong>(C)</strong> ${formatRichText(optC)}</td>
                <td width="50%" class="opt-cell"><strong>(D)</strong> ${formatRichText(optD)}</td>
              </tr>
            </table>
          `;

        return `
          <div class="q-block">
            <table width="100%" cellpadding="0" cellspacing="0" class="q-head-tbl">
              <tr>
                <td class="q-stem"><span class="q-num">Q${qi + 1}.</span> ${formatRichText(q.question || "")}</td>
                ${opts.includeMarks ? `<td class="q-marks-td" align="right" valign="top">${marksTag}</td>` : ""}
              </tr>
            </table>
            ${optionsHtml}
          </div>
        `;
      }).join("");

      let answerKeyHtml = "";
      if (opts.includeAnswerKey) {
        const cols = 6;
        const keyRows = [];
        for (let i = 0; i < subj.questions.length; i += cols) {
          const slice = subj.questions.slice(i, i + cols);
          const cells = slice.map((q, j) => `
            <td class="ak-cell"><strong>Q${i + j + 1}:</strong> ${escapeHtml(q.correct_answer || "—")}</td>
          `).join("");
          const pad = cols - slice.length;
          keyRows.push(`<tr>${cells}${pad > 0 ? `<td colspan="${pad}" class="ak-cell"></td>` : ""}</tr>`);
        }
        answerKeyHtml = `
          <div class="ak-box">
            <div class="ak-title">ANSWER KEY &mdash; ${escapeHtml(subj.name.toUpperCase())}</div>
            <table class="ak-table" width="100%" cellpadding="0" cellspacing="0">
              ${keyRows.join("")}
            </table>
          </div>
        `;
      }

      return `
        <div class="subj-section">
          <table width="100%" cellpadding="0" cellspacing="0" class="subj-header-tbl">
            <tr>
              <td class="subj-title">${escapeHtml(subj.name)}</td>
              <td align="right" class="subj-meta">${subj.questions.length} Question${subj.questions.length > 1 ? "s" : ""} &bull; ${subjMarks} Marks</td>
            </tr>
          </table>
          ${qItems}
          ${answerKeyHtml}
        </div>
      `;
    }).join("");

    const pageBreak = gIdx > 0 ? `<div class="stream-break"></div>` : "";
    return `
      ${pageBreak}
      <div class="stream-banner">STREAM: ${escapeHtml(g.streamLabel.toUpperCase())}</div>
      ${subjBlocks}
    `;
  }).join("");

  return {
    split,
    today,
    totalQ,
    totalMarks,
    innerHtml: `
      <div class="paper-header">
        <div class="paper-inst">${escapeHtml(split.main)}</div>
        <div class="paper-sub">${escapeHtml(split.sub)}</div>
        <div class="paper-addr">${escapeHtml(INSTITUTE_ADDRESS)} &bull; Helpline: +91 ${escapeHtml(INSTITUTE_PHONE)}</div>
      </div>
      <table width="100%" cellpadding="0" cellspacing="0" class="paper-meta-tbl">
        <tr>
          <td><strong>${escapeHtml(opts.paperTitle || "MCQ Examination & Practice Paper")}</strong></td>
          <td align="center"><strong>Questions:</strong> ${totalQ} &nbsp;|&nbsp; <strong>Max Marks:</strong> ${totalMarks}</td>
          <td align="right"><strong>Date:</strong> ${escapeHtml(today)}</td>
        </tr>
      </table>
      <div class="paper-note"><em>Instructions: Choose the single most appropriate option (A, B, C, or D) for each question.</em></div>
      ${sectionsHtml}
    `,
  };
}

function buildQuestionPaperWordDoc(groups, opts, branding) {
  const { split, innerHtml } = buildQuestionPaperBodyHtml(groups, opts, branding);
  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(split.main)} — Question Paper</title>
<style>
  @page WordSection1 { size: 595.3pt 841.9pt; margin: 42pt 44pt 42pt 44pt; }
  div.WordSection1 { page: WordSection1; }
  body { font-family: 'Georgia', 'Times New Roman', serif; color: #111827; font-size: 11.5pt; line-height: 1.5; margin: 0; }
  table { border-collapse: collapse; }
  .paper-header { text-align: center; border-bottom: 2.25pt solid #111827; padding-bottom: 8pt; margin-bottom: 8pt; }
  .paper-inst { font-size: 20pt; font-weight: bold; letter-spacing: 1pt; color: #0f172a; }
  .paper-sub { font-size: 10.5pt; font-weight: bold; letter-spacing: 0.6pt; color: #1e3a8a; margin-top: 2pt; }
  .paper-addr { font-size: 9pt; color: #475569; margin-top: 3pt; font-family: 'Calibri', Arial, sans-serif; }
  .paper-meta-tbl { width: 100%; border-bottom: 1pt solid #94a3b8; margin-bottom: 8pt; font-size: 10.5pt; font-family: 'Calibri', Arial, sans-serif; }
  .paper-meta-tbl td { padding: 4pt 2pt 6pt; }
  .paper-note { font-size: 9.5pt; color: #334155; margin-bottom: 14pt; font-family: 'Calibri', Arial, sans-serif; }
  .stream-break { page-break-before: always; }
  .stream-banner { background: #1e3a8a; color: #ffffff; font-family: 'Calibri', Arial, sans-serif; font-size: 11pt; font-weight: bold; letter-spacing: 0.7pt; padding: 5pt 10pt; margin: 14pt 0 10pt; }
  .subj-section { margin-bottom: 16pt; }
  .subj-header-tbl { width: 100%; border-bottom: 1.5pt solid #1e3a8a; margin-bottom: 10pt; }
  .subj-title { font-size: 14pt; font-weight: bold; color: #0f172a; padding-bottom: 4pt; }
  .subj-meta { font-size: 9.5pt; color: #475569; font-family: 'Calibri', Arial, sans-serif; padding-bottom: 4pt; }
  .q-block { margin-bottom: 12pt; page-break-inside: avoid; }
  .q-head-tbl { width: 100%; margin-bottom: 4pt; }
  .q-stem { font-size: 11.5pt; line-height: 1.48; color: #0f172a; }
  .q-num { font-weight: bold; color: #0f172a; }
  .q-marks-td { width: 64pt; white-space: nowrap; }
  .q-marks { font-size: 9.5pt; color: #475569; font-family: 'Calibri', Arial, sans-serif; }
  .opt-table { width: 100%; margin-left: 16pt; }
  .opt-cell { font-size: 11pt; line-height: 1.45; padding: 2.5pt 10pt 2.5pt 0; vertical-align: top; }
  .ak-box { margin-top: 12pt; border: 1pt solid #94a3b8; background: #f8fafc; padding: 8pt 10pt; page-break-inside: avoid; font-family: 'Calibri', Arial, sans-serif; }
  .ak-title { font-size: 10pt; font-weight: bold; color: #1e3a8a; margin-bottom: 6pt; letter-spacing: 0.4pt; }
  .ak-table { width: 100%; }
  .ak-cell { border: 0.75pt solid #cbd5e1; padding: 4pt 6pt; font-size: 10pt; background: #ffffff; }
</style>
</head>
<body>
<div class="WordSection1">${innerHtml}</div>
</body>
</html>`;
  return buildWordMhtmlDocument(html, []);
}

function buildQuestionPaperPdfPreviewHtml(groups, opts, branding) {
  const { split, totalQ, totalMarks, innerHtml } = buildQuestionPaperBodyHtml(groups, opts, branding);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(split.main)} — MCQ Question Paper (PDF)</title>
<style>
  @page { size: A4 portrait; margin: 14mm 15mm; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #cbd5e1; font-family: 'Georgia', 'Times New Roman', serif; color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .preview-bar { position: sticky; top: 0; z-index: 20; background: #0f172a; color: #fff; padding: 11px 22px; display: flex; align-items: center; justify-content: space-between; gap: 12px; font-family: 'Segoe UI', Arial, sans-serif; box-shadow: 0 2px 10px rgba(0,0,0,0.22); }
  .preview-bar-title { font-size: 14px; font-weight: 600; }
  .preview-bar-sub { font-size: 12px; color: #94a3b8; margin-left: 8px; }
  .preview-actions { display: flex; gap: 10px; }
  .p-btn { border: none; border-radius: 8px; padding: 8px 16px; font-size: 13px; font-weight: 700; cursor: pointer; }
  .p-btn-primary { background: #2563eb; color: #fff; }
  .p-btn-primary:hover { background: #1d4ed8; }
  .p-btn-ghost { background: #334155; color: #f8fafc; }
  .a4-sheet { width: 210mm; min-height: 297mm; margin: 22px auto 40px; background: #ffffff; padding: 16mm 16mm; box-shadow: 0 12px 32px rgba(15,23,42,0.22); border-radius: 4px; font-size: 11.5pt; line-height: 1.52; }
  .paper-header { text-align: center; border-bottom: 2.5px solid #111827; padding-bottom: 9px; margin-bottom: 10px; }
  .paper-inst { font-size: 21pt; font-weight: 700; letter-spacing: 0.9pt; color: #0f172a; }
  .paper-sub { font-size: 10.5pt; font-weight: 700; letter-spacing: 0.7pt; color: #1e3a8a; margin-top: 2px; }
  .paper-addr { font-size: 9pt; color: #475569; margin-top: 4px; font-family: 'Segoe UI', Arial, sans-serif; }
  .paper-meta-tbl { width: 100%; border-collapse: collapse; border-bottom: 1.5px solid #94a3b8; margin-bottom: 10px; font-size: 10.5pt; font-family: 'Segoe UI', Arial, sans-serif; }
  .paper-meta-tbl td { padding: 4px 2px 7px; }
  .paper-note { font-size: 9.8pt; color: #334155; margin-bottom: 16px; font-family: 'Segoe UI', Arial, sans-serif; }
  .stream-break { page-break-before: always; margin-top: 22px; }
  .stream-banner { background: #1e3a8a; color: #fff; font-family: 'Segoe UI', Arial, sans-serif; font-size: 11pt; font-weight: 700; letter-spacing: 0.8pt; padding: 6px 12px; border-radius: 3px; margin: 16px 0 12px; }
  .subj-section { margin-bottom: 18px; }
  .subj-header-tbl { width: 100%; border-collapse: collapse; border-bottom: 2px solid #1e3a8a; margin-bottom: 12px; }
  .subj-title { font-size: 14.5pt; font-weight: 700; color: #0f172a; padding-bottom: 4px; }
  .subj-meta { font-size: 9.8pt; color: #475569; font-family: 'Segoe UI', Arial, sans-serif; padding-bottom: 4px; }
  .q-block { margin-bottom: 14px; page-break-inside: avoid; }
  .q-head-tbl { width: 100%; border-collapse: collapse; margin-bottom: 5px; }
  .q-stem { font-size: 11.5pt; line-height: 1.5; color: #0f172a; }
  .q-num { font-weight: 700; }
  .q-marks-td { width: 68px; white-space: nowrap; }
  .q-marks { font-size: 9.5pt; color: #475569; font-family: 'Segoe UI', Arial, sans-serif; }
  .opt-table { width: calc(100% - 18px); margin-left: 18px; border-collapse: collapse; }
  .opt-cell { font-size: 11pt; line-height: 1.48; padding: 3px 12px 3px 0; vertical-align: top; }
  .ak-box { margin-top: 14px; border: 1.2px solid #94a3b8; border-radius: 4px; background: #f8fafc; padding: 10px 12px; page-break-inside: avoid; font-family: 'Segoe UI', Arial, sans-serif; }
  .ak-title { font-size: 10pt; font-weight: 700; color: #1e3a8a; margin-bottom: 7px; letter-spacing: 0.5pt; }
  .ak-table { width: 100%; border-collapse: collapse; }
  .ak-cell { border: 1px solid #cbd5e1; padding: 5px 7px; font-size: 10pt; background: #fff; }
  @media print {
    body { background: #fff; }
    .preview-bar { display: none !important; }
    .a4-sheet { width: auto; min-height: auto; margin: 0; padding: 0; box-shadow: none; border-radius: 0; }
    .stream-break { margin-top: 0; }
  }
</style>
</head>
<body>
  <div class="preview-bar">
    <div>
      <span class="preview-bar-title">Exam Paper Preview (A4 PDF)</span>
      <span class="preview-bar-sub">${totalQ} Questions &bull; ${totalMarks} Marks &bull; Stream &amp; Subject-wise</span>
    </div>
    <div class="preview-actions">
      <button class="p-btn p-btn-primary" onclick="window.print()">Save as PDF / Print</button>
      <button class="p-btn p-btn-ghost" onclick="window.close()">Close</button>
    </div>
  </div>
  <div class="a4-sheet">${innerHtml}</div>
</body>
</html>`;
}

export function openQuestionExportStudio() {
  const root = ensureOverlayRoot();
  const subjects = (state.subjects || []).slice().sort((a, b) => a.localeCompare(b));
  const streamOptions = [
    `<option value="ALL">All Streams (Grouped Stream &rarr; Subject)</option>`,
    ...STREAM_ORDER.map((k) => `<option value="${k}">${escapeHtml(getStreamMeta(k).label)}</option>`),
  ].join("");
  const subjectOptions = [
    `<option value="ALL">All Subjects</option>`,
    ...subjects.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`),
  ].join("");

  root.innerHTML = `
    <div class="modal-backdrop dt-export-backdrop" id="dt-q-export-modal" role="dialog" aria-modal="true">
      <div class="modal-card modal-sm">
        <div class="modal-header">
          <div>
            <h3>Export Question Paper</h3>
            <p class="muted small">Clean human-typed A4 format &bull; Stream &amp; Subject-wise &bull; Zero AI</p>
          </div>
          <button type="button" class="btn-icon" id="dt-q-exp-close">&times;</button>
        </div>
        <div class="stack-md">
          <div class="form-group">
            <label for="dt-qexp-stream">Stream</label>
            <select id="dt-qexp-stream">${streamOptions}</select>
          </div>
          <div class="form-group">
            <label for="dt-qexp-subject">Subject</label>
            <select id="dt-qexp-subject">${subjectOptions}</select>
          </div>
          <div class="form-group">
            <label for="dt-qexp-title">Paper Heading</label>
            <input id="dt-qexp-title" type="text" value="MCQ Examination & Practice Paper" />
          </div>
          <div style="display:flex;gap:1.2rem;flex-wrap:wrap;font-size:0.88rem;">
            <label style="display:flex;align-items:center;gap:0.4rem;cursor:pointer;">
              <input id="dt-qexp-key" type="checkbox" checked /> Include Answer Key
            </label>
            <label style="display:flex;align-items:center;gap:0.4rem;cursor:pointer;">
              <input id="dt-qexp-marks" type="checkbox" checked /> Show Marks
            </label>
          </div>
          <div class="stack-sm">
            <button type="button" class="dt-exp-choice-btn" data-q-exp="word">
              <span class="choice-text">
                <strong>Microsoft Word (.doc)</strong>
                <span>Editable A4 paper with 11.5pt Georgia typography &amp; clean option tables</span>
              </span>
              <span class="dt-exp-badge word">WORD</span>
            </button>
            <button type="button" class="dt-exp-choice-btn" data-q-exp="pdf">
              <span class="choice-text">
                <strong>A4 PDF Preview &amp; Print</strong>
                <span>Full-size A4 preview sheet (click Save as PDF when ready — no auto popup)</span>
              </span>
              <span class="dt-exp-badge">PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `;

  const close = () => { root.innerHTML = ""; };
  $("dt-q-exp-close").addEventListener("click", close);
  $("dt-q-export-modal").addEventListener("click", (e) => {
    if (e.target.id === "dt-q-export-modal") close();
  });

  root.querySelectorAll("[data-q-exp]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const mode = btn.dataset.qExp;
      const streamFilter = $("dt-qexp-stream").value;
      const subjectFilter = $("dt-qexp-subject").value;
      const paperTitle = $("dt-qexp-title").value.trim() || "MCQ Examination & Practice Paper";
      const includeAnswerKey = $("dt-qexp-key").checked;
      const includeMarks = $("dt-qexp-marks").checked;

      try {
        await runExportWithAnimation(
          mode === "word" ? "Formatting Word Question Paper" : "Formatting A4 PDF Paper",
          [
            "Fetching questions from bank",
            "Organizing stream-wise & subject-wise",
            "Typesetting A4 exam layout & answer keys",
            mode === "word" ? "Generating Microsoft Word (.doc)" : "Opening A4 PDF preview",
          ],
          async (step) => {
            step(0, 20);
            const data = await api("/api/questions", { silent: true });
            const allQs = Array.isArray(data) ? data : (data?.questions || []);
            step(1, 50);
            await sleep(200);
            const groups = groupQuestionsByStreamAndSubject(allQs, streamFilter, subjectFilter);
            if (!groups.length) throw new Error("No questions found for the selected stream/subject.");
            step(2, 78, "Typesetting clean A4 exam paper...");
            await sleep(200);
            const branding = { ...(state.branding || {}), ...(state.settings || {}) };
            const opts = { paperTitle, includeAnswerKey, includeMarks };

            if (mode === "word") {
              step(3, 95);
              const docContent = buildQuestionPaperWordDoc(groups, opts, branding);
              const slug = (subjectFilter !== "ALL" ? subjectFilter : streamFilter !== "ALL" ? streamFilter : "All_Streams").replace(/[^a-z0-9]+/gi, "_");
              downloadRawFile(docContent, "application/msword", `Digital_Tech_${slug}_Paper.doc`);
            } else {
              step(3, 95);
              const previewHtml = buildQuestionPaperPdfPreviewHtml(groups, opts, branding);
              openDocumentPreviewWindow(previewHtml, `Digital Tech — ${paperTitle}`);
            }
          }
        );
        showToast(mode === "word" ? "Question paper (.doc) downloaded!" : "A4 Question Paper preview opened — click 'Save as PDF / Print' when ready.", "success");
      } catch (err) {
        showToast(err.message || "Question export failed.", "error");
      }
    });
  });
}
