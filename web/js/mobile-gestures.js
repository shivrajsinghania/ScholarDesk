// Native Instagram-style swipe-down-to-close gesture for mobile bottom-sheet modals.
// Safe with inner scrolling, inputs, sliders, tables, and 3D previews.

import { closeModal } from "./utils.js";

const SWIPE_CLOSE_DISTANCE = 92;
const SWIPE_CLOSE_VELOCITY = 0.55; // px/ms

export function initModalSwipeGestures() {
  if (typeof window === "undefined") return;

  let activeBackdrop = null;
  let activeCard = null;
  let startY = 0;
  let startX = 0;
  let startTime = 0;
  let lastY = 0;
  let dragging = false;
  let lockedAxis = null; // "y" | "ignore"

  const resetCard = (card, backdrop) => {
    if (!card) return;
    card.style.transition = "transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)";
    card.style.transform = "";
    if (backdrop) {
      backdrop.style.transition = "background-color 0.22s ease";
      backdrop.style.backgroundColor = "";
    }
    window.setTimeout(() => {
      if (card) card.style.transition = "";
      if (backdrop) backdrop.style.transition = "";
    }, 260);
  };

  const finishClose = (card, backdrop) => {
    const id = backdrop?.id;
    card.style.transition = "transform 0.2s ease-out";
    card.style.transform = "translateY(105%)";
    backdrop.style.transition = "opacity 0.2s ease-out";
    backdrop.style.opacity = "0";
    window.setTimeout(() => {
      if (id) closeModal(id);
      if (id === "cert-preview-modal") {
        const body = document.getElementById("cert-preview-modal-body");
        if (body) body.innerHTML = "";
      }
      card.style.transition = "";
      card.style.transform = "";
      backdrop.style.transition = "";
      backdrop.style.opacity = "";
      backdrop.style.backgroundColor = "";
    }, 210);
  };

  document.addEventListener("touchstart", (e) => {
    if (window.innerWidth > 768) return;
    if (!e.touches || e.touches.length !== 1) return;

    const card = e.target.closest(".modal-card");
    if (!card) return;
    const backdrop = card.closest(".modal-backdrop");
    if (!backdrop || backdrop.classList.contains("hidden")) return;

    // Never hijack touches inside interactive controls, sliders, horizontal scroll tables, or 3D drag stages
    if (e.target.closest("input, select, textarea, .table-wrap, .card-3d-stage, [data-3d-stage]")) {
      return;
    }

    const inHeaderOrHandle = Boolean(e.target.closest(".modal-header")) || (e.touches[0].clientY - card.getBoundingClientRect().top) < 34;
    if (!inHeaderOrHandle && card.scrollTop > 2) return;

    activeBackdrop = backdrop;
    activeCard = card;
    startY = e.touches[0].clientY;
    startX = e.touches[0].clientX;
    lastY = startY;
    startTime = performance.now();
    dragging = false;
    lockedAxis = null;
  }, { passive: true });

  document.addEventListener("touchmove", (e) => {
    if (!activeCard || !e.touches || e.touches.length !== 1) return;

    const dy = e.touches[0].clientY - startY;
    const dx = e.touches[0].clientX - startX;

    if (!lockedAxis) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        lockedAxis = "ignore";
        return;
      }
      if (dy > 8 && Math.abs(dy) > Math.abs(dx)) {
        // Only engage downward swipe when card is at top of scroll
        if (activeCard.scrollTop > 2) {
          lockedAxis = "ignore";
          return;
        }
        lockedAxis = "y";
        dragging = true;
        activeCard.style.transition = "none";
        activeBackdrop.style.transition = "none";
      } else if (dy < -8) {
        lockedAxis = "ignore";
        return;
      }
    }

    if (!dragging) return;
    if (e.cancelable) e.preventDefault();

    lastY = e.touches[0].clientY;
    const clampedDy = Math.max(0, dy);
    activeCard.style.transform = `translateY(${clampedDy}px)`;
    const fade = Math.max(0.15, 0.56 - clampedDy / 520);
    activeBackdrop.style.backgroundColor = `rgba(11, 18, 44, ${fade.toFixed(3)})`;
  }, { passive: false });

  const onTouchEnd = () => {
    if (!activeCard) return;
    const card = activeCard;
    const backdrop = activeBackdrop;
    const dy = Math.max(0, lastY - startY);
    const elapsed = Math.max(1, performance.now() - startTime);
    const velocity = dy / elapsed;

    activeCard = null;
    activeBackdrop = null;

    if (!dragging) return;
    dragging = false;

    if (dy >= SWIPE_CLOSE_DISTANCE || (dy > 40 && velocity >= SWIPE_CLOSE_VELOCITY)) {
      finishClose(card, backdrop);
    } else {
      resetCard(card, backdrop);
    }
  };

  document.addEventListener("touchend", onTouchEnd, { passive: true });
  document.addEventListener("touchcancel", onTouchEnd, { passive: true });

  // Tap dark backdrop outside modal card to dismiss cleanly on mobile
  document.addEventListener("click", (e) => {
    if (!e.target.classList || !e.target.classList.contains("modal-backdrop")) return;
    if (e.target.classList.contains("hidden")) return;
    if (e.target.id === "confirm-modal" || e.target.id === "admin-auth-modal") return;
    closeModal(e.target.id);
    if (e.target.id === "cert-preview-modal") {
      const body = document.getElementById("cert-preview-modal-body");
      if (body) body.innerHTML = "";
    }
  });
}
