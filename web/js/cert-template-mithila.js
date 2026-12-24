/**
 * Template 2: Golden Frame — "Mithila Heritage" (Isolated Module)
 * Fixed 297mm x 210mm A4 Landscape Madhubani Certificate Front.
 * Uses only inline SVG + Windows/bundled fonts (Palatino Linotype, Nirmala UI).
 * Zero gradients, zero external dependencies, zero shared template CSS/markup.
 */

export const MITHILA_TEMPLATE_ID = "new-mithila-heritage";

function esc(val) {
  return String(val ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildMadhubaniBorderSvg() {
  const topBottomTiles = [];
  for (let x = 22; x <= 264; x += 24) {
    const isFish = ((x - 22) / 24) % 2 === 0;
    if (isFish) {
      topBottomTiles.push(`
        <g transform="translate(${x}, 7)">
          <path d="M-9,0 C-5,-4.2 3,-4.2 7,0 C3,4.2 -5,4.2 -9,0 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="0.65"/>
          <path d="M-7,0 C-4,-2.5 1.5,-2.5 4.5,0 C1.5,2.5 -4,2.5 -7,0 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="0.45"/>
          <polygon points="7,0 11,-3.5 11,3.5" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.55"/>
          <circle cx="-4.8" cy="-0.4" r="0.9" fill="#FBF3DF" stroke="#1A1410" stroke-width="0.4"/>
          <line x1="-1.5" y1="-2.2" x2="-1.5" y2="2.2" stroke="#1A1410" stroke-width="0.4"/>
          <line x1="1.2" y1="-2" x2="1.2" y2="2" stroke="#1A1410" stroke-width="0.4"/>
        </g>
        <g transform="translate(${x}, 203)">
          <path d="M-9,0 C-5,-4.2 3,-4.2 7,0 C3,4.2 -5,4.2 -9,0 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="0.65"/>
          <path d="M-7,0 C-4,-2.5 1.5,-2.5 4.5,0 C1.5,2.5 -4,2.5 -7,0 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="0.45"/>
          <polygon points="7,0 11,-3.5 11,3.5" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.55"/>
          <circle cx="-4.8" cy="-0.4" r="0.9" fill="#FBF3DF" stroke="#1A1410" stroke-width="0.4"/>
          <line x1="-1.5" y1="-2.2" x2="-1.5" y2="2.2" stroke="#1A1410" stroke-width="0.4"/>
          <line x1="1.2" y1="-2" x2="1.2" y2="2" stroke="#1A1410" stroke-width="0.4"/>
        </g>
      `);
    } else {
      topBottomTiles.push(`
        <g transform="translate(${x}, 7)">
          <path d="M-10,1 C-7,-2.2 -4,-2.2 -2,1 C-4,3.2 -7,3.2 -10,1 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.5"/>
          <path d="M10,1 C7,-2.2 4,-2.2 2,1 C4,3.2 7,3.2 10,1 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.5"/>
          <path d="M0,-4.4 C2.6,-1.6 2.6,2.2 0,3.8 C-2.6,2.2 -2.6,-1.6 0,-4.4 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="0.55"/>
          <path d="M-4.6,-2.4 C-2,-1.5 -1,1.6 -2.2,3.4 C-4.2,2.4 -5.4,0 -4.6,-2.4 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="0.5"/>
          <path d="M4.6,-2.4 C2,-1.5 1,1.6 2.2,3.4 C4.2,2.4 5.4,0 4.6,-2.4 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="0.5"/>
          <circle cx="0" cy="0.2" r="1.1" fill="#FBF3DF" stroke="#1A1410" stroke-width="0.4"/>
        </g>
        <g transform="translate(${x}, 203)">
          <path d="M-10,1 C-7,-2.2 -4,-2.2 -2,1 C-4,3.2 -7,3.2 -10,1 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.5"/>
          <path d="M10,1 C7,-2.2 4,-2.2 2,1 C4,3.2 7,3.2 10,1 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.5"/>
          <path d="M0,-4.4 C2.6,-1.6 2.6,2.2 0,3.8 C-2.6,2.2 -2.6,-1.6 0,-4.4 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="0.55"/>
          <path d="M-4.6,-2.4 C-2,-1.5 -1,1.6 -2.2,3.4 C-4.2,2.4 -5.4,0 -4.6,-2.4 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="0.5"/>
          <path d="M4.6,-2.4 C2,-1.5 1,1.6 2.2,3.4 C4.2,2.4 5.4,0 4.6,-2.4 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="0.5"/>
          <circle cx="0" cy="0.2" r="1.1" fill="#FBF3DF" stroke="#1A1410" stroke-width="0.4"/>
        </g>
      `);
    }
  }

  const sideTiles = [];
  for (let y = 26; y <= 184; y += 22) {
    const isFish = ((y - 26) / 22) % 2 === 0;
    if (isFish) {
      sideTiles.push(`
        <g transform="translate(7, ${y}) rotate(90)">
          <path d="M-8,0 C-4,-3.8 2.5,-3.8 6,0 C2.5,3.8 -4,3.8 -8,0 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="0.6"/>
          <path d="M-6,0 C-3.2,-2.2 1.2,-2.2 3.8,0 C1.2,2.2 -3.2,2.2 -6,0 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="0.45"/>
          <polygon points="6,0 9.5,-3.1 9.5,3.1" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.5"/>
          <circle cx="-4.2" cy="-0.3" r="0.8" fill="#FBF3DF" stroke="#1A1410" stroke-width="0.35"/>
        </g>
        <g transform="translate(290, ${y}) rotate(90)">
          <path d="M-8,0 C-4,-3.8 2.5,-3.8 6,0 C2.5,3.8 -4,3.8 -8,0 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="0.6"/>
          <path d="M-6,0 C-3.2,-2.2 1.2,-2.2 3.8,0 C1.2,2.2 -3.2,2.2 -6,0 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="0.45"/>
          <polygon points="6,0 9.5,-3.1 9.5,3.1" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.5"/>
          <circle cx="-4.2" cy="-0.3" r="0.8" fill="#FBF3DF" stroke="#1A1410" stroke-width="0.35"/>
        </g>
      `);
    } else {
      sideTiles.push(`
        <g transform="translate(7, ${y}) rotate(90)">
          <path d="M-9,0.8 C-6.2,-2 -3.4,-2 -1.8,0.8 C-3.4,2.8 -6.2,2.8 -9,0.8 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.48"/>
          <path d="M9,0.8 C6.2,-2 3.4,-2 1.8,0.8 C3.4,2.8 6.2,2.8 9,0.8 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.48"/>
          <path d="M0,-4 C2.4,-1.4 2.4,2 0,3.4 C-2.4,2 -2.4,-1.4 0,-4 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="0.5"/>
          <circle cx="0" cy="0" r="1" fill="#C98A1B" stroke="#1A1410" stroke-width="0.38"/>
        </g>
        <g transform="translate(290, ${y}) rotate(90)">
          <path d="M-9,0.8 C-6.2,-2 -3.4,-2 -1.8,0.8 C-3.4,2.8 -6.2,2.8 -9,0.8 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.48"/>
          <path d="M9,0.8 C6.2,-2 3.4,-2 1.8,0.8 C3.4,2.8 6.2,2.8 9,0.8 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.48"/>
          <path d="M0,-4 C2.4,-1.4 2.4,2 0,3.4 C-2.4,2 -2.4,-1.4 0,-4 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="0.5"/>
          <circle cx="0" cy="0" r="1" fill="#C98A1B" stroke="#1A1410" stroke-width="0.38"/>
        </g>
      `);
    }
  }

  const corners = [
    [7, 7],
    [290, 7],
    [7, 203],
    [290, 203],
  ].map(([cx, cy]) => `
    <g transform="translate(${cx}, ${cy})">
      <rect x="-5.4" y="-5.4" width="10.8" height="10.8" fill="#B23A1E" stroke="#1A1410" stroke-width="0.65"/>
      <polygon points="0,-4.4 4.4,0 0,4.4 -4.4,0" fill="#C98A1B" stroke="#1A1410" stroke-width="0.55"/>
      <circle cx="0" cy="0" r="2" fill="#1F2A5C" stroke="#1A1410" stroke-width="0.5"/>
      <circle cx="0" cy="0" r="0.8" fill="#FBF3DF"/>
    </g>
  `).join("");

  return `
    <svg class="dt-mithila-border-svg" viewBox="0 0 297 210" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <rect x="0" y="0" width="297" height="210" fill="#FBF3DF"/>
      <rect x="1.2" y="1.2" width="294.6" height="207.6" fill="#F6E8C6" stroke="#1A1410" stroke-width="0.9"/>
      <rect x="2.4" y="2.4" width="292.2" height="205.2" fill="none" stroke="#1A1410" stroke-width="0.45"/>
      <rect x="12.8" y="12.8" width="271.4" height="184.4" fill="#FBF3DF" stroke="#1A1410" stroke-width="0.45"/>
      <rect x="14" y="14" width="269" height="182" fill="#FBF3DF" stroke="#1A1410" stroke-width="0.9"/>
      <rect x="15.3" y="15.3" width="266.4" height="179.4" fill="none" stroke="#B23A1E" stroke-width="0.35" stroke-dasharray="1.8 1.4"/>
      ${topBottomTiles.join("")}
      ${sideTiles.join("")}
      ${corners}
    </svg>
  `;
}

function buildLotusCrownSvg() {
  return `
    <svg class="dt-mithila-lotus-svg" viewBox="0 0 180 80" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M90,46 C62,48 34,36 18,22 C38,24 58,30 74,40 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="1.3"/>
      <path d="M90,46 C118,48 146,36 162,22 C142,24 122,30 106,40 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="1.3"/>
      <path d="M90,50 C64,46 42,28 34,10 C54,18 70,28 82,42 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="1.3"/>
      <path d="M90,50 C116,46 138,28 146,10 C126,18 110,28 98,42 Z" fill="#B23A1E" stroke="#1A1410" stroke-width="1.3"/>
      <path d="M90,54 C70,42 58,20 62,4 C74,16 82,28 88,44 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="1.2"/>
      <path d="M90,54 C110,42 122,20 118,4 C106,16 98,28 92,44 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="1.2"/>
      <path d="M56,64 C72,56 108,56 124,64 C110,72 70,72 56,64 Z" fill="#C98A1B" stroke="#1A1410" stroke-width="1.3"/>
      <path d="M26,64 C40,56 54,58 64,66 C52,70 36,70 26,64 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="1.1"/>
      <path d="M154,64 C140,56 126,58 116,66 C128,70 144,70 154,64 Z" fill="#1F2A5C" stroke="#1A1410" stroke-width="1.1"/>
    </svg>
  `;
}

function buildScrollRibbonSvg() {
  return `
    <svg class="dt-mithila-scroll-svg" viewBox="0 0 760 76" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <polygon points="10,16 86,16 86,62 10,62 28,39" fill="#B23A1E" stroke="#1A1410" stroke-width="2.2"/>
      <polygon points="62,62 86,62 86,70" fill="#1F2A5C" stroke="#1A1410" stroke-width="1.8"/>
      <polygon points="750,16 674,16 674,62 750,62 732,39" fill="#B23A1E" stroke="#1A1410" stroke-width="2.2"/>
      <polygon points="698,62 674,62 674,70" fill="#1F2A5C" stroke="#1A1410" stroke-width="1.8"/>
      <rect x="64" y="8" width="632" height="58" rx="4" fill="#FBF3DF" stroke="#1A1410" stroke-width="2.4"/>
      <rect x="70" y="13" width="620" height="48" rx="2" fill="none" stroke="#C98A1B" stroke-width="1.6"/>
      <polygon points="84,37 92,29 100,37 92,45" fill="#B23A1E" stroke="#1A1410" stroke-width="1.3"/>
      <polygon points="660,37 668,29 676,37 668,45" fill="#B23A1E" stroke="#1A1410" stroke-width="1.3"/>
    </svg>
  `;
}

export function renderMithilaFrontHtml(data) {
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

  const nameLen = name.length;
  const nameSizeCls = nameLen > 28 ? "is-xlong" : nameLen > 20 ? "is-long" : "";

  const rollClause = roll ? `, bearing Roll No. <strong>${esc(roll)}</strong>` : "";
  const regClause = hasReg ? ` (Regd. No. <strong>${esc(regNo)}</strong>)` : "";
  const courseClause = course ? ` under the <em>${esc(course)}</em> programme` : "";
  const subjectClause = subject ? ` in <strong>${esc(subject)}</strong>` : "";
  const scoreParts = [];
  if (marks) scoreParts.push(`<strong>${esc(marks)}%</strong> marks`);
  if (grade && division) scoreParts.push(`Grade <strong>${esc(grade)}</strong> (${esc(division)})`);
  else if (grade) scoreParts.push(`Grade <strong>${esc(grade)}</strong>`);
  else if (division) scoreParts.push(`<strong>${esc(division)}</strong>`);
  const scoreClause = scoreParts.length ? `, securing ${scoreParts.join(" with ")}` : "";

  const bodyParagraph = `Let it be known that <strong>${esc(name || "Student")}</strong>${rollClause}${regClause} has earned this certificate of merit upon successfully completing the prescribed assessment${subjectClause}${courseClause}${scoreClause}.`;

  return `
    <div class="dt-mithila-host" data-cert-scale-host="1">
      <div class="dt-mithila-canvas" data-cert-scale-canvas="1">
        ${buildMadhubaniBorderSvg()}
        <div class="dt-mithila-lotus-zone">
          <div class="dt-mithila-lotus-wrap">
            ${buildLotusCrownSvg()}
            <div class="dt-mithila-logo-circle">
              <img src="${esc(logoSrc)}" alt="${esc(instMain)}" decoding="async" />
            </div>
          </div>
        </div>
        <div class="dt-mithila-header-zone">
          <p class="dt-mithila-inst-line">${esc(instMain)} <span>&bull;</span> ${esc(instSub)}</p>
          ${address ? `<p class="dt-mithila-inst-addr">${esc(address)}</p>` : ""}
          <h1 class="dt-mithila-heading">CERTIFICATE OF MERIT</h1>
        </div>
        <div class="dt-mithila-scroll-zone">
          ${buildScrollRibbonSvg()}
          <h2 class="dt-mithila-student-name ${nameSizeCls}">${esc(name || "Student Name")}</h2>
        </div>
        <div class="dt-mithila-body-zone">
          <p class="dt-mithila-body-text">${bodyParagraph}</p>
        </div>
        <div class="dt-mithila-footer-zone">
          <div class="dt-mithila-sign-col">
            <div class="dt-mithila-sign-slot"></div>
            <div class="dt-mithila-sign-rule"></div>
            <span class="dt-mithila-sign-label">${esc(signLeft)}</span>
          </div>
          <div class="dt-mithila-iso-col">
            <img src="${esc(isoSrc)}" alt="ISO 9001:2015 Certified" decoding="async" />
          </div>
          <div class="dt-mithila-sign-col">
            <div class="dt-mithila-sign-slot">
              ${authSig ? `<img src="${esc(authSig)}" alt="Authorized Signature" />` : ""}
            </div>
            <div class="dt-mithila-sign-rule"></div>
            <span class="dt-mithila-sign-label">${esc(signRight)}</span>
          </div>
        </div>
        <div class="dt-mithila-meta-strip">
          <span>${certNo ? `Certificate No: ${esc(certNo)}` : ""}</span>
          <span>${dateStr ? `Date of Issue: ${esc(dateStr)}` : ""}</span>
        </div>
      </div>
    </div>
  `;
}

export function fitMithilaScale(containerEl) {
  if (!containerEl) return;
  const host = containerEl.querySelector ? containerEl.querySelector("[data-mithila-host]") : null;
  if (!host) return;
  const canvas = host.querySelector(".dt-mithila-canvas");
  if (!canvas) return;
  const hostW = host.clientWidth;
  if (!hostW) return;
  const naturalW = canvas.offsetWidth || 1122.52;
  canvas.style.transform = `scale(${hostW / naturalW})`;
}
