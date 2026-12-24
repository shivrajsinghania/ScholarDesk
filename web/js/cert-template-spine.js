/**
 * New Template 1: Classic Blue — "The Spine" (Isolated Module)
 * Swiss modernist poster layout on fixed 297mm x 210mm A4 Landscape canvas.
 * Prefix: .dt-spine-* | Fonts: Bahnschrift, Segoe UI | Zero gradients.
 */

export const SPINE_TEMPLATE_ID = "new-the-spine";

function esc(val) {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function renderSpineFrontHtml(data) {
  const name = String(data.studentName || "").trim();
  const roll = String(data.rollNo || "").trim();
  const regNo = String(data.regNo || "").trim();
  const hasReg = Boolean(regNo && regNo !== "—" && regNo !== "-");
  const course = String(data.course || "").trim();
  const subject = String(data.subject || "").trim();
  const marks = String(data.marksPct ?? "").trim();
  const grade = String(data.grade || "").trim();
  const division = String(data.division || "").trim();
  const certNo = String(data.certNo || "").trim();
  const dateStr = String(data.dateStr || "").trim();
  const instMain = String(data.instMain || "DIGITAL TECH").trim();
  const instSub = String(data.instSub || "COMPUTER TRAINING CENTRE").trim();
  const address = String(data.address || "").trim();
  const logoSrc = String(data.logoSrc || "/assets/digital-tech-logo.jpg");
  const isoSrc = String(data.isoSrc || "/assets/banner/iso-9001-certified-badge.png");
  const authSig = String(data.authSig || "");
  const signLeft = String(data.signLeft || "Controller of Examinations").trim();
  const signRight = String(data.signRight || "Director / Principal").trim();

  const nameCls = name.length > 28 ? "is-xlong" : name.length > 18 ? "is-long" : "";

  const metaCols = [];
  if (roll) metaCols.push(`<div class="dt-spine-meta-col"><div class="dt-spine-meta-lbl">Roll No</div><div class="dt-spine-meta-val">${esc(roll)}</div></div>`);
  if (hasReg) metaCols.push(`<div class="dt-spine-meta-col"><div class="dt-spine-meta-lbl">Regd. No</div><div class="dt-spine-meta-val">${esc(regNo)}</div></div>`);
  if (dateStr) metaCols.push(`<div class="dt-spine-meta-col"><div class="dt-spine-meta-lbl">Date of Issue</div><div class="dt-spine-meta-val">${esc(dateStr)}</div></div>`);

  const scoreMeta = [grade ? `Grade ${grade}` : "", division].filter(Boolean).join(" • ");

  return `
    <div class="dt-spine-host" data-cert-scale-host="1">
      <div class="dt-spine-canvas" data-cert-scale-canvas="1">
        <div class="dt-spine-band">
          <div class="dt-spine-logo-ring"><img src="${esc(logoSrc)}" alt="${esc(instMain)}" decoding="async" /></div>
          <div class="dt-spine-inst-main">${esc(instMain)}</div>
          <div class="dt-spine-inst-sub">${esc(instSub)}</div>
          ${address ? `<div class="dt-spine-address">${esc(address)}</div>` : ""}
          <div class="dt-spine-band-bottom">
            <img class="dt-spine-iso" src="${esc(isoSrc)}" alt="ISO 9001:2015 Certified" decoding="async" />
            ${certNo ? `<div><div class="dt-spine-certno-label">Certificate No</div><div class="dt-spine-certno-val">${esc(certNo)}</div></div>` : ""}
          </div>
        </div>

        <div class="dt-spine-title-zone">
          <h1 class="dt-spine-title">CERTIFICATE</h1>
          <p class="dt-spine-subtitle">of completion</p>
        </div>

        <div class="dt-spine-name-zone">
          <p class="dt-spine-awarded">This is awarded to</p>
          <div class="dt-spine-orange-bar"></div>
          <h2 class="dt-spine-name ${nameCls}">${esc(name || "Student Name")}</h2>
        </div>

        <div class="dt-spine-desc-zone">
          <p class="dt-spine-desc">for completing <strong>${esc(subject || "the prescribed module")}</strong>, part of the <strong>${esc(course || "training")}</strong> programme.</p>
        </div>

        <div class="dt-spine-score-zone">
          <div class="dt-spine-score-num">${esc(marks || "0")}<span>%</span></div>
          ${scoreMeta ? `<div class="dt-spine-score-meta">${esc(scoreMeta)}</div>` : ""}
        </div>

        <div class="dt-spine-footer">
          ${metaCols.length ? `<div class="dt-spine-meta-row">${metaCols.join("")}</div>` : ""}
          <div class="dt-spine-signs">
            <div class="dt-spine-sign-col">
              <div class="dt-spine-sign-slot"></div>
              <div class="dt-spine-sign-rule"></div>
              <div class="dt-spine-sign-lbl">${esc(signLeft)}</div>
            </div>
            <div class="dt-spine-sign-col">
              <div class="dt-spine-sign-slot">${authSig ? `<img src="${esc(authSig)}" alt="Authorized Signature" />` : ""}</div>
              <div class="dt-spine-sign-rule"></div>
              <div class="dt-spine-sign-lbl">${esc(signRight)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}
