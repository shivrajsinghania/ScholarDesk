/**
 * Unified Registry for ALL 6 NEW Isolated Certificate Front Templates.
 * Keeps all 6 original templates untouched so the user can compare and verify.
 */

import { SPINE_TEMPLATE_ID, renderSpineFrontHtml } from "./cert-template-spine.js";
import { MITHILA_TEMPLATE_ID, renderMithilaFrontHtml } from "./cert-template-mithila.js";
import { BOARDING_TEMPLATE_ID, renderBoardingFrontHtml } from "./cert-template-boarding.js";
import { DIPLOMA_TEMPLATE_ID, renderDiplomaFrontHtml } from "./cert-template-diploma.js";
import { GROWTH_TEMPLATE_ID, renderGrowthFrontHtml } from "./cert-template-growth.js";
import { BLACKTIE_TEMPLATE_ID, renderBlackTieFrontHtml } from "./cert-template-blacktie.js";

const RENDERERS = {
  [SPINE_TEMPLATE_ID]: renderSpineFrontHtml,
  [MITHILA_TEMPLATE_ID]: renderMithilaFrontHtml,
  [BOARDING_TEMPLATE_ID]: renderBoardingFrontHtml,
  [DIPLOMA_TEMPLATE_ID]: renderDiplomaFrontHtml,
  [GROWTH_TEMPLATE_ID]: renderGrowthFrontHtml,
  [BLACKTIE_TEMPLATE_ID]: renderBlackTieFrontHtml,
};

export const NEW_CERT_TEMPLATE_IDS = Object.keys(RENDERERS);

export function isNewCertTemplate(tplId) {
  return Object.prototype.hasOwnProperty.call(RENDERERS, String(tplId || ""));
}

export function isPortraitCertTemplate() {
  return false;
}

export function renderNewCertFrontHtml(tplId, data) {
  const fn = RENDERERS[String(tplId || "")];
  return fn ? fn(data) : "";
}

export function fitNewCertScale(containerEl) {
  if (!containerEl || !containerEl.querySelector) return;
  const host = containerEl.querySelector("[data-cert-scale-host]") || containerEl.querySelector("[data-mithila-host]");
  if (!host) return;
  const canvas = host.querySelector("[data-cert-scale-canvas]") || host.querySelector(".dt-mithila-canvas");
  if (!canvas) return;
  const hostW = host.clientWidth;
  if (!hostW) return;
  const naturalW = canvas.offsetWidth || 1122.52;
  canvas.style.transform = `scale(${hostW / naturalW})`;
}
