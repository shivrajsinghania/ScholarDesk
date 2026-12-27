/**
 * Digital Tech MCQ — Thin SPA Bootstrapper.
 * Wires all feature modules with isolated try/catch error boundaries so a single
 * module failure can never freeze login or the rest of the application.
 */
import { initHiddenDevVault } from "./js/dev-panel.js";
import { initModalSwipeGestures } from "./js/mobile-gestures.js";
import { initCustomSelects } from "./js/custom-select.js";
import { initAppUpdater } from "./js/app-updater.js";

import {
  initAuthPortal,
  bootSession,
  switchView,
  switchStudentTab,
  enterSession,
  handleLogout,
  loadStudentProfileAndHistory,
} from "./js/auth-portal.js";
import { initDashboard, loadDashboard } from "./js/dashboard.js";
import {
  initStudents,
  loadStudents,
  switchAdminProfileTab,
  renderAdminIdCard,
  openAdminStudentProfile,
  openStudentModal,
} from "./js/students.js";
import {
  initQuestions,
  loadQuestions,
  renderStreamPills,
  openQuestionModal,
} from "./js/questions.js";
import {
  initExamRunner,
  resetExamState,
  renderExamSubjectCards,
  isExamBeyondSetup,
  initExamSetup,
  updateExamAvailability,
  saveExamDraft,
  promptResumeSavedExamDraft,
  renderReviewHtml,
} from "./js/exam-runner.js";
import { initResults, openReviewModal, loadResults } from "./js/results.js";
import {
  initCertPrint,
  loadCertificates,
  renderCertificate,
  triggerIdCardPrint,
} from "./js/cert-print.js";
import {
  initSettings,
  loadSettings,
  openSignatureModal,
} from "./js/settings.js";

const actions = {
  switchView,
  switchStudentTab,
  enterSession,
  handleLogout,
  loadStudentProfileAndHistory,
  loadDashboard,
  loadStudents,
  switchAdminProfileTab,
  renderAdminIdCard,
  openAdminStudentProfile,
  openStudentModal,
  loadQuestions,
  renderStreamPills,
  openQuestionModal,
  resetExamState,
  renderExamSubjectCards,
  isExamBeyondSetup,
  initExamSetup,
  updateExamAvailability,
  saveExamDraft,
  promptResumeSavedExamDraft,
  renderReviewHtml,
  openReviewModal,
  loadResults,
  loadCertificates,
  renderCertificate,
  triggerIdCardPrint,
  loadSettings,
  openSignatureModal,
};

function safeInit(name, fn) {
  try {
    fn();
  } catch (err) {
    console.error(`[DigitalTech] ${name} init failed:`, err);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  }
  safeInit("AuthPortal", () => initAuthPortal(actions));
  safeInit("Dashboard", () => initDashboard(actions));
  safeInit("Students", () => initStudents(actions));
  safeInit("Questions", () => initQuestions(actions));
  safeInit("ExamRunner", () => initExamRunner(actions));
  safeInit("Results", () => initResults(actions));
  safeInit("CertPrint", () => initCertPrint(actions));
  safeInit("Settings", () => initSettings(actions));
  safeInit("ModalSwipeGestures", () => initModalSwipeGestures());
  safeInit("CustomSelects", () => initCustomSelects());
  safeInit("HiddenDevVault", () => initHiddenDevVault());
  safeInit("AppUpdater", () => initAppUpdater());
  safeInit("SessionBoot", () => bootSession());
});
