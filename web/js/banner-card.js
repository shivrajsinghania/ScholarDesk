import { escapeHtml } from "./utils.js";
import {
  DEFAULT_LOGO_URL,
  INSTITUTE_ADDRESS,
  INSTITUTE_DIRECTOR,
  INSTITUTE_PHONE,
  formatInstituteSplit,
  getEffectiveLogoUrl,
} from "./branding.js";

export const BANNER_ASSETS = {
  logoSrc: DEFAULT_LOGO_URL,
  isoBadgeSrc: "/assets/banner/iso-9001-certified-badge.png",
  hardwareSrc: "/assets/banner/hardware-cluster.png",
  brandsStripSrc: "/assets/banner/brands-strip.png",
  brands: [
    { name: "Consistent", src: "/assets/banner/brands/consistent.png" },
    { name: "Frontech", src: "/assets/banner/brands/frontech.png" },
    { name: "Dell", src: "/assets/banner/brands/dell.png" },
    { name: "ProDot", src: "/assets/banner/brands/prodot.png" },
    { name: "HP", src: "/assets/banner/brands/hp.png" },
    { name: "Logitech", src: "/assets/banner/brands/logitech.png" },
    { name: "Zebronics", src: "/assets/banner/brands/zebronics.png" },
    { name: "AMD Ryzen", src: "/assets/banner/brands/ryzen.png" },
    { name: "NVIDIA", src: "/assets/banner/brands/nvidia.png" },
  ],
};

export const DEFAULT_BANNER_CONFIG = {
  title: "DIGITAL TECH",
  subtitle: "COMPUTER ACCESSORIES",
  pills: [
    { label: "Computer Education", variant: "navy" },
    { label: "Skill Assessment", variant: "cyan" },
    { label: "Verified Certification", variant: "gold" },
  ],
  director: `Proprietor: ${INSTITUTE_DIRECTOR}`,
  phone: `+91 ${INSTITUTE_PHONE}`,
  dealsText: "DEALS IN: DESKTOP, LAPTOP & PRINTER",
  servicesText: "SALES, SPARE, REPAIR, ASSEMBLE & GAMING SYSTEM AVAILABLE",
  address: INSTITUTE_ADDRESS,
  logoSrc: BANNER_ASSETS.logoSrc,
  isoBadgeSrc: BANNER_ASSETS.isoBadgeSrc,
  hardwareSrc: BANNER_ASSETS.hardwareSrc,
  brandsStripSrc: BANNER_ASSETS.brandsStripSrc,
  brands: BANNER_ASSETS.brands,
  useBrandsStrip: false, // false = dynamic flex row of individual brands/*.png
};

const PHONE_ICON_SVG = `
  <svg class="dtb-icon-phone" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.07 21 3 13.93 3 5a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.01l-2.2 2.2z"/>
  </svg>
`;

const PIN_ICON_SVG = `
  <svg class="dtb-icon-pin" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z"/>
  </svg>
`;

const BANNER_BG_SVG = `
  <svg class="dtb-bg-svg" viewBox="0 0 1500 1000" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="dtbSkyGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#e8f3fb"/>
        <stop offset="52%" stop-color="#f8fbff"/>
        <stop offset="100%" stop-color="#e3effa"/>
      </linearGradient>
      <linearGradient id="dtbCyanWave" x1="0" y1="0" x2="1" y2="0.6">
        <stop offset="0%" stop-color="#0dcaf0"/>
        <stop offset="100%" stop-color="#0096e6"/>
      </linearGradient>
      <linearGradient id="dtbBlueWave" x1="0" y1="0" x2="1" y2="0.8">
        <stop offset="0%" stop-color="#0b5ed7"/>
        <stop offset="100%" stop-color="#0044b3"/>
      </linearGradient>
      <linearGradient id="dtbNavyWave" x1="0" y1="0" x2="1" y2="0.5">
        <stop offset="0%" stop-color="#084298"/>
        <stop offset="100%" stop-color="#052c65"/>
      </linearGradient>
      <linearGradient id="dtbGoldWave" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#ffe15a"/>
        <stop offset="100%" stop-color="#d48c00"/>
      </linearGradient>
    </defs>

    <!-- Base sky gradient -->
    <rect x="0" y="0" width="1500" height="1000" fill="url(#dtbSkyGrad)"/>

    <!-- Subtle top corner accents -->
    <path d="M0,0 L420,0 C310,95 160,120 0,175 Z" fill="rgba(14,165,233,0.09)"/>
    <path d="M1120,0 L1500,0 L1500,190 C1370,125 1230,90 1120,0 Z" fill="rgba(13,59,140,0.08)"/>

    <!-- Sweeping gold highlight ribbon edge -->
    <path d="M0,415 C280,360 580,275 1020,285 C1240,290 1380,255 1500,210 L1500,775 L0,775 Z" fill="url(#dtbGoldWave)" opacity="0.92"/>

    <!-- Cyan sweeping diagonal wave -->
    <path d="M0,432 C310,378 620,295 1040,305 C1255,310 1390,278 1500,235 L1500,775 L0,775 Z" fill="url(#dtbCyanWave)"/>

    <!-- Royal blue wave -->
    <path d="M0,510 C320,445 640,360 1070,362 C1280,364 1405,335 1500,298 L1500,775 L0,775 Z" fill="url(#dtbBlueWave)"/>

    <!-- Deep navy wave -->
    <path d="M0,610 C340,560 720,490 1120,515 C1290,525 1405,500 1500,468 L1500,775 L0,775 Z" fill="url(#dtbNavyWave)"/>

    <!-- Subtle PCB circuit trace lines on right blue zone -->
    <g stroke="#7dd3fc" stroke-width="2.6" fill="none" opacity="0.26">
      <path d="M1080,365 L1170,365 L1215,320 L1390,320"/>
      <path d="M1135,410 L1245,410 L1285,370 L1460,370"/>
      <path d="M1200,455 L1315,455 L1350,420 L1495,420"/>
      <path d="M980,530 L1085,530 L1135,480 L1265,480"/>
      <circle cx="1390" cy="320" r="6" fill="#7dd3fc"/>
      <circle cx="1460" cy="370" r="6" fill="#7dd3fc"/>
      <circle cx="1315" cy="455" r="5" fill="#7dd3fc"/>
      <circle cx="1265" cy="480" r="5" fill="#7dd3fc"/>
    </g>
  </svg>
`;

/**
 * Reusable Digital Tech Banner component (responsive 3:2 or compact ID card back mode).
 * @param {Partial<typeof DEFAULT_BANNER_CONFIG>} config
 * @param {{ variant?: "banner" | "idcard-back", rollNo?: string }} opts
 */
export function renderDigitalTechBannerHtml(config = {}, opts = {}) {
  const cfg = { ...DEFAULT_BANNER_CONFIG, ...config };
  const variant = opts.variant || "banner";
  const rollNo = opts.rollNo ? String(opts.rollNo).trim() : "";
  const showIsoBadge = opts.showIsoBadge !== undefined ? Boolean(opts.showIsoBadge) : variant !== "idcard-back";

  const pillsHtml = (cfg.pills || [])
    .map((pill) => {
      if (typeof pill === "string") {
        return `<span class="dtb-pill dtb-pill-navy">${escapeHtml(pill)}</span>`;
      }
      const cls = pill.variant === "cyan" ? "cyan" : pill.variant === "gold" ? "gold" : "navy";
      return `<span class="dtb-pill dtb-pill-${cls}">${escapeHtml(pill.label)}</span>`;
    })
    .join("");

  const brandsHtml = cfg.useBrandsStrip
    ? `<img src="${escapeHtml(cfg.brandsStripSrc)}" alt="Partner Brands" class="dtb-brands-strip-img" decoding="async" />`
    : (cfg.brands || [])
        .map(
          (b) =>
            `<img src="${escapeHtml(b.src)}" alt="${escapeHtml(b.name)}" class="dtb-brand-logo-img" decoding="async" />`
        )
        .join("");

  return `
    <div class="dtb-banner dtb-variant-${escapeHtml(variant)}" role="img" aria-label="${escapeHtml(cfg.title)} ${escapeHtml(cfg.subtitle)}">
      <!-- Layer 1: Background waves & PCB traces -->
      <div class="dtb-layer-bg">${BANNER_BG_SVG}</div>

      <!-- Layer 2: Top Header Zone -->
      <div class="dtb-header ${showIsoBadge ? "" : "no-iso"}">
        <div class="dtb-logo-badge">
          <img src="${escapeHtml(cfg.logoSrc)}" alt="${escapeHtml(cfg.title)} Logo" decoding="async" />
        </div>

        <div class="dtb-title-block">
          <h2 class="dtb-title">${escapeHtml(cfg.title)}</h2>
          <div class="dtb-subtitle">${escapeHtml(cfg.subtitle)}</div>
          <div class="dtb-pills">${pillsHtml}</div>
        </div>

        ${showIsoBadge ? `
        <div class="dtb-iso-badge">
          <img src="${escapeHtml(cfg.isoBadgeSrc)}" alt="ISO 9001:2015 Certified" decoding="async" />
        </div>` : ""}
      </div>

      <!-- Layer 3: Contact Card (Director & Helpline) -->
      <div class="dtb-contact-card">
        <div class="dtb-director">${escapeHtml(cfg.director)}</div>
        <div class="dtb-phone-pill">
          ${PHONE_ICON_SVG}
          <span>${escapeHtml(cfg.phone)}</span>
        </div>
      </div>

      <!-- Layer 4: Hardware Cluster Hero Visual -->
      <div class="dtb-hardware-wrap">
        <img src="${escapeHtml(cfg.hardwareSrc)}" alt="Desktop, Laptop, Monitor, Printer, Router, Motherboard and GPU" decoding="async" />
      </div>

      <!-- Layer 5: Diagonal Ribbons -->
      <div class="dtb-ribbon-yellow">
        <span>${escapeHtml(cfg.dealsText)}</span>
      </div>
      <div class="dtb-ribbon-white">
        <span>${escapeHtml(cfg.servicesText)}</span>
      </div>

      <!-- Layer 6: White Partner Brands Bar -->
      <div class="dtb-brands-bar ${cfg.useBrandsStrip ? "is-strip" : "is-flex"}">
        ${brandsHtml}
      </div>

      <!-- Layer 7: Deep Navy Address Footer -->
      <div class="dtb-footer">
        <div class="dtb-footer-addr">
          ${PIN_ICON_SVG}
          <span>${escapeHtml(cfg.address)}</span>
        </div>
        ${rollNo ? `<span class="dtb-footer-id">ID: ${escapeHtml(rollNo)}</span>` : ""}
      </div>
    </div>
  `;
}

const SCHOLARSHIP_BADGE_SVG = `
  <svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-label="Scholarship Test Badge">
    <circle cx="48" cy="48" r="44" fill="#ffffff" stroke="#f59e0b" stroke-width="3.5"/>
    <circle cx="48" cy="48" r="38" fill="#eff6ff" stroke="#1d4ed8" stroke-width="2" stroke-dasharray="4 2.5"/>
    <path d="M48 21L24 32L48 43L72 32L48 21Z" fill="#1d4ed8" stroke="#0b245e" stroke-width="1.5" stroke-linejoin="round"/>
    <path d="M33 38V49C33 53.5 39.7 57 48 57C56.3 57 63 53.5 63 49V38" fill="#2563eb" stroke="#0b245e" stroke-width="1.5"/>
    <path d="M68 34V47" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round"/>
    <circle cx="68" cy="48.5" r="2.6" fill="#f59e0b"/>
    <rect x="20" y="60" width="56" height="15" rx="7.5" fill="#0b245e" stroke="#facc15" stroke-width="1.5"/>
    <text x="48" y="70.2" text-anchor="middle" font-size="8.2" font-weight="900" fill="#fde047" letter-spacing="0.45">SCHOLARSHIP</text>
  </svg>
`;

const SCHOLARSHIP_INSTRUCTIONS = [
  "This exam has 100 MCQ questions for 100 marks, with no negative marking.",
  "The syllabus is under matric, covering Science, SST, Math, and GK.",
  "The exam's duration is one hour, so please arrive at the center 30 minutes early.",
  "Bring your admit card! Entry is not allowed without it.",
  "Do not bring mobile phones or calculators inside the exam hall.",
];

/**
 * Reusable ID Card Back Side renderer built on top of renderDigitalTechBannerHtml.
 */
export function renderIdCardBackHtml(student = {}, branding = {}, config = {}) {
  const split = formatInstituteSplit(branding.institute_name || "", "COMPUTER TRAINING CENTRE");
  const logoSrc = getEffectiveLogoUrl(branding.institute_logo);
  const title = split.main || DEFAULT_BANNER_CONFIG.title;

  if (student?.reg_type === "scholarship") {
    const sub = split.sub || "COMPUTER TRAINING CENTRE";
    const sessionYear = Math.max(2027, new Date().getFullYear());
    return `
      <div class="dtb-banner dtb-variant-idcard-back dtb-variant-scholarship-back" role="img" aria-label="${escapeHtml(title)} Scholarship Exam Instructions">
        <div class="dtb-layer-bg">${BANNER_BG_SVG}</div>

        <div class="dtb-header">
          <div class="dtb-logo-badge">
            <img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(title)} Logo" decoding="async" />
          </div>
          <div class="dtb-title-block">
            <h2 class="dtb-title">${escapeHtml(title)}</h2>
            <div class="dtb-subtitle">${escapeHtml(sub)}</div>
          </div>
          <div class="dtb-scholarship-badge">
            ${SCHOLARSHIP_BADGE_SVG}
          </div>
        </div>

        <div class="dtb-instructions-panel">
          <img src="${escapeHtml(logoSrc)}" alt="" class="dtb-instructions-watermark" aria-hidden="true" decoding="async" />
          <div class="dtb-instructions-head">
            <div class="dtb-instructions-title">SCHOLARSHIP TEST ${sessionYear}</div>
            <div class="dtb-instructions-sub">IMPORTANT INSTRUCTION</div>
          </div>
          <ol class="dtb-instructions-list">
            ${SCHOLARSHIP_INSTRUCTIONS.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}
          </ol>
        </div>

        <div class="dtb-footer">
          <div class="dtb-footer-addr">
            ${PIN_ICON_SVG}
            <span>${escapeHtml(INSTITUTE_ADDRESS)}</span>
          </div>
          <span class="dtb-footer-id">MOB: ${escapeHtml(INSTITUTE_PHONE)}</span>
        </div>
      </div>
    `;
  }

  return renderDigitalTechBannerHtml(
    {
      ...config,
      title,
      subtitle: "COMPUTER ACCESSORIES",
      director: `Proprietor: ${INSTITUTE_DIRECTOR}`,
      logoSrc,
    },
    {
      variant: "idcard-back",
      rollNo: "",
      showIsoBadge: false,
    }
  );
}
