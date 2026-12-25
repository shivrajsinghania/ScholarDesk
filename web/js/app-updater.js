import { state, $, showToast } from "./utils.js";

/**
 * Lightweight Deployment & PWA Update Scanner
 * Automatically detects new Vercel / GitHub deployments via /api/health build_id
 * and Service Worker updates, lighting up the top-bar update icon without ever
 * interrupting an active exam.
 */

let _initialBuildId = null;
let _latestBuildId = null;
let _updateAvailable = false;
let _notifiedBuildId = null;
let _lastCheckTs = 0;
let _isChecking = false;

function getUpdateButtons() {
  return Array.from(document.querySelectorAll("[data-app-update-btn]"));
}

function setButtonsState(mode, titleText) {
  getUpdateButtons().forEach((btn) => {
    btn.classList.toggle("is-checking", mode === "checking");
    btn.classList.toggle("has-update", mode === "update");
    if (titleText) btn.title = titleText;
    const label = btn.querySelector(".update-btn-text");
    if (label) {
      label.textContent = mode === "update" ? "Update" : "";
    }
  });
}

async function fetchLiveBuildInfo() {
  const res = await fetch(`/api/health?_v=${Date.now()}`, {
    cache: "no-store",
    headers: { "Cache-Control": "no-cache" },
  });
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

export async function checkForAppUpdate(manual = false) {
  if (_isChecking || !navigator.onLine) {
    if (manual && !navigator.onLine) showToast("You are offline. Reconnect to check for updates.", "info");
    return false;
  }
  if (!manual && state.exam?.timerId) return false; // Never distract during an active exam

  _isChecking = true;
  _lastCheckTs = Date.now();
  if (manual) setButtonsState("checking", "Checking for new updates...");

  try {
    // Also nudge Service Worker to check for a new sw.js silently
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg) reg.update().catch(() => {});
      }).catch(() => {});
    }

    const info = await fetchLiveBuildInfo();
    const buildId = info?.build_id ? String(info.build_id) : "";

    if (!_initialBuildId && buildId) {
      _initialBuildId = buildId;
      _latestBuildId = buildId;
      if (manual) {
        setButtonsState("idle", "Check for updates (Up to date)");
        showToast("You're already on the latest version!", "success");
      }
      return false;
    }

    if (buildId && _initialBuildId && buildId !== _initialBuildId) {
      _latestBuildId = buildId;
      _updateAvailable = true;
      const msg = info?.commit_msg ? `Update ready: ${info.commit_msg}` : "New update available! Click to update now.";
      setButtonsState("update", msg);
      if (_notifiedBuildId !== buildId) {
        _notifiedBuildId = buildId;
        showToast("New version deployed! Click the Update icon at the top to apply.", "info");
      }
      return true;
    }

    if (manual) {
      setButtonsState(_updateAvailable ? "update" : "idle", _updateAvailable ? "Update ready! Click to apply." : "Check for updates (Up to date)");
      if (!_updateAvailable) showToast("You're already on the latest version!", "success");
    }
    return _updateAvailable;
  } catch {
    if (manual) {
      setButtonsState(_updateAvailable ? "update" : "idle", "Check for updates");
      showToast("Could not check for updates right now.", "error");
    }
    return false;
  } finally {
    _isChecking = false;
  }
}

export async function applyAppUpdate() {
  if (state.exam?.timerId) {
    showToast("Please submit the active exam before updating the app.", "error");
    return;
  }
  setButtonsState("checking", "Updating app...");
  showToast("Updating to the latest version...", "info");
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch {}
  const url = new URL(window.location.href);
  url.searchParams.set("_u", String(Date.now()));
  window.location.replace(url.toString());
}

export function initAppUpdater() {
  // Clean up one-time cache-bust param after reload so URL stays clean
  try {
    const u = new URL(window.location.href);
    if (u.searchParams.has("_u")) {
      u.searchParams.delete("_u");
      history.replaceState(null, "", u.pathname + u.search + u.hash);
    }
  } catch {}

  getUpdateButtons().forEach((btn) => {
    btn.addEventListener("click", () => {
      if (_updateAvailable) {
        applyAppUpdate();
      } else {
        checkForAppUpdate(true);
      }
    });
  });

  // Listen for Service Worker waiting/installing updates too
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.getRegistration().then((reg) => {
      if (!reg) return;
      if (reg.waiting) {
        _updateAvailable = true;
        setButtonsState("update", "New update ready! Click to apply.");
      }
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", () => {
          if (nw.state === "installed" && navigator.serviceWorker.controller) {
            _updateAvailable = true;
            setButtonsState("update", "New update ready! Click to apply.");
            if (_notifiedBuildId !== "sw") {
              _notifiedBuildId = "sw";
              showToast("New version ready! Click the Update icon at the top to apply.", "info");
            }
          }
        });
      });
    }).catch(() => {});
  }

  // Initial baseline check shortly after startup (non-blocking)
  setTimeout(() => { checkForAppUpdate(false); }, 2500);

  // Periodic background scan every 90s while visible
  setInterval(() => {
    if (document.visibilityState === "visible") {
      checkForAppUpdate(false);
    }
  }, 90_000);

  // Scan when returning to the PWA window (throttled to every 30s)
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - _lastCheckTs > 30_000) {
      checkForAppUpdate(false);
    }
  });
}
