import { escapeHtml } from "./utils.js";
import { getEffectiveLogoUrl, formatInstituteSplit, INSTITUTE_ADDRESS, INSTITUTE_PHONE } from "./branding.js";
import { BANNER_ASSETS, renderIdCardBackHtml } from "./banner-card.js";

const IDCARD_FRONT_BG_SVG = `
  <svg class="idcard-front-bg-svg" viewBox="0 0 856 540" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="idFrontBase" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fffdf7"/>
        <stop offset="45%" stop-color="#eef8ff"/>
        <stop offset="100%" stop-color="#d9eefc"/>
      </linearGradient>
      <linearGradient id="idFrontTealRibbon" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0d9488" stop-opacity="0.24"/>
        <stop offset="55%" stop-color="#0284c7" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#1d4ed8" stop-opacity="0.05"/>
      </linearGradient>
      <linearGradient id="idFrontGoldRibbon" x1="0" y1="0" x2="1" y2="0.6">
        <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.22"/>
        <stop offset="60%" stop-color="#fbbf24" stop-opacity="0.12"/>
        <stop offset="100%" stop-color="#0ea5e9" stop-opacity="0.18"/>
      </linearGradient>
      <linearGradient id="idFrontCornerAccent" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#0f766e" stop-opacity="0.28"/>
        <stop offset="100%" stop-color="#1e3a8a" stop-opacity="0.20"/>
      </linearGradient>
      <pattern id="idFrontGeoMesh" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(30)">
        <path d="M0,12 L12,0 L24,12 L12,24 Z" fill="none" stroke="#0284c7" stroke-width="0.75" stroke-opacity="0.11"/>
        <circle cx="12" cy="12" r="1.2" fill="#0d9488" fill-opacity="0.13"/>
      </pattern>
    </defs>
    <rect x="0" y="0" width="856" height="540" fill="url(#idFrontBase)"/>
    <rect x="0" y="120" width="856" height="380" fill="url(#idFrontGeoMesh)"/>
    <!-- Left vertical designer accent spine -->
    <path d="M0,120 L26,120 C16,260 36,360 12,500 L0,500 Z" fill="url(#idFrontCornerAccent)"/>
    <!-- Sweeping teal-sapphire & champagne-gold printed ribbons -->
    <path d="M0,136 C210,208 470,115 856,192 L856,288 C515,212 245,305 0,242 Z" fill="url(#idFrontTealRibbon)"/>
    <path d="M0,418 C250,350 560,448 856,330 L856,500 L0,500 Z" fill="url(#idFrontGoldRibbon)"/>
    <!-- Right corner geometric tech accent -->
    <path d="M675,500 L856,375 L856,500 Z" fill="#0d9488" fill-opacity="0.14"/>
    <path d="M735,500 L856,418 L856,500 Z" fill="#1d4ed8" fill-opacity="0.18"/>
    <!-- Clearly visible fine guilloche security waves -->
    <g fill="none" stroke="#0f766e" stroke-opacity="0.22" stroke-width="1.35">
      <path d="M-10,315 C175,248 365,388 575,298 C710,240 790,285 866,252"/>
      <path d="M-10,328 C175,261 365,401 575,311 C710,253 790,298 866,265"/>
      <path d="M-10,341 C175,274 365,414 575,324 C710,266 790,311 866,278"/>
    </g>
    <g fill="none" stroke="#d97706" stroke-opacity="0.22" stroke-width="1.1">
      <path d="M-10,354 C175,287 365,427 575,337 C710,279 790,324 866,291"/>
    </g>
    <!-- Official Digital Tech circular security seal watermark -->
    <g transform="translate(340,326)" opacity="0.11" fill="none" stroke="#0b245e">
      <circle cx="0" cy="0" r="94" stroke-width="3.2" stroke-dasharray="7 4"/>
      <circle cx="0" cy="0" r="76" stroke-width="2" stroke="#0d9488"/>
      <circle cx="0" cy="0" r="56" stroke-width="1.4" stroke-dasharray="3 3"/>
      <text x="0" y="15" text-anchor="middle" font-size="44" font-weight="900" fill="#0b245e" stroke="none" font-family="Bahamas, Segoe UI, sans-serif">DT</text>
    </g>
    <!-- Crisp PCB circuit accents -->
    <g stroke="#0284c7" stroke-width="2" fill="none" opacity="0.24">
      <path d="M16,455 L96,455 L124,427 L206,427"/>
      <circle cx="206" cy="427" r="4" fill="#0d9488"/>
      <path d="M856,196 L786,196 L760,222 L696,222"/>
      <circle cx="696" cy="222" r="4" fill="#d97706"/>
    </g>
  </svg>
`;

const IDCARD_PIN_SVG = `<svg class="idcard-footer-pin" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/></svg>`;

/**
 * Downscale a decoded Image once so live slider/tilt editing runs in <5ms even on old PCs.
 */
export function prepareSignatureCanvas(img, maxDim = 420) {
  const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
  const w = Math.max(1, Math.round((img.width || 1) * scale));
  const h = Math.max(1, Math.round((img.height || 1) * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return c;
}

/**
 * Fast auto-crop, background-removal, tilt & ink-enhancement on a prepared canvas.
 */
export function processSignatureCanvas(srcCanvas, opts = {}) {
  const {
    threshold = 205,
    inkMode = "blue",
    bold = false,
    rotateDeg = 0,
    tiltDeg = 0,
  } = opts;

  const totalDeg = rotateDeg + tiltDeg;
  const rad = (totalDeg * Math.PI) / 180;
  const sw = srcCanvas.width;
  const sh = srcCanvas.height;

  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const rw = Math.max(1, Math.ceil(sw * cos + sh * sin));
  const rh = Math.max(1, Math.ceil(sw * sin + sh * cos));

  const work = document.createElement("canvas");
  work.width = rw;
  work.height = rh;
  const ctx = work.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, rw, rh);
  ctx.save();
  ctx.translate(rw / 2, rh / 2);
  ctx.rotate(rad);
  ctx.drawImage(srcCanvas, -sw / 2, -sh / 2);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, rw, rh);
  const d = imgData.data;

  let minX = rw, minY = rh, maxX = -1, maxY = -1;
  const invBand = 1 / 24;
  const inkR = inkMode === "blue" ? 18 : 15;
  const inkG = inkMode === "blue" ? 66 : 23;
  const inkB = inkMode === "blue" ? 182 : 42;
  const tintSolid = inkMode === "blue" || inkMode === "black";

  for (let y = 0; y < rh; y++) {
    const rowOff = y * rw * 4;
    for (let x = 0; x < rw; x++) {
      const i = rowOff + x * 4;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const lum = (r * 77 + g * 150 + b * 29) >> 8;

      if (lum >= threshold) {
        d[i + 3] = 0;
      } else {
        let strength = (threshold - lum) * invBand;
        if (strength > 1) strength = 1;
        if (bold) {
          strength *= 1.45;
          if (strength > 1) strength = 1;
        }
        const alpha = (strength * 255) | 0;
        d[i + 3] = alpha;

        if (tintSolid) {
          d[i] = inkR;
          d[i + 1] = inkG;
          d[i + 2] = inkB;
        } else {
          d[i] = (r * 0.72) | 0;
          d[i + 1] = (g * 0.72) | 0;
          d[i + 2] = (b * 0.78) | 0;
        }

        if (alpha > 28) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  if (maxX < minX || maxY < minY) {
    return work.toDataURL("image/png");
  }

  const pad = 10;
  const cx = Math.max(0, minX - pad);
  const cy = Math.max(0, minY - pad);
  const cw = Math.min(rw - cx, (maxX - minX + 1) + pad * 2);
  const ch = Math.min(rh - cy, (maxY - minY + 1) + pad * 2);

  const out = document.createElement("canvas");
  out.width = cw;
  out.height = ch;
  out.getContext("2d").drawImage(work, cx, cy, cw, ch, 0, 0, cw, ch);
  return out.toDataURL("image/png");
}

export function getStudentCustomSig(rollNo) {
  if (!rollNo) return "";
  try {
    return localStorage.getItem(`dt_stu_sig_${rollNo}`) || "";
  } catch {
    return "";
  }
}

export function setStudentCustomSig(rollNo, dataUrl) {
  if (!rollNo) return;
  try {
    if (dataUrl) localStorage.setItem(`dt_stu_sig_${rollNo}`, dataUrl);
    else localStorage.removeItem(`dt_stu_sig_${rollNo}`);
  } catch {}
}

export function renderStudentIdCardHtml(student, branding = {}, showAdminControls = false, uiOpts = {}) {
  const rawInst = branding.institute_name || "";
  const split = formatInstituteSplit(rawInst, "COMPUTER TRAINING CENTRE");
  const instTitle = split.main;
  const instSub = split.sub || branding.institute_tagline || "COMPUTER TRAINING CENTRE";
  const tagline = branding.institute_tagline || "ISO 9001:2015 Certified Assessment Centre";
  const logoUrl = getEffectiveLogoUrl(branding.institute_logo);
  const savedSig = branding.auth_signature || "";
  const customSig = getStudentCustomSig(student.roll_no);

  const sigMode = uiOpts.sigMode || (customSig ? "new" : "saved");
  const activeSig = sigMode === "new" ? (customSig || savedSig) : savedSig;
  const sizeMode = uiOpts.sizeMode || "pvc"; // "pvc" | "student"
  const viewSide = uiOpts.viewSide || "front"; // "front" | "back" | "3d"
  const printLayout = uiOpts.printLayout || "both-side"; // "both-side" | "both-duplex" | "single"
  const signLabel = branding.cert_sign_right || "Auth. Signature";

  const hasPhoto = Boolean(student.photo && student.photo.startsWith("data:image/"));
  const initials = escapeHtml((student.student_name || "?").slice(0, 2).toUpperCase());
  const photoHtml = hasPhoto
    ? `<img src="${escapeHtml(student.photo)}" alt="${escapeHtml(student.student_name)}" decoding="async" />`
    : `<div class="idcard-photo-fallback">${initials}</div>`;

  const issueDate = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
  const sessionYear = Math.max(2027, new Date().getFullYear());
  const isScholarship = student.reg_type === "scholarship";
  const courseText = student.batch ? `${student.course || ""} (${student.batch})`.trim() : (student.course || "");
  const fullCenter = split.sub ? `${split.main} ${split.sub}` : split.main;
  const formatDob = (iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
    if (!m) return String(iso || "").trim().toUpperCase();
    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    return `${m[3]}-${months[Number(m[2]) - 1] || m[2]}-${m[1]}`;
  };
  const up = (v) => String(v || "").trim().toUpperCase();
  const dobText = formatDob(student.dob);
  const genderText = up(student.gender);
  const primaryRegNo = isScholarship
    ? up(student.reg_no || student.roll_no)
    : up(student.roll_no || student.reg_no);
  const detailRows = [
    { label: "Reg. No.", value: primaryRegNo, cls: "highlight-reg" },
    { label: "Student Name", value: up(student.student_name) },
    { label: "Father's Name", value: up(student.father_name) },
    { label: isScholarship ? "Class" : "Course", value: up(courseText) },
    ...(dobText && genderText
      ? [{ split: true, dob: dobText, gender: genderText }]
      : [{ label: dobText ? "Date of Birth" : "Gender", value: dobText || genderText }]),
    { label: "Mobile No.", value: up(student.mobile) },
    { label: "Exam Center", value: up(fullCenter) },
  ].filter((row) => row.split || row.value !== "");
  const subbarText = isScholarship
    ? `Scholarship Test ${sessionYear}`
    : `Student Identity Card • Session ${sessionYear}`;

  return `
    <div class="idcard-controls-bar no-print">
      <div class="idcard-controls-group">
        <div class="tab-bar compact" role="tablist" aria-label="Card Side">
          <button type="button" class="tab-btn ${viewSide === "front" ? "active" : ""}" data-idcard-side="front">Front</button>
          <button type="button" class="tab-btn ${viewSide === "back" ? "active" : ""}" data-idcard-side="back">Back</button>
          <button type="button" class="tab-btn ${viewSide === "3d" ? "active" : ""}" data-idcard-side="3d">3D View</button>
        </div>

        <select id="idcard-size-select" class="compact-select" title="Print Size">
          <option value="pvc" ${sizeMode === "pvc" ? "selected" : ""}>PVC Card (85.6 &times; 54 mm)</option>
          <option value="student" ${sizeMode === "student" ? "selected" : ""}>Student Large (105 &times; 68 mm)</option>
        </select>

        <select id="idcard-layout-select" class="compact-select" title="Cyber Cafe Print Layout">
          <option value="both-side" ${printLayout === "both-side" ? "selected" : ""}>Both Sides (Lamination / Cut)</option>
          <option value="both-duplex" ${printLayout === "both-duplex" ? "selected" : ""}>Both Sides (2 Pages • PVC Tray)</option>
          <option value="single" ${printLayout === "single" ? "selected" : ""}>Current Side Only</option>
        </select>

        ${showAdminControls ? `
          <div class="tab-bar compact" role="group" aria-label="Signature Source">
            <button type="button" class="tab-btn ${sigMode === "saved" ? "active" : ""}" data-idcard-sigmode="saved">Saved Sign</button>
            <button type="button" class="tab-btn ${sigMode === "new" ? "active" : ""}" data-idcard-sigmode="new">New Sign</button>
          </div>
          <button type="button" id="btn-open-signature-editor" class="btn btn-sm btn-secondary">
            ${sigMode === "new" ? "Upload / Edit Sign" : (savedSig ? "Edit Saved Sign" : "+ Add Sign")}
          </button>
        ` : ""}
      </div>

      <button type="button" id="btn-print-id-card" class="btn btn-sm btn-primary">Print / Save ID Card</button>
    </div>

    <div class="idcard-size-note no-print">
      <span>${sizeMode === "pvc" ? "Exact PAN / CR80 PVC Card Size: 85.6 mm &times; 54.0 mm (ISO/IEC 7810 ID-1)" : "Student Large Lanyard Size: 105.0 mm &times; 68.0 mm"}</span>
      <span id="idcard-3d-controls" class="${viewSide === "3d" ? "" : "hidden"}"> &bull; Drag or move cursor to tilt &bull; <button type="button" id="btn-flip-3d-idcard" class="btn-icon small" style="color:var(--accent);font-weight:700;">Flip Front / Back</button> &bull; <button type="button" id="btn-spin-3d-idcard" class="btn-icon small" style="color:#059669;font-weight:700;">Auto Spin</button></span>
    </div>

    <div class="card-3d-stage ${viewSide === "3d" ? "mode-3d" : ""}" data-3d-stage="idcard">
      <div id="student-id-card-sheet" class="idcard-flip-wrap size-${sizeMode} side-${viewSide}">
        <!-- FRONT SIDE -->
        <div class="student-id-card idcard-face idcard-front">
          <div class="idcard-front-bg" aria-hidden="true">${IDCARD_FRONT_BG_SVG}</div>
          <div class="idcard-header">
            <div class="idcard-logo-box"><img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(instTitle)}" decoding="async" /></div>
            <div class="idcard-brand-text">
              <div class="brand-lockup">
                <h2>${escapeHtml(instTitle)}</h2>
                <span>${escapeHtml(instSub)}</span>
              </div>
            </div>
            <div class="idcard-verified-seal">
              <img src="${escapeHtml(BANNER_ASSETS.isoBadgeSrc)}" alt="ISO 9001:2015 Certified" class="idcard-iso-img" decoding="async" />
            </div>
          </div>

          <div class="idcard-subbar is-centered">
            <span>${escapeHtml(subbarText)}</span>
          </div>

          <div class="idcard-body">
            <div class="idcard-details-grid">
              ${detailRows.map((r) => r.split ? `
                <div class="idcard-field idcard-field-split">
                  <span class="idcard-label">DOB</span>
                  <strong class="idcard-val idcard-split-dob">${escapeHtml(r.dob)}</strong>
                  <span class="idcard-gender-group">
                    <span class="idcard-label idcard-label-inline">Gender</span>
                    <strong class="idcard-val idcard-split-gender">${escapeHtml(r.gender)}</strong>
                  </span>
                </div>
              ` : `
                <div class="idcard-field">
                  <span class="idcard-label">${escapeHtml(r.label)}</span>
                  <strong class="idcard-val ${r.cls || ""}">${escapeHtml(r.value)}</strong>
                </div>
              `).join("")}
            </div>

            <div class="idcard-right-col">
              <div class="idcard-photo-frame ${hasPhoto ? "clickable-photo" : ""}" ${hasPhoto ? `data-lightbox-src="${escapeHtml(student.photo)}" data-lightbox-cap="${escapeHtml(student.student_name)}"` : ""}>
                ${photoHtml}
              </div>
              <div class="idcard-sign-box ${activeSig ? "has-sign" : ""}">
                ${activeSig
                  ? `<img src="${escapeHtml(activeSig)}" alt="Authorized Signature" class="idcard-sign-img" />`
                  : `<div class="idcard-sign-placeholder">Signature</div>`
                }
                <div class="idcard-sign-line"></div>
                <span class="idcard-sign-label">${escapeHtml(signLabel)}</span>
              </div>
              <div class="idcard-issue-tag">ISSUED: ${escapeHtml(issueDate)}</div>
            </div>
          </div>

          <div class="idcard-footer-ribbon">
            <span class="idcard-footer-text">${IDCARD_PIN_SVG}<span>${escapeHtml(INSTITUTE_ADDRESS.toUpperCase())} &bull; <strong>MOB: ${escapeHtml(INSTITUTE_PHONE)}</strong></span></span>
          </div>
        </div>

        <!-- BACK SIDE (Reusable Digital Tech Banner Layout) -->
        <div class="student-id-card idcard-face idcard-back">
          ${renderIdCardBackHtml(student, branding)}
        </div>
      </div>
    </div>
  `;
}
