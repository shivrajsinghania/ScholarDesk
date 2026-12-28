/**
 * Certificate rendering, fullscreen preview modal, print sandbox (preserving SVG IDs), and ID card printing.
 * @typedef {import("./contracts.js").StudentRecord} StudentRecord
 */
import { clonePreservingSvgIds } from "./contracts.js";
import {
  state, $, escapeHtml, api, fetchSWR, showToast, openModal, closeModal, debounce, navSeq,
} from "./utils.js";
import {
  DEFAULT_LOGO_URL, ISO_BADGE_SVG, formatInstituteSplit, getEffectiveLogoUrl,
  applyLogoBranding, INSTITUTE_ADDRESS,
} from "./branding.js";
import { emptyStateSvg } from "./illustrations.js";
import { renderStudentIdCardHtml } from "./signature.js";
import { CERT_CANVAS_PALETTES, CERT_TEMPLATE_META, getCertArtworkSvg, normalizeCertTemplate } from "./cert-templates.js";
import { isNewCertTemplate, isPortraitCertTemplate, renderNewCertFrontHtml, fitNewCertScale } from "./cert-new-templates.js";

let _actions = {};
let _triggerIdCardPrint = () => {};

export function triggerIdCardPrint() {
  return _triggerIdCardPrint();
}

export function getGradeInfo(pct) {
  const n = Number(pct) || 0;
  if (n >= 75) return { letter: "A", division: "Distinction" };
  if (n >= 60) return { letter: "B", division: "First Division" };
  if (n >= 45) return { letter: "C", division: "Second Division" };
  if (n >= 30) return { letter: "D", division: "Third Division" };
  return { letter: "E", division: "Needs Improvement" };
}

export function renderCertEligibleList(preselectId = null) {
  const passed = (state.results || []).filter((r) => r.result_status === "PASS");
  const q = ($("cert-search")?.value || "").trim().toLowerCase();
  const filtered = q
    ? passed.filter((r) =>
        (r.student_name || "").toLowerCase().includes(q) ||
        (r.course || "").toLowerCase().includes(q) ||
        (r.subject || "").toLowerCase().includes(q) ||
        (r.roll_no || "").toLowerCase().includes(q))
    : passed;
  const listEl = $("cert-eligible-list");

  if (!passed.length) {
    listEl.innerHTML = `<div class="empty-state-rich compact">${emptyStateSvg("certificate")}<p>No passing exam results yet.</p></div>`;
    $("cert-empty").classList.remove("hidden");
    $("cert-content").classList.add("hidden");
    $("btn-print-cert").disabled = true;
    return;
  }

  if (!filtered.length) {
    listEl.innerHTML = `<div class="empty-state">No passed students match "${escapeHtml(q)}".</div>`;
    return;
  }

  listEl.innerHTML = filtered.map((r) => {
    const g = getGradeInfo(r.percentage);
    return `
      <button type="button" class="cert-item" data-pick-cert="${r.id}">
        <div>
          <strong>${escapeHtml(r.student_name)}</strong>
          <div class="muted small">${escapeHtml(r.course)} &bull; ${escapeHtml(r.subject)}</div>
        </div>
        <span class="badge badge-pass">${r.percentage}% (${g.letter})</span>
      </button>
    `;
  }).join("");

  const target = preselectId ? filtered.find((r) => r.id === preselectId) : filtered[0];
  if (target) renderCertificate(target);
}

export async function loadCertificates(preselectId = null, reqSeq = null) {
  await fetchSWR("/api/results", (results) => {
    state.results = Array.isArray(results) ? results : [];
    renderCertEligibleList(preselectId || state.activeCertResult?.id || null);
  }, {
    freshMs: 25_000,
    staleMs: 1_800_000,
    isStale: () => reqSeq !== null && reqSeq !== navSeq.view,
    onLoading: () => {
      if (!state.results.length && $("cert-eligible-list")) {
        $("cert-eligible-list").innerHTML = `<div class="stack-sm" style="padding:0.5rem;"><span class="skeleton-line" style="width:88%;height:42px;"></span><span class="skeleton-line" style="width:80%;height:42px;"></span><span class="skeleton-line" style="width:84%;height:42px;"></span></div>`;
      }
    },
  });
}

export function renderCertificate(res) {
  state.activeCertResult = res;
  document.querySelectorAll(".cert-item").forEach((el) => {
    el.classList.toggle("active", Number(el.dataset.pickCert) === res.id);
  });

  const prefix = state.settings.certificate_prefix || state.branding?.certificate_prefix || "CERT";
  const dateStr = (res.created_at ? new Date(res.created_at) : new Date()).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
  const rawInst = state.settings.institute_name || state.branding?.institute_name || "";
  const instName = (!rawInst || rawInst === "My Educational Institute") ? "DIGITAL TECH" : rawInst;
  const split = formatInstituteSplit(instName, "COMPUTER TRAINING CENTRE");
  const subLabel = split.sub || "COMPUTER TRAINING CENTRE";
  const tagline = state.settings.institute_tagline ?? state.branding?.institute_tagline ?? "";
  const authSig = state.settings.auth_signature ?? state.branding?.auth_signature ?? "";
  const logoSrc = getEffectiveLogoUrl(state.settings.institute_logo || state.branding?.institute_logo || "");
  const g = getGradeInfo(res.percentage);
  const sortedResults = [...(state.results || [])].sort((a, b) => Number(a.id) - Number(b.id));
  const serialIdx = sortedResults.findIndex((r) => Number(r.id) === Number(res.id));
  const serialNum = serialIdx >= 0 ? serialIdx + 1 : 1;
  const certSerial = `${prefix}-${String(serialNum).padStart(4, "0")}`;

  $("cert-empty").classList.add("hidden");
  $("cert-content").classList.remove("hidden");
  $("btn-print-cert").disabled = false;
  if ($("btn-preview-cert")) $("btn-preview-cert").disabled = false;

  $("cert-serial").textContent = `CERT NO: ${certSerial}`;
  $("cert-date-top").textContent = `DATE: ${dateStr.toUpperCase()}`;
  $("cert-institute").textContent = split.main;
  if ($("cert-institute-sub")) $("cert-institute-sub").textContent = subLabel;
  if ($("cert-tagline")) {
    $("cert-tagline").textContent = tagline;
    $("cert-tagline").classList.toggle("hidden", !tagline);
  }
  if ($("cert-iso-slot")) $("cert-iso-slot").innerHTML = `<img src="/assets/banner/iso-9001-certified-badge.png" alt="ISO 9001:2015 Certified" class="cert-iso-img" decoding="async" />`;
  if ($("cert-sign-left-label")) {
    $("cert-sign-left-label").textContent = state.settings.cert_sign_left || "Controller of Examinations";
  }
  if ($("cert-sign-right-label")) {
    $("cert-sign-right-label").textContent = state.settings.cert_sign_right || "Director / Principal";
  }
  if ($("cert-right-sign-slot")) {
    $("cert-right-sign-slot").innerHTML = authSig
      ? `<img src="${escapeHtml(authSig)}" alt="Authorized Signature" class="cert-sign-img" />`
      : "";
  }
  $("cert-student-name").textContent = res.student_name;
  $("cert-details").innerHTML = `has successfully completed the prescribed examination in <strong class="cert-inline-subject">${escapeHtml(res.subject)}</strong> under the <strong>${escapeHtml(res.course)}</strong> programme and is hereby awarded Grade <strong>${escapeHtml(g.letter)}</strong> (${escapeHtml(g.division)}) with <strong>${escapeHtml(String(res.percentage))}%</strong> marks on ${escapeHtml(dateStr)}.`;

  const matchedStu = (state.students || []).find(
    (s) => String(s.roll_no) === String(res.roll_no) || String(s.reg_no) === String(res.roll_no)
  );
  const singleReg = matchedStu
    ? (matchedStu.reg_type === "scholarship" ? (matchedStu.reg_no || matchedStu.roll_no || res.roll_no) : (matchedStu.roll_no || matchedStu.reg_no || res.roll_no))
    : (res.roll_no || res.reg_no || "—");
  $("cert-roll").textContent = singleReg;
  if ($("cert-course")) $("cert-course").textContent = res.course || "—";
  $("cert-grade").textContent = `Grade ${g.letter} • ${g.division}`;

  // Sync certificate back side
  if ($("cert-back-institute")) $("cert-back-institute").textContent = split.main;
  if ($("cert-back-institute-sub")) $("cert-back-institute-sub").textContent = subLabel;
  if ($("cert-back-serial")) $("cert-back-serial").textContent = certSerial;
  if ($("cert-back-issued")) $("cert-back-issued").textContent = `${res.student_name} • ${res.course} (${res.subject}) • ${dateStr}`;
  if ($("cert-back-logo-slot")) $("cert-back-logo-slot").innerHTML = `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(split.main)}" class="cert-inst-logo" decoding="async" />`;
  if ($("cert-back-iso-slot")) $("cert-back-iso-slot").innerHTML = `<img src="/assets/banner/iso-9001-certified-badge.png" alt="ISO 9001:2015 Certified" class="cert-iso-img" decoding="async" />`;

  // Isolated New Certificate Front Templates (all 6 original templates stay untouched)
  const activeTpl = normalizeCertTemplate($("cert-template-select")?.value || localStorage.getItem("dt_cert_template") || "scholarship-royal");
  const frontSheet = document.querySelector("#certificate-flip-wrap .cert-front");
  const flipWrap = $("certificate-flip-wrap");
  if (frontSheet) {
    let mount = frontSheet.querySelector(".dt-new-cert-mount");
    const outerFrame = frontSheet.querySelector(".cert-outer-frame");
    const bgArt = frontSheet.querySelector(".cert-bg-artwork");
    if (isNewCertTemplate(activeTpl)) {
      if (!mount) {
        mount = document.createElement("div");
        mount.className = "dt-new-cert-mount";
        frontSheet.appendChild(mount);
      }
      frontSheet.classList.add("is-new-cert-active");
      frontSheet.classList.toggle("is-portrait-cert", isPortraitCertTemplate(activeTpl));
      if (flipWrap) flipWrap.classList.toggle("is-portrait-cert", isPortraitCertTemplate(activeTpl));
      if (outerFrame) outerFrame.style.display = "none";
      if (bgArt) bgArt.style.display = "none";
      mount.style.display = "block";
      mount.innerHTML = renderNewCertFrontHtml(activeTpl, {
        studentName: res.student_name,
        rollNo: res.roll_no,
        regNo: res.reg_no || matchedStu?.reg_no || "",
        course: res.course || "",
        subject: res.subject || "",
        marksPct: res.percentage,
        grade: g.letter,
        division: g.division,
        certNo: certSerial,
        dateStr,
        instMain: split.main,
        instSub: subLabel,
        address: state.settings.institute_address || state.branding?.institute_address || INSTITUTE_ADDRESS,
        logoSrc,
        isoSrc: "/assets/banner/iso-9001-certified-badge.png",
        authSig,
        signLeft: state.settings.cert_sign_left || "Controller of Examinations",
        signRight: state.settings.cert_sign_right || "Director / Principal",
      });
      requestAnimationFrame(() => fitNewCertScale(frontSheet));
    } else {
      frontSheet.classList.remove("is-new-cert-active", "is-portrait-cert");
      if (flipWrap) flipWrap.classList.remove("is-portrait-cert");
      if (mount) mount.style.display = "none";
      if (outerFrame) outerFrame.style.display = "";
      if (bgArt) bgArt.style.display = "";
    }
  }

  applyLogoBranding(state.settings.institute_logo || state.branding?.institute_logo || "", instName);
}

/* ---------------- SETTINGS ---------------- */


/**
 * Initialize certificate templates, fullscreen preview, 3D card stage, and print sandbox.
 * @param {Record<string, Function>} actions
 */
export function initCertPrint(actions = {}) {
  _actions = actions;
  function setDynamicPrintPageRule(pageCss) {
    let styleEl = $("dynamic-print-page-style");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "dynamic-print-page-style";
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `@media print { @page { ${pageCss} } }`;
  }

  let printCleanupTimer = null;

  function clearPrintSandbox() {
    if (printCleanupTimer) { clearTimeout(printCleanupTimer); printCleanupTimer = null; }
    const box = $("print-sandbox");
    document.body.classList.remove("printing-sandbox");
    if (box) {
      box.className = "print-sandbox";
      box.innerHTML = "";
    }
  }

  function printIntoSandbox(cloneNode, modeClass, pageCss = "size: A4 portrait; margin: 8mm;") {
    clearPrintSandbox();
    setDynamicPrintPageRule(pageCss);
    const box = $("print-sandbox");
    if (!box || !cloneNode) { window.print(); return; }
    box.className = `print-sandbox ${modeClass}`;
    box.appendChild(cloneNode);
    document.body.classList.add("printing-sandbox");

    const scheduleCleanup = () => {
      if (printCleanupTimer) clearTimeout(printCleanupTimer);
      printCleanupTimer = setTimeout(clearPrintSandbox, 1200);
    };
    window.addEventListener("afterprint", scheduleCleanup, { once: true });

    // Small 40ms commit tick ensures WebView2 applies @page & print-sandbox CSS reliably every single time
    setTimeout(() => {
      window.print();
      if (!printCleanupTimer) {
        printCleanupTimer = setTimeout(clearPrintSandbox, 60000);
      }
    }, 40);
  }

  function triggerIdCardPrint() {
    const scope = document.querySelector("#student-profile-modal:not(.hidden) #admin-student-idcard-body:not(.hidden)")
      || document.querySelector("#stu-idcard-view-panel:not(.hidden)");
    const wrap = scope?.querySelector("#student-id-card-sheet")
      || document.querySelector("#student-profile-modal:not(.hidden) #student-id-card-sheet")
      || document.querySelector("#stu-idcard-view-panel:not(.hidden) #student-id-card-sheet");
    if (!wrap) return;

    const sizeCls = wrap.classList.contains("size-student") ? "print-size-student" : "print-size-pvc";
    const isLarge = sizeCls === "print-size-student";
    const layoutSelect = scope?.querySelector("#idcard-layout-select") || $("idcard-layout-select");
    const layout = layoutSelect?.value || "both-side";

    const frontFace = wrap.querySelector(".idcard-front");
    const backFace = wrap.querySelector(".idcard-back");
    if (!frontFace) return;

    const cleanFace = (face) => {
      const c = clonePreservingSvgIds(face);
      c.classList.remove("idcard-face");
      return c;
    };

    if (layout === "single" || !backFace) {
      const isBack = wrap.classList.contains("side-back") || wrap.classList.contains("flipped-3d");
      const target = isBack && backFace ? backFace : frontFace;
      printIntoSandbox(cleanFace(target), `print-mode-idcard ${sizeCls}`, "size: A4 portrait; margin: 14mm 8mm 10mm;");
      return;
    }

    if (layout === "both-duplex") {
      const container = document.createElement("div");
      container.className = "cyber-cafe-sheet";
      const p1 = document.createElement("div");
      p1.className = "cyber-duplex-page";
      p1.appendChild(cleanFace(frontFace));
      const p2 = document.createElement("div");
      p2.className = "cyber-duplex-page";
      p2.appendChild(cleanFace(backFace));
      container.appendChild(p1);
      container.appendChild(p2);
      printIntoSandbox(container, `print-mode-idcard print-layout-duplex ${sizeCls}`, "size: A4 portrait; margin: 14mm 8mm 10mm;");
      return;
    }

    // Default: "both-side" (Cyber Cafe Lamination / Cut Sheet: Clean Front + Back Side-by-Side, zero extra text)
    const sheet = document.createElement("div");
    sheet.className = "cyber-cafe-sheet";
    const pair = document.createElement("div");
    pair.className = "cyber-cafe-pair";

    const slotFront = document.createElement("div");
    slotFront.className = "cyber-cut-slot";
    slotFront.appendChild(cleanFace(frontFace));

    const slotBack = document.createElement("div");
    slotBack.className = "cyber-cut-slot";
    slotBack.appendChild(cleanFace(backFace));

    pair.appendChild(slotFront);
    pair.appendChild(slotBack);
    sheet.appendChild(pair);

    const pageRule = isLarge ? "size: A4 landscape; margin: 12mm 6mm 8mm;" : "size: A4 portrait; margin: 14mm 8mm 10mm;";
    printIntoSandbox(sheet, `print-mode-idcard print-layout-side ${sizeCls}`, pageRule);
  }

  function executeCertificatePrint(mode = "front") {
    const wrap = $("certificate-flip-wrap");
    if (!wrap) return;
    const front = wrap.querySelector(".cert-front");
    const back = wrap.querySelector(".cert-back");
    const prepCert = (node) => {
      const c = clonePreservingSvgIds(node);
      c.classList.remove("cert-face", "cert-back", "cert-front");
      c.style.display = c.classList.contains("is-new-cert-active") ? "block" : "flex";
      c.style.transform = "none";
      c.querySelectorAll("[data-cert-scale-canvas], .dt-mithila-canvas").forEach((cv) => {
        cv.style.transform = "none";
      });
      return c;
    };

    if (mode === "both" && front && back) {
      const container = document.createElement("div");
      container.style.width = "100%";
      const isNewFront = front.classList.contains("is-new-cert-active");
      const isNewBack = back.classList.contains("is-new-cert-active");
      const p1 = document.createElement("div");
      p1.className = isNewFront ? "cert-print-page is-new-cert-page" : "cert-print-page";
      p1.appendChild(prepCert(front));
      const p2 = document.createElement("div");
      p2.className = isNewBack ? "cert-print-page is-new-cert-page" : "cert-print-page";
      p2.appendChild(prepCert(back));
      container.appendChild(p1);
      container.appendChild(p2);
      printIntoSandbox(container, "print-mode-cert", "size: A4 landscape; margin: 0;");
      return;
    }

    const target = (mode === "back" && back) ? back : front;
    if (!target) return;
    const isNewFront = target === front && target.classList.contains("is-new-cert-active");
    const pageWrap = document.createElement("div");
    pageWrap.className = isNewFront ? "cert-print-page is-new-cert-page" : "cert-print-page";
    pageWrap.appendChild(prepCert(target));
    printIntoSandbox(pageWrap, "print-mode-cert", "size: A4 landscape; margin: 0;");
  }

  function triggerCertificatePrint() {
    if (!state.activeCertResult) return;
    openModal("cert-print-choice-modal");
  }

  document.body.addEventListener("change", (e) => {
    if (e.target && e.target.id === "idcard-size-select") {
      const sizeMode = e.target.value;
      if (e.target.closest("#stu-idcard-view-panel") && state.studentUser) {
        state.stuIdCardUi = { ...(state.stuIdCardUi || {}), sizeMode };
        $("stu-idcard-view-panel").innerHTML = renderStudentIdCardHtml(state.studentUser, state.stuBrandingCache || state.branding, false, state.stuIdCardUi);
      } else {
        state.idCardUi = { ...(state.idCardUi || {}), sizeMode };
        _actions.renderAdminIdCard();
      }
    } else if (e.target && e.target.id === "idcard-layout-select") {
      const printLayout = e.target.value;
      if (e.target.closest("#stu-idcard-view-panel") && state.studentUser) {
        state.stuIdCardUi = { ...(state.stuIdCardUi || {}), printLayout };
      } else {
        state.idCardUi = { ...(state.idCardUi || {}), printLayout };
      }
    }
  });

  // Ultra-lightweight Interactive 3D Card Showcase (RAF-throttled, zero lag)
  const drag3d = { active: false, stage: null, inner: null, startX: 0, startY: 0, baseX: 0, baseY: 0, curX: 0, curY: 0, raf: 0 };
  document.body.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || e.target.closest("button, select, input, a")) return;
    const stage = e.target.closest(".card-3d-stage.mode-3d");
    if (!stage) return;
    const inner = stage.firstElementChild;
    if (!inner) return;
    inner.classList.remove("auto-spin-3d");
    drag3d.active = true;
    drag3d.stage = stage;
    drag3d.inner = inner;
    drag3d.startX = e.clientX;
    drag3d.startY = e.clientY;
    drag3d.baseY = inner.dataset.rotY ? Number(inner.dataset.rotY) : (inner.classList.contains("flipped-3d") ? 180 : 0);
    drag3d.baseX = inner.dataset.rotX ? Number(inner.dataset.rotX) : 0;
    stage.classList.add("is-dragging");
  });
  window.addEventListener("mousemove", (e) => {
    if (drag3d.raf) return;
    const clientX = e.clientX;
    const clientY = e.clientY;
    const target = e.target;
    drag3d.raf = requestAnimationFrame(() => {
      drag3d.raf = 0;
      if (drag3d.active && drag3d.inner) {
        const dx = clientX - drag3d.startX;
        const dy = clientY - drag3d.startY;
        const rotY = drag3d.baseY + dx * 0.45;
        const rotX = Math.max(-35, Math.min(35, drag3d.baseX - dy * 0.35));
        drag3d.curY = rotY;
        drag3d.curX = rotX;
        drag3d.inner.style.transform = `rotateY(${rotY.toFixed(1)}deg) rotateX(${rotX.toFixed(1)}deg)`;
        return;
      }
      const stage = target?.closest?.(".card-3d-stage.mode-3d");
      if (!stage) return;
      const inner = stage.firstElementChild;
      if (!inner || inner.classList.contains("auto-spin-3d")) return;
      const rect = stage.getBoundingClientRect();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      const ny = ((clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      const rotY = (nx * 16).toFixed(1);
      const rotX = (-ny * 11).toFixed(1);
      const baseFlip = inner.classList.contains("flipped-3d") ? 180 : 0;
      inner.style.transform = `rotateY(${baseFlip + Number(rotY)}deg) rotateX(${rotX}deg)`;
    });
  });
  window.addEventListener("mouseup", () => {
    if (!drag3d.active) return;
    if (drag3d.inner) {
      drag3d.inner.dataset.rotY = String(drag3d.curY || drag3d.baseY);
      drag3d.inner.dataset.rotX = String(drag3d.curX || drag3d.baseX);
    }
    if (drag3d.stage) drag3d.stage.classList.remove("is-dragging");
    drag3d.active = false;
    drag3d.stage = null;
    drag3d.inner = null;
  });
  document.body.addEventListener("mouseleave", (e) => {
    if (drag3d.active) return;
    const stage = e.target?.closest?.(".card-3d-stage.mode-3d");
    if (stage && stage.firstElementChild && !stage.firstElementChild.classList.contains("auto-spin-3d")) {
      delete stage.firstElementChild.dataset.rotY;
      delete stage.firstElementChild.dataset.rotX;
      stage.firstElementChild.style.transform = "";
    }
  }, true);

  // Global Ctrl+P Print Handler for ID Card & Certificate (using capture phase so WebView intercepts cleanly)
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
      const profModalOpen = !$("student-profile-modal").classList.contains("hidden");
      const adminIdVisible = profModalOpen && !$("admin-student-idcard-body").classList.contains("hidden");
      const stuIdVisible = !$("student-shell").classList.contains("hidden") &&
        !$("stu-tab-profile").classList.contains("hidden") &&
        $("stu-idcard-view-panel") && !$("stu-idcard-view-panel").classList.contains("hidden");
      if (adminIdVisible || stuIdVisible) {
        e.preventDefault();
        triggerIdCardPrint();
        return;
      }
      const certViewActive = $("view-certificates")?.classList.contains("active") && !$("cert-content").classList.contains("hidden");
      if (certViewActive) {
        e.preventDefault();
        triggerCertificatePrint();
      }
    }
  }, true);

  // Certificates (6 Distinct Printed Formats with Unique Layouts & Typography)
  const applyCertTemplateUI = (rawTpl) => {
    const tpl = normalizeCertTemplate(rawTpl);
    if ($("cert-template-select")) $("cert-template-select").value = tpl;
    document.querySelectorAll("#certificate-flip-wrap .certificate-sheet").forEach((s) => {
      s.className = s.classList.contains("cert-back")
        ? `certificate-sheet cert-theme-${tpl} cert-face cert-back`
        : `certificate-sheet cert-theme-${tpl} cert-face cert-front`;
    });
    const artHost = $("cert-bg-artwork");
    if (artHost) artHost.innerHTML = getCertArtworkSvg(tpl);
    const meta = CERT_TEMPLATE_META[tpl] || CERT_TEMPLATE_META["scholarship-royal"];
    if ($("cert-kicker")) $("cert-kicker").textContent = meta.kicker;
    if ($("cert-sub-text")) $("cert-sub-text").textContent = meta.subText;
    if ($("cert-extra-line")) $("cert-extra-line").textContent = meta.extraLine;
    if ($("cert-stamp")) $("cert-stamp").innerHTML = meta.stampHtml;
    return tpl;
  };
  const savedTpl = applyCertTemplateUI(localStorage.getItem("dt_cert_template") || "scholarship-royal");
  $("cert-template-select").addEventListener("change", (e) => {
    const tpl = applyCertTemplateUI(e.target.value);
    localStorage.setItem("dt_cert_template", tpl);
    if (state.activeCertResult) renderCertificate(state.activeCertResult);
    if (state.role === "admin") {
      api("/api/settings", { method: "PUT", body: JSON.stringify({ certificate_template: tpl }) }).catch(() => {});
    }
  });
  window.addEventListener("resize", debounce(() => {
    const activeFront = document.querySelector("#certificate-flip-wrap .cert-front");
    if (activeFront && activeFront.classList.contains("is-new-cert-active")) fitNewCertScale(activeFront);
    const modalWrap = $("fs-certificate-flip-wrap");
    if (modalWrap) fitNewCertScale(modalWrap);
  }, 120));

  $("cert-eligible-list").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-pick-cert]");
    if (!btn) return;
    const res = state.results.find((r) => r.id === Number(btn.dataset.pickCert));
    if (res) renderCertificate(res);
  });
  if ($("cert-search")) {
    $("cert-search").addEventListener("input", debounce(() => renderCertEligibleList(), 150));
  }
  $("btn-print-cert").addEventListener("click", triggerCertificatePrint);

  function openCertificatePreviewModal() {
    const wrap = $("certificate-flip-wrap");
    const body = $("cert-preview-modal-body");
    if (!wrap || !body || !state.activeCertResult) return;
    body.innerHTML = "";
    const stage = document.createElement("div");
    stage.className = "card-3d-stage";
    stage.id = "fs-cert-3d-stage";
    const cloneWrap = clonePreservingSvgIds(wrap);
    cloneWrap.id = "fs-certificate-flip-wrap";
    cloneWrap.classList.remove("side-back", "side-3d", "flipped-3d", "auto-spin-3d");
    cloneWrap.classList.add("side-front");
    cloneWrap.style.transform = "";
    cloneWrap.querySelectorAll(".certificate-sheet").forEach((s) => { s.style.display = ""; });
    stage.appendChild(cloneWrap);
    body.appendChild(stage);

    document.querySelectorAll("[data-fs-cert-side]").forEach((b) => {
      b.classList.toggle("active", b.dataset.fsCertSide === "front");
    });
    openModal("cert-preview-modal");
    requestAnimationFrame(() => fitNewCertScale(cloneWrap));
  }

  document.body.addEventListener("click", (e) => {
    const fsSide = e.target.closest("[data-fs-cert-side]");
    if (fsSide) {
      const side = fsSide.dataset.fsCertSide;
      document.querySelectorAll("[data-fs-cert-side]").forEach((b) => b.classList.toggle("active", b.dataset.fsCertSide === side));
      const wrap = $("fs-certificate-flip-wrap");
      const stage = $("fs-cert-3d-stage");
      if (wrap && stage) {
        wrap.classList.remove("side-front", "side-back", "side-3d", "flipped-3d", "auto-spin-3d", "flip-anim");
        wrap.style.transform = "";
        delete wrap.dataset.rotY;
        delete wrap.dataset.rotX;
        wrap.querySelectorAll(".certificate-sheet").forEach((s) => { s.style.display = ""; });
        wrap.classList.add(`side-${side}`);
        stage.classList.toggle("mode-3d", side === "3d");
      }
      return;
    }
    if (e.target.closest("#btn-fs-flip-cert")) {
      const wrap = $("fs-certificate-flip-wrap");
      if (wrap) {
        wrap.classList.remove("auto-spin-3d", "side-front", "side-back");
        wrap.style.transform = "";
        wrap.classList.toggle("flipped-3d");
      }
      return;
    }
    if (e.target.closest("#btn-fs-spin-cert")) {
      const wrap = $("fs-certificate-flip-wrap");
      const stage = $("fs-cert-3d-stage");
      if (wrap && stage) {
        const willSpin = !wrap.classList.contains("auto-spin-3d");
        wrap.style.transform = "";
        if (willSpin) {
          stage.classList.add("mode-3d");
          wrap.classList.remove("side-front", "side-back", "flipped-3d");
          wrap.classList.add("side-3d", "auto-spin-3d");
        } else {
          wrap.classList.remove("auto-spin-3d");
        }
      }
    }
  });


  if ($("btn-preview-cert")) $("btn-preview-cert").addEventListener("click", openCertificatePreviewModal);
  if ($("btn-modal-print-cert")) $("btn-modal-print-cert").addEventListener("click", () => {
    closeModal("cert-preview-modal");
    if ($("cert-preview-modal-body")) $("cert-preview-modal-body").innerHTML = "";
    triggerCertificatePrint();
  });
  if ($("btn-cert-print-both")) $("btn-cert-print-both").addEventListener("click", () => {
    closeModal("cert-print-choice-modal");
    executeCertificatePrint("both");
  });
  if ($("btn-cert-print-front")) $("btn-cert-print-front").addEventListener("click", () => {
    closeModal("cert-print-choice-modal");
    executeCertificatePrint("front");
  });
  if ($("btn-cert-print-back")) $("btn-cert-print-back").addEventListener("click", () => {
    closeModal("cert-print-choice-modal");
    executeCertificatePrint("back");
  });


  _triggerIdCardPrint = triggerIdCardPrint;
}
