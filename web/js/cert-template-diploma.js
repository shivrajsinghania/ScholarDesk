/**
 * New Template 4: Royal Red — "University Diploma" (A4 LANDSCAPE)
 * Old university diploma layout on fixed 297mm x 210mm A4 Landscape canvas.
 * Prefix: .dt-diploma-* | Fonts: Old English Text MT, Garamond | Zero gradients.
 */

export const DIPLOMA_TEMPLATE_ID = "new-university-diploma";

function esc(val) {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildWaxSealSvg() {
  return `
    <svg class="dt-diploma-wax" viewBox="0 0 90 112" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="30,68 18,108 32,100 40,108 42,68" fill="#6E0F25" stroke="#4A0918" stroke-width="1"/>
      <polygon points="60,68 72,108 58,100 50,108 48,68" fill="#6E0F25" stroke="#4A0918" stroke-width="1"/>
      <circle cx="45" cy="44" r="30" fill="#6E0F25" stroke="#4A0918" stroke-width="1.5"/>
      <circle cx="45" cy="44" r="24" fill="none" stroke="#A8842C" stroke-width="1.8" stroke-dasharray="3 2"/>
      <circle cx="45" cy="44" r="19" fill="#5B0C1F" stroke="#A8842C" stroke-width="1.2"/>
      <text x="45" y="42" text-anchor="middle" font-family="Garamond, Georgia, serif" font-size="10" font-weight="700" fill="#FFFDF6" letter-spacing="0.8">SEAL</text>
      <text x="45" y="53" text-anchor="middle" font-family="Garamond, Georgia, serif" font-size="7" font-weight="700" fill="#A8842C" letter-spacing="0.6">VERIFIED</text>
    </svg>
  `;
}

export function renderDiplomaFrontHtml(data) {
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

  const nameCls = name.length > 28 ? "is-xlong" : name.length > 20 ? "is-long" : "";
  const regText = hasReg ? ` (Registration No. <strong>${esc(regNo)}</strong>)` : "";
  const dateClause = dateStr ? ` on this <strong>${esc(dateStr)}</strong>` : "";

  return `
    <div class="dt-diploma-host" data-cert-scale-host="1">
      <div class="dt-diploma-canvas" data-cert-scale-canvas="1">
        <div class="dt-diploma-rule"></div>
        <img class="dt-diploma-watermark" src="${esc(logoSrc)}" alt="" aria-hidden="true" />

        <div class="dt-diploma-top-meta">
          <span>${certNo ? `Certificate No: ${esc(certNo)}` : ""}</span>
          <span>${roll ? `Roll No: ${esc(roll)}` : ""}</span>
        </div>

        <div class="dt-diploma-header">
          <img class="dt-diploma-logo" src="${esc(logoSrc)}" alt="${esc(instMain)}" decoding="async" />
          <h1 class="dt-diploma-inst-main">${esc(instMain)}</h1>
          <div class="dt-diploma-inst-sub">${esc(instSub)}</div>
          ${address ? `<div class="dt-diploma-addr">${esc(address)}</div>` : ""}
          <div class="dt-diploma-gold-line"></div>
        </div>

        <div class="dt-diploma-name-zone">
          <h2 class="dt-diploma-name ${nameCls}">${esc(name || "Student Name")}</h2>
        </div>

        <div class="dt-diploma-body-zone">
          <p class="dt-diploma-body">
            The Academic Council, having examined <strong>${esc(name || "the candidate")}</strong>${regText}
            in the <strong>${esc(course || "prescribed")}</strong> programme, admits the candidate to this Diploma${dateClause}.
          </p>
        </div>

        <div class="dt-diploma-table-zone">
          <table class="dt-diploma-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Marks %</th>
                <th>Grade</th>
                <th>Division</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>${esc(subject || "All Subjects")}</td>
                <td>${esc(marks || "0")}%</td>
                <td>${esc(grade || "—")}</td>
                <td>${esc(division || "—")}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="dt-diploma-footer">
          <img class="dt-diploma-iso" src="${esc(isoSrc)}" alt="ISO 9001:2015 Certified" decoding="async" />
          <div class="dt-diploma-sign-col">
            <div class="dt-diploma-sign-slot"></div>
            <div class="dt-diploma-sign-rule"></div>
            <div class="dt-diploma-sign-lbl">${esc(signLeft)}</div>
          </div>
          <div class="dt-diploma-sign-col">
            <div class="dt-diploma-sign-slot">${authSig ? `<img src="${esc(authSig)}" alt="Authorized Signature" />` : ""}</div>
            <div class="dt-diploma-sign-rule"></div>
            <div class="dt-diploma-sign-lbl">${esc(signRight)}</div>
          </div>
          ${buildWaxSealSvg()}
        </div>
      </div>
    </div>
  `;
}
