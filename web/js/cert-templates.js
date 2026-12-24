/**
 * 6 Distinct Commercial-Grade Printed Certificate Templates
 * Each template provides its own full-bleed SVG printed background & frame artwork
 * plus matching Canvas PNG export palette/geometry metadata.
 */

export const CERT_TEMPLATE_KEYS = [
  "scholarship-royal",
  "classic-gold",
  "executive-indigo",
  "crimson-prestige",
  "emerald-laurel",
  "midnight-gold",
];

export function normalizeCertTemplate(tpl) {
  const rawStr = String(tpl || "").trim();
  if (rawStr.startsWith("new-")) return rawStr;
  if (tpl === "heritage-emerald") return "emerald-laurel";
  return CERT_TEMPLATE_KEYS.includes(tpl) ? tpl : "scholarship-royal";
}

export const CERT_ARTWORKS = {
  /* 1. Royal Scholarship Ribbon (Gold & Navy Waves + Serrated Gold Ribbon Medallion) */
  "scholarship-royal": `
    <svg class="cert-art-svg" viewBox="0 0 1120 790" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="srGoldBar" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#c69224"/>
          <stop offset="32%" stop-color="#f7dc79"/>
          <stop offset="65%" stop-color="#d49b27"/>
          <stop offset="100%" stop-color="#f5d56e"/>
        </linearGradient>
        <linearGradient id="srBlueWave" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#063794"/>
          <stop offset="55%" stop-color="#0b55c9"/>
          <stop offset="100%" stop-color="#042566"/>
        </linearGradient>
        <pattern id="srWaveTex" width="140" height="22" patternUnits="userSpaceOnUse">
          <path d="M0,11 Q35,2 70,11 T140,11" fill="none" stroke="#c9a84c" stroke-width="0.9" stroke-opacity="0.16"/>
        </pattern>
      </defs>
      <rect x="0" y="0" width="1120" height="790" fill="url(#srGoldBar)"/>
      <rect x="24" y="24" width="1072" height="742" fill="#ffffff"/>
      <rect x="24" y="24" width="1072" height="742" fill="url(#srWaveTex)"/>
      <path d="M685,0 C820,20 875,115 955,205 C1015,270 1070,295 1120,305 L1120,0 Z" fill="url(#srGoldBar)"/>
      <path d="M745,0 C860,22 910,108 985,188 C1038,244 1082,262 1120,268 L1120,0 Z" fill="url(#srBlueWave)"/>
      <path d="M0,560 L0,790 L465,790 C385,748 310,722 215,720 C115,718 48,668 0,560 Z" fill="url(#srBlueWave)"/>
      <path d="M350,790 C445,742 545,740 650,762 L1120,762 L1120,790 Z" fill="url(#srGoldBar)"/>
      <path d="M0,520 L24,520 L24,766 L410,766 L445,790 L0,790 Z" fill="url(#srBlueWave)" opacity="0.92"/>
      <rect x="38" y="38" width="1044" height="714" fill="none" stroke="#d4a02c" stroke-width="1.2" stroke-opacity="0.42"/>
      <g transform="translate(560,405)" opacity="0.045" fill="none" stroke="#063794">
        <circle cx="0" cy="0" r="155" stroke-width="4" stroke-dasharray="10 6"/>
        <circle cx="0" cy="0" r="128" stroke-width="2"/>
      </g>
    </svg>
  `,

  /* 2. Imperial Gold & Emerald Filigree (Ornate Corner Flourishes + Parchment Sunburst) */
  "classic-gold": `
    <svg class="cert-art-svg" viewBox="0 0 1120 790" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="cgParchment" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fffdf4"/>
          <stop offset="50%" stop-color="#fef8e4"/>
          <stop offset="100%" stop-color="#f8efd2"/>
        </linearGradient>
        <linearGradient id="cgGold" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#92600d"/>
          <stop offset="48%" stop-color="#e5b84b"/>
          <stop offset="100%" stop-color="#854d0e"/>
        </linearGradient>
        <pattern id="cgLinen" width="28" height="28" patternUnits="userSpaceOnUse">
          <path d="M0,14 L14,0 L28,14 L14,28 Z" fill="none" stroke="#b45309" stroke-width="0.6" stroke-opacity="0.10"/>
          <circle cx="14" cy="14" r="1" fill="#047857" fill-opacity="0.12"/>
        </pattern>
      </defs>
      <rect x="0" y="0" width="1120" height="790" fill="#064e3b"/>
      <rect x="16" y="16" width="1088" height="758" fill="url(#cgGold)"/>
      <rect x="26" y="26" width="1068" height="738" fill="url(#cgParchment)"/>
      <rect x="26" y="26" width="1068" height="738" fill="url(#cgLinen)"/>
      <rect x="40" y="40" width="1040" height="710" fill="none" stroke="#065f46" stroke-width="2.6"/>
      <rect x="49" y="49" width="1022" height="692" fill="none" stroke="#d97706" stroke-width="1.4" stroke-dasharray="6 4"/>
      <g fill="#065f46" stroke="#d97706" stroke-width="2">
        <path d="M26,26 L138,26 C92,42 54,78 26,134 Z"/>
        <path d="M1094,26 L982,26 C1028,42 1066,78 1094,134 Z"/>
        <path d="M26,764 L138,764 C92,748 54,712 26,656 Z"/>
        <path d="M1094,764 L982,764 C1028,748 1066,712 1094,656 Z"/>
      </g>
      <g fill="none" stroke="#f5d56e" stroke-width="1.8" opacity="0.9">
        <path d="M36,42 C72,42 96,62 96,36"/>
        <path d="M1084,42 C1048,42 1024,62 1024,36"/>
        <path d="M36,748 C72,748 96,728 96,754"/>
        <path d="M1084,748 C1048,748 1024,728 1024,754"/>
      </g>
      <g transform="translate(560,395)" opacity="0.065" stroke="#b45309" fill="none">
        <circle cx="0" cy="0" r="175" stroke-width="2.5"/>
        <circle cx="0" cy="0" r="145" stroke-width="1.5" stroke-dasharray="5 5"/>
        <circle cx="0" cy="0" r="115" stroke-width="2"/>
      </g>
    </svg>
  `,

  /* 3. Modern Executive Geometric (Left Architectural Spine + Tech Grid) */
  "executive-indigo": `
    <svg class="cert-art-svg" viewBox="0 0 1120 790" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="eiBg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f8fbff"/>
          <stop offset="55%" stop-color="#eef5ff"/>
          <stop offset="100%" stop-color="#e3f0ff"/>
        </linearGradient>
        <linearGradient id="eiSpine" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#0b1f54"/>
          <stop offset="50%" stop-color="#1d4ed8"/>
          <stop offset="100%" stop-color="#0284c7"/>
        </linearGradient>
        <pattern id="eiDots" width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="1.2" fill="#1d4ed8" fill-opacity="0.11"/>
        </pattern>
      </defs>
      <rect x="0" y="0" width="1120" height="790" fill="url(#eiBg)"/>
      <rect x="92" y="0" width="1028" height="790" fill="url(#eiDots)"/>
      <rect x="0" y="0" width="62" height="790" fill="url(#eiSpine)"/>
      <polygon points="62,0 132,0 62,195" fill="#0ea5e9" opacity="0.88"/>
      <polygon points="62,90 112,185 62,285" fill="#f59e0b" opacity="0.92"/>
      <polygon points="62,560 128,790 62,790" fill="#0b1f54" opacity="0.86"/>
      <polygon points="62,645 96,790 62,790" fill="#38bdf8" opacity="0.85"/>
      <polygon points="1030,0 1120,0 1120,110" fill="#1d4ed8" opacity="0.14"/>
      <polygon points="1065,0 1120,0 1120,62" fill="#0ea5e9" opacity="0.28"/>
      <polygon points="1015,790 1120,695 1120,790" fill="#1d4ed8" opacity="0.16"/>
      <rect x="78" y="24" width="1016" height="742" fill="none" stroke="#1d4ed8" stroke-width="2" stroke-opacity="0.35"/>
      <g stroke="#0284c7" stroke-width="1.6" fill="none" opacity="0.22">
        <path d="M900,52 L1015,52 L1042,79 L1090,79"/>
        <circle cx="900" cy="52" r="3.5" fill="#0284c7"/>
        <path d="M125,738 L245,738 L272,711 L350,711"/>
        <circle cx="350" cy="711" r="3.5" fill="#f59e0b"/>
      </g>
    </svg>
  `,

  /* 4. Chancellor Crimson Diploma (Royal Burgundy Corners + Champagne Gold Frame) */
  "crimson-prestige": `
    <svg class="cert-art-svg" viewBox="0 0 1120 790" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="cpCream" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#fffdfb"/>
          <stop offset="50%" stop-color="#fdf6f0"/>
          <stop offset="100%" stop-color="#faeee6"/>
        </linearGradient>
        <linearGradient id="cpCrimson" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#6b0f22"/>
          <stop offset="55%" stop-color="#9b1530"/>
          <stop offset="100%" stop-color="#540a19"/>
        </linearGradient>
        <linearGradient id="cpChampagne" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#b8862d"/>
          <stop offset="50%" stop-color="#f3d68a"/>
          <stop offset="100%" stop-color="#a6741f"/>
        </linearGradient>
        <pattern id="cpGuilloche" width="40" height="40" patternUnits="userSpaceOnUse">
          <circle cx="20" cy="20" r="18" fill="none" stroke="#9b1530" stroke-width="0.6" stroke-opacity="0.08"/>
          <circle cx="0" cy="0" r="18" fill="none" stroke="#b8862d" stroke-width="0.6" stroke-opacity="0.09"/>
        </pattern>
      </defs>
      <rect x="0" y="0" width="1120" height="790" fill="url(#cpCrimson)"/>
      <rect x="18" y="18" width="1084" height="754" fill="url(#cpChampagne)"/>
      <rect x="26" y="26" width="1068" height="738" fill="url(#cpCream)"/>
      <rect x="26" y="26" width="1068" height="738" fill="url(#cpGuilloche)"/>
      <polygon points="26,26 168,26 26,168" fill="url(#cpCrimson)"/>
      <polygon points="1094,26 952,26 1094,168" fill="url(#cpCrimson)"/>
      <polygon points="26,764 168,764 26,622" fill="url(#cpCrimson)"/>
      <polygon points="1094,764 952,764 1094,622" fill="url(#cpCrimson)"/>
      <g stroke="#f3d68a" stroke-width="2.2" fill="none">
        <line x1="26" y1="142" x2="142" y2="26"/>
        <line x1="978" y1="26" x2="1094" y2="142"/>
        <line x1="26" y1="648" x2="142" y2="764"/>
        <line x1="978" y1="764" x2="1094" y2="648"/>
      </g>
      <rect x="44" y="44" width="1032" height="702" fill="none" stroke="#881337" stroke-width="2.2"/>
      <rect x="52" y="52" width="1016" height="686" fill="none" stroke="#c59436" stroke-width="1.2"/>
    </svg>
  `,

  /* 5. Heritage Emerald Arch & Laurel (Deep Forest Emerald Arch + Botanical Gold) */
  "emerald-laurel": `
    <svg class="cert-art-svg" viewBox="0 0 1120 790" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="elBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#f3fcf7"/>
          <stop offset="50%" stop-color="#ffffff"/>
          <stop offset="100%" stop-color="#edf9f2"/>
        </linearGradient>
        <linearGradient id="elArch" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stop-color="#054231"/>
          <stop offset="50%" stop-color="#0a7052"/>
          <stop offset="100%" stop-color="#054231"/>
        </linearGradient>
        <pattern id="elCross" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M0,0 L24,24 M24,0 L0,24" stroke="#059669" stroke-width="0.55" stroke-opacity="0.085"/>
        </pattern>
      </defs>
      <rect x="0" y="0" width="1120" height="790" fill="url(#elBg)"/>
      <rect x="0" y="0" width="1120" height="790" fill="url(#elCross)"/>
      <path d="M0,0 L1120,0 L1120,94 Q560,26 0,94 Z" fill="url(#elArch)"/>
      <path d="M0,94 Q560,26 1120,94" fill="none" stroke="#eab308" stroke-width="4.5"/>
      <path d="M0,710 Q560,762 1120,710 L1120,790 L0,790 Z" fill="url(#elArch)"/>
      <path d="M0,710 Q560,762 1120,710" fill="none" stroke="#eab308" stroke-width="4.5"/>
      <rect x="24" y="64" width="1072" height="662" fill="none" stroke="#047857" stroke-width="2"/>
      <rect x="34" y="74" width="1052" height="642" fill="none" stroke="#d97706" stroke-width="1.2" stroke-opacity="0.55"/>
      <g fill="none" stroke="#059669" stroke-width="2" opacity="0.14">
        <path d="M88,240 C58,330 58,460 88,550"/>
        <path d="M1032,240 C1062,330 1062,460 1032,550"/>
      </g>
    </svg>
  `,

  /* 6. Prestige Midnight & Foil Gold (Dark Navy Luxury Frame + Art-Deco Gold Geometry) */
  "midnight-gold": `
    <svg class="cert-art-svg" viewBox="0 0 1120 790" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="mgNavy" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#06122c"/>
          <stop offset="50%" stop-color="#0f2759"/>
          <stop offset="100%" stop-color="#050e24"/>
        </linearGradient>
        <linearGradient id="mgFoil" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#b47b19"/>
          <stop offset="35%" stop-color="#fae08c"/>
          <stop offset="68%" stop-color="#d49b27"/>
          <stop offset="100%" stop-color="#f7dc79"/>
        </linearGradient>
        <pattern id="mgDiamond" width="32" height="32" patternUnits="userSpaceOnUse">
          <polygon points="16,2 30,16 16,30 2,16" fill="none" stroke="#f5c84c" stroke-width="0.7" stroke-opacity="0.11"/>
        </pattern>
      </defs>
      <rect x="0" y="0" width="1120" height="790" fill="url(#mgNavy)"/>
      <rect x="24" y="24" width="1072" height="742" fill="none" stroke="url(#mgFoil)" stroke-width="5"/>
      <rect x="38" y="38" width="1044" height="714" fill="#091a3e"/>
      <rect x="38" y="38" width="1044" height="714" fill="url(#mgDiamond)"/>
      <!-- Subtle Metallic Gold Starburst Watermark -->
      <g transform="translate(560,395)" opacity="0.09" fill="none" stroke="#f5c84c">
        <circle cx="0" cy="0" r="190" stroke-width="2" stroke-dasharray="8 6"/>
        <circle cx="0" cy="0" r="145" stroke-width="1.5"/>
        <circle cx="0" cy="0" r="95" stroke-width="1" stroke-dasharray="4 4"/>
      </g>
      <g fill="url(#mgFoil)" opacity="0.22">
        <polygon points="38,38 158,38 130,66 66,66 66,130 38,158"/>
        <polygon points="1082,38 962,38 990,66 1054,66 1054,130 1082,158"/>
        <polygon points="38,752 158,752 130,724 66,724 66,660 38,632"/>
        <polygon points="1082,752 962,752 990,724 1054,724 1054,660 1082,632"/>
      </g>
      <g fill="none" stroke="url(#mgFoil)" stroke-width="2.4">
        <polyline points="50,162 50,50 162,50"/>
        <polyline points="958,50 1070,50 1070,162"/>
        <polyline points="50,628 50,740 162,740"/>
        <polyline points="958,740 1070,740 1070,628"/>
      </g>
      <rect x="54" y="54" width="1012" height="682" fill="none" stroke="#d49b27" stroke-width="1.4" stroke-opacity="0.6"/>
    </svg>
  `,
};

function buildOfficialSealSvg(ringColor, fillColor, accentColor, labelTop, labelBottom) {
  return `
    <svg class="cert-seal-svg" viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="${labelTop} ${labelBottom}">
      <!-- Ribbon tails -->
      <path d="M32 66 L24 92 L38 84 L44 92 L48 68 Z" fill="${ringColor}" opacity="0.92"/>
      <path d="M64 66 L72 92 L58 84 L52 92 L48 68 Z" fill="${ringColor}" opacity="0.82"/>
      <!-- Outer embossed rosette -->
      <circle cx="48" cy="42" r="34" fill="${fillColor}" stroke="${ringColor}" stroke-width="3"/>
      <circle cx="48" cy="42" r="28" fill="none" stroke="${accentColor}" stroke-width="1.6" stroke-dasharray="3 2"/>
      <circle cx="48" cy="42" r="23" fill="none" stroke="${ringColor}" stroke-width="1.1" opacity="0.7"/>
      <!-- Shield checkmark -->
      <path d="M48 24 L56 27.5 V35.5 C56 41.2 52.5 45.4 48 47 C43.5 45.4 40 41.2 40 35.5 V27.5 L48 24 Z" fill="${ringColor}" opacity="0.95"/>
      <path d="M44.3 35.2 L47 38 L52.2 32.5" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="48" y="55" text-anchor="middle" font-size="6.4" font-weight="800" fill="${ringColor}" font-family="Segoe UI, Arial, sans-serif" letter-spacing="0.4">${labelTop}</text>
      <text x="48" y="62.2" text-anchor="middle" font-size="5.3" font-weight="700" fill="${accentColor}" font-family="Segoe UI, Arial, sans-serif" letter-spacing="0.5">${labelBottom}</text>
    </svg>
  `;
}

export const CERT_TEMPLATE_META = {
  "scholarship-royal": {
    kicker: "CERTIFICATE OF ACHIEVEMENT",
    subText: "This certificate is proudly presented to",
    extraLine: "ISO 9001:2015 Certified Computer Education & Practical Assessment",
    stampHtml: buildOfficialSealSvg("#0b245c", "#fffdf5", "#c9972c", "VERIFIED", "ISO 9001:2015"),
  },
  "classic-gold": {
    kicker: "HONORS DIPLOMA & MERIT",
    subText: "Be it known that the Academic Council hereby confers this diploma upon",
    extraLine: "Accredited Technical Training • Simli, Patna City, Bihar",
    stampHtml: buildOfficialSealSvg("#78350f", "#fffbeb", "#d97706", "HONORS", "DIPLOMA SEAL"),
  },
  "executive-indigo": {
    kicker: "SKILL EVALUATION CREDENTIAL",
    subText: "This official computerized assessment credential verifies that",
    extraLine: "Digital Tech Smart Exam & Practical Lab Verification",
    stampHtml: buildOfficialSealSvg("#1e3a8a", "#eff6ff", "#0284c7", "ASSESSED", "CREDENTIAL"),
  },
  "crimson-prestige": {
    kicker: "AWARD OF EXCELLENCE",
    subText: "In recognition of outstanding academic achievement awarded to",
    extraLine: "Examination Board & Academic Office • ISO 9001:2015 Standard",
    stampHtml: buildOfficialSealSvg("#881337", "#fff5f5", "#b8862d", "OFFICIAL", "MERIT SEAL"),
  },
  "emerald-laurel": {
    kicker: "COURSE COMPLETION CERTIFICATE",
    subText: "This is to formally certify with distinction that",
    extraLine: "100% Practical Lab & Theory Examination Successfully Cleared",
    stampHtml: buildOfficialSealSvg("#065f46", "#ecfdf5", "#d97706", "CERTIFIED", "DISTINCTION"),
  },
  "midnight-gold": {
    kicker: "GOLD AWARD OF MERIT",
    subText: "Presented in high honor and special recognition to",
    extraLine: "Executive Honours Registry • Digital Tech Computer Training Centre",
    stampHtml: buildOfficialSealSvg("#d49b27", "#0b1f4a", "#fae08c", "GOLD SEAL", "HONOURS"),
  },
};

export const CERT_CANVAS_PALETTES = {
  "scholarship-royal": {
    bg1: "#d49b27", bg2: "#f7dc79", bg3: "#c69224",
    in1: "#ffffff", in2: "#fffdf7", in3: "#ffffff",
    border: "#d49b27", wave1: "#063794", wave2: "#e8be4a",
    pill1: "#063794", pill2: "#0b55c9", stamp: "#063794", stampRing: "#d49b27",
    studentFont: "italic 700 68px 'Georgia', 'Palatino Linotype', serif",
    studentColor: "#0a1d44",
    style: "scholarship",
  },
  "classic-gold": {
    bg1: "#064e3b", bg2: "#065f46", bg3: "#064e3b",
    in1: "#fffdf4", in2: "#fef8e4", in3: "#f8efd2",
    border: "#d97706", wave1: "#065f46", wave2: "#d97706",
    pill1: "#065f46", pill2: "#047857", stamp: "#b45309", stampRing: "#d97706",
    studentFont: "700 64px 'Georgia', 'Times New Roman', serif",
    studentColor: "#064e3b",
    style: "filigree",
  },
  "executive-indigo": {
    bg1: "#f8fbff", bg2: "#eef5ff", bg3: "#e3f0ff",
    in1: "#ffffff", in2: "#f5f9ff", in3: "#edf5ff",
    border: "#1d4ed8", wave1: "#0b1f54", wave2: "#0ea5e9",
    pill1: "#0b1f54", pill2: "#1d4ed8", stamp: "#1d4ed8", stampRing: "#0ea5e9",
    studentFont: "900 62px 'Segoe UI', system-ui, sans-serif",
    studentColor: "#0b1f54",
    style: "spine",
  },
  "crimson-prestige": {
    bg1: "#6b0f22", bg2: "#9b1530", bg3: "#540a19",
    in1: "#fffdfb", in2: "#fdf6f0", in3: "#faeee6",
    border: "#b8862d", wave1: "#881337", wave2: "#d4a448",
    pill1: "#6b0f22", pill2: "#9b1530", stamp: "#881337", stampRing: "#b8862d",
    studentFont: "italic 700 66px 'Georgia', 'Palatino Linotype', serif",
    studentColor: "#6b0f22",
    style: "crimson",
  },
  "emerald-laurel": {
    bg1: "#f3fcf7", bg2: "#ffffff", bg3: "#edf9f2",
    in1: "#f6fdf9", in2: "#ffffff", in3: "#eefaf3",
    border: "#047857", wave1: "#065f46", wave2: "#eab308",
    pill1: "#054231", pill2: "#0a7052", stamp: "#047857", stampRing: "#eab308",
    studentFont: "700 64px 'Georgia', serif",
    studentColor: "#054231",
    style: "arch",
  },
  "midnight-gold": {
    bg1: "#06122c", bg2: "#0f2759", bg3: "#050e24",
    in1: "#fcfdff", in2: "#f8fbff", in3: "#fdfaf0",
    border: "#d49b27", wave1: "#0f2759", wave2: "#e8be4a",
    pill1: "#06122c", pill2: "#b47b19", stamp: "#0f2759", stampRing: "#d49b27",
    studentFont: "700 66px 'Georgia', 'Times New Roman', serif",
    studentColor: "#06122c",
    style: "midnight",
  },
};

export function getCertArtworkSvg(tpl) {
  const key = normalizeCertTemplate(tpl);
  return CERT_ARTWORKS[key] || CERT_ARTWORKS["scholarship-royal"];
}
