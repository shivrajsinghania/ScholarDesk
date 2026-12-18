import { escapeHtml } from "./utils.js";
import { getEffectiveLogoUrl, formatInstituteSplit, ISO_BADGE_SVG, INSTITUTE_ADDRESS, INSTITUTE_PHONE } from "./branding.js";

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
  const courseText = student.batch ? `${student.course} (${student.batch})` : student.course;
  const fullCenter = split.sub ? `${split.main} ${split.sub}` : split.main;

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
          <div class="idcard-header">
            <div class="idcard-logo-box"><img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(instTitle)}" decoding="async" /></div>
            <div class="idcard-brand-text">
              <div class="brand-lockup">
                <h2>${escapeHtml(instTitle)}</h2>
                <span>${escapeHtml(instSub)}</span>
              </div>
              <p>${escapeHtml(tagline)}</p>
            </div>
            <div class="idcard-verified-seal">${ISO_BADGE_SVG}</div>
          </div>

          <div class="idcard-subbar">
            <span>OFFICIAL STUDENT IDENTITY CARD</span>
            <span>SESSION ${new Date().getFullYear()}</span>
          </div>

          <div class="idcard-body">
            <div class="idcard-details-grid">
              <div class="idcard-field">
                <span class="idcard-label">Roll / Regd. No.</span>
                <strong class="idcard-val highlight">${escapeHtml(student.roll_no || "—")}</strong>
              </div>
              <div class="idcard-field">
                <span class="idcard-label">Student Name</span>
                <strong class="idcard-val">${escapeHtml(student.student_name || "—")}</strong>
              </div>
              <div class="idcard-field">
                <span class="idcard-label">Father's Name</span>
                <strong class="idcard-val">${escapeHtml(student.father_name || "—")}</strong>
              </div>
              <div class="idcard-field">
                <span class="idcard-label">Course</span>
                <strong class="idcard-val">${escapeHtml(courseText || "—")}</strong>
              </div>
              <div class="idcard-field">
                <span class="idcard-label">Mobile No.</span>
                <strong class="idcard-val">${escapeHtml(student.mobile || "—")}</strong>
              </div>
              <div class="idcard-field">
                <span class="idcard-label">Date of Issue</span>
                <strong class="idcard-val">${escapeHtml(issueDate)}</strong>
              </div>
              <div class="idcard-field">
                <span class="idcard-label">Auth. Center</span>
                <strong class="idcard-val">${escapeHtml(fullCenter)}</strong>
              </div>
            </div>

            <div class="idcard-right-col">
              <div class="idcard-photo-frame ${hasPhoto ? "clickable-photo" : ""}" ${hasPhoto ? `data-lightbox-src="${escapeHtml(student.photo)}" data-lightbox-cap="${escapeHtml(student.student_name)}"` : ""}>
                ${photoHtml}
              </div>
              <div class="idcard-sign-box">
                ${activeSig
                  ? `<img src="${escapeHtml(activeSig)}" alt="Authorized Signature" class="idcard-sign-img" />`
                  : `<div class="idcard-sign-placeholder">${showAdminControls ? "No Signature" : "Authorized Seal"}</div>`
                }
                <div class="idcard-sign-line"></div>
                <span class="idcard-sign-label">${escapeHtml(signLabel)}</span>
              </div>
            </div>
          </div>

          <div class="idcard-footer-ribbon">
            <span>${escapeHtml(INSTITUTE_ADDRESS)} &bull; Mob: ${escapeHtml(INSTITUTE_PHONE)}</span>
          </div>
        </div>

        <!-- BACK SIDE (Colorful Digital Tech Branding) -->
        <div class="student-id-card idcard-face idcard-back">
          <div class="idcard-back-waves" aria-hidden="true">
            <svg viewBox="0 0 560 340" preserveAspectRatio="none">
              <path d="M0 0h560v115C420 155 180 70 0 135V0z" fill="rgba(29,99,237,0.18)"/>
              <path d="M0 230c170-55 340 35 560-35v145H0v-110z" fill="rgba(14,165,233,0.20)"/>
              <path d="M0 264c180-40 360 30 560-20v96H0v-76z" fill="#0f2354"/>
            </svg>
          </div>
          <div class="idcard-back-inner">
            <div class="idcard-back-top">
              <div class="idcard-back-logo"><img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(instTitle)}" decoding="async" /></div>
              <div class="idcard-back-iso">${ISO_BADGE_SVG}</div>
            </div>
            <div class="idcard-back-brand">
              <h2>${escapeHtml(instTitle)}</h2>
              <span>${escapeHtml(instSub)}</span>
              <p class="idcard-back-addr">${escapeHtml(INSTITUTE_ADDRESS)}</p>
              <p class="idcard-back-phone">Helpline / Contact: +91 ${escapeHtml(INSTITUTE_PHONE)}</p>
            </div>
            <div class="idcard-back-badges">
              <span>Computer Education</span>
              <span>Skill Assessment</span>
              <span>Verified Certification</span>
            </div>
            <div class="idcard-back-footer">
              <span>ID: ${escapeHtml(student.roll_no || "—")}</span>
              <span>If found, please return to ${escapeHtml(fullCenter)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}
