/**
 * New Template 5: Green Leaf — "Growth Journey" (Isolated Module)
 * Soft organic layout on fixed 297mm x 210mm A4 Landscape canvas.
 * Prefix: .dt-growth-* | Fonts: Candara, Segoe Script | Zero gradients.
 */

export const GROWTH_TEMPLATE_ID = "new-growth-journey";

function esc(val) {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildOrganicRightSvg() {
  return `
    <svg class="dt-growth-right-svg" viewBox="0 0 112 210" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M18,0 C4,42 32,78 16,126 C6,158 24,186 14,210 L112,210 L112,0 Z" fill="#E9DFC4"/>
      <path d="M28,0 C12,48 40,86 24,132 C12,166 32,190 22,210 L112,210 L112,0 Z" fill="#14532D"/>
      <path d="M56,94 C78,72 96,74 102,96 C84,114 66,112 56,94 Z" fill="#4C9A2A" opacity="0.55"/>
      <path d="M40,122 C60,104 78,108 82,126 C64,142 48,138 40,122 Z" fill="#4C9A2A" opacity="0.35"/>
      <path d="M68,66 C86,52 100,56 104,70 C88,82 74,78 68,66 Z" fill="#E9DFC4" opacity="0.22"/>
    </svg>
  `;
}

export function renderGrowthFrontHtml(data) {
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

  const metaItems = [];
  if (certNo) metaItems.push(`<div><div class="dt-growth-rm-lbl">Certificate No</div><div class="dt-growth-rm-val">${esc(certNo)}</div></div>`);
  if (roll) metaItems.push(`<div><div class="dt-growth-rm-lbl">Roll No</div><div class="dt-growth-rm-val">${esc(roll)}</div></div>`);
  if (hasReg) metaItems.push(`<div><div class="dt-growth-rm-lbl">Regd. No</div><div class="dt-growth-rm-val">${esc(regNo)}</div></div>`);
  if (dateStr) metaItems.push(`<div><div class="dt-growth-rm-lbl">Date</div><div class="dt-growth-rm-val">${esc(dateStr)}</div></div>`);

  const gradeDiv = [grade ? `Grade ${grade}` : "", division].filter(Boolean).join(", ");

  return `
    <div class="dt-growth-host" data-cert-scale-host="1">
      <div class="dt-growth-canvas" data-cert-scale-canvas="1">
        ${buildOrganicRightSvg()}

        <div class="dt-growth-header">
          <img class="dt-growth-logo" src="${esc(logoSrc)}" alt="${esc(instMain)}" decoding="async" />
          <div>
            <div class="dt-growth-inst-main">${esc(instMain)}</div>
            <div class="dt-growth-inst-sub">${esc(instSub)}</div>
            ${address ? `<div class="dt-growth-addr">${esc(address)}</div>` : ""}
          </div>
        </div>

        <img class="dt-growth-iso" src="${esc(isoSrc)}" alt="ISO 9001:2015 Certified" decoding="async" />

        <div class="dt-growth-hero">
          <p class="dt-growth-script">Well done,</p>
          <h2 class="dt-growth-name ${nameCls}">${esc(name || "Student Name")}</h2>
          <p class="dt-growth-sentence">You planted the effort. This is what grew.</p>
        </div>

        <div class="dt-growth-timeline">
          <div class="dt-growth-vine-line"></div>
          <div class="dt-growth-steps">
            <div class="dt-growth-step">
              <div class="dt-growth-node">1</div>
              <div class="dt-growth-step-lbl">Enrolled in</div>
              <div class="dt-growth-step-val">${esc(course || "Programme")}</div>
            </div>
            <div class="dt-growth-step">
              <div class="dt-growth-node">2</div>
              <div class="dt-growth-step-lbl">Studied</div>
              <div class="dt-growth-step-val">${esc(subject || "Subject")}</div>
            </div>
            <div class="dt-growth-step">
              <div class="dt-growth-node">3</div>
              <div class="dt-growth-step-lbl">Scored</div>
              <div class="dt-growth-step-val">${esc(marks || "0")}%</div>
            </div>
            <div class="dt-growth-step">
              <div class="dt-growth-node done">&#10003;</div>
              <div class="dt-growth-step-lbl">Achieved</div>
              <div class="dt-growth-step-val">${esc(gradeDiv || "Passed")}</div>
            </div>
          </div>
        </div>

        <div class="dt-growth-signs">
          <div class="dt-growth-sign-col">
            <div class="dt-growth-sign-slot"></div>
            <div class="dt-growth-sign-rule"></div>
            <div class="dt-growth-sign-lbl">${esc(signLeft)}</div>
          </div>
          <div class="dt-growth-sign-col">
            <div class="dt-growth-sign-slot">${authSig ? `<img src="${esc(authSig)}" alt="Authorized Signature" />` : ""}</div>
            <div class="dt-growth-sign-rule"></div>
            <div class="dt-growth-sign-lbl">${esc(signRight)}</div>
          </div>
        </div>

        <div class="dt-growth-right-meta">${metaItems.join("")}</div>
      </div>
    </div>
  `;
}
