/**
 * New Template 6: Dark Gold — "Black Tie Medallion" (Isolated Module)
 * Art deco film awards layout on fixed 297mm x 210mm A4 Landscape canvas.
 * Prefix: .dt-blacktie-* | Fonts: Century Gothic, Constantia | Zero gradients.
 */

export const BLACKTIE_TEMPLATE_ID = "new-black-tie";

function esc(val) {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildCornerFanSvg(cls) {
  const rays = [];
  for (let a = 0; a <= 90; a += 15) {
    const rad = (a * Math.PI) / 180;
    const x = Math.cos(rad) * 44;
    const y = Math.sin(rad) * 44;
    rays.push(`<line x1="0" y1="0" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#D4AF37" stroke-width="1"/>`);
  }
  return `
    <svg class="dt-blacktie-fan ${cls}" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      ${rays.join("")}
      <path d="M0,18 A18,18 0 0,0 18,0" fill="none" stroke="#D4AF37" stroke-width="1.2"/>
      <path d="M0,30 A30,30 0 0,0 30,0" fill="none" stroke="#D4AF37" stroke-width="0.9"/>
      <path d="M0,42 A42,42 0 0,0 42,0" fill="none" stroke="#D4AF37" stroke-width="0.7"/>
    </svg>
  `;
}

function buildSunburstMedallionSvg(gradeText) {
  const rays = [];
  for (let i = 0; i < 36; i++) {
    const ang = (i * 10 * Math.PI) / 180;
    const rOuter = i % 2 === 0 ? 48 : 42;
    const x1 = 50 + Math.cos(ang) * 32;
    const y1 = 50 + Math.sin(ang) * 32;
    const x2 = 50 + Math.cos(ang) * rOuter;
    const y2 = 50 + Math.sin(ang) * rOuter;
    rays.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#D4AF37" stroke-width="${i % 2 === 0 ? "1.1" : "0.6"}"/>`);
  }
  return `
    <svg class="dt-blacktie-medallion-svg" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <path id="dt-bt-arc" d="M 27,54 A 23,23 0 0,0 73,54" />
      </defs>
      ${rays.join("")}
      <circle cx="50" cy="50" r="32" fill="#0C0C0E" stroke="#D4AF37" stroke-width="1.6"/>
      <circle cx="50" cy="50" r="28" fill="none" stroke="#F3E5AB" stroke-width="0.6" stroke-dasharray="2 2"/>
      ${gradeText ? `<text font-family="Century Gothic, Arial, sans-serif" font-size="4.8" font-weight="700" fill="#F3E5AB" letter-spacing="1.4"><textPath href="#dt-bt-arc" startOffset="50%" text-anchor="middle">${esc(gradeText.toUpperCase())}</textPath></text>` : ""}
    </svg>
  `;
}

export function renderBlackTieFrontHtml(data) {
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
  const logoSrc = String(data.logoSrc || "/assets/digital-tech-logo.jpg");
  const isoSrc = String(data.isoSrc || "/assets/banner/iso-9001-certified-badge.png");
  const authSig = String(data.authSig || "");
  const signLeft = String(data.signLeft || "Controller of Examinations").trim();
  const signRight = String(data.signRight || "Director / Principal").trim();

  const nameCls = name.length > 28 ? "is-xlong" : name.length > 18 ? "is-long" : "";
  const diamondParts = [
    roll ? `ROLL ${roll}` : "",
    hasReg ? `REG ${regNo}` : "",
    division ? division.toUpperCase() : "",
  ].filter(Boolean);
  const vertText = [certNo ? `NO. ${certNo}` : "", dateStr ? dateStr.toUpperCase() : ""].filter(Boolean).join("  •  ");

  return `
    <div class="dt-blacktie-host" data-cert-scale-host="1">
      <div class="dt-blacktie-canvas" data-cert-scale-canvas="1">
        ${buildCornerFanSvg("tl")}
        ${buildCornerFanSvg("br")}

        <div class="dt-blacktie-left">
          <div class="dt-blacktie-medallion-wrap">
            ${buildSunburstMedallionSvg(grade ? `Grade ${grade}` : "")}
            <div class="dt-blacktie-score-center">
              <div class="dt-blacktie-score-val">${esc(marks || "0")}%</div>
              <div class="dt-blacktie-score-lbl">Score</div>
            </div>
          </div>
          <div class="dt-blacktie-iso-wrap">
            <img class="dt-blacktie-iso" src="${esc(isoSrc)}" alt="ISO 9001:2015 Certified" decoding="async" />
          </div>
        </div>

        <div class="dt-blacktie-right">
          <div class="dt-blacktie-brand">
            <div>
              <div class="dt-blacktie-inst-main">${esc(instMain)}</div>
              <div class="dt-blacktie-inst-sub">${esc(instSub)}</div>
            </div>
            <img class="dt-blacktie-logo" src="${esc(logoSrc)}" alt="${esc(instMain)}" decoding="async" />
          </div>

          <p class="dt-blacktie-kicker">Award of Merit</p>
          <h2 class="dt-blacktie-name ${nameCls}">${esc(name || "Student Name")}</h2>
          <div class="dt-blacktie-rule"></div>
          <p class="dt-blacktie-desc">Honoured for excellence in <strong>${esc(subject || "the prescribed subject")}</strong> under the <strong>${esc(course || "training")}</strong> programme.</p>
          ${diamondParts.length ? `<div class="dt-blacktie-diamond-line">${diamondParts.map(esc).join(" &diams; ")}</div>` : ""}

          <div class="dt-blacktie-signs">
            <div class="dt-blacktie-sign-col">
              <div class="dt-blacktie-sign-slot"></div>
              <div class="dt-blacktie-sign-rule"></div>
              <div class="dt-blacktie-sign-lbl">${esc(signLeft)}</div>
            </div>
            <div class="dt-blacktie-sign-col">
              <div class="dt-blacktie-sign-slot">${authSig ? `<img src="${esc(authSig)}" alt="Authorized Signature" />` : ""}</div>
              <div class="dt-blacktie-sign-rule"></div>
              <div class="dt-blacktie-sign-lbl">${esc(signRight)}</div>
            </div>
          </div>
        </div>

        ${vertText ? `<div class="dt-blacktie-vertical">${esc(vertText)}</div>` : ""}
      </div>
    </div>
  `;
}
