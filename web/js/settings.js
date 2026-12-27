/**
 * Institute branding settings, exam rules, AI key management, Signature Studio, courses, and backups.
 * @typedef {import("./contracts.js").StudentRecord} StudentRecord
 */
import {
  state, $, escapeHtml, copyToClipboard, api, fetchSWR, setCachedApi, invalidateApiCache,
  withButtonLock, setBtnLoading, downloadWithAuth, showToast, confirmDialog, openModal, closeModal,
  compressImageFile, promptAdminCredentials, navSeq,
} from "./utils.js";
import {
  DEFAULT_LOGO_URL, getEffectiveLogoUrl, applyLogoBranding, applyGlobalBranding, refreshCourses, renderCoursesList,
} from "./branding.js";
import {
  prepareSignatureCanvas, processSignatureCanvas,
  getStudentCustomSig, setStudentCustomSig,
} from "./signature.js";

let _actions = {};
let _openSignatureModal = () => {};

export function openSignatureModal(fromIdCard = false) {
  return _openSignatureModal(fromIdCard);
}

export function renderSettingsForm(s) {
  if (!s) return;
  state.settings = s;
  $("set-institute").value = (!s.institute_name || s.institute_name === "My Educational Institute") ? "DIGITAL TECH" : s.institute_name;
  if ($("set-title")) $("set-title").value = s.software_title || "DIGITAL TECH";
  if ($("set-tagline")) $("set-tagline").value = s.institute_tagline || "";
  $("set-logo-data").value = s.institute_logo || "";
  $("set-logo-preview").innerHTML = `<img src="${escapeHtml(getEffectiveLogoUrl(s.institute_logo))}" alt="Logo" />`;
  if ($("set-sign-preview")) {
    $("set-sign-preview").innerHTML = s.auth_signature
      ? `<img src="${escapeHtml(s.auth_signature)}" alt="Signature" />`
      : "Not Set";
  }
  $("set-duration").value = s.exam_duration_minutes || 60;
  $("set-pass").value = s.pass_percentage || 40;
  $("set-q-limit").value = s.questions_per_exam || 50;
  $("set-neg").value = s.negative_marking || 0;
  $("set-cert-prefix").value = s.certificate_prefix || "";
  $("set-exam-pin").value = s.exam_pin || "";
  if ($("set-sign-left")) $("set-sign-left").value = s.cert_sign_left || "Controller of Examinations";
  if ($("set-sign-right")) $("set-sign-right").value = s.cert_sign_right || "Director / Principal";
  $("set-shuffle-q").checked = s.shuffle_questions === "1";
  $("set-shuffle-opt").checked = s.shuffle_options === "1";
  $("set-lock-prev").checked = s.lock_previous_questions === "1";
  $("set-req-ans").checked = s.require_answer_before_next === "1";
  if ($("set-admin-host-only")) $("set-admin-host-only").checked = s.admin_host_only === "1";

  if ($("gemini-key-status")) {
    $("gemini-key-status").textContent = s.has_gemini_key ? "Configured" : "Not set";
    $("gemini-key-status").className = `badge ${s.has_gemini_key ? "badge-pass" : "badge-info"}`;
  }
  $("btn-copy-gemini")?.classList.toggle("hidden", !s.has_gemini_key);
  $("btn-remove-gemini")?.classList.toggle("hidden", !s.has_gemini_key);
  if ($("groq-key-status")) {
    $("groq-key-status").textContent = s.has_groq_key ? "Configured" : "Not set";
    $("groq-key-status").className = `badge ${s.has_groq_key ? "badge-pass" : "badge-info"}`;
  }
  $("btn-copy-groq")?.classList.toggle("hidden", !s.has_groq_key);
  $("btn-remove-groq")?.classList.toggle("hidden", !s.has_groq_key);
  if ($("set-gemini-key")) $("set-gemini-key").value = "";
  if ($("set-groq-key")) $("set-groq-key").value = "";
  if ($("set-new-password")) $("set-new-password").value = "";
}

export async function loadSettings(reqSeq = null) {
  await Promise.all([
    fetchSWR("/api/settings", renderSettingsForm, {
      freshMs: 120_000,
      staleMs: 1_800_000,
      isStale: () => reqSeq !== null && reqSeq !== navSeq.view,
    }),
    refreshCourses(),
  ]);
}

/* ---------------- AI HELPERS ---------------- */


/**
 * Initialize settings form, logo/signature studio, courses, AI keys, and backup controls.
 * @param {Record<string, Function>} actions
 */
export function initSettings(actions = {}) {
  _actions = actions;

  const switchSettingsTab = (tabName = "branding") => {
    document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.settingsTab === tabName);
    });
    document.querySelectorAll("[data-settings-panel]").forEach((panel) => {
      panel.classList.toggle("hidden", panel.dataset.settingsPanel !== tabName);
    });
  };
  document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
    btn.addEventListener("click", () => switchSettingsTab(btn.dataset.settingsTab));
  });
  $("settings-form")?.addEventListener("invalid", (e) => {
    const panel = e.target?.closest?.("[data-settings-panel]");
    if (panel?.dataset?.settingsPanel) {
      switchSettingsTab(panel.dataset.settingsPanel);
    }
  }, true);
  switchSettingsTab("branding");
  // Settings & Logo Upload & Backup
  $("set-logo-file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $("set-logo-name").textContent = file.name;
    const dataUrl = await compressImageFile(file, 360);
    $("set-logo-data").value = dataUrl;
    $("set-logo-preview").innerHTML = `<img src="${escapeHtml(dataUrl)}" alt="Logo" />`;
    $("set-logo-preview").dataset.lightboxSrc = dataUrl;
  });
  $("btn-clear-logo").addEventListener("click", () => {
    $("set-logo-data").value = "";
    $("set-logo-file").value = "";
    $("set-logo-name").textContent = "";
    $("set-logo-preview").innerHTML = `<img src="${DEFAULT_LOGO_URL}" alt="DIGITAL TECH" />`;
    $("set-logo-preview").dataset.lightboxSrc = "";
  });

  // Zero-Lag Signature Studio Modal (Auto-Crop, Tilt & Enhance)
  const sigState = { srcCanvas: null, rotateDeg: 0, tiltDeg: 0, processedUrl: "", rafId: 0 };

  function scheduleSignaturePreview() {
    if (!sigState.srcCanvas) return;
    if (sigState.rafId) cancelAnimationFrame(sigState.rafId);
    sigState.rafId = requestAnimationFrame(() => {
      sigState.rafId = 0;
      const threshold = Number($("sig-threshold").value || 205);
      const tiltDeg = Number($("sig-tilt").value || 0);
      sigState.tiltDeg = tiltDeg;
      $("sig-threshold-val").textContent = String(threshold);
      $("sig-tilt-val").textContent = String(tiltDeg);
      const url = processSignatureCanvas(sigState.srcCanvas, {
        threshold,
        inkMode: $("sig-ink-mode").value,
        bold: $("sig-bold-chk").checked,
        rotateDeg: sigState.rotateDeg,
        tiltDeg,
      });
      sigState.processedUrl = url;
      $("sig-preview-img").src = url;
      $("sig-preview-img").classList.remove("hidden");
      $("sig-preview-empty").classList.add("hidden");
      $("btn-sig-save").disabled = false;
    });
  }

  function openSignatureModal(fromIdCard = false) {
    sigState.srcCanvas = null;
    sigState.rotateDeg = 0;
    sigState.tiltDeg = 0;
    sigState.processedUrl = "";
    $("sig-file-input").value = "";
    $("sig-file-name").textContent = "Upload photo or scan of signature";
    $("sig-threshold").value = 205;
    $("sig-threshold-val").textContent = "205";
    $("sig-tilt").value = 0;
    $("sig-tilt-val").textContent = "0";
    $("sig-ink-mode").value = "blue";
    $("sig-bold-chk").checked = false;

    const showScope = fromIdCard && Boolean(state.activeProfileStudent);
    $("sig-scope-group").classList.toggle("hidden", !showScope);
    $("sig-save-scope").value = (showScope && state.idCardUi?.sigMode === "new") ? "student" : "default";

    const roll = state.activeProfileStudent?.roll_no;
    const customSig = showScope ? getStudentCustomSig(roll) : "";
    const savedSig = state.settings?.auth_signature || state.branding?.auth_signature || "";
    const existingSig = ($("sig-save-scope").value === "student" && customSig) ? customSig : savedSig;

    if (existingSig) {
      $("sig-preview-img").src = existingSig;
      $("sig-preview-img").classList.remove("hidden");
      $("sig-preview-empty").classList.add("hidden");
      $("btn-sig-save").disabled = false;
      sigState.processedUrl = existingSig;
      const img = new Image();
      img.onload = () => { sigState.srcCanvas = prepareSignatureCanvas(img, 380); };
      img.src = existingSig;
    } else {
      $("sig-preview-img").classList.add("hidden");
      $("sig-preview-empty").classList.remove("hidden");
      $("btn-sig-save").disabled = true;
    }
    $("btn-sig-remove").classList.toggle("hidden", !existingSig);
    openModal("signature-modal");
  }

  $("sig-file-input").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $("sig-file-name").textContent = file.name;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        sigState.srcCanvas = prepareSignatureCanvas(img, 380);
        sigState.rotateDeg = 0;
        sigState.tiltDeg = 0;
        $("sig-tilt").value = 0;
        $("sig-tilt-val").textContent = "0";
        scheduleSignaturePreview();
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });

  $("sig-threshold").addEventListener("input", scheduleSignaturePreview);
  $("sig-tilt").addEventListener("input", scheduleSignaturePreview);
  $("btn-sig-tilt-reset").addEventListener("click", () => {
    $("sig-tilt").value = 0;
    sigState.tiltDeg = 0;
    $("sig-tilt-val").textContent = "0";
    scheduleSignaturePreview();
  });
  $("sig-ink-mode").addEventListener("change", scheduleSignaturePreview);
  $("sig-bold-chk").addEventListener("change", scheduleSignaturePreview);
  $("btn-sig-rotate-left").addEventListener("click", () => {
    sigState.rotateDeg -= 90;
    scheduleSignaturePreview();
  });
  $("btn-sig-rotate-right").addEventListener("click", () => {
    sigState.rotateDeg += 90;
    scheduleSignaturePreview();
  });

  $("btn-sig-save").addEventListener("click", async () => {
    if (!sigState.processedUrl) return;
    const scope = $("sig-save-scope")?.value || "default";
    try {
      if (scope === "student" && state.activeProfileStudent) {
        setStudentCustomSig(state.activeProfileStudent.roll_no, sigState.processedUrl);
        state.idCardUi = { ...(state.idCardUi || {}), sigMode: "new" };
        _actions.renderAdminIdCard();
        closeModal("signature-modal");
        showToast("Custom signature applied to this Student ID Card!", "success");
        return;
      }

      await api("/api/settings", {
        method: "PUT",
        invalidatePrefix: ["/api/settings", "/api/branding", "/api/dashboard"],
        body: JSON.stringify({ auth_signature: sigState.processedUrl }),
      });
      state.settings.auth_signature = sigState.processedUrl;
      state.branding.auth_signature = sigState.processedUrl;
      if ($("set-sign-preview")) {
        $("set-sign-preview").innerHTML = `<img src="${escapeHtml(sigState.processedUrl)}" alt="Signature" />`;
      }
      if (state.activeProfileStudent) {
        state.idCardUi = { ...(state.idCardUi || {}), sigMode: "saved" };
        _actions.renderAdminIdCard();
      }
      if (state.activeCertResult) _actions.renderCertificate(state.activeCertResult);
      closeModal("signature-modal");
      showToast("Signature saved as default & applied!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("btn-sig-remove").addEventListener("click", async () => {
    const scope = $("sig-save-scope")?.value || "default";
    try {
      if (scope === "student" && state.activeProfileStudent) {
        setStudentCustomSig(state.activeProfileStudent.roll_no, "");
        state.idCardUi = { ...(state.idCardUi || {}), sigMode: "saved" };
        _actions.renderAdminIdCard();
        closeModal("signature-modal");
        showToast("Custom student signature removed (reverted to default).", "info");
        return;
      }

      await api("/api/settings", {
        method: "PUT",
        invalidatePrefix: ["/api/settings", "/api/branding", "/api/dashboard"],
        body: JSON.stringify({ auth_signature: "" }),
      });
      state.settings.auth_signature = "";
      state.branding.auth_signature = "";
      if ($("set-sign-preview")) $("set-sign-preview").textContent = "Not Set";
      _actions.renderAdminIdCard();
      if (state.activeCertResult) _actions.renderCertificate(state.activeCertResult);
      closeModal("signature-modal");
      showToast("Saved signature removed.", "info");
    } catch (err) {
      showToast(err.message, "error");
    }
  });
  $("btn-backup-db").addEventListener("click", () => downloadWithAuth("/api/backup", "exam_backup.db"));

  const addCourseFromInput = async () => {
    const input = $("set-new-course");
    const typeSel = $("set-new-course-type");
    const addBtn = $("btn-add-course");
    const name = (input?.value || "").trim();
    const ctype = typeSel?.value === "class" ? "class" : "course";
    if (!name) { showToast("Enter a course or class name first.", "error"); input?.focus(); return; }
    if (addBtn?.disabled) return;
    setBtnLoading(addBtn, true, "Adding...");
    try {
      await api("/api/courses", { method: "POST", skipCacheInvalidate: true, body: JSON.stringify({ name, type: ctype }) });
      if (input) input.value = "";
      const next = [...new Set([...(state.courses || []), name])].sort((a, b) => a.localeCompare(b));
      const nextTypes = { ...(state.courseTypes || {}), [name]: ctype };
      setCachedApi("/api/courses", { courses: next, course_types: nextTypes });
      invalidateApiCache("/api/dashboard");
      renderCoursesList(next, nextTypes);
      showToast(`${ctype === "class" ? "Class" : "Course"} "${name}" added!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      setBtnLoading(addBtn, false);
      input?.focus();
    }
  };

  $("btn-add-course")?.addEventListener("click", addCourseFromInput);
  $("set-new-course")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      addCourseFromInput();
    }
  });

  $("settings-courses-list")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-del-course]");
    if (!btn) return;
    const name = btn.dataset.delCourse;
    if (!(await confirmDialog("Remove Course / Class", `Remove "${name}" from selectable courses? Existing student records will keep their text.`))) return;
    try {
      await api(`/api/courses?name=${encodeURIComponent(name)}`, { method: "DELETE", skipCacheInvalidate: true });
      const next = (state.courses || []).filter((c) => c !== name);
      const nextTypes = { ...(state.courseTypes || {}) };
      delete nextTypes[name];
      setCachedApi("/api/courses", { courses: next, course_types: nextTypes });
      invalidateApiCache("/api/dashboard");
      renderCoursesList(next, nextTypes);
      showToast(`"${name}" removed.`, "info");
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  async function copyApiKeyProtected(keyType, label) {
    const creds = await promptAdminCredentials(`Copy ${label} API Key`, "Admin username and password required to reveal and copy key");
    if (!creds) return;
    try {
      const res = await api("/api/ai-keys/reveal", {
        method: "POST",
        skipCacheInvalidate: true,
        body: JSON.stringify({ username: creds.username, password: creds.password, key_type: keyType }),
      });
      await copyToClipboard(res.key);
      showToast(`${label} API key copied to clipboard!`, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function removeApiKeyProtected(field, label) {
    const creds = await promptAdminCredentials(`Remove ${label} API Key`, "Admin username and password required to remove key");
    if (!creds) return;
    try {
      await api("/api/settings", {
        method: "PUT",
        invalidatePrefix: ["/api/settings", "/api/dashboard"],
        body: JSON.stringify({
          [field]: true,
          admin_username: creds.username,
          admin_password: creds.password,
        }),
      });
      showToast(`${label} API key removed.`, "info");
      await loadSettings();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  $("btn-get-gemini")?.addEventListener("click", () => {
    showToast("Create & copy your Gemini key in the new tab, then click Paste here!", "info");
  });
  $("btn-get-groq")?.addEventListener("click", () => {
    showToast("Create & copy your Groq key in the new tab, then click Paste here!", "info");
  });
  $("btn-paste-gemini")?.addEventListener("click", async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) { showToast("Clipboard is empty.", "error"); return; }
      if ($("set-gemini-key")) $("set-gemini-key").value = text;
      showToast("Gemini key pasted! Click Save Settings to apply.", "success");
    } catch {
      showToast("Please paste using Ctrl+V into the Gemini box.", "info");
    }
  });
  $("btn-paste-groq")?.addEventListener("click", async () => {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (!text) { showToast("Clipboard is empty.", "error"); return; }
      if ($("set-groq-key")) $("set-groq-key").value = text;
      showToast("Groq key pasted! Click Save Settings to apply.", "success");
    } catch {
      showToast("Please paste using Ctrl+V into the Groq box.", "info");
    }
  });

  $("btn-copy-gemini")?.addEventListener("click", () => copyApiKeyProtected("gemini", "Gemini"));
  $("btn-copy-groq")?.addEventListener("click", () => copyApiKeyProtected("groq", "Groq"));
  $("btn-remove-gemini")?.addEventListener("click", () => removeApiKeyProtected("remove_gemini_key", "Gemini"));
  $("btn-remove-groq")?.addEventListener("click", () => removeApiKeyProtected("remove_groq_key", "Groq"));

  let _savingSettings = false;
  $("settings-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (_savingSettings) return;
    _savingSettings = true;
    const saveBtn = $("settings-form").querySelector('button[type="submit"]');
    try {
      await withButtonLock(saveBtn, "Saving...", async () => {
        const newPwd = ($("set-new-password").value || "").trim();
        let adminCreds = {};
        if (newPwd) {
          const creds = await promptAdminCredentials("Confirm Admin Password Change", "Enter current admin username and password");
          if (!creds) return;
          adminCreds = { admin_username: creds.username, admin_password: creds.password };
        }
        await api("/api/settings", {
          method: "PUT",
          invalidatePrefix: ["/api/settings", "/api/branding", "/api/dashboard"],
          body: JSON.stringify({
            ...adminCreds,
            institute_name: $("set-institute").value,
            software_title: $("set-title").value,
            institute_tagline: $("set-tagline") ? $("set-tagline").value : "",
            institute_logo: $("set-logo-data").value,
            exam_duration_minutes: $("set-duration").value,
            pass_percentage: $("set-pass").value,
            questions_per_exam: $("set-q-limit").value,
            negative_marking: $("set-neg").value,
            certificate_prefix: $("set-cert-prefix").value,
            exam_pin: $("set-exam-pin").value,
            cert_sign_left: $("set-sign-left") ? $("set-sign-left").value : "Controller of Examinations",
            cert_sign_right: $("set-sign-right") ? $("set-sign-right").value : "Director / Principal",
            shuffle_questions: $("set-shuffle-q").checked ? "1" : "0",
            shuffle_options: $("set-shuffle-opt").checked ? "1" : "0",
            lock_previous_questions: $("set-lock-prev").checked ? "1" : "0",
            require_answer_before_next: $("set-req-ans").checked ? "1" : "0",
            new_password: newPwd,
          }),
        });
        $("set-new-password").value = "";
        showToast("Settings saved!", "success");
        loadSettings().catch(() => {});
        _actions.loadDashboard().catch(() => {});
      });
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      _savingSettings = false;
    }
  });


  _openSignatureModal = openSignatureModal;
}
