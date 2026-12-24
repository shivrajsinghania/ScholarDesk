/**
 * New Template 3: Modern Navy — "Boarding Pass" (Isolated Module)
 * Airline ticket / digital credential layout on fixed 297mm x 210mm A4 Landscape.
 * Prefix: .dt-boarding-* | Fonts: Segoe UI, Consolas | Zero gradients.
 */

export const BOARDING_TEMPLATE_ID = "new-boarding-pass";

function esc(val) {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildBarcodeSvg(seedStr) {
  const s = String(seedStr || "DIGITALTECH2026");
  const bars = [];
  let x = 4;
  for (let i = 0; i < 48; i++) {
    const code = s.charCodeAt(i % s.length) + i * 7;
    const w = (code % 3) + 1.1;
    if (i % 2 === 0 || (code % 5 === 0)) {
      bars.push(`<rect x="${x.toFixed(1)}" y="2" width="${w.toFixed(1)}" height="42" fill="#0A1F44"/>`);
    }
    x += w + ((code % 2) ? 1.4 : 2.1);
    if (x > 210) break;
  }
  return `<svg viewBox="0 0 216 46" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${bars.join("")}</svg>`;
}

export function renderBoardingFrontHtml(data) {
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

  const fields = [];
  if (roll) fields.push(`<div><div class="dt-boarding-field-lbl">Roll No</div><div class="dt-boarding-field-val">${esc(roll)}</div></div>`);
  if (hasReg) fields.push(`<div><div class="dt-boarding-field-lbl">Regd. No</div><div class="dt-boarding-field-val">${esc(regNo)}</div></div>`);
  if (grade) fields.push(`<div><div class="dt-boarding-field-lbl">Grade</div><div class="dt-boarding-field-val">${esc(grade)}</div></div>`);
  if (division) fields.push(`<div><div class="dt-boarding-field-lbl">Division</div><div class="dt-boarding-field-val">${esc(division)}</div></div>`);
  if (certNo) fields.push(`<div><div class="dt-boarding-field-lbl">Credential ID</div><div class="dt-boarding-field-val">${esc(certNo)}</div></div>`);
  if (dateStr) fields.push(`<div><div class="dt-boarding-field-lbl">Issued On</div><div class="dt-boarding-field-val">${esc(dateStr)}</div></div>`);

  const stubItems = [];
  if (grade) stubItems.push(`<div class="dt-boarding-stub-item"><div class="dt-boarding-field-lbl">Grade</div><div class="dt-boarding-field-val">${esc(grade)}</div></div>`);
  if (division) stubItems.push(`<div class="dt-boarding-stub-item"><div class="dt-boarding-field-lbl">Division</div><div class="dt-boarding-field-val">${esc(division)}</div></div>`);
  if (roll) stubItems.push(`<div class="dt-boarding-stub-item"><div class="dt-boarding-field-lbl">Roll No</div><div class="dt-boarding-field-val">${esc(roll)}</div></div>`);
  if (certNo) stubItems.push(`<div class="dt-boarding-stub-item"><div class="dt-boarding-field-lbl">Certificate No</div><div class="dt-boarding-field-val">${esc(certNo)}</div></div>`);
  if (dateStr) stubItems.push(`<div class="dt-boarding-stub-item"><div class="dt-boarding-field-lbl">Date</div><div class="dt-boarding-field-val">${esc(dateStr)}</div></div>`);

  return `
    <div class="dt-boarding-host" data-cert-scale-host="1">
      <div class="dt-boarding-canvas" data-cert-scale-canvas="1">
        <div class="dt-boarding-header">
          <div class="dt-boarding-brand">
            <img class="dt-boarding-logo" src="${esc(logoSrc)}" alt="${esc(instMain)}" decoding="async" />
            <div>
              <div class="dt-boarding-inst-main">${esc(instMain)}</div>
              <div class="dt-boarding-inst-sub">${esc(instSub)}</div>
              ${address ? `<div class="dt-boarding-inst-addr">${esc(address)}</div>` : ""}
            </div>
          </div>
          <img class="dt-boarding-iso" src="${esc(isoSrc)}" alt="ISO 9001:2015 Certified" decoding="async" />
        </div>

        <div class="dt-boarding-perf"></div>
        <div class="dt-boarding-notch top"></div>
        <div class="dt-boarding-notch bottom"></div>

        <div class="dt-boarding-main">
          <div class="dt-boarding-kicker">Passenger of Skill</div>
          <h2 class="dt-boarding-name ${nameCls}">${esc(name || "Student Name")}</h2>
          <p class="dt-boarding-cleared">Cleared for the next destination.</p>

          <div class="dt-boarding-route">
            <div class="dt-boarding-node">
              <div class="dt-boarding-node-lbl">Programme</div>
              <div class="dt-boarding-node-val">${esc(course || "Course")}</div>
            </div>
            <div class="dt-boarding-route-line">
              <svg viewBox="0 0 120 18" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <line x1="2" y1="9" x2="104" y2="9" stroke="#00B8D9" stroke-width="2.2" stroke-dasharray="4 4"/>
                <circle cx="4" cy="9" r="3" fill="#0A1F44"/>
                <polygon points="103,3 117,9 103,15" fill="#0A1F44"/>
              </svg>
            </div>
            <div class="dt-boarding-node right">
              <div class="dt-boarding-node-lbl">Destination / Subject</div>
              <div class="dt-boarding-node-val">${esc(subject || "Subject")}</div>
            </div>
          </div>

          <div class="dt-boarding-grid">${fields.join("")}</div>

          <div class="dt-boarding-signs">
            <div class="dt-boarding-sign-col">
              <div class="dt-boarding-sign-slot"></div>
              <div class="dt-boarding-sign-rule"></div>
              <div class="dt-boarding-sign-lbl">${esc(signLeft)}</div>
            </div>
            <div class="dt-boarding-sign-col">
              <div class="dt-boarding-sign-slot">${authSig ? `<img src="${esc(authSig)}" alt="Authorized Signature" />` : ""}</div>
              <div class="dt-boarding-sign-rule"></div>
              <div class="dt-boarding-sign-lbl">${esc(signRight)}</div>
            </div>
          </div>
        </div>

        <div class="dt-boarding-stub">
          <div class="dt-boarding-stub-head">Boarding Pass • Score</div>
          <div class="dt-boarding-stub-score">${esc(marks || "0")}<span>%</span></div>
          <div class="dt-boarding-stub-list">${stubItems.join("")}</div>
          <div class="dt-boarding-barcode">
            ${buildBarcodeSvg(certNo || roll || name)}
            <div class="dt-boarding-barcode-code">${esc(certNo || roll || "VERIFIED")}</div>
          </div>
        </div>
      </div>
    </div>
  `;
}
